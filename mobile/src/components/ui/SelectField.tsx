import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, ChevronDown } from 'lucide-react-native';
import { colors, fonts, tw } from '@/theme/tokens';

export interface SelectOption {
  value: string;
  label: string;
}

/** Native replacement for the website's <select> controls (same options and values). */
export function SelectField({
  label,
  value,
  options,
  onChange,
  compact,
  dark,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  compact?: boolean;
  dark?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value) ?? options[0];
  return (
    <View style={styles.wrap}>
      <Text style={[compact ? styles.compactLabel : styles.label, dark && { color: colors.ink700 }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.label ?? ''}`}
        accessibilityHint="Opens the list of options"
        onPress={() => setOpen(true)}
        style={[styles.box, compact && styles.compactBox]}
      >
        <Text numberOfLines={1} style={styles.value}>
          {selected?.label}
        </Text>
        <ChevronDown size={16} color={tw.slate500} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close options">
          <View style={styles.sheet}>
            <Text accessibilityRole="header" style={styles.sheetTitle}>
              {label}
            </Text>
            <FlatList
              data={options}
              keyExtractor={(item) => item.value || '__any'}
              renderItem={({ item }) => {
                const active = item.value === value;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      onChange(item.value);
                      setOpen(false);
                    }}
                    style={({ pressed }) => [styles.option, pressed && { backgroundColor: tw.slate50 }]}
                  >
                    <Text style={[styles.optionText, active && { color: colors.brand700, fontFamily: fonts.semibold }]}>{item.label}</Text>
                    {active ? <Check size={16} color={colors.brand700} /> : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4, flex: 1, minWidth: 0 },
  label: { fontFamily: fonts.medium, fontSize: 12, color: tw.slate600 },
  compactLabel: { fontFamily: fonts.semibold, fontSize: 11, color: colors.ink700 },
  box: { minHeight: 48, borderWidth: 1, borderColor: tw.slate200, borderRadius: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#ffffff' },
  compactBox: { minHeight: 40, borderColor: '#E2E8F0', backgroundColor: '#F7F9FC', paddingHorizontal: 8 },
  value: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.ink700 },
  backdrop: { flex: 1, backgroundColor: 'rgba(7,27,43,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#ffffff', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 16, paddingBottom: 24, maxHeight: '70%' },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.ink700, paddingHorizontal: 20, paddingBottom: 8 },
  option: { minHeight: 48, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  optionText: { fontFamily: fonts.regular, fontSize: 15, color: colors.ink700 },
});
