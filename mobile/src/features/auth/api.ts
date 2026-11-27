import { apiClient, unwrap, type ApiEnvelope, type SessionRequestConfig } from '@/lib/api-client';
import type { LoginResponse, Profile, RegisterResponse } from './types';

/** Existing endpoints only; request bodies match the website exactly. */

export function login(email: string, password: string) {
  return unwrap(apiClient.post<ApiEnvelope<LoginResponse>>('/auth/login', { email: email.trim(), password }));
}

/** Real Estate buyer registration (RegisterForm.tsx BuyerRegisterForm). */
export function registerBuyer(input: { fullName: string; email: string; phone: string; password: string }) {
  return unwrap(
    apiClient.post<ApiEnvelope<RegisterResponse>>('/auth/register', {
      name: input.fullName.trim(),
      email: input.email.trim(),
      phone: input.phone.replace(/\s+/g, ''),
      password: input.password,
      role: 'buyer',
    }),
  );
}

/** Property Care customer registration (PropertyCareRegisterForm.tsx): no role is sent. */
export function registerCareCustomer(input: { name: string; email: string; phone: string; password: string }) {
  return unwrap(
    apiClient.post<ApiEnvelope<RegisterResponse>>('/auth/register', {
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone.replace(/[\s-]/g, ''),
      password: input.password,
    }),
  );
}

export function getProfile(sessionGeneration?: number) {
  const config: SessionRequestConfig = { sessionGeneration };
  return unwrap(apiClient.get<ApiEnvelope<Profile>>('/users/profile', config));
}

/** Best-effort server revocation using the token captured before local cleanup. */
export async function logout(accessToken: string) {
  const config: SessionRequestConfig = {
    logoutAccessToken: accessToken,
    timeout: 3_000,
  };
  await apiClient.post('/auth/logout', undefined, config);
}

export interface AvatarFile {
  uri: string;
  name: string;
  type: string;
}

/** PATCH /users/agent/profile (multipart: agencyAddress + optional avatar), as on the website. */
export function completeAgentProfile(agencyAddress: string, avatar: AvatarFile | null, sessionGeneration?: number) {
  const form = new FormData();
  form.append('agencyAddress', agencyAddress.trim());
  // React Native's FormData accepts { uri, name, type } file descriptors.
  if (avatar) form.append('avatar', avatar as unknown as Blob);
  const config: SessionRequestConfig = { sessionGeneration, headers: { 'Content-Type': 'multipart/form-data' } };
  return unwrap(apiClient.patch<ApiEnvelope<Profile>>('/users/agent/profile', form, config));
}
