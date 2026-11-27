import type { AuthArea, BackendRole, Profile, SessionUser } from './types';

const ROLES: readonly BackendRole[] = ['buyer', 'agent', 'admin', 'technician'];

export function asBackendRole(value: string): BackendRole | null {
  return (ROLES as readonly string[]).includes(value) ? (value as BackendRole) : null;
}

/** Same rule as backend agent-profile.utils.ts isAgentProfileComplete. */
export function isAgentProfileComplete(profile: { avatarUrl?: string | null; agencyAddress?: string | null }): boolean {
  return Boolean(profile.avatarUrl?.trim() && profile.agencyAddress?.trim());
}

/** Builds the session user from a backend-verified profile. Admin and unknown roles return null. */
export function sessionUserFromProfile(profile: Profile): SessionUser | null {
  const role = asBackendRole(profile.role);
  const id = profile.id ?? profile._id;
  if (!role || role === 'admin' || !id) return null;
  return {
    id: String(id),
    name: profile.name,
    email: profile.email,
    phone: profile.phone,
    role,
    avatarUrl: profile.avatarUrl ?? null,
    agencyName: profile.agencyName ?? null,
    agencyAddress: profile.agencyAddress ?? null,
    city: profile.city ?? null,
    profileComplete: role !== 'agent' || isAgentProfileComplete(profile),
  };
}

/** Role home routes (the website's /buyer, /agent, /care and /technician entry points). */
export type HomeRoute =
  | '/buyer'
  | '/agent'
  | '/agent/profile-completion'
  | '/care'
  | '/technician';

/** Where a verified user starts, matching the website's post-login routing. */
export function homeRouteFor(user: SessionUser, area: AuthArea): HomeRoute | null {
  switch (user.role) {
    case 'agent':
      return user.profileComplete ? '/agent' : '/agent/profile-completion';
    case 'buyer':
      return area === 'property-care' ? '/care' : '/buyer';
    case 'technician':
      return '/technician';
    default:
      return null; // admin stays web-only
  }
}
