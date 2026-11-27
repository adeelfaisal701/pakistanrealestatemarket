import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { PushInstallation } from './schemas/push-installation.schema';

const leaseMs = 7 * 24 * 60 * 60 * 1000;
const hash = (secret: string) => createHash('sha256').update(secret).digest('hex');

export interface InstallationProof {
  installationId: string;
  secret: string;
  revision: number;
}

@Injectable()
export class PushInstallationsService {
  constructor(@InjectModel(PushInstallation.name) private readonly installations: Model<PushInstallation>) {}

  async register(userId: string, role: string, token: string, proof?: InstallationProof) {
    if (!['buyer', 'agent', 'technician'].includes(role)) throw new ForbiddenException();
    const user = new Types.ObjectId(userId);
    const binding = { userId: user, token, platform: 'android', active: true, expiresAt: new Date(Date.now() + leaseMs) };
    try {
      if (proof) {
        const installation = await this.installations.findOneAndUpdate({
          _id: proof.installationId,
          secretHash: hash(proof.secret),
          revision: { $lt: proof.revision },
        }, { $set: { ...binding, revision: proof.revision } }, { new: true }).exec();
        if (!installation) throw new ConflictException('Installation registration is stale or unavailable.');
        return { installationId: String(installation._id), revision: proof.revision, secret: proof.secret };
      }
      const secret = randomBytes(32).toString('hex');
      const installation = await this.installations.findOneAndUpdate(
        { token, userId: user },
        { $set: { ...binding, active: false, secretHash: hash(secret) }, $inc: { revision: 1 } },
        { new: true, upsert: true },
      ).exec();
      return { installationId: String(installation._id), revision: installation.revision, secret };
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw new ConflictException('This device is already registered.');
      throw error;
    }
  }

  async revoke(proof: InstallationProof) {
    await this.installations.updateOne(
      { _id: proof.installationId, secretHash: hash(proof.secret), revision: { $lte: proof.revision } },
      { $set: { active: false, revision: proof.revision } },
    ).exec();
  }

  async disableRejected(installationId: Types.ObjectId, token: string, revision: number) {
    await this.installations.updateOne({ _id: installationId, token, revision }, { $set: { active: false } }).exec();
  }
}
