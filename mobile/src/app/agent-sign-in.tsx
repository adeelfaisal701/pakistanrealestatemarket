import { useRouter } from 'expo-router';
import { RealEstateLoginForm } from '@/components/auth/RealEstateLoginForm';

/**
 * "Sign in as an agent" from the Agent account required screen. The website
 * opens /login?returnTo=/agent while the current (non-agent) session is still
 * active; the session is replaced only when the agent sign-in succeeds. /login
 * in the app is limited to signed-out users, so this route offers the same
 * form to a signed-in non-agent, then continues to the verified role home.
 */
export default function AgentSignInScreen() {
  const router = useRouter();
  return <RealEstateLoginForm onSignedIn={() => router.replace('/')} />;
}
