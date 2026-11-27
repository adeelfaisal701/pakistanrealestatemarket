import { MarketplaceHome } from '@/components/marketplace/MarketplaceHome';

/** The website homepage ("/") is public; this route opens it for signed-in users too. */
export default function HomeScreen() {
  return <MarketplaceHome />;
}
