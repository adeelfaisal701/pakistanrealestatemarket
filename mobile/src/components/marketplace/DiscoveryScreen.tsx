import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { ArrowLeft, House } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { marketplace } from '@/theme/marketplace';
import { fonts } from '@/theme/tokens';

export function DiscoveryScreen({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} style={styles.iconButton}>
          <ArrowLeft size={21} color={marketplace.primary} />
        </Pressable>
        <View style={styles.heading}>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</Text>
          {subtitle ? <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        <Pressable accessibilityRole="link" accessibilityLabel="Go to Home" onPress={() => router.push('/home')} style={styles.iconButton}>
          <House size={20} color={marketplace.primary} />
        </Pressable>
      </View>
      <View style={styles.content}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: marketplace.canvas },
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: marketplace.gutter, borderBottomWidth: 1, borderBottomColor: marketplace.border },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: marketplace.tonal },
  heading: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.extrabold, fontSize: 18, color: marketplace.ink },
  subtitle: { marginTop: 1, fontFamily: fonts.regular, fontSize: 11, color: marketplace.muted },
  content: { flex: 1 },
});
