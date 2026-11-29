import { apiClient, unwrap, type ApiEnvelope } from '@/lib/api-client';
import type { AgentProfile, Listing, ListingInput, Advertisement, Analytics, Activity, Lead, LeadInput, Conversation, Message, MessagePage, Agency, Requirement, Offer, LocationShare, LocalImage } from './types';
import type { NotificationFeed } from '@/features/property-care/types';
export const objectId = (id: unknown): id is string => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
function pathId(id: string) { if (!objectId(id)) throw new Error('Invalid record link.'); return id; }
export function get<T>(path: string, signal: AbortSignal, params?: Record<string, unknown>) { return unwrap(apiClient.get<ApiEnvelope<T>>(path, { signal, params })); }
export function write<T>(method: 'post' | 'put' | 'patch' | 'delete', path: string, body: unknown, signal: AbortSignal) {
  return unwrap(apiClient.request<ApiEnvelope<T>>({ method, url: path, data: body, signal }));
}
export function multipart<T>(method: 'post' | 'patch', path: string, fields: Record<string, string>, files: Record<string, LocalImage[]>, signal: AbortSignal) {
  const data = new FormData();
  Object.entries(fields).forEach(([key, value]) => data.append(key, value));
  Object.entries(files).forEach(([key, values]) => values.forEach(file => data.append(key, { uri: file.uri, name: file.name, type: file.type } as unknown as Blob)));
  return unwrap(apiClient.request<ApiEnvelope<T>>({ method, url: path, data, signal, timeout: 120000, headers: { 'Content-Type': 'multipart/form-data' } }));
}
interface AgencyListingMeta { total: number; page: number; limit: number; totalPages: number }
export interface AgencyListingPage { data: Listing[]; total: number; totalPages: number }
export function parseAgencyListingPage(value: unknown): AgencyListingPage {
  if (!value || typeof value !== 'object') throw new Error('Agency listings response is invalid.');
  const envelope = value as ApiEnvelope<Listing[]>;
  const meta = envelope.meta as Partial<AgencyListingMeta> | undefined;
  if (!Array.isArray(envelope.data) || !meta || !Number.isInteger(meta.total) || meta.total! < 0
    || !Number.isInteger(meta.page) || meta.page! < 1 || !Number.isInteger(meta.limit) || meta.limit! < 1
    || !Number.isInteger(meta.totalPages) || meta.totalPages! < 0) {
    throw new Error('Agency listings response is invalid.');
  }
  return { data: envelope.data, total: meta.total!, totalPages: meta.totalPages! };
}
export const agentApi = {
  notifications: (s: AbortSignal) => get<NotificationFeed>('/notifications', s, { limit: 100 }),
  readNotification: (id: string, s: AbortSignal) => write('patch', `/notifications/${pathId(id)}/read`, undefined, s),
  profile: (s: AbortSignal) => get<AgentProfile>('/users/profile', s),
  updateProfile: (address: string, avatar: LocalImage | undefined, s: AbortSignal) => multipart<AgentProfile>('patch', '/users/agent/profile', { agencyAddress: address }, { avatar: avatar ? [avatar] : [] }, s),
  listings: (s: AbortSignal) => get<Listing[]>('/properties/agent/my-listings', s),
  listing: (id: string, s: AbortSignal) => get<Listing>(`/properties/manage/${pathId(id)}`, s),
  saveListing: (id: string | undefined, input: ListingInput, s: AbortSignal) => write<Listing>(id ? 'put' : 'post', id ? `/properties/${pathId(id)}` : '/properties', input, s),
  inventory: (id: string, status: string, s: AbortSignal) => write('patch', `/properties/${pathId(id)}/inventory-status`, { status }, s),
  archive: (id: string, restore: boolean, s: AbortSignal) => write(restore ? 'patch' : 'delete', `/properties/${pathId(id)}${restore ? '/archive' : ''}`, { confirmation: restore ? 'RESTORE PROPERTY' : 'ARCHIVE PROPERTY' }, s),
  advertise: (id: string, s: AbortSignal) => write('post', `/properties/${pathId(id)}/advertisement`, undefined, s),
  ads: (s: AbortSignal) => get<Advertisement[]>('/properties/agent/my-ads', s),
  adStatus: (id: string, status: string, s: AbortSignal) => write('put', `/properties/advertisements/${pathId(id)}/status`, { status }, s),
  upload: (id: string, file: LocalImage, s: AbortSignal) => multipart<{ images: string[]; uploaded: string[] }>('post', `/properties/${pathId(id)}/images`, {}, { images: [file] }, s),
  aiDraft: (facts: Record<string, unknown>, images: LocalImage[], s: AbortSignal) => multipart<{ status: string; suggestions: { title?: string; description?: string; tags?: string[] } | null }>('post', '/listing-ai/drafts', { facts: JSON.stringify(facts), client: 'mobile' }, { images }, s),
  order: (id: string, images: string[], s: AbortSignal) => write('put', `/properties/${pathId(id)}/images/order`, { images }, s),
  removeImage: (id: string, url: string, s: AbortSignal) => {
    if (!/^https?:\/\//i.test(url)) throw new Error('This server image URL cannot be removed with the current API. The image has been preserved.');
    return write('delete', `/properties/${pathId(id)}/images`, { url }, s);
  },
  analytics: (days: number, s: AbortSignal) => get<Analytics>('/properties/agent/analytics', s, { days }),
  activity: (s: AbortSignal) => get<Activity[]>('/properties/agent/activity', s),
  crmActivity: (s: AbortSignal) => get<Activity[]>('/crm/activity', s),
  stats: (s: AbortSignal) => get<Record<'totalLeads' | 'newLeads' | 'siteVisits' | 'negotiations' | 'closedWon' | 'lost', number>>('/crm/stats', s),
  leads: (s: AbortSignal) => get<Lead[]>('/crm/leads', s),
  createLead: (input: LeadInput, s: AbortSignal) => write<Lead>('post', '/crm/leads', input, s),
  leadStatus: (id: string, status: string, notes: string | undefined, s: AbortSignal) => write<Lead>('patch', `/crm/leads/${pathId(id)}/status`, { status, ...(notes ? { notes } : {}) }, s),
  unread: (s: AbortSignal) => get<{ count: number }>('/messages/agent/unread-count', s),
  conversations: (q: string, s: AbortSignal) => get<Conversation[]>('/messages/agent/conversations', s, { q: q.trim().slice(0, 100) }),
  conversation: (id: string, s: AbortSignal) => get<Conversation>(`/messages/agent/conversations/${pathId(id)}`, s),
  messages: (id: string, before: string | undefined, s: AbortSignal) => get<MessagePage>(`/messages/agent/conversations/${pathId(id)}/messages`, s, { limit: 30, ...(before ? { before } : {}) }),
  send: (id: string, input: { content: string; idempotencyKey: string }, s: AbortSignal) => write<Message>('post', `/messages/agent/conversations/${pathId(id)}/messages`, input, s),
  agency: (s: AbortSignal) => get<Agency>('/agencies/manage/profile', s),
  updateAgency: (fields: Record<string, string>, files: Record<string, LocalImage[]>, s: AbortSignal) => multipart<Agency>('patch', '/agencies/manage/profile', fields, files, s),
  removeAgent: (id: string, s: AbortSignal) => write('delete', `/agencies/manage/agents/${pathId(id)}`, undefined, s),
  agencyListings: async (agencyName: string, page: number, s: AbortSignal) => {
    const response = await apiClient.get<ApiEnvelope<Listing[]>>('/properties', { signal: s, params: { agencyName, page, limit: 6, sortBy: 'newest' } });
    return parseAgencyListingPage(response.data);
  },
  requirements: (s: AbortSignal) => get<Requirement[]>('/requirements/agent', s),
  eligible: (s: AbortSignal) => get<(Listing & { id: string })[]>('/requirements/agent/properties', s),
  offers: (s: AbortSignal) => get<Offer[]>('/requirements/agent/offers', s),
  offer: (id: string, propertyId: string, message: string, s: AbortSignal) => write('post', `/requirements/agent/${pathId(id)}/offers`, { propertyId: pathId(propertyId), message }, s),
  location: (id: string, s: AbortSignal) => get<{ location: { latitude: number; longitude: number; address: string } | null }>(`/properties/${pathId(id)}/private-location`, s),
  saveLocation: (id: string, location: { latitude: number; longitude: number; address: string }, s: AbortSignal) => write('put', `/properties/${pathId(id)}/private-location`, location, s),
  shares: (id: string, s: AbortSignal) => get<LocationShare[]>(`/properties/${pathId(id)}/location-shares`, s),
  createShare: (id: string, recipientEmail: string, s: AbortSignal) => write<{ id: string; shareUrl: string; expiresAt: string }>('post', `/properties/${pathId(id)}/location-shares`, { recipientEmail }, s),
  revoke: (id: string, shareId: string, s: AbortSignal) => write('delete', `/properties/${pathId(id)}/location-shares/${pathId(shareId)}`, undefined, s),
};
