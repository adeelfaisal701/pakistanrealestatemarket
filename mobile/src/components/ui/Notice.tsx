import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, tw } from '@/theme/tokens';

type Tone = 'error' | 'success' | 'warning' | 'info' | 'inlineError' | 'inlineSuccess';

/**
 * Status/alert messages. `inlineError`/`inlineSuccess` match the Real Estate
 * pages' plain red/emerald text; the boxed tones match Property Care alerts.
 */
export function Notice({ tone, children }: { tone: Tone; children: ReactNode }) {
  const role = tone === 'error' || tone === 'inlineError' || tone === 'warning' ? 'alert' : 'text';
  if (tone === 'inlineError' || tone === 'inlineSuccess') {
    return (
      <Text accessibilityRole={role} accessibilityLiveRegion="polite" style={[styles.inline, { color: tone === 'inlineError' ? tw.red600 : tw.emerald700 }]}>
        {children}
      </Text>
    );
  }
  const palette = {
    error: { bg: tw.rose50, border: tw.rose200, text: tw.rose700 },
    success: { bg: tw.emerald50, border: tw.emerald50, text: tw.emerald800 },
    warning: { bg: tw.amber50, border: tw.amber200, text: tw.amber900 },
    info: { bg: colors.care100, border: colors.care100, text: tw.slate700 },
  }[tone];
  return (
    <View accessibilityRole={role} accessibilityLiveRegion="polite" style={[styles.box, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Text style={[styles.boxText, { color: palette.text }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  inline: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  box: { borderWidth: 1, borderRadius: 16, padding: 12 },
  boxText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
});
