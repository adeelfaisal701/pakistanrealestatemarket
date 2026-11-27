import { useLocalSearchParams } from 'expo-router';
import { DirectoryProfile } from '@/components/marketplace/DirectoryProfile';
import { websiteSlugify } from '@/features/marketplace/url-normalization';
import { PUBLIC_MARKETPLACE_ORIGIN } from '@/features/property-details/contact-actions';

export default function AgencyProfileScreen() {
  const params = useLocalSearchParams<{ name?: string | string[] }>();
  const name = typeof params.name === 'string' ? params.name.trim() : '';
  const slug = websiteSlugify(name);
  const path = slug ? `/agencies/${slug}` : `/agencies?name=${encodeURIComponent(name)}`;
  const uri = name ? `${PUBLIC_MARKETPLACE_ORIGIN}${path}` : undefined;
  return <DirectoryProfile key={uri} uri={uri} kind="agency" />;
}
