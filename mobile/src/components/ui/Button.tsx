import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { colors, fonts, tw } from '@/theme/tokens';

type Variant = 'primary' | 'outline' | 'carePrimary' | 'careSecondary' | 'whatsapp';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  /** Trailing icon (the website uses an ArrowRight on auth submit buttons). */
  icon?: ReactNode;
  leadingIcon?: ReactNode;
  style?: ViewStyle;
  accessibilityHint?: string;
}

/**
 * Mirrors components/ui/button.tsx (default = brand-600, outline) and the
 * PropertyCareUI primaryBtn / secondaryBtn styles.
 */
export function Button({ label, onPress, variant = 'primary', disabled, loading, icon, leadingIcon, style, accessibilityHint }: ButtonProps) {
  const v = variants[variant];
  const inactive = Boolean(disabled || loading);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: Boolean(loading) }}
      accessibilityHint={accessibilityHint}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.base, v.box, inactive && { opacity: variant.startsWith('care') ? 0.6 : 0.5 }, pressed && !inactive && { backgroundColor: v.pressed, transform: [{ scale: 0.98 }] }, style]}
    >
      <View style={styles.row}>
        {loading ? <ActivityIndicator size="small" color={v.text.color} /> : leadingIcon}
        <Text style={[styles.text, v.text]}>{label}</Text>
        {icon}
      </View>
    </Pressable>
  );
}

const variants: Record<Variant, { box: ViewStyle; text: { color: string; fontFamily: string }; pressed: string }> = {
  primary: { box: { backgroundColor: colors.brand600, minHeight: 44 }, text: { color: '#ffffff', fontFamily: fonts.semibold }, pressed: colors.brand700 },
  outline: { box: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: tw.slate200, minHeight: 44 }, text: { color: colors.ink700, fontFamily: fonts.semibold }, pressed: tw.slate50 },
  carePrimary: { box: { backgroundColor: colors.care600, minHeight: 48 }, text: { color: '#ffffff', fontFamily: fonts.bold }, pressed: colors.care700 },
  careSecondary: { box: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: colors.care200, minHeight: 48 }, text: { color: colors.care700, fontFamily: fonts.bold }, pressed: colors.care50 },
  whatsapp: { box: { backgroundColor: tw.whatsapp, minHeight: 48 }, text: { color: '#ffffff', fontFamily: fonts.bold }, pressed: '#1ebe5d' },
};

const styles = StyleSheet.create({
  base: { borderRadius: 12, paddingHorizontal: 20, justifyContent: 'center', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { fontSize: 14 },
});
