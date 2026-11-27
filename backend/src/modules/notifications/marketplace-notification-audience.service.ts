import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BuyerProfile } from '../buyer/schemas/buyer-profile.schema';
import { BuyerNotification, BuyerNotificationType } from '../buyer/schemas/buyer-notification.schema';
import { SavedSearch, SavedSearchFrequency } from '../buyer/schemas/saved-search.schema';
import { Property, PropertyStatus } from '../properties/schemas/property.schema';
import { ClientRequirement, RequirementPurpose } from '../requirements/schemas/client-requirement.schema';
import { AgentVerificationStatus, User, UserAccountStatus, UserRole } from '../users/schemas/user.schema';
import { NotificationsService, type NotifyInput } from './notifications.service';

const normalize = (value?: string) => value?.trim().toLowerCase() ?? '';
const exact = (value: string) => new RegExp('^' + value.trim().replace(/[.*+?^$(){}|[\]\\]/g, '\\$&') + '$', 'i');

@Injectable()
export class MarketplaceNotificationAudience {
  private readonly logger = new Logger(MarketplaceNotificationAudience.name);

  constructor(
    @InjectModel(SavedSearch.name) private readonly searches: Model<SavedSearch>,
    @InjectModel(BuyerProfile.name) private readonly profiles: Model<BuyerProfile>,
    @InjectModel(BuyerNotification.name) private readonly buyerNotifications: Model<BuyerNotification>,
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly notifications: NotificationsService,
  ) {}

  private async eligibleAgents(filter: Record<string, unknown>) {
    const owners = await this.properties.distinct('agentId', {
      ...filter, status: PropertyStatus.PUBLISHED, inventoryStatus: 'available',
      agentArchived: { $ne: true }, adminHidden: { $ne: true }, adminRemoved: { $ne: true },
    }).exec();
    return this.users.find({
      _id: { $in: owners }, role: UserRole.AGENT, isVerified: true,
      $or: [{ verificationStatus: AgentVerificationStatus.VERIFIED }, { verificationStatus: null }],
      accountStatus: { $nin: [UserAccountStatus.SUSPENDED, UserAccountStatus.DEACTIVATED] },
    }).select('_id').lean().exec();
  }

  async requirement(id: string, requirement: ClientRequirement) {
    if (process.env.PUSH_DELIVERY_ENABLED !== '1') return;
    try {
      const agents = await this.eligibleAgents({
        'location.city': exact(requirement.location.city),
        'location.area': exact(requirement.location.area),
        propertyType: requirement.propertyType,
        purpose: requirement.purpose === RequirementPurpose.BUY ? 'Sale' : 'Rent',
      });
      for (const agent of agents) await this.notifications.notifyUser(agent._id, {
        type: 'marketplace.requirement_published', title: 'New buyer requirement match',
        message: 'A published buyer requirement matches an area and category you serve.',
        link: '/agent/requirements', entityType: 'requirement', entityId: id,
        dedupeKey: `marketplace:requirement:${id}`,
      });
    } catch {
      this.logger.warn('Could not queue notifications for a published buyer requirement.');
    }
  }

  async project(id: string, project: { slug: string; location: string; projectType: string; categories: string[] }) {
    if (process.env.PUSH_DELIVERY_ENABLED !== '1') return;
    try {
      const places = project.location.split(',').map(place => place.trim()).filter(Boolean);
      const categories = [project.projectType, ...project.categories].map(normalize).filter(Boolean);
      if (!places.length) return;
      const searches = this.searches.find({ frequency: SavedSearchFrequency.INSTANT, alertsEnabled: true })
        .select('buyerId filters').lean().cursor();
      const recipients = new Set<string>();
      for await (const { buyerId, filters } of searches) {
        const city = normalize(filters?.city);
        const area = normalize(filters?.area);
        const type = normalize(filters?.propertyType);
        // Free-text project metadata cannot reliably satisfy price, size, or inventory filters.
        const hasUnsupportedFilters = Object.entries(filters ?? {}).some(([key, value]) =>
          Boolean(value) && !['city', 'area', 'propertyType', 'purpose'].includes(key),
        );
        if (city && !hasUnsupportedFilters && (!filters?.purpose || normalize(filters.purpose) === 'sale') &&
            places.some(place => normalize(place) === city) &&
            (!area || places.some(place => normalize(place) === area)) &&
            (!type || categories.includes(type))) recipients.add(String(buyerId));
      }
      const optedOut = new Set((await this.profiles.find({
        buyerId: { $in: [...recipients].map(id => new Types.ObjectId(id)) },
        'preferences.notifications.inApp': false,
      }).select('buyerId').lean().exec()).map(profile => String(profile.buyerId)));
      const input: NotifyInput = {
        type: 'marketplace.project_published', title: 'New project match',
        message: 'A published project matches your marketplace interests.',
        link: `/projects/${project.slug}`, entityType: 'project', entityId: id,
        dedupeKey: `marketplace:project:${id}`,
      };
      const agents = categories.length ? await this.eligibleAgents({
        'location.city': { $in: places.map(exact) },
        propertyType: { $in: categories.map(exact) },
      }) : [];
      for (const agent of agents) await this.notifications.notifyUser(agent._id, input);
      for (const recipient of recipients) {
        if (optedOut.has(recipient)) continue;
        const buyerId = new Types.ObjectId(recipient);
        const key = { buyerId, dedupeKey: input.dedupeKey };
        try {
          await this.buyerNotifications.updateOne(key, { $setOnInsert: {
            ...key, type: BuyerNotificationType.PROJECT_PUBLISHED, projectSlug: project.slug,
            title: input.title, message: input.message, occurredAt: new Date(),
          } }, { upsert: true }).exec();
        } catch (error) {
          if ((error as { code?: number }).code !== 11000) throw error;
        }
      }
    } catch {
      this.logger.warn('Could not queue notifications for a published project.');
    }
  }
}
