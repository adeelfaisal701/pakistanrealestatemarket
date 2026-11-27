import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DiscoveryScreen } from '@/components/marketplace/DiscoveryScreen';
import { QueryError, QueryLoading } from '@/components/marketplace/QueryStates';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { SelectField } from '@/components/ui/SelectField';
import { changeSavedSearch, savedSearchesQuery } from '@/features/buyer/saved-queries';
import { ALERT_FREQUENCIES, prepareSavedSearch, supportedSearchFilters, type SavedSearch, type SavedSearchDraft, type SavedSearchErrors, type SavedSearchFilters } from '@/features/buyer/saved-search';
import { isCurrentBuyerSession, type BuyerSession } from '@/features/buyer/session';
import { searchPrefill } from '@/features/buyer/search-prefill';
import { LISTING_TYPE_OPTIONS, LISTING_UNIT_OPTIONS, PURPOSE_OPTIONS } from '@/features/marketplace/search';
import { getApiErrorMessage } from '@/lib/api-client';
import { colors, fonts, tw } from '@/theme/tokens';

const frequencies = ALERT_FREQUENCIES.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }));
const numberFields = [
  { key: 'minPrice', label: 'Minimum price (PKR)' }, { key: 'maxPrice', label: 'Maximum price (PKR)' },
  { key: 'minArea', label: 'Minimum area' }, { key: 'maxArea', label: 'Maximum area' },
  { key: 'bedrooms', label: 'Bedrooms' },
] as const;

interface EditorProps {
  session: BuyerSession;
  id?: string;
  fromMarketplace?: boolean;
  prefill?: SavedSearchFilters;
  onDone: () => void;
}

export function BuyerSavedSearchEditor({ session, id, fromMarketplace, prefill, onDone }: EditorProps) {
  return (
    <DiscoveryScreen title={id ? 'Edit saved search' : 'New saved search'}>
      {id ? <ExistingSearch session={session} id={id} onDone={onDone} />
        : <SearchForm session={session} fromMarketplace={fromMarketplace} prefill={prefill} onDone={onDone} />}
    </DiscoveryScreen>
  );
}

function ExistingSearch({ session, id, onDone }: EditorProps & { id: string }) {
  const query = useQuery(savedSearchesQuery(session));
  const search = query.data?.find((item) => item.id === id);
  if (search) return <SearchForm key={search.id} session={session} original={search} onDone={onDone} />;
  if (query.isPending) return <QueryLoading label="Loading saved search…" />;
  return <QueryError message={query.isError ? getApiErrorMessage(query.error) : 'This saved search is no longer available.'}
    onRetry={() => void query.refetch()} />;
}

function SearchForm({ session, original, fromMarketplace, prefill, onDone }: EditorProps & { original?: SavedSearch }) {
  const client = useQueryClient();
  const submitting = useRef(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<SavedSearchErrors>({});
  const [requestError, setRequestError] = useState('');
  const [baseline] = useState(original);
  const [draft, setDraft] = useState<SavedSearchDraft>(() => original ? {
    name: original.name, filters: supportedSearchFilters(original.filters), frequency: original.frequency, alertsEnabled: original.alertsEnabled,
  } : { name: '', filters: searchPrefill(prefill ?? {}), frequency: 'instant', alertsEnabled: true });

  function changeFilter(key: keyof SavedSearchFilters, value: string) {
    setDraft((current) => ({ ...current, filters: { ...current.filters, [key]: value } }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setRequestError('');
  }

  async function submit() {
    if (submitting.current || !isCurrentBuyerSession(session)) return;
    const result = prepareSavedSearch(draft, baseline);
    setErrors(result.errors);
    if (!result.create || !result.patch) return;
    if (original && Object.keys(result.patch).length === 0) {
      onDone();
      return;
    }
    submitting.current = true;
    setSaving(true);
    setRequestError('');
    try {
      await changeSavedSearch(client, session, original
        ? { action: 'update', id: original.id, patch: result.patch }
        : { action: 'create', input: result.create });
      if (isCurrentBuyerSession(session)) onDone();
    } catch (error) {
      if (isCurrentBuyerSession(session)) setRequestError(getApiErrorMessage(error));
    } finally {
      submitting.current = false;
      if (isCurrentBuyerSession(session)) setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.keyboard}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.card}>
          {fromMarketplace ? <Text style={styles.help}>Enter the criteria you want to save from this search.</Text> : null}
          <Field label="Search name" accessibilityLabel="Search name" value={draft.name} editable={!saving}
            error={errors.name} onChangeText={(name) => {
              setDraft((current) => ({ ...current, name }));
              setErrors((current) => ({ ...current, name: undefined }));
              setRequestError('');
            }} />
          <Text accessibilityRole="header" style={styles.heading}>Search criteria</Text>
          <Text style={styles.help}>Criteria are optional. Clear a field to remove it from the search.</Text>
          <Field label="City" accessibilityLabel="City" value={draft.filters.city ?? ''} editable={!saving} error={errors.city} onChangeText={(value) => changeFilter('city', value)} />
          <Field label="Area or locality" accessibilityLabel="Area or locality" value={draft.filters.area ?? ''} editable={!saving} error={errors.area} onChangeText={(value) => changeFilter('area', value)} />
          <View pointerEvents={saving ? 'none' : 'auto'} style={styles.options}>
            <SelectField label="Purpose" value={draft.filters.purpose ?? ''} options={PURPOSE_OPTIONS} onChange={(value) => changeFilter('purpose', value)} />
            {errors.purpose ? <Notice tone="inlineError">{errors.purpose}</Notice> : null}
            <SelectField label="Property type" value={draft.filters.propertyType ?? ''} options={LISTING_TYPE_OPTIONS} onChange={(value) => changeFilter('propertyType', value)} />
            {errors.propertyType ? <Notice tone="inlineError">{errors.propertyType}</Notice> : null}
            <SelectField label="Area unit" value={draft.filters.areaUnit ?? ''} options={LISTING_UNIT_OPTIONS} onChange={(value) => changeFilter('areaUnit', value)} />
            {errors.areaUnit ? <Notice tone="inlineError">{errors.areaUnit}</Notice> : null}
          </View>
          {numberFields.map(({ key, label }) => (
            <Field key={key} label={label} accessibilityLabel={label} value={draft.filters[key] ?? ''} editable={!saving}
              keyboardType={key === 'bedrooms' ? 'number-pad' : 'decimal-pad'} error={errors[key]} onChangeText={(value) => changeFilter(key, value)} />
          ))}
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Search alerts</Text>
          <Text style={styles.help}>Frequency is a saved preference. Delivery depends on the available alert service.</Text>
          <View pointerEvents={saving ? 'none' : 'auto'}>
            <SelectField label="Alert frequency" value={draft.frequency} options={frequencies} onChange={(frequency) => {
              setDraft((current) => frequency === current.frequency ? current : { ...current, frequency, alertsEnabled: frequency !== 'off' });
              setErrors((current) => ({ ...current, frequency: undefined }));
              setRequestError('');
            }} />
          </View>
          {errors.frequency ? <Notice tone="inlineError">{errors.frequency}</Notice> : null}
          {original && draft.frequency !== 'off' ? (
            <View style={styles.switchRow}>
              <Text style={styles.help}>Alerts enabled</Text>
              <Switch accessibilityLabel="Alerts enabled" value={draft.alertsEnabled} disabled={saving}
                onValueChange={(alertsEnabled) => {
                  setDraft((current) => ({ ...current, alertsEnabled }));
                  setRequestError('');
                }} trackColor={{ true: colors.brand600 }} />
            </View>
          ) : null}
        </View>
        {requestError ? <Notice tone="inlineError">{requestError}</Notice> : null}
        {Object.values(errors).some(Boolean) ? <Notice tone="inlineError">Review the highlighted fields and try again.</Notice> : null}
        <Button label="Save search" loading={saving} onPress={() => void submit()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 16, paddingBottom: 28, gap: 14 },
  card: { padding: 16, gap: 12, borderRadius: 16, borderColor: colors.border, borderWidth: 1, backgroundColor: colors.card },
  heading: { color: colors.ink950, fontFamily: fonts.bold, fontSize: 18 },
  help: { color: tw.slate600, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  options: { gap: 12 },
  switchRow: { minHeight: 44, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
});
