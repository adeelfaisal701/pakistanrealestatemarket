import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, useRouter } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { useSession } from '@/features/auth/session-store';
import { colors, fonts, tw } from '@/theme/tokens';

/**
 * Agent CRM / agent-only pages for an account without the agent role —
 * the website's AgentAccessGuard "denied" state
 * (frontend/src/components/crm/AgentAccessGuard.tsx). The agent routes stay
 * guarded; this screen never opens them for another role.
 */
export default function AgentRequiredScreen() {
  const router = useRouter();
  const user = useSession((state) => state.user);
  const status = useSession((state) => state.status);
  const signOut = useSession((state) => state.signOut);
  const [leaving, setLeaving] = useState(false);

  if (leaving) return null;
  // Website: signed-out visitors are sent to /login; agents reach their area.
  if (status !== 'signedIn' || !user) return <Redirect href="/login" />;
  if (user.role === 'agent') return <Redirect href={user.profileComplete ? '/agent' : '/agent/profile-completion'} />;

  const signOutAndRegister = async () => {
    // Website: clear the session, then open /agent/register (invite-only agent page).
    setLeaving(true);
    await signOut();
    router.replace('/agent-register');
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>
          Agent account required
        </Text>
        <Text style={styles.body}>
          This account is registered as a {user.role}. Only agent accounts can manage listings. If you already have an agent account, sign in with that account.
          Otherwise, register as an agent or ask an administrator to review your account role.
        </Text>
        <View style={styles.actions}>
          <Button label="Sign in as an agent" onPress={() => router.push('/agent-sign-in')} />
          <Button variant="outline" label="Sign out and register as an agent" onPress={() => void signOutAndRegister()} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas, justifyContent: 'center', padding: 16 },
  card: { backgroundColor: '#ffffff', borderRadius: 24, borderWidth: 1, borderColor: tw.slate200, padding: 32, alignItems: 'center' },
  title: { fontFamily: fonts.bold, fontSize: 20, color: tw.slate900, textAlign: 'center' },
  body: { marginTop: 8, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: tw.slate600, textAlign: 'center' },
  actions: { marginTop: 24, gap: 12, alignSelf: 'stretch' },
});
