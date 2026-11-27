import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, tw } from '@/theme/tokens';

interface Option<T extends string> {
  value: T;
  label: string;
  icon?: (active: boolean) => ReactNode;
}

/** The website's two-option account-type switcher (bg-slate-100 p-1 rounded-xl, active = white + emerald-600). */
export function Segmented<T extends string>({ options, value, onChange, accessibilityLabel }: { options: Option<T>[]; value: T; onChange: (value: T) => void; accessibilityLabel: string }) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} style={styles.track}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={[styles.option, active && styles.active]}
          >
            {option.icon?.(active)}
            <Text style={[styles.text, { color: active ? tw.emerald600 : tw.slate500 }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', backgroundColor: tw.slate100, borderRadius: 12, padding: 4, gap: 4 },
  option: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 8 },
  active: { backgroundColor: '#ffffff', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  text: { fontFamily: fonts.semibold, fontSize: 12 },
});
