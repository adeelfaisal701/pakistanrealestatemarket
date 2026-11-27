import { useState } from 'react';
import { ChevronDown } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { buildPropertyFeatureGroups } from '@/features/property-details/presentation';
import type { PropertyFeatureData } from '@/types/marketplace';
import { fonts, tw } from '@/theme/tokens';

export function PropertyFeatureSections({ features, residential }: { features: PropertyFeatureData | undefined; residential: boolean }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const groups = buildPropertyFeatureGroups(features);
  const entries = (id: string) => groups.find((group) => group.id === id)?.entries ?? [];
  const categories = [
    { id: 'construction', title: 'Construction, interior & utilities', entries: [...entries('construction').filter((entry) => residential || entry.label !== 'Furnishing'), ...entries('utilities')] },
    ...(['community', 'nearby', 'rooms', 'outdoor'] as const).flatMap((id) => {
      const group = groups.find((candidate) => candidate.id === id);
      return group ? [{ ...group, title: id === 'rooms' ? 'Rooms & spaces' : group.title }] : [];
    }),
  ].filter((category) => category.entries.length > 0);
  const total = categories.reduce((count, category) => count + category.entries.length, 0);
  if (!total) return null;

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>{total} Features &amp; amenities</Text>
      {categories.map((category) => {
        const open = expanded === category.id;
        return (
          <View key={category.id} style={styles.category}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setExpanded(open ? null : category.id)} style={styles.toggle}>
              <Text style={styles.title}>{category.title}</Text>
              <Text style={styles.count}>{category.entries.length}</Text>
              <ChevronDown size={16} color={tw.slate500} style={open && styles.expandedChevron} />
            </Pressable>
            {open ? (
              <View style={styles.entries}>
                {category.entries.map((entry) => (
                  <Text key={entry.label} style={styles.entry}>
                    {entry.label}{entry.value === undefined ? '' : ` · ${entry.value}`}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginHorizontal: 16, marginTop: 24, borderRadius: 16, backgroundColor: '#ffffff', padding: 16, gap: 8, elevation: 2 },
  heading: { marginBottom: 4, fontFamily: fonts.bold, fontSize: 18, color: tw.slate900 },
  category: { borderWidth: 1, borderColor: tw.slate200, borderRadius: 12 },
  toggle: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
  title: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: tw.slate900 },
  count: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: tw.emerald50, fontFamily: fonts.semibold, fontSize: 12, color: tw.emerald800 },
  expandedChevron: { transform: [{ rotate: '180deg' }] },
  entries: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: tw.slate100 },
  entry: { maxWidth: '100%', borderRadius: 8, backgroundColor: tw.slate50, paddingHorizontal: 10, paddingVertical: 6, fontFamily: fonts.regular, fontSize: 12, lineHeight: 20, color: tw.slate700 },
});
