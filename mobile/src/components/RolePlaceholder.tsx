import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { useSession } from '@/features/auth/session-store';
import { colors, fonts, tw } from '@/theme/tokens';

/**
 * TEMPORARY Phase 2 placeholder for a role's starting screen. It only proves
 * routing and sign-out; the real screens replace it in their own phases.
 */
export function RolePlaceholder({ area, webPath, signOutTo }: { area: string; webPath: string; signOutTo: '/login' | '/care-login' }) {
  const router = useRouter();
  const user = useSession((state) => state.user);
  const signOut = useSession((state) => state.signOut);
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.tag}>TEMPORARY PLACEHOLDER · PHASE 2</Text>
        <Text accessibilityRole="header" style={styles.title}>
          {area}
        </Text>
        <Text style={styles.body}>
          Signed in as {user?.name} ({user?.role}). This screen stands in for the website&apos;s {webPath} and will be replaced when that area is built.
        </Text>
        <Button label="Open Ghar Safar home" onPress={() => router.push('/home')} />
        <Button
          variant="outline"
          label="Sign out"
          onPress={() => void signOut(null, signOutTo)}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas, justifyContent: 'center', padding: 16 },
  card: { backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: tw.slate200, padding: 24, gap: 12 },
  tag: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, color: tw.amber900, backgroundColor: tw.amber50, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  title: { fontFamily: fonts.bold, fontSize: 22, color: tw.slate900 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: tw.slate600 },
});
