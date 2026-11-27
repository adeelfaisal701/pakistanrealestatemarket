import type { ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, tw } from '@/theme/tokens';

const logo = require('../../../assets/ghar-safar-logo.png');

/** Keyboard-safe scrolling screen used by every auth form. */
export function KeyboardScreen({ children, background = colors.canvas }: { children: ReactNode; background?: string }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Real Estate auth card: Card + centred logo, CardTitle text-2xl bold, CardDescription. */
export function RealEstateAuthCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <KeyboardScreen>
      <View style={styles.card}>
        <View style={styles.header}>
          <Image source={logo} accessibilityLabel="Ghar Safar logo" style={styles.logo} resizeMode="contain" />
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          <Text style={styles.description}>{description}</Text>
        </View>
        <View style={styles.content}>{children}</View>
      </View>
    </KeyboardScreen>
  );
}

/** Property Care auth shell (PropertyCareAuthLayout mobile layout: care gradient header + overlapping card). */
export function CareAuthCard({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <KeyboardScreen background={colors.care50}>
      <View style={styles.careHeader}>
        <Image source={logo} accessibilityLabel="Ghar Safar logo" style={styles.careLogo} resizeMode="contain" />
        <View>
          <Text style={styles.careBrand}>Ghar Safar</Text>
          <Text style={styles.careKicker}>PROPERTY CARE</Text>
        </View>
      </View>
      <View style={styles.careCard}>
        <Text accessibilityRole="header" style={styles.careTitle}>
          {title}
        </Text>
        <Text style={styles.careSubtitle}>{subtitle}</Text>
        <View style={styles.careBody}>{children}</View>
      </View>
      {footer ? <View style={styles.careFooter}>{footer}</View> : null}
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 32 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tw.slate200,
    shadowColor: colors.ink700,
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  header: { alignItems: 'center', padding: 24, paddingBottom: 0, gap: 8 },
  logo: { width: 48, height: 48 },
  title: { fontFamily: fonts.bold, fontSize: 24, color: tw.slate900, textAlign: 'center' },
  description: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: tw.slate500, textAlign: 'center' },
  content: { padding: 24, gap: 24 },
  careHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.care800, marginHorizontal: -16, marginTop: -32, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 76 },
  careLogo: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#ffffff' },
  careBrand: { fontFamily: fonts.extrabold, fontSize: 16, color: '#ffffff' },
  careKicker: { fontFamily: fonts.extrabold, fontSize: 10, letterSpacing: 1.8, color: colors.care300 },
  careCard: {
    marginTop: -56,
    backgroundColor: '#ffffff',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#e2e9f3',
    padding: 24,
    shadowColor: colors.careInk,
    shadowOpacity: 0.1,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 18 },
    elevation: 6,
  },
  careTitle: { fontFamily: fonts.extrabold, fontSize: 28, lineHeight: 32, color: colors.careInk },
  careSubtitle: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 24, color: tw.slate500, marginTop: 8 },
  careBody: { marginTop: 24 },
  careFooter: { marginTop: 24 },
});
