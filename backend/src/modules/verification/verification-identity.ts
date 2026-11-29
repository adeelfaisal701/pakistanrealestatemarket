import { createHash } from 'node:crypto';

export const normalizeAgencyName = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

export interface VerificationProfile {
  name: string;
  officeAddress?: string;
  city?: string;
  phone?: string;
  email?: string;
  website?: string;
}

export function verificationIdentity(profile: VerificationProfile) {
  return createHash('sha256').update(JSON.stringify([
    profile.name, profile.officeAddress, profile.city, profile.phone, profile.email, profile.website,
  ].map((value) => value?.trim() ?? ''))).digest('hex');
}
