import { useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { useRootNavigationState, useRouter } from 'expo-router';
import type { NotificationResponse } from 'expo-notifications';
import { useSession } from '@/features/auth/session-store';
import { homeRouteFor } from '@/features/auth/roles';
import { pushAvailable, queueInstallationSync } from '@/features/push/installations';
import { parsePushReference, pushDestination, type PushReference } from '@/features/push/destinations';
import { apiClient, unwrap, type SessionRequestConfig } from '@/lib/api-client';
import { queryClient } from '@/lib/query-client';
import type { BuyerNotification } from '@/features/buyer/notifications';

const tapLifetime = 15 * 60 * 1000;

function refreshInbox() {
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) => queryKey[0] === 'private' &&
      (queryKey.includes('real-estate-notifications') || queryKey.includes('notifications')),
  });
}

export function PushRuntime() {
  const router = useRouter();
  const navigationReady = Boolean(useRootNavigationState()?.key);
  const status = useSession(state => state.status);
  const generation = useSession(state => state.sessionGeneration);
  const [tapRevision, setRevision] = useState(0);
  const pending = useRef<{ reference: PushReference; key: string; expiresAt: number; loginOpened: boolean } | null>(null);
  const consumed = useRef(new Set<string>());

  useEffect(() => {
    if (!pushAvailable()) return;
    const sync = () => queueInstallationSync(useSession.getState().sessionGeneration, true);
    const unsubscribe = useSession.subscribe((next, previous) => {
      if (next.status !== previous.status || next.sessionGeneration !== previous.sessionGeneration) sync();
    });
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    sync();
    return () => {
      unsubscribe();
      foreground.remove();
    };
  }, []);

  useEffect(() => {
    if (!pushAvailable()) return;
    let disposed = false;
    let remove = () => {};
    void import('expo-notifications').then((notifications) => {
      if (disposed) return;
      notifications.setNotificationHandler({
        handleNotification: async notification => {
          const show = Boolean(parsePushReference(notification.request.content.data)) &&
            useSession.getState().status === 'signedIn';
          return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
        },
      });
      const received = notifications.addNotificationReceivedListener((notification) => {
        if (parsePushReference(notification.request.content.data)) refreshInbox();
      });
      const receiveTap = (response: NotificationResponse) => {
        if (response.actionIdentifier !== notifications.DEFAULT_ACTION_IDENTIFIER) return;
        const reference = parsePushReference(response.notification.request.content.data);
        if (!reference) return;
        const key = `${reference.feed}:${reference.notificationId}`;
        if (consumed.current.has(key) || pending.current?.key === key) return;
        pending.current = { reference, key, expiresAt: Date.now() + tapLifetime, loginOpened: false };
        setRevision(revision => revision + 1);
      };
      const taps = notifications.addNotificationResponseReceivedListener(receiveTap);
      const last = notifications.getLastNotificationResponse();
      if (last) receiveTap(last);
      remove = () => { received.remove(); taps.remove(); notifications.setNotificationHandler(null); };
    }).catch(() => undefined);
    return () => { disposed = true; remove(); };
  }, []);

  useEffect(() => {
    const tap = pending.current;
    if (!tap || !navigationReady || status === 'restoring') return;
    const consume = () => {
      if (pending.current !== tap) return;
      pending.current = null;
      if (consumed.current.size >= 100) consumed.current.clear();
      consumed.current.add(tap.key);
      void import('expo-notifications').then((notifications) => {
        const data = notifications.getLastNotificationResponse()?.notification.request.content.data;
        const last = parsePushReference(data);
        if (last && `${last.feed}:${last.notificationId}` === tap.key) notifications.clearLastNotificationResponse();
      }).catch(() => undefined);
    };
    if (tap.expiresAt <= Date.now()) {
      consume();
      return;
    }
    if (status === 'signedOut') {
      if (!tap.loginOpened) {
        tap.loginOpened = true;
        router.push(tap.reference.area === 'care' ? '/care-login' : '/login');
      }
      return;
    }
    const session = useSession.getState();
    if (!session.user) return;
    const user = session.user;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && pending.current === tap &&
      useSession.getState().sessionGeneration === generation && useSession.getState().user?.id === user.id;
    const config: SessionRequestConfig = { signal: controller.signal, sessionGeneration: generation };
    const { feed, notificationId } = tap.reference;
    const unavailable = () => {
      Alert.alert('Notification unavailable', 'This notification could not be opened for your current account.');
      router.replace(homeRouteFor(user, session.area) ?? '/home');
    };
    void unwrap<BuyerNotification & { link?: string | null }>(
      apiClient.post(`/notifications/push/${feed}/${notificationId}/open`, undefined, config),
    ).then((record) => {
      if (!current()) return;
      const route = pushDestination(tap.reference, record, user);
      consume();
      refreshInbox();
      if (route) router.push(route);
      else unavailable();
    }).catch(() => {
      if (current()) { consume(); unavailable(); }
    });
    return () => controller.abort();
  }, [generation, navigationReady, router, status, tapRevision]);
  return null;
}
