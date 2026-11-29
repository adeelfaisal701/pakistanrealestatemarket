import { StyleSheet, Text, View } from 'react-native';
import type { MarketplaceProperty } from '@/types/marketplace';

/** The API supplies this only when the promotion is currently active. */
export function PromotionBadge({ promotion }: { promotion: MarketplaceProperty['activePromotionPackage'] }) {
  if (promotion !== 'prime' && promotion !== 'elite') return null;
  return <View pointerEvents="none" style={[styles.badge, promotion === 'elite' ? styles.elite : styles.prime]}><Text style={styles.text}>{promotion === 'elite' ? 'ELITE' : 'PRIME'}</Text></View>;
}
const styles = StyleSheet.create({
  badge: { position: 'absolute', left: 9, top: 9, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, elevation: 3 },
  elite: { backgroundColor: '#6336C9' }, prime: { backgroundColor: '#087E91' },
  text: { color: '#ffffff', fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
});
