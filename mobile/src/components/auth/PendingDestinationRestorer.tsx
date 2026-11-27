import { useEffect, useState, useSyncExternalStore } from 'react';
import { Redirect, useRouter, type Href } from 'expo-router';
import {
  beginPendingDestinationRestoration,
  finishPendingDestinationRestoration,
  getPendingDestinationRevision,
  hasPendingDestination,
  subscribePendingDestination,
} from '@/features/auth/pending-destination';
import { useSession } from '@/features/auth/session-store';

/** Runs only at the existing signed-in entry redirect, after guards have updated. */
export function PendingDestinationRestorer({ fallback }: { fallback: Href }) {
  const router = useRouter();
  const status = useSession((state) => state.status);
  const user = useSession((state) => state.user);
  const sessionGeneration = useSession((state) => state.sessionGeneration);
  const revision = useSyncExternalStore(
    subscribePendingDestination,
    getPendingDestinationRevision,
    getPendingDestinationRevision,
  );
  const [navigating, setNavigating] = useState(false);

  useEffect(() => {
    if (status !== 'signedIn' || !user || navigating || !hasPendingDestination()) return;
    const restoration = beginPendingDestinationRestoration();
    if (restoration.kind !== 'navigate') return;

    setNavigating(true);
    let dispatched = false;
    try {
      router.replace(restoration.route);
      dispatched = true;
    } catch {
      // A rejected navigation dispatch invalidates the one-shot destination.
    } finally {
      finishPendingDestinationRestoration(restoration.ticket, dispatched);
      if (!dispatched) setNavigating(false);
    }
  }, [navigating, revision, router, sessionGeneration, status, user]);

  if (navigating || hasPendingDestination()) return null;
  return <Redirect href={fallback} />;
}
