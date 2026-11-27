import { useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Building2, ClipboardList, House, MessageCircle, Search, Tag } from 'lucide-react-native';
import { DiscoveryScreen } from '@/components/marketplace/DiscoveryScreen';
import { QueryEmpty, QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { buyerNotificationsQuery, readBuyerNotifications } from '@/features/buyer/notifications-queries';
import { NOTIFICATION_LABELS, notificationError, notificationHref, type BuyerNotification, type BuyerNotificationType } from '@/features/buyer/notifications';
import { useNotificationsActive } from '@/features/buyer/use-notifications-active';
import { isCurrentBuyerSession, type BuyerSession } from '@/features/buyer/session';
import { messagingAccessLost, messagingTime } from '@/features/buyer/messaging';
import { colors, fonts, tw } from '@/theme/tokens';

const icons: Record<BuyerNotificationType, typeof Bell> = {
  saved_search_match: Search, property_published: House, price_changed: Tag, availability_changed: House,
  conversation_message: MessageCircle, requirement_offer: ClipboardList, project_published: Building2,
};

export function BuyerNotifications({ session }: { session: BuyerSession }) {
  const client = useQueryClient();
  const router = useRouter();
  const active = useNotificationsActive(session);
  const query = useQuery({ ...buyerNotificationsQuery(session), enabled: active });
  const [busy, setBusy] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  function refresh() {
    if (active && !query.isFetching && !submitting.current) { setError(''); void query.refetch({ cancelRefetch: false }); }
  }
  async function markRead(id?: string) {
    if (submitting.current || !active || !isCurrentBuyerSession(session)) return;
    submitting.current = true; setBusy(id ?? 'all'); setError(''); setSuccess('');
    try {
      const saved = await readBuyerNotifications(client, session, id);
      if (saved && mounted.current && isCurrentBuyerSession(session)) setSuccess('Read status saved.');
    } catch (error) {
      if (mounted.current && isCurrentBuyerSession(session)) setError(notificationError(error));
    } finally {
      submitting.current = false;
      if (mounted.current && isCurrentBuyerSession(session)) setBusy(undefined);
    }
  }
  const data = query.data;
  const empty = query.isPending ? <QueryLoading label="Loading notifications…" />
    : query.isError && !data ? <QueryError message={notificationError(query.error)} onRetry={refresh} />
      : <QueryEmpty message="No real-estate notifications yet." />;
  return <DiscoveryScreen title="Notifications" subtitle="Real-estate updates for your buyer account">
    {query.isError && messagingAccessLost(query.error) ? <QueryError message={notificationError(query.error)} onRetry={refresh} /> : (
      <FlatList data={data?.items ?? []} keyExtractor={(item) => item.id} contentContainerStyle={styles.list}
        ListHeaderComponent={<View style={styles.header}>
          {data ? <Text accessibilityLiveRegion="polite" style={styles.heading}>{data.unreadCount} unread notifications</Text> : null}
          <Button label="Mark all as read" variant="outline" disabled={!active || !data?.unreadCount || busy !== undefined} loading={busy === 'all'} onPress={() => void markRead()} />
          {query.isError && data ? <RefreshWarning message="Could not refresh. Read states and unread count may be out of date." onRetry={refresh} /> : null}
          {data?.omittedItems ? <Text style={styles.help}>Some notifications could not be displayed. Pull to refresh the list.</Text> : null}
          {error ? <Notice tone="inlineError">{error}</Notice> : null}
          {success ? <Notice tone="inlineSuccess">{success}</Notice> : null}
        </View>}
        ListEmptyComponent={empty}
        ListFooterComponent={data && data.total > data.items.length ? <Text style={styles.footer}>Showing {data.items.length} of {data.total} notifications. The latest 100 are available.</Text> : undefined}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} colors={[colors.brand600]} />}
        renderItem={({ item }) => <NotificationCard item={item} sessionVersion={session.version} busy={busy} disabled={!active || busy !== undefined}
          onRead={() => void markRead(item.id)} onOpen={() => {
            if (!active || !isCurrentBuyerSession(session)) return;
            const href = notificationHref(item, session.version);
            if (href) router.push(href);
          }} />}
      />
    )}
  </DiscoveryScreen>;
}

function NotificationCard({ item, sessionVersion, busy, disabled, onRead, onOpen }: {
  item: BuyerNotification; sessionVersion: number; busy?: string; disabled: boolean; onRead: () => void; onOpen: () => void;
}) {
  const unread = item.readAt === null;
  const Icon = item.type ? icons[item.type] : Bell;
  const href = notificationHref(item, sessionVersion);
  return <View style={[styles.card, unread && styles.unread]}>
    <View style={styles.row}>
      <Icon size={20} color={colors.brand700} />
      <Text style={styles.state}>{unread ? 'Unread' : item.readAt ? 'Read' : 'Read status unavailable'}</Text>
    </View>
    {item.type ? <Text style={styles.category}>{NOTIFICATION_LABELS[item.type]}</Text> : null}
    {item.title ? <Text accessibilityRole="header" style={styles.heading}>{item.title}</Text> : null}
    {item.message ? <Text style={styles.body}>{item.message}</Text> : null}
    {!item.title && !item.message ? <Text style={styles.help}>Notification content is unavailable.</Text> : null}
    {item.createdAt ? <Text style={styles.help}>{messagingTime(item.createdAt)}</Text> : null}
    {href ? <Button label="View related item" variant="outline" onPress={onOpen} /> : null}
    {unread ? <Button label="Mark as read" variant="outline" loading={busy === item.id} disabled={disabled} onPress={onRead} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: 720, alignSelf: 'center', flexGrow: 1, padding: 16, paddingBottom: 28 },
  header: { gap: 10, marginBottom: 14 }, row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { padding: 16, gap: 10, marginBottom: 12, borderWidth: 1, borderRadius: 16, borderColor: colors.border, backgroundColor: colors.card },
  unread: { borderLeftWidth: 4, borderColor: colors.brand700, backgroundColor: colors.brand50 },
  state: { fontFamily: fonts.bold, color: colors.ink700, fontSize: 13 }, category: { fontFamily: fonts.semibold, color: colors.brand700, fontSize: 12 },
  heading: { fontFamily: fonts.bold, color: colors.ink950, fontSize: 17 }, body: { fontFamily: fonts.regular, color: tw.slate700, fontSize: 14, lineHeight: 22 },
  help: { fontFamily: fonts.regular, color: tw.slate600, fontSize: 12, lineHeight: 18 }, footer: { paddingVertical: 12, fontFamily: fonts.regular, color: tw.slate600, fontSize: 12, textAlign: 'center' },
});
