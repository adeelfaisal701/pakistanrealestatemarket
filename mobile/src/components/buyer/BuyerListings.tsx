import { useState, type ReactNode } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react-native';
import { DiscoveryScreen } from '@/components/marketplace/DiscoveryScreen';
import { PropertyListCard } from '@/components/marketplace/PropertyListCard';
import { QueryEmpty, QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { Button } from '@/components/ui/Button';
import { SelectField } from '@/components/ui/SelectField';
import { recommendationsQuery, savedPropertiesQuery, savedPropertyIdsQuery } from '@/features/buyer/saved-queries';
import type { SavedPropertySort } from '@/features/buyer/saved-api';
import type { BuyerSession } from '@/features/buyer/session';
import { getApiErrorMessage } from '@/lib/api-client';
import { colors, fonts, tw } from '@/theme/tokens';
import type { MarketplaceProperty } from '@/types/marketplace';

const sortLabels: Record<SavedPropertySort, string> = {
  recent: 'Recently saved', price_asc: 'Price: low to high', price_desc: 'Price: high to low',
};
const sortOptions = Object.entries(sortLabels).map(([value, label]) => ({ value, label }));

export function BuyerSavedProperties({ session }: { session: BuyerSession }) {
  const [sort, setSort] = useState<SavedPropertySort>('recent');
  const client = useQueryClient();
  const query = useQuery(savedPropertiesQuery(session, sort));
  const retry = () => void query.refetch();
  const savedCount = query.data?.total ?? query.data?.items.length ?? 0;

  function refresh() {
    retry();
    void client.invalidateQueries({ queryKey: savedPropertyIdsQuery(session).queryKey });
  }

  return (
    <DiscoveryScreen title="Saved Properties" subtitle="Your favourite homes, all in one place">
      <Listings
        properties={query.data?.items.map((item) => item.property)} error={query.error} loading={query.isPending}
        refreshing={query.isRefetching} retry={retry} refresh={refresh} savedInList
        loadingLabel="Loading saved properties…" emptyLabel="No saved listings are currently available. Tap the heart on a listing to save it."
        header={(
          <View style={styles.savedHeader}>
            <View style={styles.savedSummary}>
              <View style={styles.savedIcon}><Heart size={19} color={colors.brand700} fill={colors.brand100} /></View>
              <View style={styles.savedCopy}>
                <Text style={styles.savedTitle}>{savedCount} saved {savedCount === 1 ? 'property' : 'properties'}</Text>
                <Text style={styles.savedSubtitle}>Tap the heart to remove a listing from this collection.</Text>
              </View>
            </View>
            <SelectField label="Sort by" value={sort} options={sortOptions} onChange={(value) => setSort(value as SavedPropertySort)} />
          </View>
        )}
      />
    </DiscoveryScreen>
  );
}

export function BuyerRecommendations({ session }: { session: BuyerSession }) {
  const query = useQuery(recommendationsQuery(session));
  const retry = () => void query.refetch();

  return (
    <DiscoveryScreen title="Recommendations">
      <Listings
        properties={query.data?.items} error={query.error} loading={query.isPending} refreshing={query.isRefetching} retry={retry} refresh={retry}
        loadingLabel="Loading recommendations…" emptyLabel="There are no recommendations available right now."
        header={query.data?.personalized ? <Text style={styles.label}>Personalized recommendations</Text> : null}
      />
    </DiscoveryScreen>
  );
}

function Listings({ properties, error, loading, refreshing, retry, refresh, savedInList, loadingLabel, emptyLabel, header }: {
  properties?: MarketplaceProperty[];
  error: unknown;
  loading: boolean;
  refreshing: boolean;
  retry: () => void;
  refresh: () => void;
  savedInList?: boolean;
  loadingLabel: string;
  emptyLabel: string;
  header?: ReactNode;
}) {
  const router = useRouter();
  const empty = loading ? <QueryLoading label={loadingLabel} />
    : error && !properties ? <QueryError message={getApiErrorMessage(error)} onRetry={retry} />
      : <View style={styles.emptyState}>
        {savedInList ? <View style={styles.emptyHeart}><Heart size={28} color={colors.brand600} /></View> : null}
        <QueryEmpty message={emptyLabel} />
        <Button label="Browse properties" onPress={() => router.push('/properties')} />
      </View>;

  return (
    <FlatList
      contentContainerStyle={styles.list} data={properties ?? []} keyExtractor={(item) => item.id}
      renderItem={({ item }) => <PropertyListCard property={item} savedInList={savedInList} />}
      ItemSeparatorComponent={() => <View style={styles.space} />}
      ListHeaderComponent={<View style={styles.header}>{header}{error && properties ? <RefreshWarning onRetry={retry} /> : null}</View>}
      ListEmptyComponent={empty}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.brand600]} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: 720, alignSelf: 'center', flexGrow: 1, padding: 14, paddingBottom: 32 },
  space: { height: 14 },
  header: { gap: 10, marginBottom: 14 },
  label: { fontFamily: fonts.semibold, color: tw.slate700, fontSize: 14 },
  savedHeader: { gap: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: '#ffffff', padding: 14 },
  savedSummary: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  savedIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand50 },
  savedCopy: { flex: 1, minWidth: 0 },
  savedTitle: { fontFamily: fonts.extrabold, fontSize: 16, color: colors.ink700 },
  savedSubtitle: { marginTop: 2, fontFamily: fonts.regular, fontSize: 11, lineHeight: 16, color: tw.slate500 },
  emptyState: { gap: 8 },
  emptyHeart: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: 20, backgroundColor: colors.brand50 },
});
