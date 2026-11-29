import { useRef, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RealEstateLoginForm } from '@/components/auth/RealEstateLoginForm';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { SelectField } from '@/components/ui/SelectField';
import { useSession } from '@/features/auth/session-store';
import { PROPERTY_TYPES } from '@/features/buyer/profile-form';
import { NUMBER_CRITERIA, REQUIREMENT_UNITS, prepareRequirement, requirementDraft, type RequirementErrors } from '@/features/buyer/requirements';
import { publicInteractionClient } from '@/features/public-interactions/client';
import { apiClient, getApiErrorMessage, unwrap, type SessionRequestConfig } from '@/lib/api-client';
import { colors, fonts } from '@/theme/tokens';

interface PublicRequirement {
  id: string;
  purpose: 'buy' | 'rent';
  propertyType: string;
  city?: string;
  area?: string;
  minBudget?: number;
  maxBudget?: number;
}

interface RequirementsPage {
  items: PublicRequirement[];
  nextCursor: string | null;
}

const feedKey = ['marketplace-requirements'];
const properties = PROPERTY_TYPES.map(value => ({ value, label: value }));
const units = REQUIREMENT_UNITS.map(value => ({ value, label: value }));
const purposes = [{ value: 'buy', label: 'Buy' }, { value: 'rent', label: 'Rent' }];
const criteriaLabels = {
  minBudget: 'Minimum budget (PKR)', maxBudget: 'Maximum budget (PKR)',
  minArea: 'Minimum area', maxArea: 'Maximum area', bedrooms: 'Bedrooms', bathrooms: 'Bathrooms',
};

export default function MarketplaceRequirements() {
  const router = useRouter();
  const status = useSession(state => state.status);
  const role = useSession(state => state.user?.role);
  const generation = useSession(state => state.sessionGeneration);
  const [creating, setCreating] = useState(false);
  const feed = useInfiniteQuery({
    queryKey: feedKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => unwrap<RequirementsPage>(
      publicInteractionClient.get('/requirements/marketplace', { params: { cursor: pageParam }, signal }),
    ),
    getNextPageParam: page => page.nextCursor ?? undefined,
  });
  const items = feed.data?.pages.flatMap(page => page.items) ?? [];
  const canPublish = status === 'signedIn' && (role === 'agent' || role === 'buyer');
  const back = () => router.canGoBack() ? router.back() : router.replace('/home');

  if (creating && status === 'signedOut') {
    return (
      <View style={styles.screen}>
        <SafeAreaView edges={['top']} style={styles.loginBack}>
          <Button label="Back to requirements" variant="outline" onPress={() => setCreating(false)} />
        </SafeAreaView>
        <RealEstateLoginForm />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Button label={creating ? 'Back to requirements' : 'Back'} variant="outline"
          onPress={creating ? () => setCreating(false) : back} />
        <Text accessibilityRole="header" style={styles.title}>{creating ? 'Publish a requirement' : 'Requirements'}</Text>
        {creating && canPublish ? (
          <RequirementForm key={generation} role={role} generation={generation} onPublished={() => setCreating(false)} />
        ) : (
          <>
            {(canPublish || status === 'signedOut') && (
              <Button label={canPublish ? 'Post a requirement' : 'Sign in to post a requirement'} onPress={() => setCreating(true)} />
            )}
            {feed.isPending && <Text>Loading requirements…</Text>}
            {feed.isError && (
              <>
                <Text accessibilityRole="alert">Could not load requirements.</Text>
                <Button label="Retry" onPress={() => void (feed.isFetchNextPageError ? feed.fetchNextPage() : feed.refetch())} />
              </>
            )}
            {feed.isSuccess && !items.length && <Text>No published requirements yet.</Text>}
            {items.map(item => (
              <View key={item.id} style={styles.card}>
                <Text style={styles.cardTitle}>{item.purpose === 'buy' ? 'Looking to buy' : 'Looking to rent'} · {item.propertyType}</Text>
                <Text>{[item.area, item.city].filter(Boolean).join(', ')}</Text>
                {([item.minBudget, item.maxBudget].some(value => value != null)) && (
                  <Text>
                    {item.minBudget == null ? 'Up to ' : item.maxBudget == null ? 'From ' : ''}
                    {[item.minBudget, item.maxBudget].filter(value => value != null).map(value => `PKR ${value.toLocaleString('en-PK')}`).join(' – ')}
                  </Text>
                )}
              </View>
            ))}
            {feed.hasNextPage && !feed.isError && (
              <Button label="Load more" variant="outline" loading={feed.isFetchingNextPage} onPress={() => void feed.fetchNextPage()} />
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function RequirementForm({ role, generation, onPublished }: { role: 'buyer' | 'agent'; generation: number; onPublished: () => void }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => requirementDraft());
  const [errors, setErrors] = useState<RequirementErrors>({});
  const [error, setError] = useState('');
  const [savedId, setSavedId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const change = (key: keyof typeof draft, value: string) => setDraft(current => ({ ...current, [key]: value }));
  const submit = async () => {
    if (inFlight.current) return;
    const prepared = prepareRequirement(draft);
    setErrors(prepared.errors);
    if (!prepared.create) return;

    inFlight.current = true;
    setBusy(true);
    setError('');
    const endpoint = role === 'agent' ? '/requirements/agent/own' : '/requirements/buyer';
    const config: SessionRequestConfig = { sessionGeneration: generation };
    try {
      let id = savedId;
      if (!id) {
        const result = await unwrap<{ id: string }>(apiClient.post(endpoint, prepared.create, config));
        id = result.id;
        setSavedId(id);
      }
      await apiClient.post(`${endpoint}/${encodeURIComponent(id)}/publish`, undefined, config);
      await queryClient.invalidateQueries({ queryKey: feedKey });
      if (useSession.getState().sessionGeneration === generation) onPublished();
    } catch (requestError) {
      if (useSession.getState().sessionGeneration === generation) setError(getApiErrorMessage(requestError));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const editable = !busy && !savedId;

  return (
    <View style={styles.form}>
      {editable && (
        <>
          <Field label="Title" value={draft.title} onChangeText={value => change('title', value)} maxLength={120} error={errors.title} />
          <Field label="Description" value={draft.description} onChangeText={value => change('description', value)} multilineRows={4} maxLength={2000} error={errors.description} />
          <SelectField label="Purpose" options={purposes} value={draft.purpose} onChange={value => change('purpose', value)} />
          <SelectField label="Property type" options={properties} value={draft.propertyType} onChange={value => change('propertyType', value)} />
          <Field label="City" value={draft.city} onChangeText={value => change('city', value)} maxLength={100} error={errors.city} />
          <Field label="Locality" value={draft.area} onChangeText={value => change('area', value)} maxLength={100} error={errors.area} />
          {NUMBER_CRITERIA.map(key => (
            <Field key={key} label={criteriaLabels[key]} value={draft[key]} onChangeText={value => change(key, value)}
              keyboardType="numeric" error={errors[key]} />
          ))}
          <SelectField label="Area unit" options={units} value={draft.areaUnit} onChange={value => change('areaUnit', value)} />
        </>
      )}
      {!busy && savedId && <Text>Your draft is saved. Retry publishing to make it visible.</Text>}
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
      <Button label={savedId && !busy ? 'Retry publishing' : 'Publish requirement'} loading={busy} disabled={busy} onPress={() => void submit()} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  loginBack: { paddingHorizontal: 16 },
  content: { padding: 16, gap: 16 },
  title: { color: colors.ink950, fontFamily: fonts.bold, fontSize: 24 },
  card: { padding: 16, gap: 6, backgroundColor: '#fff', borderRadius: 12 },
  cardTitle: { color: colors.ink950, fontFamily: fonts.bold, fontSize: 16 },
  form: { gap: 12 },
});
