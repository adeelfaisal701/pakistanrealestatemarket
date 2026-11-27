import type { Href } from 'expo-router';

/**
 * Website destinations that belong to later phases of the app. Their entry
 * points stay in place (as on the website) and open a clear notice instead of
 * pretending to work.
 */
export const LATER_FEATURES = {
  'property-details': { title: 'Property details', web: '/property/…', phase: null, message: 'Property details are available in the app. Open a listing from the Properties screen.' },
  'save-property': { title: 'Save property', web: 'Save (heart) button', phase: 'Phase 4 — Property details & buyer actions' },
  'save-search': { title: 'Save search', web: 'Save search button', phase: 'Phase 4 — Property details & buyer actions' },
  'agent-profile': { title: 'Agent profile', web: '/agents/…', phase: 'a later phase (agents & agencies)' },
  agents: { title: 'All agents', web: '/agents', phase: 'a later phase (agents & agencies)' },
  'agency-profile': { title: 'Agency profile', web: '/agencies/…', phase: 'a later phase (agents & agencies)' },
  agencies: { title: 'Featured agencies', web: '/agencies', phase: 'a later phase (agents & agencies)' },
  project: { title: 'Project details', web: '/projects/…', phase: 'a later phase (projects)' },
  projects: { title: 'All projects', web: '/projects', phase: 'a later phase (projects)' },
  maintenance: { title: 'Maintenance', web: '/maintenance', phase: 'a later phase (Property Care)' },
  'post-property': { title: 'Post Property', web: '/post-property', phase: 'a later phase (agent listings)' },
  notifications: { title: 'Notifications', web: '/buyer/notifications', phase: 'a later phase (buyer account)' },
  'agent-add-property': { title: 'Post Free Listing', web: '/agent/add-property', phase: 'a later phase (agent listings)' },
  // Linked from the website footer, but the website has no page at these addresses yet.
  terms: { title: 'Terms & Conditions', web: '/terms', phase: null },
  privacy: { title: 'Privacy Policy', web: '/privacy', phase: null },
  'agent-verification': { title: 'Agent Verification', web: '/agent/verification', phase: null },
} as const;

export type LaterFeature = keyof typeof LATER_FEATURES;

export function laterHref(feature: LaterFeature, subject?: string): Href {
  return { pathname: '/coming-later', params: subject ? { feature, subject } : { feature } };
}
