import type { Href } from 'expo-router';

// Central route builders keep IDs/slugs/names explicit while Expo's generated
// route declarations catch up after the next normal development-server run.
export const agentsHref = (): Href => '/agents' as Href;
export const agentHref = (id: string): Href => `/agents/${encodeURIComponent(id)}` as Href;
export const agenciesHref = (): Href => '/agencies' as Href;
export const agencyHref = (name: string): Href => `/agencies/profile?name=${encodeURIComponent(name)}` as Href;
export const projectsHref = (): Href => '/projects' as Href;
export const projectHref = (slug: string): Href => `/projects/${encodeURIComponent(slug)}` as Href;
export const propertyHref = (id: string, title?: string): Href => ({
  pathname: '/property/[id]',
  params: title ? { id, title } : { id },
}) as Href;
