import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { DiscoveryScreen } from '@/components/marketplace/DiscoveryScreen';
import { QueryEmpty } from '@/components/marketplace/QueryStates';
import { Button } from '@/components/ui/Button';
import { LaterNotice } from '@/components/LaterNotice';
import { useSession } from '@/features/auth/session-store';
import { savedSearchEditorHref } from '@/features/buyer/routes';
import { LATER_FEATURES, type LaterFeature } from '@/features/marketplace/later';
import { currentAccountHref } from '@/features/navigation/corrections';

export default function ComingLaterScreen() {
  const { feature, subject } = useLocalSearchParams<{ feature?: string; subject?: string }>();
  if (feature === 'save-search') return <SaveSearchEntry />;
  const key: LaterFeature = feature && feature in LATER_FEATURES ? (feature as LaterFeature) : 'property-details';
  return <LaterNotice feature={key} subject={subject} />;
}

export function SaveSearchEntry() {
  const user = useSession((state) => state.user);
  const router = useRouter();
  if (user?.role === 'buyer') return <Redirect href={savedSearchEditorHref(undefined, true)} />;
  if (user?.role === 'agent' || user?.role === 'technician') return (
    <DiscoveryScreen title="Save search">
      <QueryEmpty message={`Saved searches require a buyer account. Your ${user.role} account remains signed in.`} />
      <Button label={user.role === 'agent' ? 'Return to agent workspace' : 'Return to technician workspace'} onPress={() => router.replace(currentAccountHref())} />
      <Button variant="outline" label="Marketplace" onPress={() => router.replace('/home')} />
    </DiscoveryScreen>
  );
  return (
    <DiscoveryScreen title="Save search">
      <QueryEmpty message="Sign in with a buyer account to save searches." />
      {user ? null : <Button label="Sign in" onPress={() => router.push('/login')} />}
    </DiscoveryScreen>
  );
}
