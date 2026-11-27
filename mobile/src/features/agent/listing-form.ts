import type { ListingInput, LocalImage, Listing } from './types';
import { propertyTypes } from './options';
import { agentApi , write, multipart } from './api';
export function validateListing(value: ListingInput) {
  if (!value.title.trim() || value.title.length > 200 || !value.description.trim() || value.description.length > 5000) throw new Error('Enter a title (up to 200 characters) and description (up to 5000).');
  if (!['Sale', 'Rent'].includes(value.purpose) || !propertyTypes.includes(value.propertyType) || !['Marla', 'Kanal', 'SqFt', 'SqYd'].includes(value.areaUnit)) throw new Error('Select a supported purpose, property type and area unit.');
  if (!Number.isFinite(value.price) || value.price <= 0 || value.price > 1e12 || !Number.isFinite(value.areaSize) || value.areaSize <= 0 || value.areaSize > 1e7) throw new Error('Enter valid positive price and area values.');
  if (![value.location.city, value.location.area].every(v => v.trim() && v.length <= 100)) throw new Error('Enter city and locality, each up to 100 characters.');
  const f = value.features;
  for (const count of [f?.bedrooms, f?.bathrooms, f?.parkingSpaces, ...Object.values(f?.rooms ?? {}), ...Object.values(f?.outdoor ?? {})]) if (count !== undefined && (!Number.isInteger(count) || count < 0 || count > 50)) throw new Error('Room and parking counts must be integers from 0 to 50.');
}
export interface SaveProgress { id?: string; uncertain?: boolean; photos: (string | LocalImage)[]; removed: string[]; onUploadProgress?: (completed: number, total: number) => void }
/** Mutates progress only after each server-confirmed operation; retry resumes that progress. */
export async function saveListing(input: ListingInput, progress: SaveProgress, signal: AbortSignal) {
  validateListing(input);
  if (progress.uncertain) throw new Error('Creation was not confirmed. Check My Listings before trying another creation.');
  const { submissionMode, ...edit } = input;
  if (!progress.id) {
    progress.uncertain = true;
    let created: Listing;
    try { created = await agentApiCreate(input, signal); }
    catch (error) { const status = (error as { response?: { status?: number } }).response?.status; if (status === 400 || status === 422) progress.uncertain = false; throw error; }
    if (!created._id) throw new Error('Creation was not confirmed. Check My Listings before creating another property.');
    progress.id = created._id; progress.uncertain = false;
  } else await agentApiUpdate(progress.id, edit, signal);
  while (progress.removed.length) { await agentApi.removeImage(progress.id, progress.removed[0], signal); progress.removed.shift(); }
  const totalPhotos = progress.photos.length;
  let completedPhotos = progress.photos.filter(photo => typeof photo === 'string').length;
  progress.onUploadProgress?.(completedPhotos, totalPhotos);
  for (let index = 0; index < progress.photos.length; index++) {
    const photo = progress.photos[index];
    if (typeof photo === 'string') continue;
    const result = await upload(progress.id, photo, signal);
    if (!result.uploaded?.[0]) throw new Error('Image upload was not confirmed. Retry to resume.');
    progress.photos[index] = result.uploaded[0];
    completedPhotos++;
    progress.onUploadProgress?.(completedPhotos, totalPhotos);
  }
  const ordered = [...new Set(progress.photos as string[])];
  await agentApi.order(progress.id, ordered, signal);
  progress.onUploadProgress?.(totalPhotos, totalPhotos);
  return progress.id;
}
const agentApiCreate = (body: ListingInput, signal: AbortSignal) => write<Listing>('post', '/properties', body, signal);
const agentApiUpdate = (id: string, body: ListingInput, signal: AbortSignal) => write<Listing>('put', `/properties/${id}`, body, signal);
const upload = (id: string, file: LocalImage, signal: AbortSignal) => multipart<{ uploaded: string[] }>('post', `/properties/${id}/images`, {}, { images: [file] }, signal);
// Same endpoint as the typed transport; kept explicit for the resumable transaction.
