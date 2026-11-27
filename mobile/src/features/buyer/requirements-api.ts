import { apiClient, unwrap, type ApiEnvelope } from '@/lib/api-client';
import { isMessagingId } from './messaging';
import { OFFER_STATUSES, REQUIREMENT_STATUSES, REQUIREMENT_UNITS, type BuyerRequirement, type ReceivedOffer, type RequirementAction, type RequirementInput, type RequirementPatch } from './requirements';
import { PROPERTY_TYPES } from './profile-form';

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === 'string' ? value : undefined;
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined;
const base = '/requirements/buyer';
function path(id: string) {
  if (!isMessagingId(id)) throw new Error('Invalid requirement link.');
  return `${base}/${encodeURIComponent(id.toLowerCase())}`;
}

function normalizeOffer(value: unknown, requirementId: string): ReceivedOffer {
  const item = record(value), property = record(item.property), location = record(property.location), features = record(property.features), agent = record(item.agent);
  if (!isMessagingId(item.id) || item.requirementId !== requirementId || !(OFFER_STATUSES as readonly unknown[]).includes(item.status)
    || typeof item.message !== 'string') throw new Error('Invalid offer response.');
  return {
    id: item.id.toLowerCase(), requirementId, status: item.status as ReceivedOffer['status'], message: item.message,
    createdAt: date(item.createdAt), respondedAt: date(item.respondedAt), conversationId: isMessagingId(item.conversationId) ? item.conversationId.toLowerCase() : undefined,
    agent: item.agent && typeof item.agent === 'object' ? { name: text(agent.name), agencyName: text(agent.agencyName),
      isVerified: typeof agent.isVerified === 'boolean' ? agent.isVerified : undefined, verificationStatus: text(agent.verificationStatus) } : undefined,
    property: isMessagingId(property.id) ? { id: property.id.toLowerCase(), title: text(property.title), description: text(property.description),
      price: number(property.price), purpose: text(property.purpose), propertyType: text(property.propertyType), areaSize: number(property.areaSize),
      areaUnit: (REQUIREMENT_UNITS as readonly unknown[]).includes(property.areaUnit) ? property.areaUnit as BuyerRequirement['areaUnit'] : undefined,
      location: { city: text(location.city), area: text(location.area) },
      images: Array.isArray(property.images) ? property.images.filter((image): image is string => typeof image === 'string') : [],
      bedrooms: number(features.bedrooms), bathrooms: number(features.bathrooms), inventoryStatus: text(property.inventoryStatus) } : undefined,
  };
}

function normalizeRequirement(value: unknown, withOffers: boolean): BuyerRequirement {
  const item = record(value), location = record(item.location);
  if (!isMessagingId(item.id) || typeof item.title !== 'string' || typeof item.description !== 'string'
    || (item.purpose !== 'buy' && item.purpose !== 'rent') || !(PROPERTY_TYPES as readonly unknown[]).includes(item.propertyType)
    || !(REQUIREMENT_STATUSES as readonly unknown[]).includes(item.status) || typeof location.city !== 'string' || typeof location.area !== 'string'
    || (withOffers && !Array.isArray(item.offers))) throw new Error('Invalid requirement response.');
  const id = item.id.toLowerCase();
  const offers = Array.isArray(item.offers) ? [...new Map(item.offers.map((value) => { const offer = normalizeOffer(value, id); return [offer.id, offer] as const; })).values()] : undefined;
  return { id, title: item.title, description: item.description, purpose: item.purpose, propertyType: item.propertyType as BuyerRequirement['propertyType'],
    location: { city: location.city, area: location.area }, status: item.status as BuyerRequirement['status'], offers,
    minBudget: number(item.minBudget), maxBudget: number(item.maxBudget), minArea: number(item.minArea), maxArea: number(item.maxArea),
    bedrooms: number(item.bedrooms), bathrooms: number(item.bathrooms),
    areaUnit: (REQUIREMENT_UNITS as readonly unknown[]).includes(item.areaUnit) ? item.areaUnit as BuyerRequirement['areaUnit'] : undefined,
    offerCount: typeof item.offerCount === 'number' && Number.isSafeInteger(item.offerCount) && item.offerCount >= 0 ? item.offerCount : undefined,
    createdAt: date(item.createdAt), updatedAt: date(item.updatedAt), moderationReason: text(item.moderationReason) };
}

export async function getRequirements(signal: AbortSignal): Promise<BuyerRequirement[]> {
  const data = await unwrap(apiClient.get<ApiEnvelope<unknown>>(base, { signal }));
  if (!Array.isArray(data)) throw new Error('Invalid requirements response.');
  return [...new Map(data.map((value) => { const item = normalizeRequirement(value, true); return [item.id, item] as const; })).values()];
}
export async function getRequirement(id: string, signal: AbortSignal) {
  const item = normalizeRequirement(await unwrap(apiClient.get<ApiEnvelope<unknown>>(path(id), { signal })), true);
  if (item.id !== id.toLowerCase()) throw new Error('Invalid requirement response.');
  return item;
}

/** Rebuild the payload explicitly so no draft, role, ID, status, or unsupported field is sent. */
function payload(input: RequirementInput | RequirementPatch) {
  return { title: input.title, description: input.description, purpose: input.purpose, propertyType: input.propertyType,
    location: { city: input.location.city, area: input.location.area }, minBudget: input.minBudget, maxBudget: input.maxBudget,
    minArea: input.minArea, maxArea: input.maxArea, areaUnit: input.areaUnit, bedrooms: input.bedrooms, bathrooms: input.bathrooms };
}
export async function createRequirement(input: RequirementInput, signal: AbortSignal) {
  return normalizeRequirement(await unwrap(apiClient.post<ApiEnvelope<unknown>>(base, payload(input), { signal })), false);
}
export async function updateRequirement(id: string, input: RequirementPatch, signal: AbortSignal) {
  const item = normalizeRequirement(await unwrap(apiClient.patch<ApiEnvelope<unknown>>(path(id), payload(input), { signal })), false);
  if (item.id !== id.toLowerCase()) throw new Error('Invalid requirement response.');
  return item;
}
export async function actRequirement(id: string, action: RequirementAction, signal: AbortSignal) {
  if (action === 'delete') {
    const data = record(await unwrap(apiClient.delete<ApiEnvelope<unknown>>(path(id), { signal })));
    if (data.id !== id || data.deleted !== true) throw new Error('The requirement was not deleted.');
    return { id, deleted: true };
  }
  if (!['publish', 'pause', 'close'].includes(action)) throw new Error('Invalid requirement action.');
  const item = normalizeRequirement(await unwrap(apiClient.post<ApiEnvelope<unknown>>(`${path(id)}/${action}`, undefined, { signal })), false);
  if (item.id !== id.toLowerCase()) throw new Error('Invalid requirement response.');
  return item;
}
export async function respondToRequirementOffer(id: string, offerId: string, action: 'accept' | 'reject', signal: AbortSignal) {
  if (!isMessagingId(offerId) || !['accept', 'reject'].includes(action)) throw new Error('Invalid offer action.');
  const offer = normalizeOffer(await unwrap(apiClient.post<ApiEnvelope<unknown>>(`${path(id)}/offers/${encodeURIComponent(offerId.toLowerCase())}/${action}`, undefined, { signal })), id.toLowerCase());
  if (offer.id !== offerId.toLowerCase() || offer.status !== (action === 'accept' ? 'accepted' : 'rejected')) throw new Error('Invalid offer response.');
  return offer;
}

/** Website fallback for accepted legacy offers with a property but no linked conversation. */
export async function startOfferConversation(propertyId: string, title: string, signal: AbortSignal): Promise<string> {
  if (!isMessagingId(propertyId)) throw new Error('Invalid property reference.');
  const result = record(await unwrap(apiClient.post<ApiEnvelope<unknown>>('/buyer/inquiries', {
    propertyId, message: `I am contacting you about the property offered for my requirement "${title}".`,
  }, { signal })));
  const conversation = record(result.conversation);
  if (!isMessagingId(conversation.id)) throw new Error('Invalid conversation response.');
  return conversation.id.toLowerCase();
}
