import { BuyerNotificationType } from '../buyer/schemas/buyer-notification.schema';
import type { PushFeed } from './schemas/push-delivery.schema';

const buyerCategories: Record<BuyerNotificationType, [string, string]> = {
  saved_search_match: ['properties', 'New property match'],
  property_published: ['properties', 'New property match'],
  project_published: ['projects', 'New project match'],
  price_changed: ['properties', 'Saved property price updated'],
  availability_changed: ['properties', 'Saved property availability updated'],
  conversation_message: ['updates', 'New marketplace message'],
  requirement_offer: ['requirements', 'New offer on your requirement'],
};

const userCategories: Record<string, [string, string]> = {
  'marketplace.project_published': ['projects', 'New project match'],
  'marketplace.advertisement_published': ['advertisements', 'New advertisement match'],
  'marketplace.requirement_published': ['requirements', 'New buyer requirement match'],
  'marketplace.agent_inquiry': ['updates', 'New property inquiry'],
  'marketplace.listing_updated': ['properties', 'Your listing was updated'],
};

export function pushPayload(feed: PushFeed, id: string, type: string, jobSummary?: string, pushCategory?: 'advertisements') {
  const care = feed === 'user' && type.startsWith('maintenance.');
  const entry = care
    ? ['care', type === 'maintenance.job_offer' ? 'New Property Care Job Offer' : 'Property Care update']
    : feed === 'buyer'
      ? pushCategory === 'advertisements' ? ['advertisements', 'New advertisement match'] : buyerCategories[type as BuyerNotificationType]
      : userCategories[type];
  if (!Array.isArray(entry)) return;
  const [category, title] = entry;
  return {
    title,
    body: type === 'maintenance.job_offer' && jobSummary
      ? jobSummary
      : 'Open Ghar Safar to view this update.',
    sound: 'default',
    channelId: `ghar-safar-${category}`,
    ttl: 3600,
    data: { feed, notificationId: id, area: care ? 'care' : 'marketplace' },
  };
}
