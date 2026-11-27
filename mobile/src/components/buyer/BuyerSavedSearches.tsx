import { useRef, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DiscoveryScreen } from '@/components/marketplace/DiscoveryScreen';
import { QueryEmpty, QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { savedSearchEditorHref } from '@/features/buyer/routes';
import { changeSavedSearch, savedSearchesQuery } from '@/features/buyer/saved-queries';
import { savedSearchHref, type SavedSearch } from '@/features/buyer/saved-search';
import { isCurrentBuyerSession, type BuyerSession } from '@/features/buyer/session';
import { formatPKR } from '@/features/marketplace/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { colors, fonts, tw } from '@/theme/tokens';

export function BuyerSavedSearches({ session }: { session: BuyerSession }) {
  const router = useRouter();
  const client = useQueryClient();
  const query = useQuery(savedSearchesQuery(session));
  const confirming = useRef(false);
  const [deleting, setDeleting] = useState<string>();
  const [deleteError, setDeleteError] = useState('');
  const retry = () => void query.refetch();

  function confirmDelete(search: SavedSearch) {
    if (confirming.current || !isCurrentBuyerSession(session)) return;
    confirming.current = true;
    const reset = () => { confirming.current = false; };
    Alert.alert('Delete saved search?', 'This will remove the saved search and its alert settings.', [
      { text: 'Cancel', style: 'cancel', onPress: reset },
      { text: 'Delete', style: 'destructive', onPress: () => void remove(search.id) },
    ], { cancelable: true, onDismiss: reset });
  }

  async function remove(id: string) {
    if (!isCurrentBuyerSession(session)) return;
    setDeleting(id);
    setDeleteError('');
    try {
      await changeSavedSearch(client, session, { action: 'delete', id });
    } catch (error) {
      if (isCurrentBuyerSession(session)) setDeleteError(getApiErrorMessage(error));
    } finally {
      confirming.current = false;
      if (isCurrentBuyerSession(session)) setDeleting(undefined);
    }
  }

  return (
    <DiscoveryScreen title="Saved searches">
      <FlatList
        contentContainerStyle={styles.list} data={query.data ?? []} keyExtractor={(item) => item.id}
        ItemSeparatorComponent={() => <View style={styles.space} />}
        ListHeaderComponent={(
          <View style={styles.header}>
            <Button label="New saved search" disabled={Boolean(deleting)} onPress={() => router.push(savedSearchEditorHref())} />
            {deleteError ? <Notice tone="inlineError">{deleteError}</Notice> : null}
            {query.isRefetchError ? <RefreshWarning onRetry={retry} /> : null}
          </View>
        )}
        ListEmptyComponent={query.isPending ? <QueryLoading label="Loading saved searches…" />
          : query.isLoadingError ? <QueryError message={getApiErrorMessage(query.error)} onRetry={retry} />
            : <QueryEmpty message="No saved searches yet. Create one to reuse your search criteria." />}
        renderItem={({ item }) => (
          <SearchCard search={item} deleting={deleting === item.id} disabled={Boolean(deleting)}
            onOpen={() => router.push(savedSearchHref(item.filters, session.version))}
            onEdit={() => router.push(savedSearchEditorHref(item.id))}
            onDelete={() => confirmDelete(item)} />
        )}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={retry} colors={[colors.brand600]} />}
      />
    </DiscoveryScreen>
  );
}

export function SearchCard({ search, disabled, deleting, onOpen, onEdit, onDelete }: {
  search: SavedSearch;
  disabled: boolean;
  deleting: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { city, area, propertyType, purpose, minPrice, maxPrice, minArea, maxArea, areaUnit, bedrooms } = search.filters;
  const place = [area, city].filter(Boolean).join(', ');
  const price = [minPrice && `from ${formatPKR(Number(minPrice))}`, maxPrice && `up to ${formatPKR(Number(maxPrice))}`].filter(Boolean).join(' ');
  const size = [minArea && `from ${minArea}`, maxArea && `up to ${maxArea}`].filter(Boolean).join(' ');
  const criteria = [propertyType, purpose, price && `Price ${price}`, size ? `Area ${size}${areaUnit ? ` ${areaUnit}` : ''}` : areaUnit, bedrooms && `${bedrooms} bedrooms`].filter(Boolean);

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.name}>{search.name}</Text>
      <Text style={styles.body}>{place || 'Any location'}</Text>
      {criteria.length ? <Text style={styles.body}>{criteria.join(' · ')}</Text> : null}
      <Text style={styles.accent}>{search.matchCount} {search.matchCount === 1 ? 'match' : 'matches'}</Text>
      {search.frequency ? <Text style={styles.body}>Alerts {search.alertsEnabled && search.frequency !== 'off' ? 'on' : 'off'} · Frequency {search.frequency}</Text> : null}
      {search.createdAt ? <Text style={styles.body}>Created {new Date(search.createdAt).toLocaleDateString()}</Text> : null}
      {search.lastAlertAt ? <Text style={styles.body}>Last alert {new Date(search.lastAlertAt).toLocaleDateString()}</Text> : null}
      <Button label="View matches" onPress={onOpen} />
      <View style={styles.actions}>
        <Button label="Edit" variant="outline" disabled={disabled} onPress={onEdit} style={styles.action} />
        <Button label="Delete" variant="outline" disabled={disabled} loading={deleting} onPress={onDelete} style={styles.action} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: 720, alignSelf: 'center', flexGrow: 1, padding: 16, paddingBottom: 28 },
  header: { gap: 10, marginBottom: 14 },
  space: { height: 12 },
  card: { padding: 16, gap: 9, borderRadius: 16, borderColor: colors.border, borderWidth: 1, backgroundColor: colors.card },
  name: { color: colors.ink950, fontFamily: fonts.bold, fontSize: 18 },
  body: { color: tw.slate600, fontFamily: fonts.regular, fontSize: 14 },
  accent: { color: colors.brand700, fontFamily: fonts.bold, fontSize: 14 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
});
