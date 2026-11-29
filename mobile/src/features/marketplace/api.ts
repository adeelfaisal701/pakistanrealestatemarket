import { apiClient, type ApiEnvelope } from '@/lib/api-client';
import { normalizePublicProperty, type MarketplaceProperty, type PublicPropertyRecord } from '@/types/marketplace';
import type { DevelopmentProject } from '@/types/development-project';
import type { PaginationMeta } from '@/types';
import { isMongoObjectId } from '@/features/property-details/presentation';

/** Same public endpoints and parameters as the website (frontend/src/lib/public-properties.ts etc.). */

export type PropertyQueryParams = Record<string, string | number | undefined>;

function assertList<T>(value: unknown, what: string): T[] {
  if (!Array.isArray(value)) throw new Error(`The ${what} response was not in the expected format.`);
  return value as T[];
}

function normalizeAgent(value: unknown): PublicAgent | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const agent = value as Partial<PublicAgent>;
  if (typeof agent.id !== 'string' || !/^[a-f\d]{24}$/i.test(agent.id) || typeof agent.name !== 'string' || !agent.name.trim()) return undefined;
  return { ...agent, id: agent.id, name: agent.name, isVerified: agent.isVerified === true };
}

function normalizeAgency(value: unknown): PublicAgency | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const agency = value as Partial<PublicAgency>;
  if (typeof agency.name !== 'string' || !agency.name.trim()) return undefined;
  return {
    ...agency,
    name: agency.name,
    isVerified: agency.isVerified === true,
    agentCount: typeof agency.agentCount === 'number' ? agency.agentCount : 0,
    locations: Array.isArray(agency.locations) ? agency.locations.filter((item): item is string => typeof item === 'string') : [],
    officeAddresses: Array.isArray(agency.officeAddresses) ? agency.officeAddresses.filter((item): item is string => typeof item === 'string') : [],
  };
}

function normalizeProject(value: unknown): DevelopmentProject | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const project = value as Partial<DevelopmentProject>;
  if (typeof project.id !== 'string' || typeof project.slug !== 'string' || !project.slug.trim() || typeof project.name !== 'string' || !project.name.trim()) return undefined;
  const paymentPlan = project.paymentPlan && typeof project.paymentPlan === 'object'
    ? { ...project.paymentPlan, milestones: Array.isArray(project.paymentPlan.milestones) ? project.paymentPlan.milestones : [] }
    : { enabled: false, milestones: [] };
  return {
    ...project,
    id: project.id,
    slug: project.slug,
    name: project.name,
    developer: typeof project.developer === 'string' ? project.developer : '',
    shortDescription: typeof project.shortDescription === 'string' ? project.shortDescription : '',
    description: typeof project.description === 'string' ? project.description : '',
    location: typeof project.location === 'string' ? project.location : '',
    projectType: typeof project.projectType === 'string' ? project.projectType : '',
    categories: Array.isArray(project.categories) ? project.categories : [],
    status: project.status ?? 'Coming Soon',
    gallery: Array.isArray(project.gallery) ? project.gallery : [],
    amenities: Array.isArray(project.amenities) ? project.amenities : [],
    additionalInformation: project.additionalInformation && typeof project.additionalInformation === 'object' ? project.additionalInformation : {},
    paymentPlan,
    isPublished: project.isPublished === true,
    isFeatured: project.isFeatured === true,
    displayOrder: typeof project.displayOrder === 'number' ? project.displayOrder : 0,
    createdAt: typeof project.createdAt === 'string' ? project.createdAt : '',
    updatedAt: typeof project.updatedAt === 'string' ? project.updatedAt : '',
  };
}

/** GET /properties (home page uses limit 6, sortBy "featured"). */
export async function fetchPublicProperties(params: PropertyQueryParams = {}): Promise<MarketplaceProperty[]> {
  const response = await apiClient.get<ApiEnvelope<PublicPropertyRecord[]>>('/properties', { params });
  return assertList<PublicPropertyRecord>(response.data.data, 'property').map(normalizePublicProperty);
}

/** GET /properties/:id — public detail projection (never private location data). */
export async function fetchPublicProperty(id: string): Promise<MarketplaceProperty> {
  const propertyId = id.trim().toLowerCase();
  if (!isMongoObjectId(propertyId)) throw new Error('This property link is invalid.');
  const response = await apiClient.get<ApiEnvelope<PublicPropertyRecord>>(`/properties/${encodeURIComponent(propertyId)}`);
  const property = response.data.data;
  if (!property || typeof property !== 'object' || typeof property._id !== 'string' || property._id !== propertyId) {
    throw new Error('The property response is invalid.');
  }
  return normalizePublicProperty(property);
}

export interface PublicPropertiesPage {
  properties: MarketplaceProperty[];
  pagination: PaginationMeta;
}

/** GET /properties with pagination metadata (the /properties search page). */
export async function fetchPublicPropertiesPage(params: PropertyQueryParams = {}): Promise<PublicPropertiesPage> {
  const response = await apiClient.get<ApiEnvelope<PublicPropertyRecord[]> & { meta?: PaginationMeta }>('/properties', { params });
  const meta = response.data.meta;
  if (!meta || typeof meta.total !== 'number' || typeof meta.totalPages !== 'number') {
    // Same check and message as the website.
    throw new Error('The property search response did not include pagination details.');
  }
  return {
    properties: assertList<PublicPropertyRecord>(response.data.data, 'property').map(normalizePublicProperty),
    pagination: meta,
  };
}

export interface PublicAgent {
  id: string;
  name: string;
  phone?: string;
  agencyName?: string;
  agencyAddress?: string;
  city?: string;
  avatarUrl?: string;
  isVerified: boolean;
}

export interface PublicAgency {
  name: string;
  isVerified?: boolean;
  agentCount: number;
  locations: string[];
  officeAddresses?: string[];
  logoUrl?: string;
  coverImageUrl?: string;
}

export interface PublicAgencyProfile extends PublicAgency {
  agents: PublicAgent[];
  description?: string;
  agencyType?: string;
  officeAddress?: string;
  city?: string;
  phone?: string;
  email?: string;
  website?: string;
  galleryUrls: string[];
}

export async function fetchFeaturedAgents(): Promise<PublicAgent[]> {
  const response = await apiClient.get<ApiEnvelope<PublicAgent[]>>('/users/public/featured-agents');
  return assertList<unknown>(response.data.data, 'agent').map(normalizeAgent).filter((agent): agent is PublicAgent => Boolean(agent));
}

export async function fetchPublicAgents(): Promise<PublicAgent[]> {
  const response = await apiClient.get<ApiEnvelope<PublicAgent[]>>('/users/public/agents');
  return assertList<unknown>(response.data.data, 'agent directory').map(normalizeAgent).filter((agent): agent is PublicAgent => Boolean(agent));
}

export async function fetchPublicAgent(id: string): Promise<PublicAgent> {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new Error('This agent profile link is invalid.');
  const response = await apiClient.get<ApiEnvelope<PublicAgent>>(`/users/public/agents/${encodeURIComponent(id)}`);
  const agent = normalizeAgent(response.data.data);
  if (!agent) throw new Error('The agent profile response is invalid.');
  return agent;
}

export async function fetchFeaturedAgencies(): Promise<PublicAgency[]> {
  const response = await apiClient.get<ApiEnvelope<PublicAgency[]>>('/users/public/featured-agencies');
  return assertList<unknown>(response.data.data, 'agency').map(normalizeAgency).filter((agency): agency is PublicAgency => Boolean(agency));
}

export async function fetchPublicAgencyProfile(name: string): Promise<PublicAgencyProfile> {
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error('This agency profile link is invalid.');
  const response = await apiClient.get<ApiEnvelope<PublicAgencyProfile>>('/agencies/public', {
    params: { name: normalizedName },
  });
  const agency = response.data.data;
  if (!agency || typeof agency !== 'object' || typeof agency.name !== 'string' || !Array.isArray(agency.agents)) {
    throw new Error('The agency profile response is invalid.');
  }
  const summary = normalizeAgency(agency);
  if (!summary) throw new Error('The agency profile response is invalid.');
  return {
    ...agency,
    ...summary,
    agents: agency.agents.map(normalizeAgent).filter((agent): agent is PublicAgent => Boolean(agent)),
    galleryUrls: Array.isArray(agency.galleryUrls) ? agency.galleryUrls.filter((item): item is string => typeof item === 'string') : [],
  };
}

/** Published projects, featured first (stable otherwise) — getLandingProjects on the website. */
export async function fetchLandingProjects(): Promise<DevelopmentProject[]> {
  const response = await apiClient.get<ApiEnvelope<DevelopmentProject[]>>('/projects');
  return assertList<unknown>(response.data.data, 'project')
    .map(normalizeProject)
    .filter((project): project is DevelopmentProject => Boolean(project))
    .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
}

export async function fetchPublishedProject(slug: string): Promise<DevelopmentProject> {
  const normalizedSlug = slug.trim();
  if (!normalizedSlug) throw new Error('This project link is invalid.');
  const response = await apiClient.get<ApiEnvelope<DevelopmentProject>>(`/projects/${encodeURIComponent(normalizedSlug)}`);
  const project = normalizeProject(response.data.data);
  if (!project) throw new Error('The project response is invalid.');
  return project;
}
