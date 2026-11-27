import { apiClient } from '@/lib/api-client';
export function encodeBytes(bytes: Uint8Array) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; let result = '';
  for (let i = 0; i < bytes.length; i += 3) { const a = bytes[i], b = bytes[i+1] ?? 0, c = bytes[i+2] ?? 0; result += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)] + (i+1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '=') + (i+2 < bytes.length ? alphabet[c & 63] : '='); }
  return result;
}
export async function privatePhoto(requestId: string, imageId: string, signal: AbortSignal) {
  if (![requestId, imageId].every(v => /^[a-f\d]{24}$/i.test(v))) throw new Error('Invalid maintenance photo.');
  // Relative API path deliberately uses the existing authenticated Axios base, including /api/v1.
  const response = await apiClient.get<ArrayBuffer>(`/maintenance/requests/${requestId}/images/${imageId}`, { signal, responseType: 'arraybuffer', timeout: 30000, headers: { Accept: 'image/jpeg,image/png,image/webp', 'Cache-Control': 'no-store' } });
  const type = String(response.headers['content-type'] ?? '').split(';')[0].toLowerCase();
  if (!['image/jpeg','image/png','image/webp'].includes(type)) throw new Error('Invalid maintenance image response.');
  const bytes = new Uint8Array(response.data);
  if (!bytes.length || bytes.length > 12 * 1024 * 1024) throw new Error('Maintenance photo is empty or too large.');
  if (signal.aborted) throw new Error('Photo request cancelled.');
  return `data:${type};base64,${encodeBytes(bytes)}`;
}
