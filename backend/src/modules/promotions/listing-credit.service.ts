import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { escapeRegExp } from '../../common/utils/escape-regexp';
import { Agency, AgencyAccountStatus } from '../agencies/schemas/agency.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { activeAdvertisementTimeFilter } from '../properties/property-availability';
import { PropertyAdvertisement, PropertyAdvertisementStatus } from '../properties/schemas/property-advertisement.schema';
import { Property, PropertyStatus } from '../properties/schemas/property.schema';
import { isAgentProfileComplete } from '../users/agent-profile.utils';
import { User, UserAccountStatus, UserRole } from '../users/schemas/user.schema';
import { normalizeAgencyName } from '../verification/verification-identity';
import type { ActivateListingPackageDto, CreditAccountsDto, CreditMutationDto, ListingPackageDto, RevokeListingPromotionDto } from './dto/listing-credit.dto';
import { listingPackages, listingPackageKeys, MAX_CREDIT_BALANCE, type CreditAccountKind, type ListingPackage } from './listing-credit.constants';
import { listingPromotionState, newPromotionExpiry, promotionPolicyPending } from './listing-promotion-lifecycle';
import { CreditTransaction, CreditWallet, ListingPackageSettings } from './schemas/listing-credit.schema';

type Account = { kind: CreditAccountKind; accountId: Types.ObjectId };
type LedgerEntry = CreditTransaction & { _id: Types.ObjectId };
const pageSize = 20;
const eligibleProperty = {
  status: PropertyStatus.PUBLISHED,
  inventoryStatus: 'available',
  adminHidden: { $ne: true },
  adminRemoved: { $ne: true },
  adminFlagged: { $ne: true },
  agentArchived: { $ne: true },
};

@Injectable()
export class ListingCreditService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(CreditWallet.name) private readonly wallets: Model<CreditWallet>,
    @InjectModel(CreditTransaction.name) private readonly ledger: Model<CreditTransaction>,
    @InjectModel(ListingPackageSettings.name) private readonly settings: Model<ListingPackageSettings>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Agency.name) private readonly agencies: Model<Agency>,
    @InjectModel(PropertyAdvertisement.name) private readonly ads: Model<PropertyAdvertisement>,
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    private readonly notifications: NotificationsService,
  ) {}

  async packages() {
    const options = await this.settings.find().lean().exec();
    return listingPackageKeys.map((key) => {
      const setting = options.find((option) => option.package === key);
      const cost = Number.isSafeInteger(setting?.cost) && setting.cost > 0 ? setting.cost : null;
      return { key, ...listingPackages[key], cost, active: cost !== null && setting?.active === true, version: setting?.version ?? 0 };
    });
  }

  async setPackage(key: ListingPackage, body: ListingPackageDto, adminId: string) {
    await this.settings.findOneAndUpdate({ package: key }, {
      $set: { cost: body.cost, active: body.active, updatedBy: adminId },
      $inc: { version: 1 },
    }, { upsert: true, setDefaultsOnInsert: false, runValidators: true }).exec();
    return this.packages();
  }

  async search(kind: CreditAccountKind, { search, page }: CreditAccountsDto) {
    const regex = search ? new RegExp(escapeRegExp(search), 'i') : undefined;
    const pagination = { sort: { name: 1 as const, _id: 1 as const }, skip: (page - 1) * pageSize, limit: pageSize + 1 };
    const accounts = kind === 'agent'
      ? await this.users.find({
        role: UserRole.AGENT,
        ...(regex ? { $or: [{ name: regex }, { email: regex }, { agencyName: regex }] } : {}),
      }, 'name email agencyName accountStatus', pagination).lean().exec()
      : await this.agencies.find(regex ? { name: regex } : {}, 'name status', pagination).lean().exec();
    const visible = accounts.slice(0, pageSize);
    const wallets = await this.wallets.find({ kind, accountId: { $in: visible.map((a) => a._id) } }).lean().exec();
    const byAccount = new Map(wallets.map((wallet) => [String(wallet.accountId), wallet]));
    return {
      page, hasMore: accounts.length > pageSize,
      items: visible.map((record) => {
        const wallet = byAccount.get(String(record._id));
        return { id: String(record._id), name: record.name, balance: wallet?.balance ?? 0, managerId: wallet?.managerId ? String(wallet.managerId) : null };
      }),
    };
  }

  async adminHistory(kind: CreditAccountKind, id: string, page: number) {
    const account = { kind, accountId: new Types.ObjectId(id) };
    await this.assertAccount(account);
    return this.history(account, page);
  }

  async designateManager(agencyId: string, agentId: string, adminId: string) {
    const account = { kind: 'agency' as const, accountId: new Types.ObjectId(agencyId) };
    const [agency, agent] = await Promise.all([
      this.agencies.findOne({ _id: account.accountId, status: AgencyAccountStatus.ACTIVE }).lean().exec(),
      this.activeAgent(new Types.ObjectId(agentId)),
    ]);
    if (!agency || !agent || normalizeAgencyName(agent.agencyName ?? '') !== agency.normalizedName) {
      throw new BadRequestException('Choose an active agent associated with this active agency.');
    }
    await this.wallets.findOneAndUpdate(account, {
      $set: { managerId: agent._id, managerAssignedBy: adminId },
      $setOnInsert: { balance: 0 },
    }, { upsert: true, setDefaultsOnInsert: false }).exec();
    return { managerId: agentId };
  }

  async adjust(kind: CreditAccountKind, id: string, actor: string, body: CreditMutationDto) {
    const { operation, reason, amount, key } = body;
    if (!reason?.trim() || !amount || (operation !== 'adjustment' && amount < 0)) {
      throw new BadRequestException('Enter a reason and a valid credit amount. Assignments and revocations use positive amounts.');
    }
    const account = { kind, accountId: new Types.ObjectId(id) };
    const actorId = new Types.ObjectId(actor);
    const delta = operation === 'revocation' ? -amount : amount;
    return this.commit(actorId, key, [kind, id, operation, amount, reason.trim()], async (session) => {
      await this.assertAccount(account, session);
      const wallet = await this.wallets.findOne(account).session(session).lean().exec();
      const recipientId = kind === 'agency' ? wallet?.managerId : account.accountId;
      if (!recipientId) throw new ConflictException('Designate an agency credit manager first.');
      const balances = await this.updateBalance(account, wallet?.balance ?? 0, delta, session);
      return { ...account, ...balances, amount: delta, operation, recipientId, reason: reason.trim() };
    });
  }

  async ownHistory(kind: CreditAccountKind, actor: string, page: number) {
    const account = await this.authorizedAccount(kind, new Types.ObjectId(actor));
    return this.history(account, page, true);
  }

  async advertisements(kind: CreditAccountKind, actor: string, page: number) {
    const agentId = new Types.ObjectId(actor);
    await this.authorizedAccount(kind, agentId);
    const now = new Date();
    const [records, packages] = await Promise.all([
      this.ads.aggregate<PropertyAdvertisement & { _id: Types.ObjectId; title: string }>([
        { $match: this.eligibleAdvertisement(agentId, now) },
        { $sort: { _id: -1 } },
        { $lookup: { from: this.properties.collection.name, localField: 'propertyId', foreignField: '_id', as: 'property' } },
        { $unwind: '$property' },
        { $match: Object.fromEntries(Object.entries({ ...eligibleProperty, agentId }).map(([key, value]) => ['property.' + key, value])) },
        { $skip: (page - 1) * pageSize },
        { $limit: pageSize + 1 },
        { $project: {
          title: '$property.title',
          publishedAt: 1, expiresAt: 1, expiredAt: 1, status: 1,
          creditPromotion: {
            $cond: [{ $eq: ['$publishedAt', '$creditPromotion.publishedAt'] }, '$creditPromotion', null],
          },
        } },
      ]).exec(),
      this.packages(),
    ]);
    const enabled = packages.filter((option) => option.active).map((option) => option.key);
    return { page, hasMore: records.length > pageSize, items: records.slice(0, pageSize).map((ad) => {
      const promotion = this.promotionDetails(ad, packages, now, enabled);
      return {
        id: String(ad._id), title: ad.title, package: ad.creditPromotion?.package ?? null,
        promotion: promotion ? { ...promotion, targetPackages: [] } : null,
      };
    }) };
  }

  async activate(kind: CreditAccountKind, actor: string, body: ActivateListingPackageDto) {
    const actorId = new Types.ObjectId(actor);
    // Authorize even when the idempotency key matches a previously committed transaction.
    await this.authorizedAccount(kind, actorId);
    return this.commit(actorId, body.key, [kind, body.advertisementId, body.package, body.packageVersion], async (session, transactionId) => {
      const account = await this.authorizedAccount(kind, actorId, session);
      const now = new Date();
      const advertisementId = new Types.ObjectId(body.advertisementId);
      const adFilter = { _id: advertisementId, ...this.eligibleAdvertisement(actorId, now) };
      const ad = await this.ads.findOne(adFilter).select('+creditPromotion').session(session).lean().exec();
      if (!ad) throw new NotFoundException('No eligible advertisement was found.');
      if (ad.creditPromotion?.publishedAt?.getTime() === ad.publishedAt.getTime()) {
        throw new ConflictException('This publication already has an active promotion or a prior activation.');
      }
      const setting = await this.settings.findOne({ package: body.package, active: true }).session(session).lean().exec();
      if (!setting || !Number.isSafeInteger(setting.cost) || setting.cost <= 0) throw new ConflictException('This promotion package is unavailable.');
      if (setting.version !== body.packageVersion) throw new ConflictException('The package changed. Refresh the options and confirm the new price.');

      // Take a write lock on the property even though the promotion is stored on
      // the ad. A concurrent property-only moderation update must conflict.
      const property = await this.properties.updateOne({
        _id: ad.propertyId, agentId: actorId, ...eligibleProperty,
      }, { $inc: { __v: 1 } }, { session, timestamps: false }).exec();
      if (!property.matchedCount) throw new ConflictException('This property is no longer eligible for promotion.');
      const wallet = await this.wallets.findOne(account).session(session).lean().exec();
      const balances = await this.updateBalance(account, wallet?.balance ?? 0, -setting.cost, session);
      const activatedAt = new Date();
      const promotionExpiresAt = newPromotionExpiry(ad, body.package, activatedAt);
      if (!promotionExpiresAt) throw new ConflictException('This advertisement is no longer eligible for promotion.');
      const result = await this.ads.updateOne({
        _id: advertisementId, ...this.eligibleAdvertisement(actorId, activatedAt), publishedAt: ad.publishedAt,
        'creditPromotion.publishedAt': { $ne: ad.publishedAt },
      }, { $set: { creditPromotion: {
        package: body.package, transactionId,
        activatedAt, publishedAt: ad.publishedAt,
        expiresAt: promotionExpiresAt,
      } } }, { session, timestamps: false, runValidators: true }).exec();
      if (!result.matchedCount) throw new ConflictException('This advertisement is no longer eligible for promotion.');
      return {
        ...account, ...balances, amount: -setting.cost, operation: 'activation' as const,
        recipientId: actorId, reason: listingPackages[body.package].name + ' promotion activated',
        advertisementId, package: body.package, promotionExpiresAt,
      };
    });
  }

  private promotionDetails(
    ad: PropertyAdvertisement, packages: Awaited<ReturnType<ListingCreditService['packages']>>,
    now = new Date(), enabled = packages.filter((option) => option.active).map((option) => option.key),
  ) {
    const state = listingPromotionState(ad, enabled, now);
    if (!state) return null;
    const current = listingPackageKeys.indexOf(state.package);
    return {
      ...state,
      targetPackages: state.status === 'active' ? packages.filter((option) => option.active && option.key !== state.package)
        .map((option) => ({ ...option, direction: listingPackageKeys.indexOf(option.key) > current ? 'upgrade' : 'downgrade' })) : [],
      policyMessage: promotionPolicyPending,
    };
  }

  async ownPromotion(kind: CreditAccountKind, actor: string, id: string) {
    const agentId = new Types.ObjectId(actor);
    const account = await this.authorizedAccount(kind, agentId);
    const ad = await this.ads.findOne({ _id: id, agentId }).select('+creditPromotion').lean().exec();
    if (!ad) throw new NotFoundException('Advertisement not found.');
    const [packages, eligible, wallet, activation] = await Promise.all([
      this.packages(),
      this.properties.exists({ _id: ad.propertyId, agentId, ...eligibleProperty }).exec(),
      this.wallets.findOne(account).lean().exec(),
      this.paidActivation(ad),
    ]);
    const details = this.promotionDetails(ad, packages);
    const paidByWallet = activation?.kind === kind && activation.accountId.equals(account.accountId);
    const canShowTargets = eligible && paidByWallet && ad.approvedAt instanceof Date;
    return {
      balance: wallet?.balance ?? 0,
      promotion: details ? {
        ...details,
        status: details.status === 'active' && (!eligible || !(ad.approvedAt instanceof Date)) ? 'suspended' : details.status,
        targetPackages: canShowTargets ? details.targetPackages : [],
      } : null,
    };
  }

  async changePromotion(kind: CreditAccountKind, actor: string, body: ActivateListingPackageDto) {
    const { promotion } = await this.ownPromotion(kind, actor, body.advertisementId);
    if (!promotion || promotion.status !== 'active') throw new ConflictException('Only an eligible active promotion can be changed.');
    if (!promotion.targetPackages.some((option) => option.key === body.package && option.version === body.packageVersion)) {
      throw new ConflictException('Choose an available target package for the wallet that paid for this promotion.');
    }
    // No approved credit-conversion policy exists. Never enter the write transaction for a change.
    throw new ConflictException(promotionPolicyPending);
  }

  async adminPromotion(id: string) {
    const ad = await this.ads.findOne({ _id: id }).select('+creditPromotion').lean().exec();
    if (!ad) throw new NotFoundException('Advertisement not found.');
    const [packages, activation] = await Promise.all([this.packages(), this.paidActivation(ad)]);
    const details = this.promotionDetails(ad, packages);
    if (!details) return { promotion: null };
    return { promotion: {
      ...details, canRevoke: details.canRevoke && Boolean(activation),
      activationId: String(ad.creditPromotion.transactionId),
      revokedAt: ad.creditPromotion.revokedAt,
      revokedBy: ad.creditPromotion.revokedBy ? String(ad.creditPromotion.revokedBy) : undefined,
      revocationTransactionId: ad.creditPromotion.revocationTransactionId ? String(ad.creditPromotion.revocationTransactionId) : undefined,
    } };
  }

  async revokePromotion(id: string, admin: string, body: RevokeListingPromotionDto) {
    const reason = body.reason?.trim();
    if (!reason || body.acknowledgeNoCreditReturn !== true) {
      throw new BadRequestException('A reason and confirmation that no credits will be returned are required.');
    }
    const actorId = new Types.ObjectId(admin);
    return this.commit(actorId, body.key, ['promotion_revoked', id, body.activationId, reason], async (session, transactionId) => {
      const ad = await this.ads.findOne({ _id: id }).select('+creditPromotion').session(session).lean().exec();
      if (!ad) throw new NotFoundException('Advertisement not found.');
      if (String(ad.creditPromotion?.transactionId) !== body.activationId || !listingPromotionState(ad, [])?.canRevoke) {
        throw new ConflictException('This promotion has changed, ended, or already been revoked.');
      }
      const activation = await this.paidActivation(ad, session);
      if (!activation) throw new ConflictException('The original paid activation could not be verified.');
      const account = { kind: activation.kind, accountId: activation.accountId };
      const wallet = await this.wallets.findOne(account).session(session).lean().exec();
      if (!wallet) throw new ConflictException('The original credit wallet could not be found.');
      const balances = await this.updateBalance(account, wallet.balance, 0, session);
      const revokedAt = new Date();
      if (!listingPromotionState(ad, [], revokedAt)?.canRevoke) throw new ConflictException('This promotion has ended.');
      const updated = await this.ads.updateOne({
        _id: ad._id, publishedAt: ad.publishedAt, 'creditPromotion.transactionId': activation._id,
        'creditPromotion.revokedAt': null,
      }, { $set: {
        'creditPromotion.status': 'revoked', 'creditPromotion.revokedAt': revokedAt,
        'creditPromotion.revokedBy': actorId, 'creditPromotion.revocationTransactionId': transactionId,
      } }, { session, timestamps: false, runValidators: true }).exec();
      if (!updated.matchedCount) throw new ConflictException('This promotion has changed or already been revoked.');
      return {
        ...account, ...balances, amount: 0, operation: 'promotion_revoked' as const, reason,
        recipientId: account.kind === 'agency' ? wallet.managerId ?? activation.recipientId : activation.recipientId,
        advertisementId: ad._id, package: ad.creditPromotion.package,
        originalTransactionId: activation._id, promotionExpiresAt: ad.creditPromotion.expiresAt,
      };
    });
  }

  private async paidActivation(ad: PropertyAdvertisement & { _id: Types.ObjectId }, session?: ClientSession) {
    if (!ad.creditPromotion?.transactionId) return null;
    const activation = await this.ledger.findOne({
      _id: ad.creditPromotion.transactionId, operation: 'activation',
      advertisementId: ad._id, package: ad.creditPromotion.package,
    }).session(session ?? null).lean().exec();
    return activation && Number.isSafeInteger(activation.amount) && activation.amount < 0 ? activation : null;
  }

  private eligibleAdvertisement(agentId: Types.ObjectId, now: Date) {
    return { agentId, status: PropertyAdvertisementStatus.PUBLISHED, approvedAt: { $type: 'date' }, expiredAt: null, ...activeAdvertisementTimeFilter(now) };
  }

  private async activeAgent(id: Types.ObjectId, session?: ClientSession) {
    const agent = await this.users.findOne({ _id: id, role: UserRole.AGENT, accountStatus: UserAccountStatus.ACTIVE })
      .select('agencyName agencyAddress avatarUrl').session(session ?? null).lean().exec();
    return agent && isAgentProfileComplete(agent) ? agent : null;
  }

  private async authorizedAccount(kind: CreditAccountKind, agentId: Types.ObjectId, session?: ClientSession): Promise<Account> {
    const agent = await this.activeAgent(agentId, session);
    if (!agent) throw new ForbiddenException('An active agent with a complete profile is required.');
    if (kind === 'agent') return { kind, accountId: agentId };
    if (agent.agencyName?.trim()) {
      const agency = await this.agencies.findOne({
        normalizedName: normalizeAgencyName(agent.agencyName), status: AgencyAccountStatus.ACTIVE,
      }).session(session ?? null).lean().exec();
      if (agency) {
        const account = { kind, accountId: agency._id };
        const authorized = await this.wallets.exists({ ...account, managerId: agentId }).session(session ?? null).exec();
        if (authorized) return account;
      }
    }
    throw new ForbiddenException('Only the designated agency credit manager can access this balance.');
  }

  private async assertAccount(account: Account, session?: ClientSession) {
    const found = account.kind === 'agent'
      ? await this.users.exists({ _id: account.accountId, role: UserRole.AGENT }).session(session ?? null).exec()
      : await this.agencies.exists({ _id: account.accountId }).session(session ?? null).exec();
    if (!found) throw new NotFoundException('Promotion credit account not found.');
  }

  private async history(account: Account, page: number, applicant = false) {
    const wallet = await this.wallets.findOne(account).lean().exec();
    const transactions = await this.ledger.find(account)
      .sort({ occurredAt: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize + 1).lean().exec();
    return {
      balance: wallet?.balance ?? 0, page, hasMore: transactions.length > pageSize,
      items: transactions.slice(0, pageSize).map((entry) => this.publicTransaction(entry, !applicant)),
    };
  }

  private async updateBalance(account: Account, before: number, delta: number, session: ClientSession) {
    const after = before + delta;
    if (after < 0) {
      throw new ConflictException({
        message: 'Insufficient promotion credits.',
        errors: { availableCredits: before, requiredCredits: -delta },
      });
    }
    if (!Number.isSafeInteger(after) || after > MAX_CREDIT_BALANCE) throw new BadRequestException('The balance would exceed the supported range.');
    const existing = await this.wallets.exists(account).session(session).exec();
    const change = delta === 0 ? { $inc: { __v: 1 } } : { $set: { balance: after } };
    const result = await this.wallets.updateOne({ ...account, balance: before }, change, {
      session, upsert: !existing, setDefaultsOnInsert: false, runValidators: true,
    }).exec();
    if (!result.matchedCount && !result.upsertedCount) throw new ConflictException('The credit balance changed. Retry this request.');
    return { balanceBefore: before, balanceAfter: after };
  }

  private async commit(
    actorId: Types.ObjectId, key: string, input: unknown[],
    apply: (session: ClientSession, id: Types.ObjectId) => Promise<Omit<CreditTransaction, 'actorId' | 'key' | 'fingerprint' | 'occurredAt'>>,
  ) {
    const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const lookup = { actorId, key };
    const session = await this.connection.startSession();
    let entry: LedgerEntry;
    let replayed = false;
    const checkReplay = (existing: LedgerEntry) => {
      if (existing.fingerprint !== fingerprint) throw new ConflictException('This request key was used for a different transaction.');
      replayed = true;
      return existing;
    };
    try {
      const run = () => session.withTransaction(async () => {
        const existing = await this.ledger.findOne(lookup).session(session).lean().exec();
        if (existing) return checkReplay(existing);
        const id = new Types.ObjectId();
        const change = await apply(session, id);
        const [created] = await this.ledger.create([{
          _id: id, ...change, ...lookup, fingerprint, occurredAt: new Date(),
        }], { session });
        return created;
      });
      try {
        entry = await run();
      } catch (error) {
        const code = (error as { code?: number }).code;
        if (code === 20) throw new ServiceUnavailableException('Promotion credits require database transaction support.');
        if (code !== 11000) throw error;
        const existing = await this.ledger.findOne(lookup).lean().exec();
        entry = existing ? checkReplay(existing) : await run();
      }
    } finally {
      await session.endSession();
    }
    const titles = {
      assignment: 'Promotion credits assigned', adjustment: 'Promotion credits adjusted',
      revocation: 'Promotion credits revoked', activation: 'Listing promotion activated',
      promotion_revoked: 'Listing promotion revoked',
    };
    if (entry.kind === 'agency' && !await this.canNotifyAgencyManager(entry)) {
      return { transaction: this.publicTransaction(entry, entry.operation !== 'activation'), replayed };
    }
    await this.notifications.notifyUser(entry.recipientId, {
      type: 'promotion_credit.' + entry.operation, title: titles[entry.operation],
      message: 'Open Promotion Credits for details.',
      link: '/agent/promotion-credits?kind=' + entry.kind,
      entityType: 'promotion_credit', entityId: String(entry._id), dedupeKey: 'promotion_credit:' + entry._id,
    });
    return { transaction: this.publicTransaction(entry, entry.operation !== 'activation'), replayed };
  }

  private async canNotifyAgencyManager(entry: LedgerEntry) {
    try {
      const account = await this.authorizedAccount('agency', entry.recipientId);
      return account.accountId.equals(entry.accountId);
    } catch {
      return false;
    }
  }

  private publicTransaction(entry: LedgerEntry, admin: boolean) {
    return {
      id: String(entry._id), accountId: String(entry.accountId), kind: entry.kind,
      operation: entry.operation, amount: entry.amount, balanceBefore: entry.balanceBefore,
      balanceAfter: entry.balanceAfter, reason: entry.reason, occurredAt: entry.occurredAt,
      advertisementId: entry.advertisementId ? String(entry.advertisementId) : undefined,
      package: entry.package,
      originalTransactionId: entry.originalTransactionId ? String(entry.originalTransactionId) : undefined,
      promotionExpiresAt: entry.promotionExpiresAt,
      ...(admin ? { actorId: String(entry.actorId), key: entry.key } : {}),
    };
  }
}
