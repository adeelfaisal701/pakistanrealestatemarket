import { EMAIL_PATTERN, PHONE_PATTERN } from '@/features/auth/validation';
import type { PropertyPurpose, PropertyType } from '@/types';
import type { BuyerProfile, BuyerProfilePatch } from './api';

export const PROPERTY_TYPES = ['House', 'Flat', 'Upper Portion', 'Lower Portion', 'Plot', 'Commercial'] as const satisfies readonly PropertyType[];
export const PURPOSES = ['Sale', 'Rent'] as const satisfies readonly PropertyPurpose[];

export interface ProfileForm {
  name: string;
  email: string;
  phone: string;
  preferredCity: string;
  preferredLocations: string;
  budgetMin: string;
  budgetMax: string;
  propertyTypes: PropertyType[];
  purposes: PropertyPurpose[];
}

export type ProfileErrors = Partial<Record<keyof ProfileForm, string>>;

export function profileFormFrom(profile: BuyerProfile): ProfileForm {
  const prefs = profile.preferences;
  return {
    name: profile.name ?? '',
    email: profile.email ?? '',
    phone: profile.phone ?? '',
    preferredCity: prefs?.preferredCity ?? '',
    preferredLocations: (prefs?.preferredLocations ?? []).join('\n'),
    budgetMin: prefs?.budgetMin == null ? '' : String(prefs.budgetMin),
    budgetMax: prefs?.budgetMax == null ? '' : String(prefs.budgetMax),
    propertyTypes: prefs?.propertyTypes ?? [],
    purposes: prefs?.purposes ?? [],
  };
}

function sameSelection<T>(first: T[], second: T[]) {
  return first.length === second.length && first.every((value) => second.includes(value));
}

export function buildProfilePatch(current: ProfileForm, form: ProfileForm) {
  const patch: BuyerProfilePatch = {};
  const preferences: NonNullable<BuyerProfilePatch['preferences']> = {};
  const errors: ProfileErrors = {};

  const name = form.name.trim();
  if (name !== current.name.trim()) {
    if (name.length < 2 || name.length > 100) errors.name = 'Enter a name with 2 to 100 characters.';
    else patch.name = name;
  }
  const email = form.email.trim();
  if (email.toLowerCase() !== current.email.trim().toLowerCase()) {
    if (email.length > 254 || !EMAIL_PATTERN.test(email)) errors.email = 'Enter a valid email address.';
    else patch.email = email;
  }
  const phone = form.phone.trim();
  if (phone !== current.phone.trim()) {
    if (!phone) errors.phone = 'Keep your current phone number or enter a replacement.';
    else if (!PHONE_PATTERN.test(phone)) errors.phone = 'Enter 10 to 15 digits, with an optional + at the start.';
    else patch.phone = phone;
  }
  const city = form.preferredCity.trim();
  if (city !== current.preferredCity.trim()) {
    if (city.length > 100) errors.preferredCity = 'Use 100 characters or fewer.';
    else preferences.preferredCity = city;
  }
  if (form.preferredLocations !== current.preferredLocations) {
    const locations = form.preferredLocations.split('\n').map((location) => location.trim()).filter(Boolean);
    if (locations.some((location) => location.length > 100)) errors.preferredLocations = 'Use 100 characters or fewer per location.';
    else preferences.preferredLocations = locations;
  }
  for (const key of ['budgetMin', 'budgetMax'] as const) {
    const amount = form[key].trim();
    if (amount === current[key].trim()) continue;
    if (!amount) errors[key] = 'Keep the current budget or enter a replacement.';
    else if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(amount) || !Number.isFinite(Number(amount))) {
      errors[key] = 'Enter a non-negative amount in PKR.';
    } else if (current[key] === '' || Number(amount) !== Number(current[key])) {
      preferences[key] = Number(amount);
    }
  }
  const minimum = preferences.budgetMin ?? (current.budgetMin ? Number(current.budgetMin) : undefined);
  const maximum = preferences.budgetMax ?? (current.budgetMax ? Number(current.budgetMax) : undefined);
  if ((preferences.budgetMin !== undefined || preferences.budgetMax !== undefined) &&
      minimum !== undefined && maximum !== undefined && minimum > maximum) {
    const field = preferences.budgetMax !== undefined ? 'budgetMax' : 'budgetMin';
    errors[field] ??= 'Minimum budget must be at most the maximum budget.';
  }

  if (!sameSelection(form.propertyTypes, current.propertyTypes)) preferences.propertyTypes = form.propertyTypes;
  if (!sameSelection(form.purposes, current.purposes)) preferences.purposes = form.purposes;
  if (Object.keys(preferences).length) patch.preferences = preferences;
  return { patch, errors };
}
