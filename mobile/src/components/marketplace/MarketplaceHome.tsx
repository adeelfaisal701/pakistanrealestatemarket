import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Building2, Compass, Heart, IdCard, Search } from 'lucide-react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_HOME_CITY, HomeHero, MarketplaceHeader, type HomeSearchPanel } from '@/components/marketplace/HomeHero';
import {
  AgentCrmBanner,
  FeaturedAgenciesSection,
  FeaturedAgentsSection,
  FeaturedPropertiesSection,
  ListPropertyCTA,
  OurProjectsSection,
  PopularLocationsSection,
  PropertyCareBanner,
  TopNeighborhoodsSection,
} from '@/components/marketplace/HomeSections';
import { SponsoredSection } from '@/components/promotions/SponsoredSection';
import { PromotionVisibilityProvider, usePromotionVisibilityNotifier } from '@/features/promotions/visibility-context';
import { useSession } from '@/features/auth/session-store';
import { buyerHref } from '@/features/buyer/routes';
import { currentBuyerSession } from '@/features/buyer/session';
import { fetchPublicProperties } from '@/features/marketplace/api';
import { projectsHref } from '@/features/marketplace/routes';
import { currentAccountHref } from '@/features/navigation/corrections';
import { getApiErrorMessage } from '@/lib/api-client';
import { marketplace } from '@/theme/marketplace';
import { fonts } from '@/theme/tokens';

export function MarketplaceHome() {
  return <PromotionVisibilityProvider><MarketplaceHomeContent /></PromotionVisibilityProvider>;
}

function MarketplaceBottomNavigation({ bottomInset, onHome }: { bottomInset: number; onHome: () => void }) {
  const router = useRouter();
  const user = useSession((state) => state.user);

  const openBuyerView = (view: 'saved-properties' | 'profile') => {
    const session = currentBuyerSession();
    if (user?.role === 'buyer' && session?.accountId === user.id) {
      router.push(buyerHref(view));
      return;
    }
    router.push(user ? currentAccountHref() : '/login');
  };

  const items = [
    { label: 'Explore', icon: Compass, onPress: onHome },
    { label: 'Saved', icon: Heart, onPress: () => openBuyerView('saved-properties') },
    { label: 'Search', icon: Search, onPress: () => router.push('/properties') },
    { label: 'Projects', icon: Building2, onPress: () => router.push(projectsHref()) },
    { label: 'Profile', icon: IdCard, onPress: () => openBuyerView('profile') },
  ] as const;

  return (
    <View accessibilityRole="tablist" style={[styles.bottomNav, { paddingBottom: bottomInset }]}>
      <View pointerEvents="none" style={styles.navSurface} />
      {items.map(({ label, icon: Icon, onPress }) => {
        const active = label === 'Explore';
        const raised = label === 'Search';
        return (
          <Pressable
            key={label}
            accessibilityLabel={label}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={onPress}
            style={({ pressed }) => [styles.navItem, raised && styles.raisedItem, pressed && styles.pressed]}
          >
            <View style={[styles.navIcon, active && styles.activeIcon, raised && styles.raisedIcon]}>
              {raised ? (
                <Svg width={52} height={52} style={StyleSheet.absoluteFill}>
                  <Defs>
                    <LinearGradient id="searchButton" x1="0" y1="1" x2="1" y2="0">
                      <Stop offset="0" stopColor={marketplace.primary} />
                      <Stop offset="1" stopColor="#10b981" />
                    </LinearGradient>
                  </Defs>
                  <Rect width={52} height={52} rx={26} fill="url(#searchButton)" />
                </Svg>
              ) : null}
              <Icon size={raised ? 26 : 20} color={raised ? marketplace.white : active ? marketplace.primary : marketplace.muted} />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.navLabel, (active || raised) && styles.navLabelActive]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function MarketplaceHomeContent() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const notifyPromotionVisibility = usePromotionVisibilityNotifier();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const [city, setCity] = useState(DEFAULT_HOME_CITY);
  const [panel, setPanel] = useState<HomeSearchPanel>('property');
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const featured = useQuery({ queryKey: ['properties', 'home-featured'], queryFn: () => fetchPublicProperties({ limit: 6, sortBy: 'featured' }) });

  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android') return;
    // The stack promotes this same route and WebView when Maintenance is tapped.
    const idle = requestIdleCallback(() => router.prefetch('/maintenance'));
    return () => cancelIdleCallback(idle);
  }, [router]));

  const refresh = async () => {
    setRefreshing(true);
    await Promise.allSettled(
      ['landing-projects', 'properties', 'featured-agents', 'featured-agencies', 'promotions'].map((key) =>
        queryClient.refetchQueries({ queryKey: [key], type: 'active' })),
    );
    setRefreshing(false);
  };

  const scrollHome = () => scrollRef.current?.scrollTo({ y: 0, animated: true });
  const editLocation = () => {
    setPanel('filters');
    scrollHome();
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <View style={styles.screen}>
        <MarketplaceHeader city={city} onEditLocation={editLocation} />
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          keyboardShouldPersistTaps="handled"
          onScroll={notifyPromotionVisibility}
          scrollEventThrottle={100}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[marketplace.emerald]} />}
        >
          <HomeHero city={city} panel={panel} onCityChange={setCity} onPanelChange={setPanel} />
          <FeaturedPropertiesSection
            properties={featured.data ?? []}
            error={featured.isError && featured.data === undefined ? getApiErrorMessage(featured.error) : ''}
            loading={featured.isPending}
            refreshError={featured.isRefetchError && featured.data !== undefined}
            onRetry={() => void featured.refetch()}
          />
          <SponsoredSection placement="home_featured" />
          <OurProjectsSection />
          <FeaturedAgentsSection />
          <FeaturedAgenciesSection />
          <TopNeighborhoodsSection />
          <ListPropertyCTA />
          <AgentCrmBanner />
          <PopularLocationsSection />
          <PropertyCareBanner />
        </ScrollView>
        <MarketplaceBottomNavigation bottomInset={insets.bottom} onHome={scrollHome} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: marketplace.canvas },
  screen: { flex: 1 },
  scroll: { flex: 1 },
  content: { paddingBottom: 32 },
  bottomNav: { zIndex: 1, flexDirection: 'row', alignItems: 'stretch', marginTop: -20, paddingHorizontal: 4 },
  navSurface: { position: 'absolute', top: 20, right: 0, bottom: 0, left: 0, borderTopWidth: 1, borderTopColor: marketplace.border, backgroundColor: marketplace.white },
  navItem: { flex: 1, minWidth: 0, minHeight: 64, marginTop: 20, alignItems: 'center', justifyContent: 'flex-end', gap: 3, paddingHorizontal: 2, paddingBottom: 9 },
  raisedItem: { minHeight: 84, marginTop: 0, justifyContent: 'flex-start', zIndex: 1 },
  navIcon: { minWidth: 48, minHeight: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  activeIcon: { backgroundColor: '#ecfdf5' },
  raisedIcon: { width: 60, height: 60, borderRadius: 30, borderWidth: 4, borderColor: marketplace.white, backgroundColor: marketplace.primary },
  navLabel: { maxWidth: '100%', fontFamily: fonts.semibold, fontSize: 11, color: marketplace.muted, textAlign: 'center' },
  navLabelActive: { fontFamily: fonts.bold, color: marketplace.primary },
  pressed: { opacity: 0.68 },
});
