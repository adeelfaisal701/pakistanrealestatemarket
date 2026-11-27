import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Eye, EyeOff, type LucideIcon } from 'lucide-react-native';
import { colors, fonts, tw } from '@/theme/tokens';

export type FieldTheme = 'realEstate' | 'care';

interface FieldProps extends Omit<TextInputProps, 'style'> {
  label: ReactNode;
  icon?: LucideIcon;
  error?: string;
  theme?: FieldTheme;
  /** Adds the website's show/hide password toggle (Property Care forms). */
  passwordToggle?: { visible: boolean; onToggle: () => void };
  labelAccessory?: ReactNode;
  multilineRows?: number;
}

/**
 * Mirrors the website inputs: components/ui/input.tsx (Real Estate, h-11 rounded-xl
 * slate border, brand focus) and PropertyCareUI `pc.input` (min-h-12, care focus).
 */
export function Field({ label, icon: Icon, error, theme = 'realEstate', passwordToggle, labelAccessory, multilineRows, ...input }: FieldProps) {
  const [focused, setFocused] = useState(false);
  const care = theme === 'care';
  const borderColor = error && care ? tw.rose400 : focused ? (care ? colors.care600 : colors.brand500) : care ? '#d4deeb' : tw.slate200;
  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <Text style={care ? styles.careLabel : styles.label}>{label}</Text>
        {labelAccessory}
      </View>
      <View style={[styles.box, care ? styles.careBox : styles.realBox, { borderColor }, multilineRows ? { minHeight: 22 * multilineRows + 20, alignItems: 'flex-start' } : null]}>
        {Icon ? <Icon size={16} color={tw.slate400} style={styles.icon} /> : null}
        <TextInput
          {...input}
          multiline={Boolean(multilineRows)}
          secureTextEntry={passwordToggle ? !passwordToggle.visible : input.secureTextEntry}
          placeholderTextColor={tw.slate400}
          onFocus={(event) => {
            setFocused(true);
            input.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            input.onBlur?.(event);
          }}
          aria-invalid={Boolean(error)}
          style={[styles.input, care ? styles.careInput : styles.realInput, multilineRows ? styles.multiline : null]}
        />
        {passwordToggle ? (
          <Pressable
            onPress={passwordToggle.onToggle}
            accessibilityRole="button"
            accessibilityLabel={passwordToggle.visible ? 'Hide password' : 'Show password'}
            accessibilityState={{ selected: passwordToggle.visible }}
            hitSlop={8}
            style={styles.toggle}
          >
            {passwordToggle.visible ? <EyeOff size={16} color={tw.slate500} /> : <Eye size={16} color={tw.slate500} />}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={care ? styles.careError : styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontFamily: fonts.semibold, fontSize: 12, color: tw.slate700 },
  careLabel: { fontFamily: fonts.semibold, fontSize: 14, color: tw.slate800 },
  box: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, backgroundColor: '#ffffff' },
  realBox: { minHeight: 44 },
  careBox: { minHeight: 48 },
  icon: { marginLeft: 14 },
  input: { flex: 1, color: colors.ink700, paddingVertical: 8 },
  realInput: { fontFamily: fonts.regular, fontSize: 14, paddingHorizontal: 12 },
  careInput: { fontFamily: fonts.regular, fontSize: 15, color: colors.careInk, paddingHorizontal: 16 },
  multiline: { textAlignVertical: 'top', paddingTop: 10 },
  toggle: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginRight: 6, borderRadius: 12 },
  error: { fontFamily: fonts.regular, fontSize: 12, color: tw.red600 },
  careError: { fontFamily: fonts.semibold, fontSize: 12, color: tw.rose600 },
});
