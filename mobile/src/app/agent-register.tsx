import { StyleSheet, Text, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { RealEstateAuthCard } from '@/components/ui/AuthScreen';
import { fonts, tw } from '@/theme/tokens';

/** Agent Accounts by Invite Only — frontend/src/app/(auth)/agent/register/page.tsx. */
export default function AgentRegisterScreen() {
  const router = useRouter();
  return (
    <RealEstateAuthCard
      title="Agent Accounts by Invite Only"
      description="Estate agent and agency accounts are created by the platform administrator. If you are an agent, please contact your administrator to have your account set up."
    >
      <View style={styles.badge}>
        <ShieldCheck size={28} color={tw.emerald600} />
      </View>
      <View style={styles.actions}>
        <Button label="Sign In to Your Account" onPress={() => router.replace('/login')} />
        <Text style={styles.footer}>
          Looking to buy or invest?{' '}
          {/* The website links to /auth/register, which has no page; the buyer form lives at /register. */}
          <Link href="/register" style={styles.link}>
            Create a Buyer Account
          </Link>
        </Text>
      </View>
    </RealEstateAuthCard>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'center', width: 56, height: 56, borderRadius: 28, backgroundColor: tw.emerald50, alignItems: 'center', justifyContent: 'center', marginTop: -8 },
  actions: { gap: 12 },
  footer: { fontFamily: fonts.regular, fontSize: 12, color: tw.slate500, textAlign: 'center' },
  link: { fontFamily: fonts.semibold, color: tw.emerald600 },
});
