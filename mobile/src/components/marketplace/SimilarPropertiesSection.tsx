import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { QueryEmpty, QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { SimilarPropertyCard } from '@/components/marketplace/SimilarPropertyCard';
import {
  fetchSimilarProperties,
  similarPropertiesQueryKey,
} from '@/features/property-details/similar-properties';
import { getApiErrorMessage } from '@/lib/api-client';
import { queryPresentation } from '@/lib/query-presentation';
import type { MarketplaceProperty } from '@/types/marketplace';
import { colors, fonts, tw } from '@/theme/tokens';

export function SimilarPropertiesSection({ property }: { property: MarketplaceProperty }) {
  const router = useRouter();
  const query = useQuery({
    queryKey: similarPropertiesQueryKey(property),
    queryFn: () => fetchSimilarProperties(property),
  });
  const presentation = queryPresentation({
    isPending: query.isPending,
    isError: query.isError,
    isRefetchError: query.isRefetchError,
    hasData: query.data !== undefined,
  });
  const properties = query.data ?? [];

  return (
    <View style={styles.section}>
      <View style={styles.headingRow}>
        <View style={styles.headingText}>
          <Text accessibilityRole="header" style={styles.heading}>Similar Properties</Text>
          <Text style={styles.subtitle}>Published listings in a similar locality, type and price range.</Text>
        </View>
        <Pressable accessibilityRole="link" accessibilityLabel="Browse all property listings" onPress={() => router.push('/properties')} hitSlop={8} style={styles.browse}>
          <Text style={styles.browseText}>Browse all listings</Text>
        </Pressable>
      </View>
      {presentation.showRefreshWarning ? (
        <RefreshWarning message="Similar properties could not be refreshed. Showing the last available results." onRetry={() => void query.refetch()} />
      ) : null}
      {presentation.showLoading ? (
        <QueryLoading label="Loading similar properties…" />
      ) : presentation.showBlockingError ? (
        <QueryError message={`Similar properties could not be loaded: ${getApiErrorMessage(query.error)}`} onRetry={() => void query.refetch()} />
      ) : properties.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={272}
          decelerationRate="fast"
          contentContainerStyle={styles.cards}
        >
          {properties.map((candidate) => <SimilarPropertyCard key={candidate.id} property={candidate} />)}
        </ScrollView>
      ) : (
        <QueryEmpty message="No similar published listings are available right now." />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 24 },
  headingRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, marginBottom: 14 },
  headingText: { flex: 1, minWidth: 0 },
  heading: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink700 },
  subtitle: { marginTop: 4, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: tw.slate500 },
  browse: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  browseText: { fontFamily: fonts.bold, fontSize: 14, color: tw.emerald700 },
  cards: { gap: 12, paddingHorizontal: 16, paddingBottom: 2 },
});
