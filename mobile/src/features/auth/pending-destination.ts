import type { Href } from 'expo-router';
import { currentAgentSession } from '@/features/agent/session';
import { currentBuyerSession } from '@/features/buyer/session';
import { currentCareSession } from '@/features/property-care/session';
import { onSignOut, useSession } from './session-store';
import {
  normalizeInboundWebsiteUrl,
  resolveProtectedDestination,
  type InboundWebsiteNormalization,
  type ProtectedDestination,
  type ProtectedLoginRoute,
  type ProtectedRole,
} from './protected-destination';

export const PENDING_DESTINATION_TTL_MS = 15 * 60 * 1000;

type AuthBinding =
  | { kind: 'restore'; generation: number }
  | { kind: 'next-sign-in'; generation: number };

interface PendingDestination {
  id: number;
  destination: ProtectedDestination;
  requiredRole: ProtectedRole;
  loginRoute: ProtectedLoginRoute;
  createdAt: number;
  expiresAt: number;
  binding: AuthBinding;
  lease?: string;
}

export type PendingPreservationResult = Exclude<InboundWebsiteNormalization, { kind: 'protected' }> | {
  kind: 'pending';
  requestId: number;
  requiredRole: ProtectedRole;
  loginRoute: ProtectedLoginRoute;
} | { kind: 'not-pending'; reason: 'already-signed-in' };

export type PendingRestoration =
  | { kind: 'none' }
  | { kind: 'discarded'; reason: 'expired' | 'stale-authentication' | 'invalid-destination' | 'wrong-role' | 'profile-incomplete' | 'session-unavailable' }
  | { kind: 'navigate'; ticket: string; route: Href };

let serial = 0;
let pending: PendingDestination | undefined;
let revision = 0;
const listeners = new Set<() => void>();

function publish() {
  revision += 1;
  listeners.forEach((listener) => listener());
}

function removePending() {
  if (!pending) return;
  pending = undefined;
  publish();
}

export function clearPendingDestination() {
  removePending();
}

export function hasPendingDestination() {
  return pending !== undefined;
}

export function subscribePendingDestination(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPendingDestinationRevision() {
  return revision;
}

/**
 * Validates an external website URL and binds its allowlisted destination to
 * the restore already in progress or to the next sign-in generation.
 */
export function preservePendingDestination(input: string, now = Date.now()): PendingPreservationResult {
  const normalized = normalizeInboundWebsiteUrl(input);
  if (normalized.kind !== 'protected') {
    // A new invalid/public/browser-only intent must not leave an older private
    // destination waiting to surprise the user after authentication.
    removePending();
    return normalized;
  }

  const state = useSession.getState();
  if (state.status === 'signedIn') {
    removePending();
    return { kind: 'not-pending', reason: 'already-signed-in' };
  }

  const binding: AuthBinding = state.status === 'restoring'
    ? { kind: 'restore', generation: state.sessionGeneration }
    : { kind: 'next-sign-in', generation: state.sessionGeneration };
  pending = {
    id: ++serial,
    destination: normalized.destination,
    requiredRole: normalized.requiredRole,
    loginRoute: normalized.loginRoute,
    createdAt: now,
    expiresAt: now + PENDING_DESTINATION_TTL_MS,
    binding,
  };
  publish();
  return {
    kind: 'pending',
    requestId: pending.id,
    requiredRole: pending.requiredRole,
    loginRoute: pending.loginRoute,
  };
}

function expectedGeneration(item: PendingDestination) {
  return item.binding.kind === 'restore' ? item.binding.generation : item.binding.generation + 1;
}

function discard(reason: Extract<PendingRestoration, { kind: 'discarded' }>['reason']): PendingRestoration {
  removePending();
  return { kind: 'discarded', reason };
}

/** Atomically leases one valid route so repeated auth callbacks cannot navigate twice. */
export function beginPendingDestinationRestoration(now = Date.now()): PendingRestoration {
  const item = pending;
  if (!item || item.lease) return { kind: 'none' };
  if (now > item.expiresAt || now < item.createdAt) return discard('expired');

  const state = useSession.getState();
  if (state.status !== 'signedIn' || !state.user) return { kind: 'none' };
  if (state.sessionGeneration !== expectedGeneration(item)) return discard('stale-authentication');
  if (state.user.role !== item.requiredRole) return discard('wrong-role');

  const resolution = resolveProtectedDestination(item.destination, {
    user: state.user,
    buyerSession: currentBuyerSession(),
    careSession: currentCareSession(),
    agentSession: currentAgentSession(),
  });
  if (resolution.kind === 'discarded') return discard(resolution.reason);

  item.lease = `${item.id}:${state.sessionGeneration}:${state.user.id}`;
  publish();
  return { kind: 'navigate', ticket: item.lease, route: resolution.route };
}

/** A dispatched replace consumes the route; a failed dispatch invalidates it safely. */
export function finishPendingDestinationRestoration(ticket: string, _navigated: boolean) {
  if (pending?.lease !== ticket) return false;
  removePending();
  return true;
}

// Explicit sign-out is already the central account/cache invalidation point.
onSignOut(clearPendingDestination);

useSession.subscribe((state) => {
  const item = pending;
  if (!item || item.lease) return;

  if (item.binding.kind === 'restore') {
    if (state.status === 'restoring') {
      // A retry starts a fresh verified restore generation.
      item.binding.generation = state.sessionGeneration;
      return;
    }
    if (state.status === 'signedOut') {
      // No stored session: bind exactly to the next interactive sign-in.
      item.binding = { kind: 'next-sign-in', generation: state.sessionGeneration };
      return;
    }
    if (state.sessionGeneration !== item.binding.generation) removePending();
    return;
  }

  const expected = item.binding.generation + 1;
  if (state.status === 'restoring') {
    removePending();
    return;
  }
  if (state.status === 'signedOut') {
    // signIn publishes its new generation before its serialized credential
    // write completes. Explicit logout clears through onSignOut above.
    if (state.sessionGeneration !== item.binding.generation && state.sessionGeneration !== expected) removePending();
    return;
  }
  if (state.sessionGeneration !== expected) removePending();
});
