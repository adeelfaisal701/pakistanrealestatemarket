/**
 * Client-side rules copied from the website. The backend DTOs remain the
 * authority; these only give the same early feedback the website gives.
 */

/** frontend/src/components/property-care/auth/*Form.tsx */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** frontend/src/lib/property-care-auth.ts (mirrors backend RegisterDto). */
export const PHONE_PATTERN = /^\+?[0-9]{10,15}$/;

export const PASSWORD_RULES = [
  { key: 'length', label: '8–72 characters', test: (value: string) => value.length >= 8 && value.length <= 72 },
  { key: 'letter', label: 'At least one letter', test: (value: string) => /[A-Za-z]/.test(value) },
  { key: 'number', label: 'At least one number', test: (value: string) => /\d/.test(value) },
] as const;

/**
 * The Real Estate sign-in and registration forms use HTML `required` and
 * `type="email"`, so the browser blocks empty or malformed fields before
 * submitting. Native apps have no browser validation; these messages stand in.
 */
export const REQUIRED_MESSAGE = 'Please fill out this field.';
export const INVALID_EMAIL_MESSAGE = 'Please enter a valid email address.';

export function requiredEmail(value: string): string | undefined {
  if (!value.trim()) return REQUIRED_MESSAGE;
  if (!EMAIL_PATTERN.test(value.trim())) return INVALID_EMAIL_MESSAGE;
  return undefined;
}

export function required(value: string): string | undefined {
  return value.trim() ? undefined : REQUIRED_MESSAGE;
}

/** PropertyCareRegisterForm validate() — identical rules and messages. */
export interface CareRegisterForm {
  name: string;
  email: string;
  phone: string;
  password: string;
  confirm: string;
  terms: boolean;
}

export type CareRegisterErrors = Partial<Record<keyof CareRegisterForm, string>>;

export function validateCareRegister(form: CareRegisterForm): CareRegisterErrors {
  const errors: CareRegisterErrors = {};
  if (!form.name.trim()) errors.name = 'Enter your full name.';
  else if (form.name.trim().length > 100) errors.name = 'Name must be 100 characters or fewer.';
  if (!EMAIL_PATTERN.test(form.email.trim())) errors.email = 'Enter a valid email address.';
  if (!PHONE_PATTERN.test(form.phone.replace(/[\s-]/g, ''))) errors.phone = 'Enter a valid phone number (10–15 digits, e.g. 03001234567).';
  if (!PASSWORD_RULES.every((rule) => rule.test(form.password))) errors.password = "Your password doesn't meet the requirements below.";
  if (!form.confirm) errors.confirm = 'Confirm your password.';
  else if (form.confirm !== form.password) errors.confirm = "Passwords don't match.";
  if (!form.terms) errors.terms = 'Please accept the terms to create your account.';
  return errors;
}

/** Agent profile completion (frontend/src/app/(auth)/agent/profile-completion/page.tsx). */
export const AGENT_AVATAR_MAX_BYTES = 10 * 1024 * 1024;
export const AGENT_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
