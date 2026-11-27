import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Clock } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { LATER_FEATURES, type LaterFeature } from '@/features/marketplace/later';
import { colors, fonts, tw } from '@/theme/tokens';

/**
 * Honest stand-in for a website destination that a later phase of the app
 * implements. It never shows fake content.
 */
export function LaterNotice({ feature, subject }: { feature: LaterFeature; subject?: string }) {
  const router = useRouter();
  const info = LATER_FEATURES[feature];
  const message = 'message' in info ? info.message : undefined;
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.card}>
        <View style={styles.icon}>
          <Clock size={24} color={colors.brand600} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {info.title}
        </Text>
        {subject ? (
          <Text numberOfLines={2} style={styles.subject}>
            {subject}
          </Text>
        ) : null}
        <Text style={styles.body}>
          {message ?? (info.phase
            ? `This part of Ghar Safar is coming to the app in ${info.phase}. It is available on the Ghar Safar website today.`
            : 'This page has not been published by Ghar Safar yet. The website links to it, but it is not available there either.')}
        </Text>
        <Button label="Go back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas, justifyContent: 'center', padding: 16 },
  card: { backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: tw.slate200, padding: 24, gap: 12, alignItems: 'stretch' },
  icon: { alignSelf: 'center', width: 52, height: 52, borderRadius: 26, backgroundColor: colors.brand100, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.bold, fontSize: 20, color: tw.slate900, textAlign: 'center' },
  subject: { fontFamily: fonts.semibold, fontSize: 14, color: colors.brand700, textAlign: 'center' },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: tw.slate600, textAlign: 'center' },
});
