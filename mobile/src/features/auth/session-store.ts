import axios from 'axios';
import { create } from 'zustand';
import { setUnauthorizedHandler } from '@/lib/api-client';
import * as storage from '@/lib/secure-storage';
import { getProfile, logout } from './api';
import { asBackendRole, isAgentProfileComplete, sessionUserFromProfile } from './roles';
import type { AuthArea, LoginResponse, Profile, SessionUser } from './types';

export type SessionStatus = 'restoring' | 'signedOut' | 'signedIn';

/** Where an explicit sign-out continues to (website: /login, /property-care/login, /agent/register). */
export type SignOutDestination = '/login' | '/care-login' | '/agent-register';

interface SessionState {
  /** Changes whenever a restore, sign-in, or sign-out starts. */
  sessionGeneration: number;
  status: SessionStatus;
  user: SessionUser | null;
  area: AuthArea;
  /** A message shown on the sign-in screen after the session ended (e.g. expired). */
  notice: string | null;
  /** Storage/profile verification failed; restoration can be retried or signed out. */
  restoreError: string | null;
  /**
   * Sign-in screen to show after an explicit sign-out (the website sends users
   * to /login or /property-care/login). Consumed once by the entry route,
   * because the route guards redirect to the entry route when the session ends.
   */
  afterSignOut: SignOutDestination | null;
  consumeAfterSignOut: () => void;
  restore: () => Promise<void>;
  signIn: (response: LoginResponse, area: AuthArea) => Promise<SessionUser>;
  refreshProfile: () => Promise<SessionUser | null>;
  setUser: (user: SessionUser, update: ProfileUpdate) => Promise<boolean>;
  signOut: (notice?: string | null, then?: SignOutDestination | null) => Promise<void>;
  clearNotice: () => void;
}

const isArea = (value: string | null): value is AuthArea => value === 'real-estate' || value === 'property-care';
const is401 = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 401;

/** Private, role-specific caches register here so sign-out clears them (later phases). */
const privateCacheClearers = new Set<() => void>();
let sessionVersion = 0;
let profileVersion = 0;
// Kept outside Zustand so a token can be revoked after local state is cleared,
// without exposing it to UI subscribers or reading SecureStore during logout.
let activeAccessToken: string | null = null;

/** Captured before profile I/O; the newest hydration in a session wins. */
export interface ProfileUpdate {
  readonly generation: number;
  readonly accountId: string;
  readonly revision: number;
}

export function beginProfileUpdate(): ProfileUpdate | null {
  const { status, user } = useSession.getState();
  return status === 'signedIn' && user
    ? { generation: sessionVersion, accountId: user.id, revision: ++profileVersion }
    : null;
}

export function isCurrentProfileUpdate(update: ProfileUpdate): boolean {
  const { status, user } = useSession.getState();
  return update.generation === sessionVersion && update.revision === profileVersion
    && status === 'signedIn' && user?.id === update.accountId;
}
export function onSignOut(clear: () => void) {
  privateCacheClearers.add(clear);
  return () => privateCacheClearers.delete(clear);
}

export const useSession = create<SessionState>((set, get) => ({
  sessionGeneration: 0,
  status: 'restoring',
  user: null,
  area: 'real-estate',
  notice: null,
  restoreError: null,
  afterSignOut: null,
  consumeAfterSignOut: () => set({ afterSignOut: null }),

  /** App start: never trust stored role data; verify the token with the backend. */
  restore: async () => {
    const version = ++sessionVersion;
    ++profileVersion;
    set({ status: 'restoring', restoreError: null, sessionGeneration: version });
    try {
      const [token, storedArea] = await Promise.all([storage.getToken(), storage.getStoredArea()]);
      if (version !== sessionVersion) return;
      if (!token) {
        activeAccessToken = null;
        set({ status: 'signedOut', user: null });
        return;
      }
      activeAccessToken = token;
      const profile = await getProfile(version);
      if (version !== sessionVersion) return;
      const user = sessionUserFromProfile(profile);
      if (!user) {
        await get().signOut(profile.role === 'admin' ? 'Admin accounts use the Ghar Safar web admin portal.' : null);
        return;
      }
      await storage.saveUser(user, () => version === sessionVersion);
      if (version !== sessionVersion) return;
      set({ status: 'signedIn', user, area: isArea(storedArea) ? storedArea : 'real-estate' });
    } catch (error) {
      if (version !== sessionVersion) return;
      if (is401(error)) {
        await get().signOut('Your session has ended. Please sign in again.');
        return;
      }
      // Network/server failure: keep the stored session and let the user retry.
      set({ restoreError: error instanceof storage.SessionStorageError
        ? error.message : 'Could not verify your session. Check your connection and try again.' });
    }
  },

  /**
   * Stores the backend login response. App restart verifies the profile again.
   */
  signIn: async (response, area) => {
    const role = asBackendRole(response.user.role);
    if (!role || role === 'admin' || !response.accessToken) throw new Error('This account cannot be used in the Ghar Safar app.');
    const version = ++sessionVersion;
    ++profileVersion;
    // A replacement sign-in retires the prior credential before persistence;
    // otherwise a failed save could leave that old token eligible for logout.
    activeAccessToken = null;
    // Retire old role scopes immediately, before the new credentials are saved.
    if (get().status === 'signedIn') set({ status: 'signedOut', user: null, sessionGeneration: version });
    else set({ sessionGeneration: version });
    const provisional: SessionUser = {
      id: String(response.user.id),
      name: response.user.name,
      email: response.user.email,
      phone: response.user.phone,
      role,
      agencyName: response.user.agencyName ?? null,
      city: response.user.city ?? null,
      profileComplete: role !== 'agent' || response.user.profileComplete === true,
    };
    try {
      await storage.saveSession(response.accessToken, provisional, area, () => version === sessionVersion);
    } catch (error) {
      if (version !== sessionVersion) throw new Error('Sign-in was cancelled. Please try again.');
      throw error;
    }
    if (version !== sessionVersion) {
      throw new Error('Sign-in was cancelled. Please try again.');
    }
    activeAccessToken = response.accessToken;
    set({ status: 'signedIn', user: provisional, area, notice: null, restoreError: null });
    return provisional;
  },

  refreshProfile: async () => {
    const update = beginProfileUpdate();
    if (!update) return null;
    const profile: Profile = await getProfile(update.generation);
    if (!isCurrentProfileUpdate(update)) return null;
    const user = sessionUserFromProfile(profile);
    if (!user) {
      await get().signOut();
      return null;
    }
    return await get().setUser(user, update) ? user : null;
  },

  setUser: async (user, update) => {
    if (!update || !isCurrentProfileUpdate(update) || user.id !== update.accountId || !asBackendRole(user.role) || user.role === 'admin') return false;
    await storage.saveUser(user, () => isCurrentProfileUpdate(update));
    if (!isCurrentProfileUpdate(update)) return false;
    set({ user: { ...user, profileComplete: user.role !== 'agent' || isAgentProfileComplete(user) } });
    return true;
  },

  signOut: async (notice = null, then = null) => {
    const token = activeAccessToken;
    activeAccessToken = null;
    const version = ++sessionVersion;
    ++profileVersion;
    // Suppress token reads before notifying UI/cache subscribers.
    const cleanup = storage.clearSession();
    set({ status: 'signedOut', user: null, notice, restoreError: null, afterSignOut: then, sessionGeneration: version });
    privateCacheClearers.forEach((clear) => {
      try { clear(); } catch { /* One cache must not prevent session cleanup. */ }
    });
    // Local logout never waits for the network. The explicit captured token
    // lets the backend revoke the session even after SecureStore is cleared.
    if (token) void logout(token).catch(() => undefined);
    try {
      await cleanup;
    } catch {
      if (version === sessionVersion) {
        set({ notice: 'Signed out for this app session. Secure storage could not be cleared.' });
      }
    }
  },

  clearNotice: () => set({ notice: null }),
}));

// A 401 on an authenticated request: re-verify once with /users/profile; sign out only if that is rejected.
let verifying: number | undefined;
setUnauthorizedHandler((url, generation) => {
  const { status, signOut } = useSession.getState();
  if (generation !== sessionVersion || status !== 'signedIn' || verifying === generation) return;
  if (url === '/users/profile') {
    void signOut('Your session has ended. Please sign in again.');
    return;
  }
  verifying = generation;
  getProfile(generation)
    .catch((error) => {
      if (generation === sessionVersion && useSession.getState().status === 'signedIn' && is401(error)) {
        void signOut('Your session has ended. Please sign in again.');
      }
    })
    .finally(() => {
      if (verifying === generation) verifying = undefined;
    });
}, () => sessionVersion);
