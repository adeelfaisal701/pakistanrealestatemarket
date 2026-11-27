import { apiClient, unwrap, type ApiEnvelope } from '@/lib/api-client';
import type { CareFile, CreateRequest, CustomerMaintenanceRequest, MaintenanceListItem, Paginated, TechnicianJob, TechnicianProfile, NotificationFeed } from './types';
import type { CareSession } from './session';
export const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
export function idPath(id: string) { if (!validId(id)) throw new Error('Invalid request link.'); return id; }
export function getCare<T>(path: string, signal: AbortSignal, params?: Record<string, string | number>) { return unwrap(apiClient.get<ApiEnvelope<T>>(path, { signal, params })); }
export function postCare<T>(path: string, data: unknown, signal: AbortSignal) { return unwrap(apiClient.post<ApiEnvelope<T>>(path, data, { signal })); }
export function requestPath(s: CareSession, id: string) { return s.role === 'buyer' ? `/maintenance/requests/${idPath(id)}` : `/maintenance/technician/jobs/${idPath(id)}`; }
export const careApi = {
  categories: (signal: AbortSignal) => getCare<{key:string;label:string;description:string}[]>('/maintenance/categories', signal),
  create: (body: CreateRequest, signal: AbortSignal) => postCare<CustomerMaintenanceRequest>('/maintenance/requests', body, signal),
  requests: (scope: string, page: number, signal: AbortSignal) => getCare<Paginated<MaintenanceListItem>>('/maintenance/requests', signal, { scope, page, limit: 20 }),
  detail: (s: CareSession, id: string, signal: AbortSignal) => getCare<CustomerMaintenanceRequest | TechnicianJob>(requestPath(s, id), signal),
  jobs: (bucket: string, page: number, signal: AbortSignal) => getCare<Paginated<TechnicianJob> & { counts: Record<string, number> }>('/maintenance/technician/jobs', signal, { bucket, page, limit: 20 }),
  profile: (signal: AbortSignal) => getCare<TechnicianProfile>('/maintenance/technician/profile', signal),
  notifications: (signal: AbortSignal) => getCare<NotificationFeed>('/notifications', signal, { limit: 100 }),
  read: (id: string, signal: AbortSignal) => unwrap(apiClient.patch<ApiEnvelope<{id:string;readAt:string}>>(`/notifications/${idPath(id)}/read`, undefined, { signal })),
  readAll: (signal: AbortSignal) => postCare<{updated:number}>('/notifications/read-all', undefined, signal),
};
export function uploadCare(s: CareSession, id: string, files: CareFile[], kind: 'problem' | 'before' | 'after', signal: AbortSignal) {
  if (!files.length || files.length > 6) throw new Error('Select one to six photos per upload.');
  const form = new FormData();
  for (const file of files) { if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size <= 0 || file.size > 10 * 1024 * 1024) throw new Error('Photos must be JPEG, PNG or WebP, at most 10 MB.'); form.append('images', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob); }
  const path = requestPath(s, id) + (s.role === 'buyer' ? '/images' : '/photos');
  return unwrap(apiClient.post<ApiEnvelope<CustomerMaintenanceRequest | TechnicianJob>>(path, form, { signal, params: s.role === 'technician' ? { kind } : undefined, timeout: 120000, headers: { 'Content-Type': 'multipart/form-data' } }));
}
