import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { isAxiosError } from 'axios';
import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  ChevronLeft,
  Bath,
  Bed,
  Eye,
  Home,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MapPin,
  Maximize2,
  Share2,
  ShieldCheck,
  MessageCircle,
} from 'lucide-react-native';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PropertySaveControl } from '@/components/buyer/PropertySaveControl';
import { PropertyContactActions, sharePublicProperty } from '@/components/marketplace/PropertyContactActions';
import { PropertyReportForm } from '@/components/marketplace/PropertyReportForm';
import { PropertyVisitorConversation } from '@/components/marketplace/PropertyVisitorConversation';
import { PropertyFeatureSections } from '@/components/marketplace/PropertyFeatureSections';
import { PropertyGallery } from '@/components/marketplace/PropertyGallery';
import { QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { RemoteImage } from '@/components/marketplace/RemoteImage';
import { SiteFooter } from '@/components/marketplace/SiteFooter';
import { SimilarPropertiesSection } from '@/components/marketplace/SimilarPropertiesSection';
import { SponsoredSection } from '@/components/promotions/SponsoredSection';
import { fetchPublicProperty } from '@/features/marketplace/api';
import { formatLandArea, formatViews } from '@/features/marketplace/format';
import { agencyHref, agentHref } from '@/features/marketplace/routes';
import {
  formatAvailabilityStatus,
  formatDetailPrice,
  formatListingDate,
  getApproximateLocationLinks,
  isMongoObjectId,
  isResidentialProperty,
  normalizePropertyId,
  positivePropertyCount,
  propertyQueryKey,
} from '@/features/property-details/presentation';
import { getApiErrorMessage } from '@/lib/api-client';
import { queryPresentation } from '@/lib/query-presentation';
import { usePropertyViewAnalytics } from '@/features/property-details/use-property-view-analytics';
import { PromotionVisibilityProvider, usePromotionVisibilityNotifier } from '@/features/promotions/visibility-context';
import type { MarketplaceProperty } from '@/types/marketplace';
import { colors, fonts, tw } from '@/theme/tokens';

function DetailRow({ label, value, wide }: { label: string; value: string | number | undefined; wide: boolean }) {
  if (value === undefined || value === '') return null;
  return (
    <View style={[styles.detailRow, wide && styles.detailRowWide]}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{String(value)}</Text>
    </View>
  );
}

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <View accessibilityLabel={`${label}: ${value}`} style={styles.fact}>
      <View style={styles.factIcon}>{icon}</View>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

function propertyErrorMessage(error: unknown): string {
  if (isAxiosError(error) && (error.response?.status === 400 || error.response?.status === 404)) {
    return 'This property listing could not be found or is no longer available.';
  }
  return getApiErrorMessage(error);
}

function AgentPanel({ property, children }: { property: MarketplaceProperty; children: ReactNode }) {
  const router = useRouter();
  const agent = property.agent;
  const name = agent?.name?.trim();
  const agentId = agent?._id;
  const agency = agent?.agencyName?.trim();
  const listed = formatListingDate(property.createdAt);
  const fallback = <Text style={styles.avatarInitials}>{name?.split(/\s+/).slice(0, 2).map((part) => part[0]).join('') || '?'}</Text>;
  const agentName = (
    <View style={styles.agentNameRow}>
      <Text numberOfLines={1} style={styles.agentName}>{name || 'Agent details unavailable'}</Text>
      {agent?.isVerified ? <CheckCircle2 accessibilityLabel="Verified agent" size={14} color={tw.emerald700} /> : null}
    </View>
  );

  return (
    <View style={[styles.panel, styles.agentPanel]}>
      <View style={styles.agentRow}>
        <RemoteImage uri={agent?.avatarUrl} style={styles.avatar} containerStyle={styles.avatar} accessibilityLabel={name ? `${name} profile photo` : 'Agent profile photo'} fallback={fallback} />
        <View style={styles.agentBody}>
          {name && agentId && isMongoObjectId(agentId) ? (
            <Pressable accessibilityRole="link" onPress={() => router.push(agentHref(agentId))}>{agentName}</Pressable>
          ) : agentName}
          {agency ? (
            <Pressable accessibilityRole="link" onPress={() => router.push(agencyHref(agency))}>
              <Text numberOfLines={1} style={styles.agentMeta}>{agency}</Text>
            </Pressable>
          ) : null}
          {agent?.city ? <Text style={styles.agentMeta}>{agent.city}</Text> : null}
        </View>
      </View>
      <View style={styles.agentContacts}>
        <PropertyContactActions property={property} detailAction="call" />
        {children}
      </View>
      <View style={styles.agentDetails}>
        {listed ? <View style={styles.metaRow}><CalendarDays size={16} color={tw.slate500} /><Text style={styles.agentMeta}>Listed {listed}</Text></View> : null}
        {typeof property.viewsCount === 'number' ? <View style={styles.metaRow}><Eye size={16} color={tw.slate500} /><Text style={styles.agentMeta}>{formatViews(property.viewsCount)} views</Text></View> : null}
      </View>
      {isMongoObjectId(property.id) ? <PropertyReportForm propertyId={property.id} /> : null}
    </View>
  );
}

const DETAIL_SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'attributes', label: 'Attributes' },
  { id: 'features', label: 'Features' },
  { id: 'location', label: 'Location' },
  { id: 'similar', label: 'Similar Properties' },
] as const;

type DetailSection = typeof DETAIL_SECTIONS[number]['id'];

const SAFETY_TIPS = [
  'Verify ownership and documents before making a payment.',
  'Inspect the property and confirm its exact location with the agent.',
  'Check agent or agency credentials before proceeding.',
  'Use secure payment channels and keep written transaction records.',
] as const;

export default function PropertyDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[]; title?: string | string[] }>();
  const router = useRouter();
  const propertyId = normalizePropertyId(params.id);
  const query = useQuery({
    queryKey: propertyQueryKey(propertyId),
    queryFn: () => fetchPublicProperty(propertyId),
    enabled: Boolean(propertyId),
  });
  const presentation = queryPresentation({
    isPending: query.isPending,
    isError: query.isError,
    isRefetchError: query.isRefetchError,
    hasData: query.data !== undefined,
  });
  const property = query.data;
  usePropertyViewAnalytics(propertyId, property);

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      <View style={styles.toolbar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} style={styles.toolbarButton}><ChevronLeft size={24} color={tw.slate800} /></Pressable>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.toolbarTitle}>Property Details</Text>
        {property ? (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel="Share property" onPress={() => void sharePublicProperty(property)} style={styles.toolbarButton}>
              <Share2 size={20} color={tw.slate600} />
            </Pressable>
            <PropertySaveControl propertyId={property.id} title={property.title} style={styles.headerSave} />
          </>
        ) : null}
      </View>
      {!propertyId ? (
        <QueryError message="This property link is invalid." onRetry={() => router.replace('/properties')} />
      ) : presentation.showLoading ? (
        <QueryLoading label="Loading property details…" />
      ) : presentation.showBlockingError ? (
        <QueryError message={propertyErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : property ? (
        <PromotionVisibilityProvider>
          <PropertyContent
            key={property.id}
            property={property}
            refreshing={query.isRefetching}
            refreshWarning={presentation.showRefreshWarning}
            onRefresh={() => void query.refetch()}
          />
        </PromotionVisibilityProvider>
      ) : null}
    </SafeAreaView>
  );
}

function ApproximateMap({ locality, wide }: { locality: string; wide: boolean }) {
  const [failed, setFailed] = useState(false);
  const uri = `https://maps.google.com/maps?q=${encodeURIComponent(locality)}&output=embed`;

  return (
    <View style={[styles.mapFrame, wide && styles.mapFrameWide]}>
      {failed ? <Text style={styles.mapFallback}>Map preview unavailable</Text> : (
        <WebView
          accessibilityLabel={`Approximate map of ${locality}`}
          source={{ uri }}
          style={styles.mapWebView}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={({ url }) =>
            url.startsWith('https://maps.google.com/maps?') || url.startsWith('https://www.google.com/maps/embed?')
          }
          onError={() => setFailed(true)}
          onHttpError={({ nativeEvent }) => {
            if (nativeEvent.url === uri || nativeEvent.url.startsWith('https://www.google.com/maps/embed?')) setFailed(true);
          }}
          nestedScrollEnabled
          incognito
          thirdPartyCookiesEnabled={false}
          setSupportMultipleWindows
          onOpenWindow={() => {}}
        />
      )}
    </View>
  );
}

function PropertyContent({
  property,
  refreshing,
  refreshWarning,
  onRefresh,
}: {
  property: MarketplaceProperty;
  refreshing: boolean;
  refreshWarning: boolean;
  onRefresh: () => void;
}) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const sectionOffsets = useRef<Partial<Record<DetailSection, number>>>({ overview: 0 });
  const agentBottom = useRef(Infinity);
  const [activeSection, setActiveSection] = useState<DetailSection>('overview');
  const [sticky, setSticky] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const notifyPromotionVisibility = usePromotionVisibilityNotifier();
  const city = property.location.city;
  const location = getApproximateLocationLinks(property.location);
  const availability = property.availabilityStatus?.trim() ? formatAvailabilityStatus(property.availabilityStatus) : 'Unconfirmed';
  const listedDate = formatListingDate(property.createdAt);
  const residential = isResidentialProperty(property.propertyType);
  const bedrooms = residential ? positivePropertyCount(property.features?.bedrooms) : undefined;
  const bathrooms = residential ? positivePropertyCount(property.features?.bathrooms) : undefined;
  const parking = positivePropertyCount(property.features?.parkingSpaces);
  const description = property.description?.trim() ?? '';

  const openLocation = async (url: string, provider: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Map unavailable', `Could not open ${provider}. Please try again.`);
    }
  };

  const sectionLayout = (id: DetailSection, y: number) => {
    sectionOffsets.current[id] = y;
  };
  const goToSection = (id: DetailSection) => {
    const y = sectionOffsets.current[id];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 56), animated: true });
  };

  const crumbs = [
    { label: 'Home', href: '/home' },
    { label: 'Properties', href: '/properties' },
    ...(city ? [{ label: city, href: { pathname: '/properties' as const, params: { city } } }] : []),
  ] as const;

  const contactRow = (open: () => void) => (
    <View style={styles.contactRow}>
      <PropertyContactActions property={property} detailAction="whatsapp" />
      {isMongoObjectId(property.id) ? (['Chat', 'Enquiry'] as const).map((label) => (
        <Pressable key={label} accessibilityRole="button" onPress={open} style={styles.chatButton}>
          <MessageCircle size={14} color="#ffffff" />
          <Text style={styles.chatText}>{label}</Text>
        </Pressable>
      )) : null}
    </View>
  );

  return (
    <PropertyVisitorConversation property={property}>
      {(openConversation) => (
        <View style={styles.detailLayout}>
          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={styles.content}
            onScroll={(event) => {
              notifyPromotionVisibility();
              const y = event.nativeEvent.contentOffset.y;
              setSticky(y >= agentBottom.current);
              let current: DetailSection = 'overview';
              for (const { id } of DETAIL_SECTIONS) {
                if ((sectionOffsets.current[id] ?? Infinity) <= y + 60) current = id;
              }
              setActiveSection(current);
            }}
            scrollEventThrottle={100}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.brand600]} />}
          >
            {refreshWarning ? <RefreshWarning onRetry={onRefresh} /> : null}
            <PropertyGallery
              images={property.images}
              title={property.title}
              purpose={property.purpose}
            />

            <View style={styles.summary}>
              <View accessibilityLabel="Breadcrumbs" style={styles.breadcrumbs}>
                {crumbs.map(({ label, href }, index) => (
                  <View key={index} style={styles.crumb}>
                    <Text accessibilityRole="link" onPress={() => router.push(href)} style={styles.crumbLink}>{label}</Text>
                    <Text style={styles.crumbLink}>›</Text>
                  </View>
                ))}
                <Text style={styles.crumbTitle}>{property.title}</Text>
              </View>
              <Text style={styles.price}>
                {formatDetailPrice(property.price)}{property.purpose === 'Rent' ? <Text style={styles.rentSuffix}> / month</Text> : null}
              </Text>
              <View style={styles.badges}>
                <Text style={styles.typeBadge}>{property.propertyType}</Text>
                <Text style={styles.availabilityBadge}>{availability}</Text>
              </View>
              <Text accessibilityRole="header" style={styles.title}>{property.title}</Text>
              {location ? (
                <View style={styles.locationLine}>
                  <MapPin size={17} color={colors.brand600} />
                  <Text style={styles.locationText}>{location.label}</Text>
                </View>
              ) : null}
              <View style={styles.facts}>
                <Fact icon={<Maximize2 size={16} color={tw.emerald700} />} label="Area" value={formatLandArea(property.areaSize, property.areaUnit)} />
                <Fact icon={<Home size={16} color={tw.emerald700} />} label="Property type" value={property.propertyType} />
                {bedrooms !== undefined ? <Fact icon={<Bed size={16} color={tw.emerald700} />} label="Bedrooms" value={`${bedrooms} bedrooms`} /> : null}
                {bathrooms !== undefined ? <Fact icon={<Bath size={16} color={tw.emerald700} />} label="Bathrooms" value={`${bathrooms} bathrooms`} /> : null}
              </View>
            </View>

            <View onLayout={({ nativeEvent: { layout } }) => { agentBottom.current = layout.y + layout.height; }}>
              <AgentPanel property={property}>{contactRow(openConversation)}</AgentPanel>
            </View>

            {description ? (
              <View style={styles.panel}>
                <Text accessibilityRole="header" style={styles.descriptionTitle}>Property Description</Text>
                <Text numberOfLines={!descriptionExpanded ? 7 : undefined} style={styles.description}>{description}</Text>
                {description.length > 420 ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={descriptionExpanded ? 'Show less property description' : 'Read full property description'} onPress={() => setDescriptionExpanded((expanded) => !expanded)} style={styles.readMore}>
                    <Text style={styles.readMoreText}>{descriptionExpanded ? 'Show Less' : 'Read More'}</Text>
                    {descriptionExpanded ? <ChevronUp size={17} color={colors.brand600} /> : <ChevronDown size={17} color={colors.brand600} />}
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            <SponsoredSection
              placement="property_detail_content"
              layout="inline"
              context={{ city: property.location.city, propertyType: property.propertyType, purpose: property.purpose }}
              lazyFetchDistance={600}
              impressionDwellMs={1000}
              pauseImpressionsWhenBackgrounded
              linkMedia
            />

            <View onLayout={({ nativeEvent }) => sectionLayout('attributes', nativeEvent.layout.y)} style={styles.panel}>
              <View style={styles.specHeader}>
                <View style={styles.specHeading}>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>Property Specifications</Text>
                  <Text style={styles.specSubtitle}>Listing details and attributes</Text>
                </View>
                <Text style={styles.specBadge}>{property.purpose}</Text>
              </View>
              <View style={[styles.specGrid, width >= 640 && styles.specGridWide]}>
                <DetailRow wide={width >= 640} label="Property type" value={property.propertyType} />
                <DetailRow wide={width >= 640} label="Purpose" value={property.purpose} />
                <DetailRow wide={width >= 640} label="Price" value={formatDetailPrice(property.price)} />
                <DetailRow wide={width >= 640} label="Area" value={formatLandArea(property.areaSize, property.areaUnit)} />
                <DetailRow wide={width >= 640} label="Locality" value={property.location.area} />
                <DetailRow wide={width >= 640} label="City" value={property.location.city} />
                <DetailRow wide={width >= 640} label="Availability" value={availability} />
                <DetailRow wide={width >= 640} label="Bedrooms" value={bedrooms} />
                <DetailRow wide={width >= 640} label="Bathrooms" value={bathrooms} />
                <DetailRow wide={width >= 640} label="Parking" value={parking !== undefined ? `${parking} spaces` : undefined} />
                <DetailRow wide={width >= 640} label="Listed" value={listedDate} />
                <DetailRow wide={width >= 640} label="Property ID" value={property.id} />
              </View>
            </View>

            <View style={[styles.panel, styles.safetyPanel]}>
              <View style={styles.safetyHeading}>
                <ShieldCheck size={21} color={colors.brand600} />
                <Text accessibilityRole="header" style={styles.sectionTitle}>Safety tips</Text>
              </View>
              {SAFETY_TIPS.map((tip) => (
                <View key={tip} style={styles.safetyTip}>
                  <CheckCircle2 size={16} color={colors.brand600} />
                  <Text style={styles.safetyText}>{tip}</Text>
                </View>
              ))}
            </View>
            <View onLayout={({ nativeEvent: { layout } }) => {
              sectionOffsets.current.features = layout.height > 0 ? layout.y : undefined;
            }}>
              <PropertyFeatureSections features={property.features} residential={residential} />
            </View>

            {location ? (
              <View onLayout={({ nativeEvent }) => sectionLayout('location', nativeEvent.layout.y)} style={[styles.panel, styles.mapPanel]}>
                <View style={styles.mapHeading}>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>Approximate location</Text>
                  <View style={styles.locationLine}>
                    <MapPin size={16} color={tw.emerald700} />
                    <Text style={styles.locationText}>{location.label}</Text>
                  </View>
                </View>
                <ApproximateMap key={location.label} locality={location.label} wide={width >= 640} />
                <View style={styles.mapActions}>
                  <Pressable accessibilityRole="link" accessibilityLabel={`Search ${location.label} in OpenStreetMap`} onPress={() => void openLocation(location.openStreetMapUrl, 'OpenStreetMap')} style={styles.mapButton}>
                    <Text style={styles.mapButtonText}>OpenStreetMap</Text>
                    <ExternalLink size={15} color={colors.brand600} />
                  </Pressable>
                  <Pressable accessibilityRole="link" accessibilityLabel={`Search ${location.label} in Google Maps`} onPress={() => void openLocation(location.googleMapsUrl, 'Google Maps')} style={styles.mapButton}>
                    <Text style={styles.mapButtonText}>Google Maps</Text>
                    <ExternalLink size={15} color={colors.brand600} />
                  </Pressable>
                </View>
                <Text style={styles.privacyNote}>Only the public locality is shown. Exact addresses and private coordinates are shared by the agent when authorized.</Text>
              </View>
            ) : null}

            <SponsoredSection
              placement="property_detail_similar"
              layout="feature"
              context={{ city: property.location.city, propertyType: property.propertyType, purpose: property.purpose }}
              lazyFetchDistance={600}
              impressionDwellMs={1000}
              pauseImpressionsWhenBackgrounded
              linkMedia
            />

            <View onLayout={({ nativeEvent }) => sectionLayout('similar', nativeEvent.layout.y)}>
              <SimilarPropertiesSection property={property} />
            </View>

            <View style={styles.footer}>
              <SiteFooter onBackToTop={() => goToSection('overview')} />
            </View>
          </ScrollView>
          {sticky ? (
            <>
              <View style={styles.stickyContact}>{contactRow(openConversation)}</View>
              <View accessibilityLabel="Property detail sections" style={styles.sectionNav}>
                {DETAIL_SECTIONS.map(({ id, label }) => (
                  <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: activeSection === id }} onPress={() => goToSection(id)} style={[styles.navButton, activeSection === id && styles.navActive]}>
                    <Text style={[styles.navText, activeSection === id && styles.navActiveText]}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </View>
      )}
    </PropertyVisitorConversation>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#ffffff' },
  detailLayout: { flex: 1, backgroundColor: '#faf8ff' },
  toolbar: { height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: tw.slate200, backgroundColor: '#ffffff', elevation: 2, zIndex: 2 },
  toolbarButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  toolbarTitle: { flex: 1, minWidth: 0, fontFamily: fonts.bold, fontSize: 16, color: tw.slate900, marginLeft: 4 },
  headerSave: { width: 40, minWidth: 40, height: 40, minHeight: 40, borderRadius: 12 },
  scroll: { flex: 1 },
  content: { paddingBottom: 92 },
  summary: { paddingHorizontal: 16, paddingVertical: 20, backgroundColor: '#ffffff' },
  breadcrumbs: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 3, marginBottom: 12 },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  crumbLink: { fontFamily: fonts.medium, fontSize: 12, color: tw.slate500 },
  crumbTitle: { fontFamily: fonts.medium, fontSize: 12, color: tw.slate900, flexShrink: 1 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, marginBottom: 12 },
  typeBadge: { borderRadius: 999, backgroundColor: tw.emerald50, paddingHorizontal: 12, paddingVertical: 4, fontFamily: fonts.bold, fontSize: 11, color: tw.emerald800, textTransform: 'uppercase' },
  availabilityBadge: { borderRadius: 999, backgroundColor: tw.slate100, paddingHorizontal: 12, paddingVertical: 4, fontFamily: fonts.semibold, fontSize: 11, color: tw.slate700 },
  title: { marginTop: 8, fontFamily: fonts.bold, fontSize: 20, lineHeight: 27, color: tw.slate900 },
  price: { fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 32, letterSpacing: -0.65, color: '#005c55' },
  rentSuffix: { fontFamily: fonts.medium, fontSize: 14, color: tw.slate500 },
  locationLine: { marginTop: 8, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  locationText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: tw.slate500 },
  facts: { marginTop: 16, flexDirection: 'row', gap: 6 },
  fact: { width: '23.7%', alignItems: 'center', gap: 4, borderRadius: 12, backgroundColor: '#f2f3ff', paddingHorizontal: 4, paddingVertical: 8 },
  factIcon: { alignItems: 'center', justifyContent: 'center' },
  factValue: { fontFamily: fonts.regular, fontSize: 11, color: tw.slate700, textAlign: 'center' },
  panel: { marginHorizontal: 16, marginTop: 16, borderRadius: 16, backgroundColor: '#ffffff', padding: 16, elevation: 2, shadowColor: tw.slate900, shadowOpacity: 0.10, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: tw.slate900 },
  descriptionTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 24, color: tw.slate900 },
  description: { marginTop: 12, fontFamily: fonts.regular, fontSize: 14, lineHeight: 24, color: tw.slate600 },
  readMore: { minHeight: 32, marginTop: 6, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4 },
  readMoreText: { fontFamily: fonts.bold, fontSize: 14, color: tw.emerald800 },
  specHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 20 },
  specHeading: { flex: 1 },
  specSubtitle: { marginTop: 4, fontFamily: fonts.regular, fontSize: 14, color: tw.slate500 },
  specBadge: { borderRadius: 999, backgroundColor: tw.emerald50, paddingHorizontal: 12, paddingVertical: 4, color: tw.emerald800, fontFamily: fonts.semibold, fontSize: 12 },
  specGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16, columnGap: '4%' },
  specGridWide: { columnGap: '2%' },
  detailRow: { width: '48%', gap: 4 },
  detailRowWide: { width: '32%' },
  detailLabel: { fontFamily: fonts.regular, fontSize: 12, color: tw.slate500 },
  detailValue: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: tw.slate900 },
  mapPanel: { marginTop: 24, borderWidth: 1, borderColor: tw.slate200, padding: 0, elevation: 0, overflow: 'hidden' },
  mapHeading: { padding: 20 },
  mapFrame: { height: 192, backgroundColor: tw.slate100 },
  mapFrameWide: { height: 224 },
  mapWebView: { backgroundColor: tw.slate100 },
  mapFallback: { margin: 'auto', fontFamily: fonts.regular, fontSize: 12, color: tw.slate500 },
  mapActions: { paddingHorizontal: 20, paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  mapButton: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 6 },
  mapButtonText: { fontFamily: fonts.semibold, fontSize: 14, color: tw.emerald700 },
  privacyNote: { marginTop: 12, paddingHorizontal: 20, paddingBottom: 20, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: tw.slate500 },
  agentPanel: { marginTop: 0, borderWidth: 1, borderColor: tw.slate100 },
  agentRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: tw.emerald50 },
  avatarInitials: { fontFamily: fonts.bold, fontSize: 20, color: tw.emerald800 },
  agentBody: { flex: 1, minWidth: 0 },
  agentNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  agentName: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 16, color: tw.slate900 },
  agentMeta: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12, color: tw.slate600 },
  agentContacts: { marginTop: 20, gap: 10 },
  agentDetails: { marginTop: 20, paddingTop: 16, gap: 8, borderTopWidth: 1, borderTopColor: tw.slate200 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  contactRow: { flexDirection: 'row', gap: 8 },
  chatButton: { flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 12, paddingHorizontal: 4, backgroundColor: '#009966' },
  chatText: { color: '#ffffff', fontFamily: fonts.semibold, fontSize: 11 },
  stickyContact: { position: 'absolute', top: 0, left: 0, right: 0, maxWidth: 512, marginHorizontal: 'auto', backgroundColor: '#ffffff', paddingHorizontal: 12, paddingVertical: 8, elevation: 4, borderBottomWidth: 1, borderBottomColor: tw.slate200 },
  sectionNav: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#ffffff', borderTopWidth: 1, borderTopColor: tw.slate200, flexDirection: 'row', gap: 2, paddingHorizontal: 8, paddingTop: 8, paddingBottom: 4, elevation: 4 },
  navButton: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, borderRadius: 8 },
  navActive: { backgroundColor: tw.emerald800 },
  navText: { textAlign: 'center', fontFamily: fonts.semibold, fontSize: 10, color: tw.slate600 },
  navActiveText: { color: '#ffffff' },
  footer: { marginTop: 80 },
  safetyPanel: { padding: 20, borderWidth: 1, borderColor: '#d1fae5', backgroundColor: '#eefaf5' },
  safetyHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  safetyTip: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
  safetyText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: tw.slate600 },
});
