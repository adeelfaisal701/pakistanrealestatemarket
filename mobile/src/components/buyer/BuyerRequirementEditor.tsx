import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { SelectField } from '@/components/ui/SelectField';
import { QueryEmpty } from '@/components/marketplace/QueryStates';
import { changeRequirement } from '@/features/buyer/requirements-queries';
import { prepareRequirement, requirementDraft, requirementError, type BuyerRequirement, type RequirementDraft, type RequirementErrors } from '@/features/buyer/requirements';
import { isCurrentBuyerSession, type BuyerSession } from '@/features/buyer/session';
import { LISTING_TYPE_OPTIONS, LISTING_UNIT_OPTIONS } from '@/features/marketplace/search';
import { colors, fonts, tw } from '@/theme/tokens';

const numbers = [
  ['minBudget', 'Minimum budget (PKR)'], ['maxBudget', 'Maximum budget (PKR)'],
  ['minArea', 'Minimum area'], ['maxArea', 'Maximum area'], ['bedrooms', 'Minimum bedrooms'], ['bathrooms', 'Minimum bathrooms'],
] as const;

export function BuyerRequirementEditor({ session, original, onDone }: { session: BuyerSession; original?: BuyerRequirement; onDone: () => void }) {
  const client = useQueryClient();
  const [baseline] = useState(original);
  const [draft, setDraft] = useState(() => requirementDraft(original));
  const [errors, setErrors] = useState<RequirementErrors>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const editable = !original || original.status === 'draft';
  function change(field: keyof RequirementDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined })); setError('');
  }
  async function submit() {
    if (submitting.current || !editable || !isCurrentBuyerSession(session)) return;
    const result = prepareRequirement(draft);
    setErrors(result.errors);
    if (!result.create || !result.patch) return;
    submitting.current = true; setSaving(true); setError('');
    try {
      const saved = await changeRequirement(client, session, baseline ? { action: 'edit', id: baseline.id, input: result.patch } : { action: 'create', input: result.create });
      if (saved && mounted.current && isCurrentBuyerSession(session)) onDone();
    } catch (error) {
      if (mounted.current && isCurrentBuyerSession(session)) setError(requirementError(error));
    } finally {
      submitting.current = false;
      if (mounted.current && isCurrentBuyerSession(session)) setSaving(false);
    }
  }
  if (baseline && baseline.status !== 'draft') return <QueryEmpty message="Only draft requirements can be edited. Open the requirement to review its current status." />;
  const disabled = saving || !editable;
  const residential = ['House', 'Flat', 'Upper Portion', 'Lower Portion'].includes(draft.propertyType);
  return <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {!editable ? <Notice tone="inlineError">This requirement is no longer a draft. Your edits are retained here, but cannot be saved.</Notice> : null}
      <View style={styles.card}>
        <Field label="Requirement title" accessibilityLabel="Requirement title" maxLength={120} value={draft.title} error={errors.title} editable={!disabled} onChangeText={(value) => change('title', value)} />
        <View pointerEvents={disabled ? 'none' : 'auto'} style={styles.options}>
          <SelectField label="Purpose" value={draft.purpose} options={[{ value: 'buy', label: 'Buy' }, { value: 'rent', label: 'Rent' }]} onChange={(value) => change('purpose', value)} />
          {errors.purpose ? <Notice tone="inlineError">{errors.purpose}</Notice> : null}
          <SelectField label="Property type" value={draft.propertyType} options={LISTING_TYPE_OPTIONS.filter((option) => option.value)} onChange={(value) => change('propertyType', value)} />
          {errors.propertyType ? <Notice tone="inlineError">{errors.propertyType}</Notice> : null}
        </View>
        <Field label="City" accessibilityLabel="City" value={draft.city} error={errors.city} editable={false} />
        <Field label="Area / locality" accessibilityLabel="Area / locality" maxLength={100} placeholder="Bahria Town, Sector…" value={draft.area} error={errors.area} editable={!disabled} onChangeText={(value) => change('area', value)} />
        <Text style={styles.help}>The initial launch supports Bahria Town, Lahore only.</Text>
        {numbers.filter(([key]) => residential || (key !== 'bedrooms' && key !== 'bathrooms')).map(([key, label]) => <Field key={key} label={label} accessibilityLabel={label}
          value={draft[key]} error={errors[key]} editable={!disabled} keyboardType={key === 'bedrooms' || key === 'bathrooms' ? 'number-pad' : 'decimal-pad'} onChangeText={(value) => change(key, value)} />)}
        <View pointerEvents={disabled ? 'none' : 'auto'}>
          <SelectField label="Area unit" value={draft.areaUnit} options={LISTING_UNIT_OPTIONS.filter((option) => option.value)} onChange={(value) => change('areaUnit', value)} />
        </View>
        {errors.areaUnit ? <Notice tone="inlineError">{errors.areaUnit}</Notice> : null}
        <Field label="Additional details" accessibilityLabel="Additional details" multilineRows={4} maxLength={2000} value={draft.description} error={errors.description} editable={!disabled} onChangeText={(value) => change('description', value)} />
        <Text style={styles.help}>Budget and area ranges are optional. Clear an optional numeric field to remove it when saving a draft. Area units are saved with area ranges.</Text>
      </View>
      {error ? <Notice tone="inlineError">{error}</Notice> : null}
      <Button label={baseline ? 'Save changes' : 'Save as draft'} loading={saving} disabled={!editable} onPress={() => void submit()} />
      <Button label="Cancel" variant="outline" disabled={saving} onPress={onDone} />
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 16, gap: 14, paddingBottom: 28 },
  card: { backgroundColor: colors.card, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 16, gap: 14 },
  options: { gap: 8 }, help: { color: tw.slate600, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18 },
});
