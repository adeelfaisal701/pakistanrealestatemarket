import { useRef, useState } from 'react';
import { Flag, X } from 'lucide-react-native';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { SelectField } from '@/components/ui/SelectField';
import { propertyReportErrorMessage, submitPropertyReport } from '@/features/property-reports/api';
import {
  PROPERTY_REPORT_CATEGORIES,
  type PropertyReportCategory,
  type PropertyReportDraft,
} from '@/features/property-reports/types';
import { validatePropertyReport } from '@/features/property-reports/validation';
import { colors, fonts, tw } from '@/theme/tokens';

const INITIAL_DRAFT: PropertyReportDraft = {
  category: 'fake_property',
  details: '',
  reporterName: '',
  reporterEmail: '',
  reporterPhone: '',
};

export function PropertyReportForm({ propertyId }: { propertyId: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<PropertyReportDraft>(INITIAL_DRAFT);
  const [errors, setErrors] = useState<ReturnType<typeof validatePropertyReport>['errors']>({});
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const update = <Key extends keyof PropertyReportDraft>(key: Key, value: PropertyReportDraft[Key]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setMessage('');
  };

  const openForm = () => {
    setOpen(true);
    setMessage('');
  };

  const submit = async () => {
    if (submittingRef.current) return;
    const validation = validatePropertyReport(propertyId, draft);
    setErrors(validation.errors);
    setMessage('');
    if (!validation.value) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await submitPropertyReport(validation.value);
      setSubmitted(true);
      setMessage('Thank you. Your report was submitted for review.');
    } catch (requestError) {
      setMessage(propertyReportErrorMessage(requestError));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.panel}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Report this listing"
        accessibilityHint="Opens a form to report this property listing"
        onPress={openForm}
        style={({ pressed }) => [styles.openButton, pressed && styles.pressed]}
      >
        <Flag size={17} color={tw.rose700} />
        <Text style={styles.openButtonText}>Report this listing</Text>
      </Pressable>

      <Modal animationType="slide" visible={open} onRequestClose={() => setOpen(false)} presentationStyle="fullScreen">
        <SafeAreaView style={styles.safeArea}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboardView}>
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text accessibilityRole="header" style={styles.title}>Report this property</Text>
                <Text style={styles.subtitle}>Reports are reviewed by Ghar Safar administrators.</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close report form"
                hitSlop={8}
                onPress={() => setOpen(false)}
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
              >
                <X size={22} color={colors.ink700} />
              </Pressable>
            </View>

            {submitted ? (
              <View style={styles.successState}>
                <Notice tone="success">{message}</Notice>
                <Button label="Done" onPress={() => setOpen(false)} style={styles.doneButton} />
              </View>
            ) : (
              <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
                <SelectField
                  label="Report reason"
                  value={draft.category}
                  options={[...PROPERTY_REPORT_CATEGORIES]}
                  onChange={(value) => update('category', value as PropertyReportCategory)}
                />
                {errors.category ? <Text accessibilityRole="alert" style={styles.fieldError}>{errors.category}</Text> : null}
                <Field
                  label="Details"
                  accessibilityLabel="Report details"
                  error={errors.details}
                  maxLength={5000}
                  multilineRows={6}
                  onChangeText={(value) => update('details', value)}
                  placeholder="Tell us what is inaccurate or concerning."
                  value={draft.details}
                />
                <Text style={styles.counter}>{draft.details.length.toLocaleString()} / 5,000</Text>
                <Field
                  label="Your name (optional)"
                  accessibilityLabel="Reporter name"
                  error={errors.reporterName}
                  maxLength={120}
                  onChangeText={(value) => update('reporterName', value)}
                  value={draft.reporterName}
                />
                <Field
                  label="Email (optional)"
                  accessibilityLabel="Reporter email"
                  autoCapitalize="none"
                  error={errors.reporterEmail}
                  keyboardType="email-address"
                  maxLength={254}
                  onChangeText={(value) => update('reporterEmail', value)}
                  value={draft.reporterEmail}
                />
                <Field
                  label="Phone (optional)"
                  accessibilityLabel="Reporter phone"
                  error={errors.reporterPhone}
                  maxLength={40}
                  onChangeText={(value) => update('reporterPhone', value)}
                  value={draft.reporterPhone}
                />
                {errors.propertyId ? <Notice tone="error">{errors.propertyId}</Notice> : null}
                {message ? <Notice tone="error">{message}</Notice> : null}
                <Button
                  label="Submit report"
                  loading={submitting}
                  onPress={() => void submit()}
                  style={styles.submitButton}
                  accessibilityHint="Sends this property report for review"
                />
              </ScrollView>
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: tw.slate200 },
  openButton: { minHeight: 40, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8 },
  openButtonText: { fontFamily: fonts.semibold, fontSize: 12, color: tw.slate500, textDecorationLine: 'underline' },
  safeArea: { flex: 1, backgroundColor: '#ffffff' },
  keyboardView: { flex: 1 },
  header: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: tw.slate200, paddingHorizontal: 16, paddingVertical: 10 },
  headerText: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink700 },
  subtitle: { marginTop: 3, fontFamily: fonts.regular, fontSize: 11, lineHeight: 16, color: tw.slate500 },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: tw.slate100 },
  form: { gap: 14, padding: 20, paddingBottom: 40 },
  fieldError: { marginTop: -8, fontFamily: fonts.regular, fontSize: 12, color: tw.red600 },
  counter: { marginTop: -10, fontFamily: fonts.regular, fontSize: 10, color: tw.slate500, textAlign: 'right' },
  submitButton: { marginTop: 6 },
  successState: { flex: 1, justifyContent: 'center', padding: 20 },
  doneButton: { marginTop: 16 },
  pressed: { opacity: 0.72 },
});
