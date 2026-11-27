import { useLocalSearchParams } from 'expo-router';
import { DirectoryProfile } from '@/components/marketplace/DirectoryProfile';
import { PUBLIC_MARKETPLACE_ORIGIN } from '@/features/property-details/contact-actions';

export default function AgentProfileScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  // The website accepts a bare ObjectId and redirects to its canonical slug-ID URL.
  const uri = typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id)
    ? `${PUBLIC_MARKETPLACE_ORIGIN}/agents/${id.toLowerCase()}`
    : undefined;
  return <DirectoryProfile key={uri} uri={uri} kind="agent" />;
}
