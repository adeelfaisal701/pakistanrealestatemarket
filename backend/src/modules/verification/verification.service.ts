import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Agency, AgencyAccountStatus } from '../agencies/schemas/agency.schema';
import { MaintenanceImageStorageService, type UploadedMaintenanceImage } from '../maintenance/maintenance-image-storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { isAgentProfileComplete } from '../users/agent-profile.utils';
import { User, UserAccountStatus, UserRole } from '../users/schemas/user.schema';
import type { DesignateAgencyVerifierDto, ReviewVerificationDto, VerificationQueryDto } from './verification.dto';
import { normalizeAgencyName, verificationIdentity, type VerificationProfile } from './verification-identity';
import { VerificationRequest, type VerificationKind } from './verification.schema';

interface Subject {
  id: Types.ObjectId;
  applicantId: Types.ObjectId;
  name: string;
  digest: string;
  profile?: Omit<VerificationProfile, 'name'>;
}

// Earlier submissions could store the applicant as a string through a Mixed filter.
const applicantScope = (id: Types.ObjectId) => ({ $in: [id, String(id)] });

@Injectable()
export class VerificationService {
  constructor(
    @InjectModel(VerificationRequest.name) private readonly requests: Model<VerificationRequest>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Agency.name) private readonly agencies: Model<Agency>,
    private readonly storage: MaintenanceImageStorageService,
    private readonly notifications: NotificationsService,
  ) {}

  private activeAgent(id: string | Types.ObjectId) {
    return this.users.findOne({ _id: id, role: UserRole.AGENT, accountStatus: UserAccountStatus.ACTIVE })
      .select('name agencyName agencyAddress avatarUrl').lean().exec();
  }

  private async subject(kind: VerificationKind, applicantId: string): Promise<Subject | null> {
    const agent = await this.activeAgent(applicantId);
    if (!agent || !isAgentProfileComplete(agent)) {
      throw new ForbiddenException('An active agent with a complete profile is required.');
    }
    if (kind === 'agent') {
      return { id: agent._id, applicantId: agent._id, name: agent.name, digest: verificationIdentity({ name: agent.name }) };
    }
    if (!agent.agencyName?.trim()) return null;
    const agency = await this.agencies.findOne({
      normalizedName: normalizeAgencyName(agent.agencyName), status: AgencyAccountStatus.ACTIVE,
    }).lean().exec();
    if (!agency) return null;
    const delegation = await this.requests.exists({
      kind, subjectId: agency._id, applicantId: applicantScope(agent._id),
    }).exec();
    if (!delegation) return null;
    const { _id, name, officeAddress, city, phone, email, website } = agency;
    return { id: _id, applicantId: agent._id, name, digest: verificationIdentity(agency), profile: { officeAddress, city, phone, email, website } };
  }

  async designateAgencyApplicant(body: DesignateAgencyVerifierDto) {
    const normalizedName = normalizeAgencyName(body.agencyName);
    const [agent, agency] = await Promise.all([
      this.activeAgent(body.agentId),
      this.agencies.findOne({ normalizedName, status: AgencyAccountStatus.ACTIVE }).lean().exec(),
    ]);
    if (!agency || !agent || !isAgentProfileComplete(agent) ||
      normalizeAgencyName(agent.agencyName ?? '') !== normalizedName) {
      throw new BadRequestException('Choose an active agency and a complete, active agent associated with it.');
    }
    // The designation is replaceable until a submission exists. Once evidence is
    // submitted, a different delegate cannot inherit access to that evidence.
    try {
      const request = await this.requests.findOneAndUpdate({
        kind: 'agency', subjectId: agency._id, status: 'not_submitted',
      }, {
        $set: { applicantId: agent._id },
        $setOnInsert: { status: 'not_submitted', revision: 0 },
      }, { upsert: true, new: true }).exec();
      return this.view(request);
    } catch (error) {
      this.handleWriteConflict(error, 'This agency already has a verification submission.');
    }
  }

  async getOwn(kind: VerificationKind, applicantId: string) {
    const subject = await this.subject(kind, applicantId);
    if (!subject) return { eligible: false, status: 'not_submitted', revision: 0, attempts: [] };
    const request = await this.requests.findOne({ kind, subjectId: subject.id, applicantId: applicantScope(subject.applicantId) })
      .select('+attempts').exec();
    return request
      ? { eligible: true, name: subject.name, ...this.view(request) }
      : { eligible: true, name: subject.name, status: 'not_submitted', revision: 0, attempts: [] };
  }

  async submit(kind: VerificationKind, applicantId: string, information: string, file: UploadedMaintenanceImage) {
    const subject = await this.subject(kind, applicantId);
    if (!subject) throw new ForbiddenException('An admin must designate you to verify this agency.');
    if (!file) throw new BadRequestException('Upload one supporting document.');
    const initial = await this.requests.findOne({ kind, subjectId: subject.id, applicantId: applicantScope(subject.applicantId) }).exec();
    if (kind === 'agency' && !initial) throw new ForbiddenException('Agency delegation changed. Refresh and try again.');
    if (initial && !['not_submitted', 'rejected'].includes(initial.status)) {
      throw new ConflictException('Only a new or rejected request can be submitted.');
    }
    const image = await this.storage.save(file, 'verification');
    const revision = (initial?.revision ?? 0) + 1;
    const attempt = {
      revision, name: subject.name, profile: subject.profile, information,
      filename: image.filename, submittedAt: new Date(),
    };
    let updated;
    try {
      updated = await this.requests.findOneAndUpdate(initial
        ? { _id: initial._id, applicantId: applicantScope(subject.applicantId), revision: initial.revision, status: initial.status }
        : { kind, subjectId: subject.id, applicantId: subject.applicantId, revision: 0, status: 'not_submitted' },
      {
        $set: { status: 'pending', revision, identityDigest: subject.digest },
        $push: { attempts: attempt },
      }, { upsert: !initial, new: true, setDefaultsOnInsert: false }).select('+attempts').exec();
    } catch (error) {
      // An ambiguous database failure may have committed the document reference.
      // Only discard uploads when the write is known to have lost the unique race.
      if (this.duplicate(error)) await this.storage.discard(image.filename, 'verification');
      this.handleWriteConflict(error, 'This request changed. Refresh and try again.');
    }
    if (!updated) {
      await this.storage.discard(image.filename, 'verification');
      throw new ConflictException('This request changed. Refresh and try again.');
    }
    await this.notify(updated, revision === 1 ? 'submitted' : 'resubmitted');
    return { eligible: true, name: subject.name, ...this.view(updated) };
  }

  async list(query: VerificationQueryDto) {
    const page = query.page ?? 1;
    const filter = { status: query.status ?? 'pending', ...(query.kind ? { kind: query.kind } : {}) };
    const requests = await this.requests.find(filter)
      .select('+attempts').sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * 25).limit(26).exec();
    return { items: requests.slice(0, 25).map((request) => this.view(request, true)), page, hasMore: requests.length > 25 };
  }

  async review(id: string, reviewerId: string, body: ReviewVerificationDto) {
    const reason = body.reason?.trim();
    if (body.decision === 'rejected' && !reason) throw new BadRequestException('A rejection reason is required.');
    const request = await this.requests.findById(id).exec();
    if (!request) throw new NotFoundException('Verification request not found.');
    if (request.status !== 'pending' || request.revision !== body.revision) {
      throw new ConflictException('This submission is no longer pending review.');
    }
    if (body.decision === 'verified') {
      const subject = await this.subject(request.kind, String(request.applicantId));
      if (!subject || subject.digest !== request.identityDigest) {
        throw new ConflictException('The profile changed. Reject this request and ask the applicant to resubmit.');
      }
    }
    const updated = await this.requests.findOneAndUpdate({
      _id: id, status: 'pending', revision: body.revision, 'attempts.revision': body.revision,
    }, {
      $set: {
        status: body.decision,
        'attempts.$.decision': body.decision,
        'attempts.$.reviewedAt': new Date(),
        'attempts.$.reviewerId': new Types.ObjectId(reviewerId),
        ...(body.decision === 'rejected' ? { 'attempts.$.reason': reason } : {}),
      },
    }, { new: true }).select('+attempts').exec();
    if (!updated) throw new ConflictException('This submission is no longer pending review.');
    await this.notify(updated, body.decision);
    return this.view(updated, true);
  }

  async readOwnDocument(kind: VerificationKind, applicantId: string, revision: number) {
    const subject = await this.subject(kind, applicantId);
    if (!subject) throw new NotFoundException('Verification document not found.');
    const request = await this.requests.findOne({ kind, subjectId: subject.id, applicantId: applicantScope(subject.applicantId) }).select('+attempts').exec();
    return this.readDocument(request, revision);
  }

  async readAdminDocument(id: string, revision: number) {
    return this.readDocument(await this.requests.findById(id).select('+attempts').exec(), revision);
  }

  private readDocument(request: VerificationRequest | null, revision: number) {
    const attempt = request?.attempts?.find((item) => item.revision === revision);
    if (!attempt) throw new NotFoundException('Verification document not found.');
    return this.storage.read(attempt.filename, 'verification');
  }

  private view(request: VerificationRequest & { _id: Types.ObjectId }, includeReviewer = false) {
    return {
      id: String(request._id), kind: request.kind, applicantId: String(request.applicantId),
      status: request.status, revision: request.revision,
      attempts: (request.attempts ?? []).map(({ revision, name, profile, information, submittedAt, decision, reviewedAt, reviewerId, reason }) => ({
        revision, name, profile, information, submittedAt, decision, reviewedAt,
        ...(includeReviewer && reviewerId ? { reviewerId: String(reviewerId) } : {}), reason,
      })),
    };
  }

  private async notify(request: VerificationRequest & { _id: Types.ObjectId }, action: string) {
    const title = {
      submitted: 'Verification submitted', resubmitted: 'Verification resubmitted',
      verified: 'Verification approved', rejected: 'Verification rejected',
    }[action];
    await this.notifications.notifyUser(request.applicantId, {
      type: 'verification.' + action, title,
      message: 'Open Verification to see the status of your ' + request.kind + ' request.',
      link: '/agent/verification?kind=' + request.kind,
      entityType: 'verification', entityId: String(request._id),
      dedupeKey: 'verification:' + request._id + ':' + request.revision + ':' + action,
    });
  }

  private duplicate(error: unknown) {
    return error && typeof error === 'object' && 'code' in error && error.code === 11000;
  }

  private handleWriteConflict(error: unknown, message: string): never {
    if (this.duplicate(error)) throw new ConflictException(message);
    throw error;
  }
}
