import type { PropertyFeatureData } from '@/types/marketplace';

export interface PropertyFeatureEntry {
  label: string;
  value?: number | string;
}

export interface PropertyFeatureGroup {
  id: 'rooms' | 'outdoor' | 'construction' | 'utilities' | 'community' | 'nearby';
  title: string;
  entries: PropertyFeatureEntry[];
}

const ROOM_LABELS: Record<string, string> = {
  attachedBathrooms: 'Attached bathrooms',
  tvLounges: 'TV lounges',
  drawingRooms: 'Drawing rooms',
  diningRooms: 'Dining rooms',
  powderRooms: 'Powder rooms',
  kitchens: 'Kitchens',
  additionalKitchens: 'Additional kitchens',
  serviceKitchens: 'Service kitchens',
  pantries: 'Pantries',
  studyRooms: 'Study rooms',
  prayerRooms: 'Prayer rooms',
  familyLounges: 'Family lounges',
  guestRooms: 'Guest rooms',
  dressingRooms: 'Dressing rooms',
  storeRooms: 'Store rooms',
  laundryRooms: 'Laundry rooms',
  servantQuarters: 'Servant quarters',
  servantBathrooms: 'Servant bathrooms',
  basementRooms: 'Basement rooms',
  lobbies: 'Lobbies',
  receptionAreas: 'Sitting / reception areas',
  homeOffices: 'Home offices',
  homeGyms: 'Home gyms',
  homeTheatres: 'Home theatres',
  steamRooms: 'Steam rooms',
};

const OUTDOOR_LABELS: Record<string, string> = {
  terraces: 'Terraces',
  balconies: 'Balconies',
  openTerraces: 'Open terraces',
  roofAccess: 'Roof access',
  lawnGardens: 'Lawn / gardens',
  frontYards: 'Front yards',
  backyards: 'Backyards',
  courtyardsPatios: 'Courtyards / patios',
  verandas: 'Verandas',
  carPorches: 'Car porches',
  coveredGarages: 'Covered garages',
  openParking: 'Open parking',
  basementParking: 'Basement parking',
  rooftopSittingAreas: 'Rooftop sitting areas',
  bbqAreas: 'BBQ areas',
};

const INTERIOR_LABELS: Record<string, string> = {
  tiles: 'Tiles',
  marbleFlooring: 'Marble flooring',
  woodenFlooring: 'Wooden flooring',
  builtInWardrobes: 'Built-in wardrobes',
  fittedKitchen: 'Fitted kitchen',
  kitchenAppliances: 'Kitchen appliances',
  falseCeiling: 'False ceiling',
  doubleGlazedWindows: 'Double-glazed windows',
  centralAc: 'Central AC',
  heatingSystem: 'Heating system',
  solarSystem: 'Solar system',
  upsGeneratorBackup: 'UPS / generator backup',
  waterTank: 'Water tank',
  waterFiltration: 'Water filtration',
  lift: 'Lift',
  intercom: 'Intercom',
  cctv: 'CCTV',
  broadbandInternet: 'Broadband / internet',
};

const COMMUNITY_LABELS: Record<string, string> = {
  gatedCommunity: 'Gated community',
  securityStaff: 'Security staff',
  maintenanceStaff: 'Maintenance staff',
  mosque: 'Mosque',
  park: 'Park',
  childrensPlayArea: "Children's play area",
  communityCentre: 'Community centre',
  swimmingPool: 'Swimming pool',
  communityGym: 'Community gym',
  sportsArea: 'Sports area',
  walkingTrack: 'Walking track',
  wasteDisposal: 'Waste disposal',
};

const NEARBY_LABELS: Record<string, string> = {
  school: 'School',
  hospital: 'Hospital',
  market: 'Market',
  mosque: 'Mosque',
  publicTransport: 'Public transport',
};

export function isMongoObjectId(value: string): boolean {
  return /^[a-f\d]{24}$/i.test(value);
}

export function normalizePropertyId(value: string | string[] | undefined): string {
  return typeof value === 'string' && isMongoObjectId(value) ? value.toLowerCase() : '';
}

export function propertyQueryKey(id: string): readonly ['property', string] {
  return ['property', id] as const;
}

export function positivePropertyCount(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function formatDetailPrice(amount: number): string {
  const compact = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 1 });
  if (amount >= 10_000_000) return `PKR ${compact.format(amount / 10_000_000)} Crore`;
  if (amount >= 100_000) return `PKR ${compact.format(amount / 100_000)} Lakh`;
  return `PKR ${amount.toLocaleString('en-PK')}`;
}

export function formatAvailabilityStatus(value: string | null | undefined): string {
  const status = value?.trim() || 'available';
  return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatListingDate(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toLocaleDateString('en-PK', { year: 'numeric', month: 'long', day: 'numeric' });
}

export function normalizeGalleryImages(images: readonly string[] | null | undefined): string[] {
  const unique = new Set<string>();
  for (const image of images ?? []) {
    if (typeof image === 'string' && image.trim()) unique.add(image.trim());
  }
  return [...unique];
}

export function nextGalleryIndex(current: number, direction: number, length: number): number {
  if (length <= 1) return 0;
  return (Math.max(0, current) + direction + length) % length;
}

export function getApproximateLocationLinks(location: { area?: string; city?: string }): {
  label: string;
  googleMapsUrl: string;
  openStreetMapUrl: string;
} | undefined {
  const label = [location.area?.trim(), location.city?.trim()].filter(Boolean).join(', ');
  if (!label) return undefined;
  const query = encodeURIComponent(label);
  return {
    label,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${query}`,
    openStreetMapUrl: `https://www.openstreetmap.org/search?query=${query}`,
  };
}

export function isResidentialProperty(propertyType: string): boolean {
  return ['House', 'Flat', 'Upper Portion', 'Lower Portion'].includes(propertyType);
}

function countEntries(values: Record<string, number> | undefined, labels: Record<string, string>): PropertyFeatureEntry[] {
  if (!values) return [];
  return Object.entries(values)
    .filter(([key, value]) => Boolean(labels[key]) && positivePropertyCount(value) !== undefined)
    .map(([key, value]) => ({ label: labels[key], value }));
}

function selectedEntries(values: string[] | undefined, labels: Record<string, string>): PropertyFeatureEntry[] {
  const selected = new Set(values ?? []);
  return [...selected]
    .filter((value) => Boolean(labels[value]))
    .map((value) => ({ label: labels[value] }));
}

export function buildPropertyFeatureGroups(features: PropertyFeatureData | undefined): PropertyFeatureGroup[] {
  if (!features) return [];
  const construction: PropertyFeatureEntry[] = [
    ...(features.servantQuarter ? [{ label: 'Servant quarter' }] : []),
    ...selectedEntries(features.interior, INTERIOR_LABELS),
  ];
  if (features.furnishing) construction.push({ label: 'Furnishing', value: features.furnishing });
  else if (features.furnished === true) construction.push({ label: 'Furnished' });

  const utilities: PropertyFeatureEntry[] = [
    ...(features.electricityMeter ? [{ label: 'Electricity meter' }] : []),
    ...(features.gasConnection ? [{ label: 'Gas connection' }] : []),
    ...(features.waterSupply ? [{ label: 'Water supply' }] : []),
  ];

  return [
    { id: 'rooms', title: 'Rooms & internal spaces', entries: countEntries(features.rooms, ROOM_LABELS) },
    { id: 'outdoor', title: 'Outdoor spaces', entries: countEntries(features.outdoor, OUTDOOR_LABELS) },
    { id: 'construction', title: 'Construction & interior', entries: construction },
    { id: 'utilities', title: 'Utilities', entries: utilities },
    { id: 'community', title: 'Community facilities', entries: selectedEntries(features.community, COMMUNITY_LABELS) },
    { id: 'nearby', title: 'Nearby facilities', entries: selectedEntries(features.nearby, NEARBY_LABELS) },
  ].filter((group): group is PropertyFeatureGroup => group.entries.length > 0);
}
