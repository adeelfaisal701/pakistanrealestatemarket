import { UserRole, AgentVerificationStatus as Verification, UserAccountStatus } from '../../modules/users/schemas/user.schema';
import { AgencyAccountStatus } from '../../modules/agencies/schemas/agency.schema';
import { AreaUnit, PropertyPurpose, PropertyType } from '../../modules/properties/schemas/property.schema';
import { normalizeAgencyName } from '../../modules/verification/verification-identity';
import type { DemoMedia, PublicSource } from './demo-media';
import { DevelopmentProjectStatus } from '../../modules/projects/schemas/development-project.schema';
import { row, Fields } from './demo-records';

export const admin = { key: 'admin', name: 'Ghar Safar Demo Administrator' };
export const agents = [
  { key: 'sana', name: 'Sana Mirza', agency: 'canal', status: Verification.VERIFIED },
  { key: 'hamza', name: 'Hamza Latif', agency: 'courtyard', status: Verification.VERIFIED },
  { key: 'zoya', name: 'Zoya Tariq', agency: 'avenue', status: Verification.VERIFIED },
  { key: 'bilal', name: 'Bilal Nadeem', agency: 'canal', status: Verification.PENDING },
  { key: 'iman', name: 'Iman Siddiqui', agency: 'courtyard', status: Verification.REJECTED },
  { key: 'rehan', name: 'Rehan Qureshi', agency: 'avenue', status: Verification.UNVERIFIED },
] as const;
export const buyers = [
  { key: 'maria', name: 'Maria Khalid' }, { key: 'yasir', name: 'Yasir Saeed' }, { key: 'haniya', name: 'Haniya Shah' },
] as const;
export const technicians = [
  { key: 'adeel', name: 'Adeel Rauf' }, { key: 'usman', name: 'Usman Dar' },
] as const;
export const agencies = [
  { key: 'canal', name: 'Canal & Courtyard Realty (Demo)', area: 'Johar Town', manager: 'sana',
    description: 'Residential sales near the Canal and practical guidance on occupied-home handovers.' },
  { key: 'courtyard', name: 'Old Garden Property Desk (Demo)', area: 'Model Town', manager: 'hamza',
    description: 'Family houses, compact apartments and small offices in established Lahore neighbourhoods.' },
  { key: 'avenue', name: 'Avenue Keys Advisory (Demo)', area: 'DHA Phase 5', manager: 'zoya',
    description: 'Retail and mixed-use spaces with a focus on frontage, access, and tenant fit-out.' },
] as const;

export const emailFor = (key: string) => key + '@ghar-safar-demo.example';
export const phoneFor = (index: number) => '+1202555' + String(100 + index).padStart(4, '0');
const addressOf = (area: string) => 'Demo office, ' + area + ', Lahore';

export function accountRows(media: Map<string, DemoMedia>, passwordHash: string, adminHash: string, createdAt: Date) {
  const makeAccount = (person: { key: string; name: string }, role: UserRole, extra: Fields = {}) => {
    const email = emailFor(person.key);
    return row('accounts', person.key, {
      name: person.name, email, city: 'Lahore', role, accountStatus: UserAccountStatus.ACTIVE,
      passwordHash: role === UserRole.ADMIN ? adminHash : passwordHash,
      createdAt, updatedAt: createdAt, ...extra,
    }, { email });
  };
  return [
    makeAccount(admin, UserRole.ADMIN, { isVerified: true }),
    ...agents.map((agent, index) => {
      const agency = agencies.find(item => item.key === agent.agency)!;
      return makeAccount(agent, UserRole.AGENT, {
        phone: phoneFor(index), agencyName: agency.name, agencyAddress: addressOf(agency.area),
        avatarUrl: media.get('avatar-' + index)!.url,
        isVerified: agent.status === Verification.VERIFIED, verificationStatus: agent.status,
      });
    }),
    ...buyers.map((person, index) => makeAccount(person, UserRole.BUYER, { phone: phoneFor(10 + index) })),
    ...technicians.map((person, index) => makeAccount(person, UserRole.TECHNICIAN, { phone: phoneFor(20 + index) })),
  ];
}

export function agencyProfile(key: string) {
  const item = agencies.find(agency => agency.key === key)!;
  const index = agencies.indexOf(item);
  return { name: item.name, officeAddress: addressOf(item.area), city: 'Lahore', phone: phoneFor(30 + index), email: emailFor(item.key) };
}

export function agencyRows(media: Map<string, DemoMedia>, createdAt: Date) {
  return agencies.map((item, index) => {
    const profile = agencyProfile(item.key);
    const normalizedName = normalizeAgencyName(profile.name);
    return row('agencies', item.key, {
      ...profile, normalizedName, status: AgencyAccountStatus.ACTIVE, description: item.description, agencyType: 'Real estate brokerage',
      logoUrl: media.get('logo-' + index)!.url, coverImageUrl: media.get('cover-' + index)!.url,
      galleryUrls: [media.get('agency-gallery-' + index)!.url], createdAt, updatedAt: createdAt,
    }, { normalizedName });
  });
}

type Scenario = 'new' | 'expiring' | 'expired' | 'confirmed' | 'due' | 'paused' | 'renewed' |
  'hidden' | 'removed' | 'archived' | 'inventory' | 'live';
type Listing = {
  key: string; title: string; area: string; description: string; group: PublicSource;
  owner: typeof agents[number]['key']; scenario: Scenario; price: number; size: number;
  unit?: AreaUnit; rent?: true; beds?: number; baths?: number; gallery?: true; coverVariant?: string;
};

export function listingCoverMediaKey(listing: Listing) {
  return 'listing-' + listing.key + '-' + listing.group + (listing.coverVariant ? '-' + listing.coverVariant : '');
}

export const listings: Listing[] = [
  { key: 'garden-court', title: 'Garden court house', area: 'DHA Phase 5', group: 'houses', owner: 'sana', scenario: 'new',
    price: 74000000, size: 10, beds: 4, baths: 5, gallery: true,
    description: 'A double-storey 10-marla layout with a shaded front court. The ground-floor suite opens to a small lawn and the upper landing has room for a reading desk.' },
  { key: 'corner-plot', title: 'Park-facing corner plot', area: 'Bahria Town', group: 'plots', owner: 'hamza', scenario: 'expiring',
    price: 17500000, size: 10, gallery: true,
    description: 'An empty corner parcel on a residential street. Both street edges can be inspected from the pavement. The buyer should verify setbacks and possession before planning construction.' },
  { key: 'canal-flat', title: 'Canal-side two-bedroom flat', area: 'Johar Town', group: 'apartments', owner: 'sana', scenario: 'confirmed',
    rent: true, price: 79000, size: 1180, unit: AreaUnit.SQFT, beds: 2, baths: 2,
    description: 'Second-floor flat with a lift and separate utility balcony. The living room faces the quieter side of the building and one marked parking space is included.' },
  { key: 'bookshop', title: 'Market frontage shop', area: 'Model Town', group: 'shops', owner: 'zoya', scenario: 'due',
    rent: true, price: 158000, size: 610, unit: AreaUnit.SQFT, baths: 1,
    description: 'Street-level shop with a broad shutter, rear washroom, and separate electricity meter. Floor depth suits a bookshop or pharmacy.' },
  { key: 'studio-office', title: 'Daylit studio office', area: 'Gulberg III', group: 'commercial', owner: 'zoya', scenario: 'renewed',
    rent: true, price: 260000, size: 1670, unit: AreaUnit.SQFT, baths: 2, gallery: true,
    description: 'Open plan office above the retail floor, with a glazed meeting room and space for eight desks. Building reception and lift access are shared.' },
  { key: 'rail-plaza', title: 'Three-storey retail plaza', area: 'Lake City', group: 'plaza', owner: 'zoya', scenario: 'live',
    price: 142000000, size: 8, baths: 4,
    description: 'Mixed-use building with two street-facing retail bays and separately metered upper floors. Rear access can serve deliveries independently.' },
  { key: 'maple-house', title: 'Maple Street family house', area: 'Askari 11', group: 'houses', owner: 'hamza', scenario: 'live',
    price: 62500000, size: 10, beds: 4, baths: 4, gallery: true,
    description: 'Family home with a downstairs guest bedroom and a covered side passage. The upper terrace overlooks the internal street and the driveway fits two compact cars.' },
  { key: 'wide-frontage', title: 'Wide-frontage residential plot', area: 'DHA Phase 7', group: 'plots', owner: 'sana', scenario: 'live',
    price: 35800000, size: 1, unit: AreaUnit.KANAL,
    description: 'One-kanal residential parcel with a generous south-facing frontage. The surrounding street is developed, with room to inspect the plot edges and service approach.' },
  { key: 'compact-flat', title: 'Lift-access one-bedroom flat', area: 'Wapda Town', group: 'apartments', owner: 'hamza', scenario: 'live',
    price: 10900000, size: 650, unit: AreaUnit.SQFT, beds: 1, baths: 1,
    description: 'Compact apartment with a corner kitchen and a living room that fits a small dining table. Entry is through a shared lobby, and visitor parking is outside.' },
  { key: 'tailor-unit', title: 'Neighbourhood retail unit', area: 'Valencia Town', group: 'shops', owner: 'zoya', scenario: 'live',
    price: 21500000, size: 440, unit: AreaUnit.SQFT, baths: 1,
    description: 'Small shop near a cluster of convenience stores. A removable counter separates the sales floor from the rear storage alcove.' },
  { key: 'clinic', title: 'First-floor clinic space', area: 'Faisal Town', group: 'commercial', owner: 'sana', scenario: 'live',
    rent: true, price: 145000, size: 1030, unit: AreaUnit.SQFT, baths: 2,
    description: 'Former consultation suite with a reception nook and two rooms facing the street. The buyer can use the visit to check access and signage rules with building management.' },
  { key: 'garden-plaza', title: 'Small high-street plaza', area: 'DHA Phase 6', group: 'plaza', owner: 'zoya', scenario: 'live',
    price: 191000000, size: 8, baths: 5,
    description: 'Four levels of commercial floor space with a separate stairwell and front service lane. The ground floor has two shutters and can be viewed independently.' },
  { key: 'renew-me', title: 'Renewal practice townhouse', area: 'Bahria Orchard', group: 'houses', owner: 'sana', scenario: 'expired',
    price: 28800000, size: 5, beds: 3, baths: 3,
    description: 'A five-marla townhouse with a narrow rear yard and an upstairs laundry point. Its previous advertisement has expired and the owner can renew it from My Ads.' },
  { key: 'pause-me', title: 'Paused furnished flat', area: 'Gulberg II', group: 'apartments', owner: 'hamza', scenario: 'paused',
    rent: true, price: 138000, size: 1310, unit: AreaUnit.SQFT, beds: 2, baths: 2,
    description: 'Furnished flat with a dining alcove and a screened service balcony. Viewings are paused while the owner checks the inventory list.' },
  { key: 'hidden-plot', title: 'Boundary review plot', area: 'DHA Phase 8', group: 'plots', owner: 'zoya', scenario: 'hidden',
    price: 41900000, size: 1, unit: AreaUnit.KANAL,
    description: 'Residential parcel near a service road. The listing is hidden while the advertised frontage is reviewed against the sample site plan.' },
  { key: 'removed-lot', title: 'Withdrawn commercial frontage', area: 'Johar Town', group: 'commercial', owner: 'zoya', scenario: 'removed',
    price: 81000000, size: 8, coverVariant: 'vacant-lot',
    description: 'Roadside site with room for a small corner development. The advertised offering has been removed from Marketplace in this demo.' },
  { key: 'archived-home', title: 'Archived courtyard house', area: 'Model Town', group: 'houses', owner: 'hamza', scenario: 'archived',
    price: 98000000, size: 1, unit: AreaUnit.KANAL, beds: 5, baths: 5,
    description: 'Older courtyard plan with a separate kitchen wing. The owner has retired the listing but can still inspect its previous details in inventory.' },
  { key: 'inventory-shop', title: 'Service lane shop draft', area: 'Wapda Town', group: 'shops', owner: 'bilal', scenario: 'inventory',
    rent: true, price: 61500, size: 310, unit: AreaUnit.SQFT, baths: 1,
    description: 'Single shop shell with a washroom and rolling shutter. Records the owner\'s internal asking rent before an advertisement is submitted.' },
];

export function propertyType(group: PublicSource) {
  if (group === 'houses') return PropertyType.HOUSE;
  if (group === 'plots') return PropertyType.PLOT;
  if (group === 'apartments') return PropertyType.FLAT;
  return PropertyType.COMMERCIAL;
}

export function projectRows(media: Map<string, DemoMedia>, createdAt: Date) {
  return [
    row('projects', 'canal-terraces', {
      name: 'Canal Terraces (Demo)', slug: 'phase6-demo-canal-terraces', developer: 'Canal Studio (Demo)',
      location: 'Johar Town, Lahore', projectType: 'Apartments', categories: ['Apartments'],
      status: DevelopmentProjectStatus.LAUNCHED, isPublished: true, isFeatured: true, displayOrder: 1,
      shortDescription: 'Mid-rise flats around a shaded courtyard.',
      description: 'A synthetic development preview with two-bedroom layouts, covered bicycle storage and a central courtyard.',
      coverImage: media.get('project-canal')!.url, amenities: ['Lift', 'Courtyard'], createdAt, updatedAt: createdAt,
    }, { slug: 'phase6-demo-canal-terraces' }),
    row('projects', 'avenue-arcade', {
      name: 'Avenue Arcade (Demo)', slug: 'phase6-demo-avenue-arcade', developer: 'Avenue Workshop (Demo)',
      location: 'DHA Phase 5, Lahore', projectType: 'Commercial', categories: ['Retail', 'Offices'],
      status: DevelopmentProjectStatus.COMING_SOON, isPublished: true, displayOrder: 2,
      shortDescription: 'Neighbourhood retail and small offices.',
      description: 'A synthetic high-street project with street-facing units and a separate office entrance.',
      coverImage: media.get('project-avenue')!.url, amenities: ['Service access', 'Visitor parking'], createdAt, updatedAt: createdAt,
    }, { slug: 'phase6-demo-avenue-arcade' }),
  ];
}

export const purposeFor = (listing: Listing) => listing.rent ? PropertyPurpose.RENT : PropertyPurpose.SALE;
