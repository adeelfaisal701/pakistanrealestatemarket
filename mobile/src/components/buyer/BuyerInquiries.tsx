import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { DiscoveryScreen } from '@/components/marketplace/DiscoveryScreen';
import { QueryEmpty, QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { Button } from '@/components/ui/Button';
import { inquiriesQuery } from '@/features/buyer/messaging-queries';
import { messagingError, messagingTime, type BuyerConversation } from '@/features/buyer/messaging';
import { buyerConversationHref } from '@/features/buyer/routes';
import type { BuyerSession } from '@/features/buyer/session';
import { useMessagingActive } from '@/features/buyer/use-messaging-active';
import { propertyHref } from '@/features/marketplace/routes';
import { formatPKR } from '@/features/marketplace/format';
import { colors, fonts, tw } from '@/theme/tokens';

export function BuyerInquiries({ session, inbox = false }: { session: BuyerSession; inbox?: boolean }) {
  const router = useRouter();
  const active = useMessagingActive(session, 'inquiries');
  const query = useQuery({ ...inquiriesQuery(session), enabled: active, refetchInterval: active ? 5000 : false, refetchIntervalInBackground: false });
  const refresh = () => { if (active && !query.isFetching) void query.refetch({ cancelRefetch: false }); };
  const empty = query.isPending ? <QueryLoading label={inbox ? 'Loading inbox…' : 'Loading inquiries…'} />
    : query.isError && !query.data ? <QueryError message={messagingError(query.error)} onRetry={refresh} />
      : <QueryEmpty message={inbox ? 'Your inbox is empty.' : 'You have no account inquiries yet.'} />;

  return (
    <DiscoveryScreen title={inbox ? 'Inbox' : 'Your inquiries'} subtitle="Property conversations with agents">
      <FlatList data={query.data ?? []} keyExtractor={(item) => item.id} contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.space} />}
        ListHeaderComponent={<View style={styles.header}>
          <Text style={styles.body}>Continue your property conversations. Showing up to 200 recent conversations.</Text>
          {query.isError && query.data ? <RefreshWarning onRetry={refresh} /> : null}
        </View>}
        ListEmptyComponent={empty}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} colors={[colors.brand600]} />}
        renderItem={({ item }) => <InquiryCard item={item} inbox={inbox}
          onOpen={() => router.push(buyerConversationHref(item.id, session.version))}
          onProperty={item.propertyId ? () => router.push(propertyHref(item.propertyId!, item.property?.title)) : undefined} />}
      />
    </DiscoveryScreen>
  );
}

function InquiryCard({ item, inbox, onOpen, onProperty }: { item: BuyerConversation; inbox: boolean; onOpen: () => void; onProperty?: () => void }) {
  const property = item.property;
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>{property?.title || 'Property unavailable'}</Text>
      <Text style={styles.body}>Property agent</Text>
      {property?.location ? <Text style={styles.body}>{[property.location.area, property.location.city].filter(Boolean).join(', ')}</Text> : null}
      {property?.price !== undefined ? <Text style={styles.body}>{formatPKR(property.price)}</Text> : null}
      {item.status ? <Text style={styles.body}>Conversation {item.status}</Text> : null}
      {item.latestMessagePreview ? <Text numberOfLines={2} style={styles.preview}>{item.latestMessagePreview}</Text> : null}
      {item.lastMessageAt ? <Text style={styles.body}>{messagingTime(item.lastMessageAt)}</Text> : null}
      {item.unreadMessages !== undefined ? <Text accessibilityLabel={`${item.unreadMessages} unread messages`} style={styles.unread}>{item.unreadMessages} unread</Text> : null}
      <Button label={inbox ? 'Open conversation' : 'Continue conversation'} onPress={onOpen} />
      {onProperty ? <Button label="View property" variant="outline" onPress={onProperty} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: 720, alignSelf: 'center', flexGrow: 1, padding: 16, paddingBottom: 28 },
  header: { gap: 8, marginBottom: 12 }, space: { height: 12 },
  card: { padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, gap: 8 },
  heading: { color: colors.ink950, fontFamily: fonts.bold, fontSize: 17 },
  body: { color: tw.slate600, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18 },
  preview: { color: colors.ink700, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  unread: { color: colors.brand700, fontFamily: fonts.semibold, fontSize: 12 },
});
