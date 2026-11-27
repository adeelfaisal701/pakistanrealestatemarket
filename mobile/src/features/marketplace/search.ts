import type { PropertyPurpose, PropertyType } from '@/types';
import type { PropertyQueryParams } from './api';

/**
 * Property search model copied from the website's /properties page
 * (frontend/src/app/(public)/properties/properties-client.tsx) and SEO heading
 * helpers (frontend/src/lib/seo/listing-search.ts).
 */
export const PAGE_SIZE = 20;

export interface SearchFields {
  purpose: string;
  city: string;
  keyword: string;
  propertyType: string;
  minPrice: string;
  maxPrice: string;
  minArea: string;
  maxArea: string;
  areaUnit: string;
  bedrooms: string;
  feature: string;
  sortBy: string;
}

export const EMPTY_FIELDS: SearchFields = {
  purpose: '',
  city: '',
  keyword: '',
  propertyType: '',
  minPrice: '',
  maxPrice: '',
  minArea: '',
  maxArea: '',
  areaUnit: '',
  bedrooms: '',
  feature: '',
  sortBy: 'newest',
};

/** URL parameters -> fields (website getFieldsFromUrl: `keyword` falls back to `area`). */
export function fieldsFromParams(params: Record<string, string | string[] | undefined>): SearchFields {
  const get = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? '';
  };
  return {
    purpose: get('purpose'),
    city: get('city'),
    keyword: get('keyword') || get('area'),
    propertyType: get('propertyType'),
    minPrice: get('minPrice'),
    maxPrice: get('maxPrice'),
    minArea: get('minArea'),
    maxArea: get('maxArea'),
    areaUnit: get('areaUnit'),
    bedrooms: get('bedrooms'),
    feature: get('feature'),
    sortBy: get('sortBy') || 'newest',
  };
}

/** Fields -> GET /properties parameters, exactly as the website's loadProperties builds them. */
export function toQueryParams(fields: SearchFields, page: number): PropertyQueryParams {
  return {
    page,
    limit: PAGE_SIZE,
    city: fields.city || undefined,
    area: fields.keyword || undefined,
    purpose: fields.purpose || undefined,
    propertyType: fields.propertyType || undefined,
    minPrice: fields.minPrice ? Number(fields.minPrice) : undefined,
    maxPrice: fields.maxPrice ? Number(fields.maxPrice) : undefined,
    minArea: fields.minArea ? Number(fields.minArea) : undefined,
    maxArea: fields.maxArea ? Number(fields.maxArea) : undefined,
    areaUnit: fields.areaUnit || undefined,
    bedrooms: fields.bedrooms ? Number(fields.bedrooms) : undefined,
    feature: fields.feature || undefined,
    sortBy: fields.sortBy || 'newest',
  };
}

const TYPE_PLURALS: Record<PropertyType, string> = {
  House: 'Houses',
  Flat: 'Apartments',
  'Upper Portion': 'Upper Portions',
  'Lower Portion': 'Lower Portions',
  Plot: 'Plots',
  Commercial: 'Commercial Properties',
};
const LISTING_PROPERTY_TYPES = Object.keys(TYPE_PLURALS) as PropertyType[];
const LISTING_PURPOSES: PropertyPurpose[] = ['Sale', 'Rent'];

function titleCaseCity(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/** "Houses for Sale in Lahore" / "Properties for Sale & Rent in Pakistan". */
export function describeListingSearch(fields: Pick<SearchFields, 'city' | 'purpose' | 'propertyType'>): string {
  const city = fields.city.trim();
  const validCity = /^[\p{L} .'-]{2,40}$/u.test(city) ? titleCaseCity(city) : '';
  const purpose = (LISTING_PURPOSES as string[]).includes(fields.purpose) ? fields.purpose : '';
  const type = (LISTING_PROPERTY_TYPES as string[]).includes(fields.propertyType) ? (fields.propertyType as PropertyType) : null;
  const subject = type ? TYPE_PLURALS[type] : 'Properties';
  const purposeText = purpose === 'Sale' ? 'for Sale' : purpose === 'Rent' ? 'for Rent' : 'for Sale & Rent';
  return `${subject} ${purposeText} ${validCity ? `in ${validCity}` : 'in Pakistan'}`;
}

/** "Search summary" line on the website. */
export function searchSummary(fields: SearchFields): string {
  return [
    fields.city || fields.keyword ? [fields.city, fields.keyword].filter(Boolean).join(' · ') : 'All locations',
    fields.purpose === 'Sale' ? 'For sale' : fields.purpose === 'Rent' ? 'For rent' : 'Sale or rent',
    fields.propertyType || 'Any property type',
  ].join(' · ');
}

export interface Option {
  value: string;
  label: string;
}

export const PURPOSE_OPTIONS: Option[] = [
  { value: '', label: 'Sale or rent' },
  { value: 'Sale', label: 'For sale' },
  { value: 'Rent', label: 'For rent' },
];

/** /properties page property type options (values shown as-is on the website). */
export const LISTING_TYPE_OPTIONS: Option[] = [
  { value: '', label: 'Any type' },
  ...['House', 'Flat', 'Upper Portion', 'Lower Portion', 'Plot', 'Commercial'].map((type) => ({ value: type, label: type })),
];

/** Home hero search property type options ("Flat" is labelled "Apartment"). */
export const HOME_TYPE_OPTIONS: Option[] = [
  { value: '', label: 'Any type' },
  { value: 'House', label: 'House' },
  { value: 'Flat', label: 'Apartment' },
  { value: 'Upper Portion', label: 'Upper Portion' },
  { value: 'Lower Portion', label: 'Lower Portion' },
  { value: 'Plot', label: 'Plot' },
  { value: 'Commercial', label: 'Commercial' },
];

export const FEATURE_OPTIONS: Option[] = [
  { value: '', label: 'Any feature' },
  { value: 'rooms:tvLounges', label: 'TV lounge' },
  { value: 'rooms:kitchens', label: 'Main kitchen' },
  { value: 'outdoor:lawnGardens', label: 'Lawn / garden' },
  { value: 'outdoor:openParking', label: 'Open parking' },
  { value: 'interior:centralAc', label: 'Central AC' },
  { value: 'interior:solarSystem', label: 'Solar system' },
  { value: 'community:gatedCommunity', label: 'Gated community' },
  { value: 'community:swimmingPool', label: 'Swimming pool' },
  { value: 'nearby:school', label: 'Nearby school' },
  { value: 'nearby:hospital', label: 'Nearby hospital' },
];

/** /properties shows unit values; the home form labels SqFt/SqYd as "Sq Ft"/"Sq Yd". */
export const LISTING_UNIT_OPTIONS: Option[] = [{ value: '', label: 'Any unit' }, ...['Marla', 'Kanal', 'SqFt', 'SqYd'].map((u) => ({ value: u, label: u }))];
export const HOME_UNIT_OPTIONS: Option[] = [
  { value: '', label: 'Any unit' },
  { value: 'Marla', label: 'Marla' },
  { value: 'Kanal', label: 'Kanal' },
  { value: 'SqFt', label: 'Sq Ft' },
  { value: 'SqYd', label: 'Sq Yd' },
];

export const BEDROOM_OPTIONS: Option[] = [{ value: '', label: 'Any' }, ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))];

export const SORT_OPTIONS: Option[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'featured', label: 'Featured first' },
];

/** Home hero category tiles: website labels and the backend propertyType each one opens. */
export const CATEGORY_TILES = [
  { label: 'Plots', type: 'Plot', icon: require('../../../assets/marketplace/icons/plots.png') },
  { label: 'Houses', type: 'House', icon: require('../../../assets/marketplace/icons/houses.png') },
  { label: 'Shops', type: 'Commercial', icon: require('../../../assets/marketplace/icons/shops.png') },
  { label: 'Commercial', type: 'Commercial', icon: require('../../../assets/marketplace/icons/commercial.png') },
  { label: 'Apartments', type: 'Flat', icon: require('../../../assets/marketplace/icons/apartments.png') },
  { label: 'Plaza', type: 'Commercial', icon: require('../../../assets/marketplace/icons/plaza.png') },
] as const;

/** Popular Locations: only Lahore is open; the others are "Soon" and not selectable (as on the website). */
export const LOCATIONS = [
  { name: 'Lahore', city: 'Lahore', image: require('../../../assets/marketplace/lahore.jpg'), comingSoon: false },
  { name: 'Karachi', city: 'Karachi', image: require('../../../assets/marketplace/karachi.jpg'), comingSoon: true },
  { name: 'Islamabad', city: 'Islamabad', image: require('../../../assets/marketplace/islamabad.jpg'), comingSoon: true },
  { name: 'Rawalpindi', city: 'Rawalpindi', image: require('../../../assets/marketplace/rawalpindi.jpg'), comingSoon: true },
] as const;

/**
 * Website number inputs use type="number" min="0", so the browser refuses
 * other values before submitting. The app checks the same rule.
 */
export function invalidNumber(value: string): boolean {
  if (!value.trim()) return false;
  const n = Number(value);
  return !Number.isFinite(n) || n < 0;
}
export const INVALID_NUMBER_MESSAGE = 'Enter a number of 0 or more.';
