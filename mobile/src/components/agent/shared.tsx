import type { ReactNode } from 'react';
import { Alert, Linking, Share, StyleSheet, Text, View } from 'react-native';
import type { UseQueryResult } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { SelectField } from '@/components/ui/SelectField';
import { getApiErrorMessage } from '@/lib/api-client';
import { colors, elevation, fonts } from '@/theme/tokens';
import { label as humanLabel } from '@/features/agent/options';
export const s = StyleSheet.create({
  card: { padding: 14, gap: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E3ECE9', borderRadius: 22, ...elevation.soft },
  title: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink950, letterSpacing: -0.25 },
  text: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: '#64748B' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  error: { borderWidth: 1, borderColor: '#fecdd3', borderRadius: 12, padding: 12, color: '#b91c1c', backgroundColor: '#fff1f2', fontFamily: fonts.regular, fontSize: 13 },
  good: { borderWidth: 1, borderColor: '#c6ecdd', borderRadius: 12, padding: 12, color: colors.brand700, backgroundColor: colors.brand100, fontFamily: fonts.regular, fontSize: 13 },
});
export function Card({ title, children }: { title?: string; children: ReactNode }) { return <View style={s.card}>{title ? <Text accessibilityRole="header" style={s.title}>{title}</Text> : null}{children}</View>; }
export function TextLine({ children }: { children: ReactNode }) { return <Text style={s.text}>{children}</Text>; }
export function Choice({ label, value, values, onChange, labels }: { label: string; value: string; values: readonly string[]; onChange: (value: string) => void; labels?: Record<string, string> }) { return <SelectField label={label} value={value} options={values.map(value => ({ value, label: labels?.[value] ?? (value ? humanLabel(value.replaceAll('_', ' ')) : 'Any') }))} onChange={onChange} />; }
export function Feedback({ error, notice }: { error: string; notice: string }) { return <>{error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}{notice ? <Text accessibilityLiveRegion="polite" style={s.good}>{notice}</Text> : null}</>; }
export function Result<T>({ query, children, empty }: { query: UseQueryResult<T>; children: (data: T) => ReactNode; empty?: string }) {
  const denied = [401, 403, 404].includes((query.error as { response?: { status?: number } } | null)?.response?.status ?? 0);
  return <>{query.isError ? <><Text accessibilityRole="alert" style={s.error}>{getApiErrorMessage(query.error)}</Text><Button variant="outline" label="Retry" onPress={() => void query.refetch()} /></> : null}{query.data !== undefined && !denied ? Array.isArray(query.data) && !query.data.length ? <TextLine>{empty ?? 'Nothing here yet.'}</TextLine> : children(query.data) : !query.isError ? <TextLine>Loading…</TextLine> : null}</>;
}
export const confirm = (title: string, message: string, action: () => void) => Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Confirm', onPress: action }]);
export const shareText = (message: string) => Share.share({ message }).catch(() => Alert.alert('Sharing unavailable', 'Please try again.'));
export function contact(phone: string, message?: string) {
  let digits = phone.replace(/\D/g, ''); if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  if (!digits) return;
  void Linking.openURL(message === undefined ? `tel:+${digits}` : `https://wa.me/${digits}?text=${encodeURIComponent(message)}`).catch(() => Alert.alert('Unable to open', 'No compatible app is available.'));
}
