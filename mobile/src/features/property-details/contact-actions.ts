export const PUBLIC_MARKETPLACE_ORIGIN = 'https://gharsafar.vercel.app';

const OBJECT_ID = /^[a-f\d]{24}$/i;
const STOP_WORDS = new Set(['a', 'an', 'the', 'in', 'at', 'of', 'and']);

export interface PropertyShareInput {
  id: string;
  title: string;
  propertyType?: string;
  purpose?: string;
  formattedPrice?: string;
  location: { area?: string; city?: string };
}

export interface PropertyShareContent {
  title: string;
  message: string;
  url: string;
}

export interface PropertyViewVisit {
  propertyId: string;
  viewId: string;
  attempted: boolean;
}

function cleanPublicText(value: string | undefined): string {
  return value?.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() ?? '';
}

export function normalizeInternationalPhone(phone: string | null | undefined): string | undefined {
  if (typeof phone !== 'string') return undefined;
  let digits = phone.replace(/\D/g, '');
  const internationalPrefix = phone.trim().startsWith('+');

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = `92${digits.slice(1)}`;
  } else if (!internationalPrefix && !digits.startsWith('92') && digits.length === 10) {
    digits = `92${digits}`;
  }

  return /^[1-9]\d{6,14}$/.test(digits) ? digits : undefined;
}

export function telephoneUrl(phone: string | null | undefined): string | undefined {
  const normalized = normalizeInternationalPhone(phone);
  return normalized ? `tel:+${normalized}` : undefined;
}

export function whatsappUrl(phone: string | null | undefined, message: string): string | undefined {
  const normalized = normalizeInternationalPhone(phone);
  if (!normalized) return undefined;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(cleanPublicText(message))}`;
}

export function propertyContactIsAvailable(availabilityStatus: string | null | undefined): boolean {
  return availabilityStatus?.trim().toLowerCase() === 'available';
}

function slugify(input: string, maxLength = 80): string {
  const words = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((word) => word && !STOP_WORDS.has(word));
  let slug = '';
  for (const word of words) {
    const next = slug ? `${slug}-${word}` : word;
    if (next.length > maxLength) break;
    slug = next;
  }
  return slug;
}

export function publicPropertyUrl(property: PropertyShareInput): string | undefined {
  const id = property.id.trim().toLowerCase();
  if (!OBJECT_ID.test(id)) return undefined;
  const slug = slugify(cleanPublicText(property.title)) || slugify([
    property.propertyType,
    'for',
    property.purpose,
    property.location.area,
    property.location.city,
  ].map(cleanPublicText).filter(Boolean).join(' ')) || 'property';
  return `${PUBLIC_MARKETPLACE_ORIGIN}/property/${slug}-${id}`;
}

export function propertyWhatsAppMessage(property: PropertyShareInput): string {
  const title = cleanPublicText(property.title) || 'this property';
  const price = cleanPublicText(property.formattedPrice);
  const locality = [property.location.area, property.location.city].map(cleanPublicText).filter(Boolean).join(', ');
  return [
    `Salam, I am interested in "${title}"`,
    price ? `listed for ${price}` : '',
    locality ? `in ${locality}` : '',
  ].filter(Boolean).join(' ') + '.';
}

export function buildPropertyShareContent(property: PropertyShareInput): PropertyShareContent | undefined {
  const url = publicPropertyUrl(property);
  if (!url) return undefined;
  const title = cleanPublicText(property.title) || 'Ghar Safar property';
  const price = cleanPublicText(property.formattedPrice);
  const locality = [property.location.area, property.location.city].map(cleanPublicText).filter(Boolean).join(', ');
  const details = [title, price, locality].filter(Boolean);
  return {
    title,
    url,
    message: [...details, url].join('\n'),
  };
}

export function createPropertyViewVisit(propertyId: string, viewId: string): PropertyViewVisit {
  return { propertyId, viewId, attempted: false };
}

export function claimPropertyView(visit: PropertyViewVisit, propertyId: string): string | undefined {
  if (visit.propertyId !== propertyId || visit.attempted) return undefined;
  visit.attempted = true;
  return visit.viewId;
}

/** Start tracking first; slow or rejected analytics never delays the external action. */
export async function trackBeforeExternalAction(
  track: () => Promise<unknown>,
  open: () => Promise<unknown>,
): Promise<void> {
  let tracking: Promise<unknown> | undefined;
  try {
    tracking = track();
  } catch {
    // A synchronous analytics failure is optional too.
  }
  void tracking?.catch(() => undefined);
  await open();
}
