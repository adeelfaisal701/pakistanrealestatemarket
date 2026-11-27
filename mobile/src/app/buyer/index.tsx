import { useLocalSearchParams, useRouter } from 'expo-router';
import { BuyerDashboard } from '@/components/buyer/BuyerDashboard';
import { BuyerRecommendations, BuyerSavedProperties } from '@/components/buyer/BuyerListings';
import { BuyerProfileScreen } from '@/components/buyer/BuyerProfileScreen';
import { BuyerSavedSearches } from '@/components/buyer/BuyerSavedSearches';
import { BuyerSavedSearchEditor } from '@/components/buyer/BuyerSavedSearchEditor';
import { BuyerInquiries } from '@/components/buyer/BuyerInquiries';
import { BuyerConversationRoute } from '@/components/buyer/BuyerConversation';
import { BuyerRequirements, BuyerRequirementRoute } from '@/components/buyer/BuyerRequirements';
import { BuyerNotifications } from '@/components/buyer/BuyerNotifications';
import { useSession } from '@/features/auth/session-store';
import { buyerHref, buyerRequirementHref } from '@/features/buyer/routes';
import { currentBuyerSession } from '@/features/buyer/session';
import { searchPrefill } from '@/features/buyer/search-prefill';
import { openHomeMaintenance } from '@/features/navigation/corrections';
import PropertiesScreen from '../properties';

export default function BuyerHome() {
  const router = useRouter();
  const params = useLocalSearchParams<Record<string, string | string[] | undefined>>();
  const { view, source, buyerSession } = params;
  const id = typeof params.id === 'string' ? params.id : undefined;
  const user = useSession((state) => state.user);
  const signOut = useSession((state) => state.signOut);
  const session = currentBuyerSession();
  if (!user || !session || user.id !== session.accountId) return null;

  if (view === 'profile') {
    const goBack = () => {
      if (router.canGoBack()) router.back();
      else router.replace('/buyer');
    };
    return <BuyerProfileScreen
      key={session.version}
      session={session}
      onBack={goBack}
      onDashboard={() => router.replace('/buyer')}
      onOpen={(destination) => router.push(buyerHref(destination))}
      onCreateRequirement={() => router.push(buyerRequirementHref('create-requirement', session.version))}
      onPropertyCare={() => openHomeMaintenance(router)}
      onExplore={() => router.push('/properties')}
      onSignOut={() => void signOut(null, '/login')}
    />;
  }
  if (view === 'saved-properties') return <BuyerSavedProperties key={session.version} session={session} />;
  if (view === 'saved-searches') return <BuyerSavedSearches key={session.version} session={session} />;
  if (view === 'recommendations') return <BuyerRecommendations key={session.version} session={session} />;
  if (view === 'notifications') return <BuyerNotifications key={session.version} session={session} />;
  if (view === 'inquiries' || view === 'inbox') return <BuyerInquiries key={`${session.version}:${view}`} session={session} inbox={view === 'inbox'} />;
  if (view === 'conversation') return <BuyerConversationRoute key={session.version} session={session} params={params} />;
  if (view === 'requirements' || view === 'received-offers') return <BuyerRequirements key={`${session.version}:${view}`} session={session} offersOnly={view === 'received-offers'} />;
  if (view === 'requirement' || view === 'offer' || view === 'create-requirement' || view === 'edit-requirement') return <BuyerRequirementRoute key={session.version} session={session} params={params} />;
  // Keep criteria from an opened saved search in the protected navigator.
  if (view === 'search-matches' && buyerSession === String(session.version)) return <PropertiesScreen key={session.version} />;
  if (view === 'edit-search') {
    const prefill = !id && source === 'marketplace' && buyerSession === String(session.version) ? searchPrefill(params) : undefined;
    return <BuyerSavedSearchEditor key={`${session.version}:${id ?? ''}:${JSON.stringify(prefill)}`} session={session} id={id} prefill={prefill} fromMarketplace={source === 'marketplace'} onDone={() => {
      if (router.canGoBack()) router.back();
      else router.replace(buyerHref('saved-searches'));
    }} />;
  }

  return (
    <BuyerDashboard
      key={session.version}
      session={session}
      name={user.name}
      onProfile={() => router.push(buyerHref('profile'))}
      onOpen={(destination) => router.push(buyerHref(destination))}
      onSignOut={() => void signOut(null, '/login')}
    />
  );
}
