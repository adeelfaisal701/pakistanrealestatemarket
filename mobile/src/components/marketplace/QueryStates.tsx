import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, tw } from '@/theme/tokens';

export function QueryLoading({ label = 'Loading…' }: { label?: string }) {
  return <View style={styles.center}><ActivityIndicator color={colors.brand600} /><Text style={styles.text}>{label}</Text></View>;
}

export function QueryError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.center}>
      <Text accessibilityRole="alert" style={styles.error}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable>
    </View>
  );
}

export function QueryEmpty({ message }: { message: string }) {
  return <View style={styles.center}><Text style={styles.text}>{message}</Text></View>;
}

export function RefreshWarning({ message = 'Could not refresh. Showing the last available information.', onRetry }: { message?: string; onRetry: () => void }) {
  return (
    <View accessibilityRole="alert" style={styles.warning}>
      <Text style={styles.warningText}>{message}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Retry refresh" onPress={onRetry} style={styles.warningRetry}>
        <Text style={styles.warningRetryText}>Retry</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: tw.slate500, textAlign: 'center' },
  error: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: tw.red700, textAlign: 'center' },
  retry: { minHeight: 44, minWidth: 120, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand600, paddingHorizontal: 18 },
  retryText: { fontFamily: fonts.bold, fontSize: 13, color: '#ffffff' },
  warning: { minHeight: 48, margin: 12, marginBottom: 4, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: tw.amber200, backgroundColor: tw.amber50, paddingLeft: 12, paddingRight: 4, paddingVertical: 4 },
  warningText: { flex: 1, fontFamily: fonts.regular, fontSize: 11, lineHeight: 16, color: tw.amber900 },
  warningRetry: { minWidth: 64, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#ffffff' },
  warningRetryText: { fontFamily: fonts.bold, fontSize: 11, color: tw.amber900 },
});
