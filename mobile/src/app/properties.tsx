import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Heart,
  Home,
  House,
  MapPin,
  Search,
  SlidersHorizontal,
  Store,
  X,
} from 'lucide-react-native';
import { MarketplaceBrowseDock, MarketplaceBrowseHeader } from '@/components/marketplace/MarketplaceBrowse';
import { PropertyListCard } from '@/components/marketplace/PropertyListCard';
import { SelectField } from '@/components/ui/SelectField';
import { fetchPublicPropertiesPage } from '@/features/marketplace/api';
import { laterHref } from '@/features/marketplace/later';
import { openHomeMaintenance } from '@/features/navigation/corrections';
import { savedSearchEditorHref } from '@/features/buyer/routes';
import { currentBuyerSession } from '@/features/buyer/session';
import {
  BEDROOM_OPTIONS,
  EMPTY_FIELDS,
  FEATURE_OPTIONS,
  INVALID_NUMBER_MESSAGE,
  LISTING_TYPE_OPTIONS,
  LISTING_UNIT_OPTIONS,
  PURPOSE_OPTIONS,
  SORT_OPTIONS,
  describeListingSearch,
  fieldsFromParams,
  invalidNumber,
  searchSummary,
  toQueryParams,
  type SearchFields,
} from '@/features/marketplace/search';
import { getApiErrorMessage } from '@/lib/api-client';
import { marketplace as theme } from '@/theme/marketplace';
import { colors, fonts, tw } from '@/theme/tokens';

type NumberField = 'minPrice' | 'maxPrice' | 'minArea' | 'maxArea';

const QUICK_TYPES = [
  { label: 'All', value: '', icon: Home },
  { label: 'Houses', value: 'House', icon: House },
  { label: 'Plots', value: 'Plot', icon: MapPin },
  { label: 'Apartments', value: 'Flat', icon: Building2 },
  { label: 'Commercial', value: 'Commercial', icon: Store },
] as const;

function TextField({ label, value, onChange, placeholder, numeric, error }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; numeric?: boolean; error?: string }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={tw.slate400}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        style={[styles.fieldInput, error ? styles.invalidField : null]}
      />
      {error ? <Text accessibilityRole="alert" style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

/** Existing server-backed property discovery with a native marketplace presentation. */
export default function PropertiesScreen() {
  const params = useLocalSearchParams<Record<string, string>>();
  const initial = fieldsFromParams(params);
  const requestedPage = Number(params.page);
  const initialPage = Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1;
  return <PropertySearch key={JSON.stringify([initial, initialPage])} initial={initial} initialPage={initialPage} />;
}

function PropertySearch({ initial, initialPage }: { initial: SearchFields; initialPage: number }) {
  const router = useRouter();
  const [fields, setFields] = useState<SearchFields>(initial);
  const [applied, setApplied] = useState<SearchFields>(initial);
  const [page, setPage] = useState(initialPage);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<NumberField, string>>>({});
  const [refreshing, setRefreshing] = useState(false);
  const listRef = useRef<FlatList>(null);

  const queryParams = toQueryParams(applied, page);
  const query = useQuery({
    queryKey: ['properties', 'search', queryParams],
    queryFn: () => fetchPublicPropertiesPage(queryParams),
  });
  const data = query.data;
  const pagination = data?.pagination;

  useEffect(() => {
    if (!data) return;
    const lastPage = Math.max(data.pagination.totalPages, 1);
    if (page <= lastPage) return;
    const timer = setTimeout(() => setPage(lastPage), 0);
    return () => clearTimeout(timer);
  }, [data, page]);

  const update = (key: keyof SearchFields, value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
    if (key in errors) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const apply = (next: SearchFields) => {
    setApplied(next);
    setPage(1);
    setFiltersOpen(false);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const handleSearch = () => {
    const nextErrors: Partial<Record<NumberField, string>> = {};
    (['minPrice', 'maxPrice', 'minArea', 'maxArea'] as const).forEach((key) => {
      if (invalidNumber(fields[key])) nextErrors[key] = INVALID_NUMBER_MESSAGE;
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    apply(fields);
  };

  const clearFilters = () => {
    const cleared = { ...EMPTY_FIELDS };
    setFields(cleared);
    setErrors({});
    apply(cleared);
  };

  const applyType = (propertyType: string) => {
    const next = { ...applied, propertyType };
    setFields((current) => ({ ...current, propertyType }));
    apply(next);
  };

  const applySort = (sortBy: string) => {
    const next = { ...applied, sortBy };
    setFields((current) => ({ ...current, sortBy }));
    apply(next);
  };

  const goToPage = (target: number) => {
    if (!pagination || target < 1 || target > pagination.totalPages || target === page) return;
    setPage(target);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await query.refetch();
    } finally {
      setRefreshing(false);
    }
  };


  const heading = describeListingSearch(applied);
  const firstLoad = query.isPending;
  const blockingError = query.isError && !data;
  const inlineError = query.isError && Boolean(data);
  const properties = data?.properties ?? [];
  const locationLabel = applied.city || 'Pakistan';

  const filterModal = filtersOpen ? (
    <Modal visible animationType="slide" onRequestClose={() => setFiltersOpen(false)}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.modalSafe}>
        <KeyboardAvoidingView style={styles.modalSafe} behavior="height">
          <View style={styles.modalHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close filters" onPress={() => setFiltersOpen(false)} style={styles.modalIconButton}>
              <X size={25} color={colors.ink700} />
            </Pressable>
            <Text accessibilityRole="header" style={styles.modalTitle}>Filters</Text>
            <Pressable accessibilityRole="button" onPress={clearFilters} style={styles.resetButton}>
              <Text style={styles.resetText}>Clear Filters</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.filterContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.filterSection}>
              <Text style={styles.filterTitle}>Buy or Rent</Text>
              <View style={styles.choiceRow}>
                {PURPOSE_OPTIONS.map((option) => {
                  const selected = fields.purpose === option.value;
                  return (
                    <Pressable key={option.value || 'all'} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => update('purpose', option.value)} style={[styles.choice, selected && styles.choiceSelected]}>
                      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{option.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.filterSection}>
              <Text style={styles.filterTitle}>Property Type</Text>
              <View style={styles.choiceRow}>
                {LISTING_TYPE_OPTIONS.map((option) => {
                  const selected = fields.propertyType === option.value;
                  return (
                    <Pressable key={option.value || 'any'} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => update('propertyType', option.value)} style={[styles.choice, selected && styles.choiceSelected]}>
                      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{option.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.filterSection}>
              <Text style={styles.filterTitle}>Location</Text>
              <View style={styles.formRow}>
                <TextField label="City" value={fields.city} onChange={(value) => update('city', value)} placeholder="Any city" />
                <TextField label="Area or society" value={fields.keyword} onChange={(value) => update('keyword', value)} placeholder="Any area" />
              </View>
            </View>

            <View style={styles.filterSection}>
              <Text style={styles.filterTitle}>Price Range</Text>
              <View style={styles.formRow}>
                <TextField numeric label="Min price (PKR)" value={fields.minPrice} onChange={(value) => update('minPrice', value)} placeholder="Minimum" error={errors.minPrice} />
                <TextField numeric label="Max price (PKR)" value={fields.maxPrice} onChange={(value) => update('maxPrice', value)} placeholder="Maximum" error={errors.maxPrice} />
              </View>
            </View>

            <View style={styles.filterSection}>
              <Text style={styles.filterTitle}>Area Range</Text>
              <View style={styles.formRow}>
                <TextField numeric label="Min area" value={fields.minArea} onChange={(value) => update('minArea', value)} placeholder="Minimum" error={errors.minArea} />
                <TextField numeric label="Max area" value={fields.maxArea} onChange={(value) => update('maxArea', value)} placeholder="Maximum" error={errors.maxArea} />
              </View>
              <SelectField label="Area unit" value={fields.areaUnit} options={LISTING_UNIT_OPTIONS} onChange={(value) => update('areaUnit', value)} />
            </View>

            <View style={styles.filterSection}>
              <Text style={styles.filterTitle}>More Options</Text>
              <View style={styles.formRow}>
                <SelectField label="Bedrooms" value={fields.bedrooms} options={BEDROOM_OPTIONS} onChange={(value) => update('bedrooms', value)} />
                <SelectField label="Feature" value={fields.feature} options={FEATURE_OPTIONS} onChange={(value) => update('feature', value)} />
              </View>
              <SelectField label="Sort by" value={fields.sortBy} options={SORT_OPTIONS} onChange={(value) => update('sortBy', value)} />
            </View>
          </ScrollView>

          <View style={styles.modalActionBar}>
            <Pressable accessibilityRole="button" onPress={handleSearch} style={styles.applyButton}>
              <Text style={styles.applyText}>Apply / Search</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  ) : null;

  const header = (
    <View style={styles.header}>
      <View style={styles.searchBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Search properties" onPress={handleSearch} style={styles.searchIcon}><Search size={21} color={theme.primary} /></Pressable>
        <TextInput
          accessibilityLabel="Search by location or society"
          value={fields.keyword}
          onChangeText={(value) => update('keyword', value)}
          onSubmitEditing={handleSearch}
          returnKeyType="search"
          placeholder="Search area or society"
          placeholderTextColor={tw.slate400}
          style={styles.searchInput}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Open property filters" accessibilityState={{ expanded: filtersOpen }} onPress={() => setFiltersOpen(true)} style={styles.filterButton}>
          <SlidersHorizontal size={21} color={theme.white} />
        </Pressable>
      </View>

      <View style={styles.purposeRow} accessibilityRole="tablist">
        {([['Buy', 'Sale', ''], ['Rent', 'Rent', ''], ['Commercial', '', 'Commercial'], ['Plots', '', 'Plot']] as const).map(([label, purpose, propertyType]) => {
          const active = propertyType ? applied.propertyType === propertyType : applied.purpose === purpose && applied.propertyType !== 'Commercial' && applied.propertyType !== 'Plot';
          return (
            <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} key={label} style={[styles.purposeTab, active && styles.purposeActive]} onPress={() => {
              const next = { ...applied, purpose, propertyType };
              setFields((current) => ({ ...current, purpose, propertyType }));
              apply(next);
            }}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.76} style={[styles.categoryText, active && styles.purposeActiveText]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>
        {QUICK_TYPES.map(({ label, value, icon: Icon }) => {
          const active = applied.propertyType === value;
          return (
            <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => applyType(value)} style={[styles.category, active && styles.categoryActive]}>
              <Icon size={18} color={active ? '#ffffff' : colors.brand700} />
              <Text style={[styles.categoryText, active && styles.categoryTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {applied.keyword || applied.city || applied.minPrice || applied.maxPrice || applied.minArea || applied.maxArea ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>
          {([
            ['keyword', applied.keyword], ['city', applied.city],
            ['minPrice', applied.minPrice && `Min PKR ${applied.minPrice}`], ['maxPrice', applied.maxPrice && `Max PKR ${applied.maxPrice}`],
            ['minArea', applied.minArea && `Min area ${applied.minArea} ${applied.areaUnit}`], ['maxArea', applied.maxArea && `Max area ${applied.maxArea} ${applied.areaUnit}`],
          ] as const).filter(([, value]) => value).map(([key, value]) => (
            <Pressable key={key} accessibilityRole="button" accessibilityLabel={`Remove filter ${value}`} style={styles.appliedChip} onPress={() => {
              setFields((current) => ({ ...current, [key]: '' }));
              apply({ ...applied, [key]: '' });
            }}>
              <Text style={styles.categoryText}>{value}</Text><X size={14} color={theme.primary} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <View style={styles.resultsHeader}>
        <View style={styles.resultsCopy}>
          <Text accessibilityRole="header" accessibilityLabel={heading} numberOfLines={2} style={styles.resultsTitle}>
            {applied.city ? `Properties in ${locationLabel}` : 'Properties'}
          </Text>
          {firstLoad ? <Text style={styles.resultsMeta}>Loading listings…</Text> : pagination ? (
            <Text style={styles.resultsMeta}>
              {pagination.total} {pagination.total === 1 ? 'listing' : 'listings'}
              {pagination.totalPages > 1 ? ` · Page ${pagination.page ?? page} of ${pagination.totalPages}` : null}
            </Text>
          ) : null}
          <Text numberOfLines={1} style={styles.searchSummary}>{searchSummary(applied)}</Text>
        </View>
        <View style={styles.sortWrap}><SelectField compact label="Sort by" value={applied.sortBy} options={SORT_OPTIONS} onChange={applySort} /></View>
      </View>
      <View style={styles.utilityRow}>
        <Pressable accessibilityRole="link" onPress={() => openHomeMaintenance(router)} style={styles.saveSearch}><Text style={styles.saveSearchText}>Property Care</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => {
          const session = currentBuyerSession();
          router.push(session ? savedSearchEditorHref(undefined, true, {
            filters: { ...applied, area: applied.keyword }, sessionVersion: session.version,
          }) : laterHref('save-search'));
        }} style={styles.saveSearch}>
          <Heart size={16} color={colors.brand700} />
          <Text style={styles.saveSearchText}>Save search</Text>
        </Pressable>
      </View>

      {inlineError ? (
        <View style={styles.inlineError}>
          <Text accessibilityRole="alert" style={styles.inlineErrorText}>{getApiErrorMessage(query.error)}</Text>
          <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={styles.retrySmall}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
      {filterModal}
    </View>
  );

  const pager = !firstLoad && !blockingError && pagination && pagination.totalPages > 1 ? (
    <View accessibilityLabel="Property result pages" style={styles.pager}>
      <Pressable accessibilityRole="button" disabled={pagination.page <= 1} onPress={() => goToPage(pagination.page - 1)} style={[styles.pageButton, pagination.page <= 1 && styles.disabled]}>
        <Text style={styles.pageText}>Previous</Text>
      </Pressable>
      {Array.from({ length: pagination.totalPages }, (_, index) => index + 1).map((number) => (
        <Pressable key={number} accessibilityRole="button" accessibilityLabel={`Page ${number}`} accessibilityState={{ selected: number === pagination.page }} onPress={() => goToPage(number)} style={[styles.pageButton, styles.pageNumber, number === pagination.page && styles.pageCurrent]}>
          <Text style={[styles.pageText, number === pagination.page && styles.pageCurrentText]}>{number}</Text>
        </Pressable>
      ))}
      <Pressable accessibilityRole="button" disabled={pagination.page >= pagination.totalPages} onPress={() => goToPage(pagination.page + 1)} style={[styles.pageButton, pagination.page >= pagination.totalPages && styles.disabled]}>
        <Text style={styles.pageText}>Next</Text>
      </Pressable>
    </View>
  ) : <View style={styles.pagerSpacer} />;

  const emptyState = firstLoad ? (
    <View style={styles.centerBox}>
      <ActivityIndicator color={colors.brand600} />
      <Text style={styles.loadingText}>Loading published properties…</Text>
    </View>
  ) : blockingError ? (
    <View style={styles.errorCard}>
      <Text accessibilityRole="alert" style={styles.errorText}>{getApiErrorMessage(query.error)}</Text>
      <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={styles.retry}>
        <Text style={styles.retryText}>Retry</Text>
      </Pressable>
    </View>
  ) : (
    <View style={styles.emptyCard}>
      <Search size={30} color={colors.brand600} />
      <Text style={styles.emptyTitle}>No published properties found</Text>
      <Text style={styles.emptyText}>Try changing your search filters.</Text>
    </View>
  );


  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <MarketplaceBrowseHeader title="Ghar Safar" locality={locationLabel} />
      <KeyboardAvoidingView style={styles.flex} behavior="height">
        <FlatList
          ref={listRef}
          data={blockingError ? [] : properties}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <PropertyListCard property={item} showContacts />}
          ItemSeparatorComponent={() => <View style={styles.itemSeparator} />}
          ListHeaderComponent={header}
          ListEmptyComponent={emptyState}
          ListFooterComponent={firstLoad ? undefined : pager}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.brand600]} />}
          initialNumToRender={6}
          windowSize={7}
          showsVerticalScrollIndicator={false}
        />
        <MarketplaceBrowseDock active="Explore" onActivePress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: theme.canvas },
  content: { paddingHorizontal: theme.gutter, paddingBottom: 30 },
  itemSeparator: { height: 18 },
  header: { paddingTop: 4, gap: 14, marginBottom: 14 },
  sortWrap: { width: 126 },
  searchBar: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 29, borderWidth: 1, borderColor: colors.border, backgroundColor: '#ffffff', paddingLeft: 3, paddingRight: 6, elevation: 2, shadowColor: colors.ink950, shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 0, fontFamily: fonts.medium, fontSize: 14, color: colors.ink700 },
  filterButton: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, backgroundColor: theme.emerald },
  searchIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  purposeRow: { flexDirection: 'row', padding: 4, gap: 3, borderRadius: 999, backgroundColor: theme.tonal },
  purposeTab: { flex: 1, minWidth: 0, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 999, paddingHorizontal: 2 },
  purposeActive: { backgroundColor: theme.white },
  purposeActiveText: { color: theme.primary, fontFamily: fonts.bold },
  utilityRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  appliedChip: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: theme.white, borderColor: theme.border, borderWidth: 1 },
  categories: { gap: 9, paddingRight: 12 },
  category: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 23, borderWidth: 1, borderColor: colors.border, backgroundColor: '#ffffff', paddingHorizontal: 15, elevation: 1 },
  categoryActive: { borderColor: colors.brand600, backgroundColor: colors.brand600 },
  categoryText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink700 },
  categoryTextActive: { color: '#ffffff' },
  resultsHeader: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingTop: 2, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  resultsCopy: { flex: 1, minWidth: 0 },
  resultsTitle: { fontFamily: fonts.extrabold, fontSize: 17, color: colors.ink700 },
  resultsMeta: { marginTop: 2, fontFamily: fonts.medium, fontSize: 11, color: tw.slate500 },
  searchSummary: { marginTop: 2, fontFamily: fonts.regular, fontSize: 10, color: tw.slate400 },
  saveSearch: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 21, borderWidth: 1, borderColor: colors.brand200, backgroundColor: colors.brand50, paddingHorizontal: 11 },
  saveSearchText: { fontFamily: fonts.bold, fontSize: 10, color: colors.brand700 },
  inlineError: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1, borderColor: '#fecaca', backgroundColor: '#fef2f2', padding: 12 },
  inlineErrorText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: tw.red700 },
  retrySmall: { minHeight: 36, borderRadius: 8, backgroundColor: tw.red700, paddingHorizontal: 12, justifyContent: 'center' },
  centerBox: { paddingVertical: 48, alignItems: 'center', gap: 8 },
  loadingText: { fontFamily: fonts.regular, fontSize: 14, color: tw.slate500 },
  errorCard: { borderRadius: 18, borderWidth: 1, borderColor: '#fecaca', backgroundColor: '#fef2f2', padding: 24, alignItems: 'center' },
  errorText: { fontFamily: fonts.regular, fontSize: 14, color: tw.red700, textAlign: 'center' },
  retry: { marginTop: 16, minHeight: 40, borderRadius: 8, backgroundColor: tw.red700, paddingHorizontal: 16, justifyContent: 'center' },
  retryText: { fontFamily: fonts.semibold, fontSize: 14, color: '#ffffff' },
  emptyCard: { borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: '#ffffff', paddingHorizontal: 24, paddingVertical: 48, alignItems: 'center', elevation: 2 },
  emptyTitle: { marginTop: 10, fontFamily: fonts.bold, fontSize: 16, color: colors.ink700, textAlign: 'center' },
  emptyText: { marginTop: 6, fontFamily: fonts.regular, fontSize: 14, color: tw.slate500, textAlign: 'center' },
  pager: { marginTop: 24, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  pagerSpacer: { height: 24 },
  pageButton: { minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: '#ffffff' },
  pageNumber: { minWidth: 40, alignItems: 'center' },
  pageCurrent: { backgroundColor: colors.brand700, borderColor: colors.brand700 },
  pageCurrentText: { color: '#ffffff' },
  pageText: { fontFamily: fonts.semibold, fontSize: 14, color: tw.slate700 },
  disabled: { opacity: 0.4 },
  modalSafe: { flex: 1, backgroundColor: theme.canvas },
  modalHeader: { minHeight: 64, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: '#ffffff', paddingHorizontal: 12 },
  modalIconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { flex: 1, textAlign: 'center', fontFamily: fonts.extrabold, fontSize: 22, color: colors.ink700 },
  resetButton: { minWidth: 88, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  resetText: { fontFamily: fonts.bold, fontSize: 12, color: colors.brand700 },
  filterContent: { padding: 16, paddingBottom: 24, gap: 14 },
  filterSection: { gap: 11, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: '#ffffff', padding: 15, elevation: 2 },
  filterTitle: { fontFamily: fonts.extrabold, fontSize: 18, color: colors.ink700 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 44, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: tw.slate50, paddingHorizontal: 15 },
  choiceSelected: { borderColor: colors.brand600, backgroundColor: colors.brand600 },
  choiceText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink700 },
  choiceTextSelected: { color: '#ffffff' },
  formRow: { flexDirection: 'row', gap: 10 },
  fieldWrap: { flex: 1, minWidth: 0, gap: 5 },
  fieldLabel: { fontFamily: fonts.semibold, fontSize: 11, color: tw.slate600 },
  fieldInput: { minHeight: 50, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 12, fontFamily: fonts.medium, fontSize: 13, color: colors.ink700, backgroundColor: tw.slate50 },
  invalidField: { borderColor: tw.red600 },
  fieldError: { fontFamily: fonts.regular, fontSize: 10, color: tw.red600 },
  modalActionBar: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#ffffff', paddingHorizontal: 16, paddingVertical: 12 },
  applyButton: { minHeight: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand600 },
  applyText: { fontFamily: fonts.extrabold, fontSize: 16, color: '#ffffff' },
});
