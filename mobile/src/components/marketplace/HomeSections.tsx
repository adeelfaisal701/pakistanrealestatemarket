import { marketplaceLabel } from '@/lib/marketplace-label';
import { useQuery } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { ArrowRight, ArrowUpRight, BadgeCheck, Bath, Bed, Building2, ChevronRight, HousePlus, MapPin, Maximize2, MessageCircle, UserRound, Users, Wrench } from 'lucide-react-native';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { PropertySaveControl } from '@/components/buyer/PropertySaveControl';
import { HomeListingWhatsApp } from '@/components/marketplace/HomeListingWhatsApp';
import { RefreshWarning } from '@/components/marketplace/QueryStates';
import { RemoteImage } from '@/components/marketplace/RemoteImage';
import { SponsoredSection } from '@/components/promotions/SponsoredSection';
import { PromotionBadge } from '@/components/marketplace/PromotionBadge';
import { useSession } from '@/features/auth/session-store';
import { fetchFeaturedAgencies, fetchFeaturedAgents, fetchLandingProjects } from '@/features/marketplace/api';
import { formatLandArea, formatPKR } from '@/features/marketplace/format';
import { agenciesHref, agencyHref, agentHref, agentsHref, projectHref, projectsHref, propertyHref } from '@/features/marketplace/routes';
import { LOCATIONS } from '@/features/marketplace/search';
import { currentAccountHref, openAgentPropertyCreate, openHomeMaintenance } from '@/features/navigation/corrections';
import { propertyContactIsAvailable, whatsappUrl } from '@/features/property-details/contact-actions';
import { getApiErrorMessage } from '@/lib/api-client';
import { queryPresentation } from '@/lib/query-presentation';
import { marketplace } from '@/theme/marketplace';
import { elevation, fonts, tw } from '@/theme/tokens';
import { promotionPackageLabels, type MarketplaceProperty } from '@/types/marketplace';

const neighborhoods = [
  { label: 'DHA Lahore', area: 'DHA' },
  { label: 'Bahria Town', area: 'Bahria Town' },
  { label: 'Gulberg III', area: 'Gulberg III' },
  { label: 'Johar Town', area: 'Johar Town' },
];

function SectionHeading({ eyebrow, title, action, onAction }: { eyebrow: string; title: string; action: string; onAction: () => void }) {
  return (
    <View style={styles.headingRow}>
      <View style={styles.headingCopy}>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
      </View>
      <Pressable accessibilityRole="link" onPress={onAction} style={({ pressed }) => [styles.viewAll, pressed && styles.pressed]}>
        <Text style={styles.viewAllText}>{action}</Text>
        <ArrowRight size={15} color={marketplace.primary} />
      </Pressable>
    </View>
  );
}

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.errorBox}>
      <Text accessibilityRole="alert" style={styles.errorText}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={styles.solidButton}>
        <Text style={styles.solidButtonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

function FeaturedPropertyCard({ property, width }: { property: MarketplaceProperty; width: number }) {
  const router = useRouter();
  const place = [property.location.area, property.location.city].filter(Boolean).join(', ');
  const open = () => router.push(propertyHref(property.id, property.title));
  return (
    <View style={[styles.card, { width }]}>
      <View style={styles.media}>
        <Pressable accessible={false} onPress={open} style={StyleSheet.absoluteFill}>
          <RemoteImage
            uri={property.images?.[0]}
            style={StyleSheet.absoluteFill}
            containerStyle={[StyleSheet.absoluteFill, styles.propertyFallback]}
            accessibilityLabel={property.title}
            fallback={<HousePlus size={44} color={marketplace.mint} />}
          />
        </Pressable>
        <View pointerEvents="none" style={[styles.mediaBadge, styles.saleBadge]}>
          <Text style={styles.mediaBadgeText}>For {property.purpose}</Text>
        </View>
        <PromotionBadge promotion={property.activePromotionPackage} />
        <PropertySaveControl propertyId={property.id} title={property.title} style={styles.propertySave} />
        {propertyContactIsAvailable(property.availabilityStatus) ? (
          <Text pointerEvents="none" style={styles.availability}>Available</Text>
        ) : null}
      </View>
      <View style={styles.cardBody}>
        <Pressable accessibilityRole="link" onPress={open} style={({ pressed }) => [styles.details, pressed && styles.pressed]}>
          {property.activePromotionPackage && <Text style={styles.metaText}>{promotionPackageLabels[property.activePromotionPackage]}</Text>}
          <Text style={styles.price}>{formatPKR(property.price)}</Text>
          <Text numberOfLines={2} style={styles.cardTitle}>{property.title}</Text>
          {place ? (
            <View style={styles.metaRow}>
              <MapPin size={15} color={marketplace.primary} />
              <Text numberOfLines={1} style={styles.metaText}>{place}</Text>
            </View>
          ) : null}
          <View style={styles.features}>
            {property.features?.bedrooms !== undefined ? (
              <View style={styles.metaRow}><Bed size={15} color={marketplace.primary} /><Text style={styles.metaText}>{property.features.bedrooms} Beds</Text></View>
            ) : null}
            {property.features?.bathrooms !== undefined ? (
              <View style={styles.metaRow}><Bath size={15} color={marketplace.primary} /><Text style={styles.metaText}>{property.features.bathrooms} Baths</Text></View>
            ) : null}
            <View style={styles.metaRow}><Maximize2 size={14} color={marketplace.primary} /><Text style={styles.metaText}>{formatLandArea(property.areaSize, property.areaUnit)}</Text></View>
          </View>
        </Pressable>
        <View style={styles.propertyActions}>
          <HomeListingWhatsApp property={property} />
          <Pressable accessibilityRole="link" accessibilityLabel={`Details for ${property.title}`} onPress={open} style={styles.roundAction}>
            <ArrowUpRight size={19} color={marketplace.primary} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export function FeaturedPropertiesSection({ properties, error, loading, refreshError, onRetry }: { properties: MarketplaceProperty[]; error: string; loading: boolean; refreshError: boolean; onRetry: () => void }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(280, width - 2 * marketplace.gutter - 16);
  return (
    <View style={styles.section}>
      <SectionHeading eyebrow="Property marketplace" title="Featured Listings" action="View All" onAction={() => router.push('/properties')} />
      {refreshError ? <RefreshWarning message="Featured properties could not be refreshed." onRetry={onRetry} /> : null}
      {loading ? (
        <View accessibilityLabel="Loading featured listings" style={[styles.skeleton, { width: cardWidth, minHeight: 280 }]} />
      ) : error ? (
        <ErrorBox message={error} onRetry={onRetry} />
      ) : properties.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardWidth + marketplace.gutter} decelerationRate="fast" style={styles.rail} contentContainerStyle={styles.railContent}>
          {properties.map((property) => <FeaturedPropertyCard key={property.id} property={property} width={cardWidth} />)}
        </ScrollView>
      ) : (
        <Text style={styles.empty}>No featured properties are available right now.</Text>
      )}
    </View>
  );
}

export function OurProjectsSection() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const query = useQuery({ queryKey: ['landing-projects'], queryFn: fetchLandingProjects });
  const presentation = queryPresentation({ isPending: query.isPending, isError: query.isError, isRefetchError: query.isRefetchError, hasData: query.data !== undefined });
  const projects = query.data ?? [];
  const cardWidth = Math.min(280, width - 2 * marketplace.gutter - 16);
  return (
    <View style={styles.section}>
      <SectionHeading eyebrow="Signature developments" title="Our Projects" action="View All" onAction={() => router.push(projectsHref())} />
      {presentation.showRefreshWarning ? <RefreshWarning onRetry={() => void query.refetch()} /> : null}
      {presentation.showBlockingError ? (
        <ErrorBox message={getApiErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : presentation.showLoading ? (
        <View accessibilityLabel="Loading projects" style={[styles.skeleton, { width: cardWidth, minHeight: 280 }]} />
      ) : projects.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardWidth + marketplace.gutter} decelerationRate="fast" style={styles.rail} contentContainerStyle={styles.railContent}>
          {projects.map((project) => (
            <Pressable key={project.id} accessibilityRole="link" onPress={() => router.push(projectHref(project.slug))} style={({ pressed }) => [styles.card, { width: cardWidth }, pressed && styles.pressed]}>
              <View style={styles.media}>
                <RemoteImage
                  uri={project.coverImage}
                  style={StyleSheet.absoluteFill}
                  containerStyle={[StyleSheet.absoluteFill, styles.tonal]}
                  accessibilityLabel={project.name}
                  fallback={<Building2 size={42} color={marketplace.primary} />}
                />
                <View style={styles.mediaBadge}><Text style={styles.mediaBadgeText}>{project.status}</Text></View>
              </View>
              <View style={[styles.cardBody, styles.projectBody]}>
                <Text numberOfLines={2} style={styles.cardTitle}>{project.name}</Text>
                {project.location ? (
                  <View style={styles.metaRow}>
                    <MapPin size={15} color={marketplace.primary} />
                    <Text numberOfLines={1} style={styles.metaText}>{project.location}</Text>
                  </View>
                ) : null}
                {project.shortDescription ? <Text numberOfLines={2} style={styles.metaText}>{project.shortDescription}</Text> : null}
                <View style={styles.projectFooter}>
                  <View style={styles.headingCopy}>
                    {project.priceRange ? <Text style={styles.price}>{project.priceRange}</Text> : null}
                  </View>
                  <View style={styles.roundAction}><ArrowUpRight size={19} color={marketplace.primary} /></View>
                </View>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <Text style={styles.empty}>No projects are available right now.</Text>
      )}
      <SponsoredSection placement="projects_section" style={styles.sponsoredInSection} />
    </View>
  );
}

export function FeaturedAgentsSection() {
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const query = useQuery({ queryKey: ['featured-agents'], queryFn: fetchFeaturedAgents });
  const presentation = queryPresentation({ isPending: query.isPending, isError: query.isError, isRefetchError: query.isRefetchError, hasData: query.data !== undefined });
  const agents = query.data ?? [];
  const cardWidth = Math.min(420, width - 2 * marketplace.gutter);
  const stackActions = cardWidth < 320 || fontScale > 1.25;
  return (
    <View style={styles.section}>
      <SectionHeading eyebrow="Meet local experts" title="Featured Agents" action="View All" onAction={() => router.push(agentsHref())} />
      {presentation.showRefreshWarning ? <RefreshWarning onRetry={() => void query.refetch()} /> : null}
      {presentation.showLoading ? (
        <View accessibilityLabel="Loading featured agents" style={[styles.skeleton, { width: cardWidth, minHeight: 86 }]} />
      ) : presentation.showBlockingError ? (
        <ErrorBox message={getApiErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : agents.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardWidth + marketplace.gutter} decelerationRate="fast" style={styles.rail} contentContainerStyle={styles.railContent}>
          {agents.map((agent) => {
            const destination = whatsappUrl(agent.phone, `Salam ${agent.name}, I found your profile on Ghar Safar.`);
            return (
              <View key={agent.id} style={[styles.card, styles.agentCard, stackActions && styles.agentStack, { width: cardWidth }]}>
                <View style={styles.agentIdentity}>
                  <View style={styles.agentPhoto}>
                    <RemoteImage
                      uri={agent.avatarUrl}
                      style={styles.avatar}
                      containerStyle={[styles.avatar, styles.tonal]}
                      accessibilityLabel={agent.name}
                      fallback={<UserRound size={26} color={marketplace.primary} />}
                    />
                    {agent.isVerified ? (
                      <View accessible accessibilityLabel="Verified agent" style={styles.agentVerification}>
                        <BadgeCheck size={17} color={marketplace.white} />
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.headingCopy}>
                    <Text numberOfLines={2} style={styles.directoryName}>{agent.name}</Text>
                    {agent.agencyName ? (
                      <Pressable accessibilityRole="link" onPress={() => router.push(agencyHref(agent.agencyName ?? ''))} style={styles.agentAgency}>
                        <Text numberOfLines={1} style={styles.metaText}>{marketplaceLabel(agent.agencyName)}</Text>
                      </Pressable>
                    ) : null}
                    {agent.city ? <Text numberOfLines={1} style={styles.metaText}>{agent.city}</Text> : null}
                  </View>
                </View>
                <View style={styles.agentActions}>
                  {destination ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`WhatsApp ${agent.name}`}
                      onPress={() => void Linking.openURL(destination).catch(() => Alert.alert('WhatsApp unavailable', 'Could not open WhatsApp. Please try again.'))}
                      style={[styles.roundAction, styles.agentWhatsApp]}
                    >
                      <MessageCircle size={20} color={marketplace.ink} />
                    </Pressable>
                  ) : null}
                  <Pressable accessibilityRole="link" accessibilityLabel={`View ${agent.name}'s profile`} onPress={() => router.push(agentHref(agent.id))} style={styles.tonalButton}>
                    <Text style={styles.tonalButtonText}>Profile</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>
      ) : (
        <Text style={styles.empty}>No featured agents are available right now.</Text>
      )}
    </View>
  );
}

export function FeaturedAgenciesSection() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const query = useQuery({ queryKey: ['featured-agencies'], queryFn: fetchFeaturedAgencies });
  const presentation = queryPresentation({ isPending: query.isPending, isError: query.isError, isRefetchError: query.isRefetchError, hasData: query.data !== undefined });
  const agencies = query.data ?? [];
  const cardWidth = Math.min(350, width - 2 * marketplace.gutter);
  return (
    <View style={styles.section}>
      <SectionHeading eyebrow="Trusted local firms" title="Featured Agencies & Estates" action="Featured Agencies" onAction={() => router.push(agenciesHref())} />
      {presentation.showRefreshWarning ? <RefreshWarning onRetry={() => void query.refetch()} /> : null}
      {presentation.showLoading ? (
        <View accessibilityLabel="Loading featured agencies" style={[styles.skeleton, { width: cardWidth, minHeight: 152 }]} />
      ) : presentation.showBlockingError ? (
        <ErrorBox message={getApiErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : agencies.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardWidth + marketplace.gutter} decelerationRate="fast" style={styles.rail} contentContainerStyle={styles.railContent}>
          {agencies.map((agency) => {
            const city = agency.locations.find((location) => location.trim());
            return (
              <Pressable key={agency.name} accessibilityRole="link" onPress={() => router.push(agencyHref(agency.name))} style={({ pressed }) => [styles.card, styles.agencyCard, { width: cardWidth }, pressed && styles.pressed]}>
                <View style={styles.agencyIdentity}>
                  <RemoteImage
                    uri={agency.logoUrl}
                    style={styles.agencyLogo}
                    containerStyle={[styles.agencyLogo, styles.tonal]}
                    resizeMode="contain"
                    accessibilityLabel={`${marketplaceLabel(agency.name)} logo`}
                    fallback={<Building2 size={24} color={marketplace.primary} />}
                  />
                  <View style={styles.headingCopy}>
                    <Text numberOfLines={2} style={styles.directoryName}>{marketplaceLabel(agency.name)}</Text>
                    {agency.isVerified && <Text style={styles.metaText}>Verified agency</Text>}
                    <Text style={styles.metaText}>{agency.agentCount} {agency.agentCount === 1 ? 'agent' : 'agents'}</Text>
                  </View>
                </View>
                {city ? (
                  <View style={styles.metaRow}>
                    <MapPin size={15} color={marketplace.primary} />
                    <Text numberOfLines={1} style={styles.metaText}>{city}</Text>
                  </View>
                ) : null}
                <View style={[styles.tonalButton, styles.alignStart]}>
                  <Text style={styles.tonalButtonText}>Agency Profile</Text>
                  <ArrowRight size={15} color={marketplace.primary} />
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <Text style={styles.empty}>No agency affiliations are available yet.</Text>
      )}
      <SponsoredSection placement="agencies_section" style={styles.sponsoredInSection} />
    </View>
  );
}

export function TopNeighborhoodsSection() {
  const router = useRouter();
  const openLahore = (area?: string) => router.push({ pathname: '/properties', params: { city: 'Lahore', ...(area ? { area } : {}) } });
  return (
    <View style={styles.section}>
      <SectionHeading eyebrow="Lahore societies" title="Explore Top Neighborhoods" action="View All Areas" onAction={() => openLahore()} />
      <View style={styles.grid}>
        {neighborhoods.map(({ label, area }) => (
          <Pressable key={label} accessibilityRole="link" onPress={() => openLahore(area)} style={({ pressed }) => [styles.card, styles.neighborhood, pressed && styles.pressed]}>
            <ArrowUpRight size={18} color={marketplace.primary} style={styles.neighborhoodIcon} />
            <Text style={styles.cardTitle}>{label}</Text>
            <Text style={styles.viewAllText}>Browse listings</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function ListPropertyCTA() {
  const router = useRouter();
  return (
    <View style={styles.section}>
      <View style={styles.ownerCard}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="ownerCard" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={marketplace.ink} />
                <Stop offset="0.57" stopColor="#00472e" />
                <Stop offset="1" stopColor={marketplace.ink} />
              </LinearGradient>
            </Defs>
            <Rect width={100} height={100} fill="url(#ownerCard)" />
          </Svg>
        </View>
        <View style={styles.agencyIdentity}>
          <View style={[styles.featureIcon, styles.mintBackground]}><HousePlus size={24} color={marketplace.ink} /></View>
          <View style={styles.headingCopy}>
            <Text style={[styles.eyebrow, styles.mintText]}>For property owners</Text>
            <Text accessibilityRole="header" style={[styles.cardTitle, styles.lightText]}>List with Ghar Safar</Text>
          </View>
        </View>
        <Text style={styles.ownerCopy}>Sell or rent your house, plot, or commercial space. Buyers can contact you through your listing.</Text>
        <Pressable accessibilityRole="link" onPress={() => openAgentPropertyCreate(router)} style={({ pressed }) => [styles.ownerButton, pressed && styles.pressed]}>
          <Text style={styles.ownerButtonText}>Add Property Free</Text>
          <ArrowRight size={17} color={marketplace.ink} />
        </Pressable>
      </View>
    </View>
  );
}

export function AgentCrmBanner() {
  const router = useRouter();
  const user = useSession((state) => state.user);
  const open = () => router.push(!user ? '/agent-register' : user.role === 'agent' ? currentAccountHref() : '/agent-required');
  return (
    <View style={styles.bannerSection}>
      <View style={[styles.card, styles.crmCard]}>
        <View style={styles.agencyIdentity}>
          <View style={[styles.featureIcon, styles.tonal]}><Users size={22} color={marketplace.primary} /></View>
          <View style={styles.headingCopy}>
            <Text style={styles.eyebrow}>For agents & brokers</Text>
            <Text accessibilityRole="header" style={styles.cardTitle}>Grow Your Agency with Mobile CRM</Text>
          </View>
        </View>
        <Text style={styles.metaText}>Manage leads, client visits, and property listings from your agent workspace.</Text>
        <Pressable accessibilityRole="link" onPress={open} style={[styles.viewAll, styles.bannerLink]}>
          <Text style={styles.viewAllText}>{user ? 'Open Agent CRM' : 'Join Free'}</Text>
          <ChevronRight size={16} color={marketplace.primary} />
        </Pressable>
      </View>
    </View>
  );
}

export function PopularLocationsSection() {
  const router = useRouter();
  return (
    <View style={styles.section}>
      <SectionHeading eyebrow="Across Pakistan" title="Popular Locations" action="View All" onAction={() => router.push('/properties')} />
      <View style={styles.grid}>
        {LOCATIONS.map((location) => {
          const content = (
            <View style={styles.cityContent}>
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <Image source={location.image} style={styles.cityImage} resizeMode="cover" />
                <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
                  <Defs>
                    <LinearGradient id="cityScrim" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={marketplace.ink} stopOpacity={0.08} />
                      <Stop offset="1" stopColor={marketplace.ink} stopOpacity={0.92} />
                    </LinearGradient>
                  </Defs>
                  <Rect width={100} height={100} fill="url(#cityScrim)" />
                </Svg>
              </View>
              {location.comingSoon ? <Text style={styles.soon}>Soon</Text> : null}
              <Text style={styles.cityName}>{location.name}</Text>
              {!location.comingSoon ? <Text style={styles.cityCaption}>Explore listings</Text> : null}
            </View>
          );
          return location.comingSoon ? (
            <View key={location.name} style={styles.city}>{content}</View>
          ) : (
            <Pressable key={location.name} accessibilityRole="link" accessibilityLabel={`${location.name} properties`} onPress={() => router.push({ pathname: '/properties', params: { city: location.city } })} style={styles.city}>
              {content}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function PropertyCareBanner() {
  const router = useRouter();
  return (
    <View style={styles.bannerSection}>
      <Pressable accessibilityRole="link" onPress={() => void openHomeMaintenance(router)} style={({ pressed }) => [styles.card, styles.careBanner, pressed && styles.pressed]}>
        <View style={[styles.featureIcon, styles.tonal]}><Wrench size={23} color={marketplace.primary} /></View>
        <View style={styles.headingCopy}>
          <Text style={styles.cardTitle}>Property Care</Text>
          <Text style={styles.metaText}>Get maintenance services for your property</Text>
        </View>
        <ChevronRight size={20} color={marketplace.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: marketplace.gutter, marginTop: marketplace.sectionGap, gap: marketplace.gap },
  headingRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  headingCopy: { flex: 1, minWidth: 0 },
  eyebrow: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 14, letterSpacing: 1, textTransform: 'uppercase', color: marketplace.primary },
  heading: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 29, letterSpacing: -0.25, color: marketplace.ink },
  viewAll: { minHeight: 44, maxWidth: '35%', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  viewAllText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 12, color: marketplace.primary },
  rail: { marginHorizontal: -marketplace.gutter },
  railContent: { paddingHorizontal: marketplace.gutter, paddingBottom: 5, gap: marketplace.gutter },
  card: { borderRadius: marketplace.cardRadius, borderWidth: 1, borderColor: marketplace.border, backgroundColor: marketplace.white, ...elevation.soft },
  cardBody: { padding: 14, gap: 8 },
  cardTitle: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: marketplace.ink },
  details: { gap: 3 },
  media: { height: 176, overflow: 'hidden', borderTopLeftRadius: marketplace.cardRadius - 1, borderTopRightRadius: marketplace.cardRadius - 1, backgroundColor: marketplace.tonal },
  mediaBadge: { position: 'absolute', top: 12, left: 12, maxWidth: '67%', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(7,27,43,0.86)' },
  mediaBadgeText: { fontFamily: fonts.bold, fontSize: 10, color: marketplace.white },
  saleBadge: { backgroundColor: marketplace.primary },
  availability: { position: 'absolute', bottom: 12, right: 12, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, overflow: 'hidden', backgroundColor: marketplace.mint, fontFamily: fonts.bold, fontSize: 10, color: marketplace.ink },
  tonal: { backgroundColor: marketplace.tonal },
  propertyFallback: { backgroundColor: '#00472e' },
  propertySave: { position: 'absolute', right: 10, top: 10, borderRadius: 22 },
  price: { fontFamily: fonts.extrabold, fontSize: 14, color: marketplace.primary },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: marketplace.muted },
  features: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  propertyActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end', alignItems: 'center' },
  roundAction: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: marketplace.tonal },
  projectBody: { flexGrow: 1, gap: 4 },
  projectFooter: { marginTop: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8 },
  skeleton: { borderRadius: marketplace.cardRadius, backgroundColor: marketplace.tonal },
  empty: { borderRadius: marketplace.cardRadius, padding: 16, backgroundColor: marketplace.white, color: marketplace.muted, fontFamily: fonts.regular, fontSize: 13 },
  errorBox: { padding: 12, borderRadius: 12, gap: 8, backgroundColor: '#fff1f2' },
  errorText: { fontFamily: fonts.regular, fontSize: 13, color: tw.red700 },
  solidButton: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: marketplace.primary },
  solidButtonText: { fontFamily: fonts.bold, fontSize: 12, color: marketplace.white },
  sponsoredInSection: { paddingHorizontal: 0, paddingBottom: 0, backgroundColor: 'transparent' },
  agentCard: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8 },
  agentStack: { flexDirection: 'column', alignItems: 'stretch' },
  agentIdentity: { flexDirection: 'row', flex: 1, minWidth: 0, alignItems: 'center', gap: 8 },
  agentPhoto: { width: 50, height: 50 },
  avatar: { width: 50, height: 50, borderRadius: 25, overflow: 'hidden' },
  agentVerification: { position: 'absolute', right: -2, bottom: -1, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: marketplace.emerald },
  agentAgency: { minHeight: 30, justifyContent: 'center' },
  agentActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  agentWhatsApp: { backgroundColor: tw.whatsapp },
  directoryName: { fontFamily: fonts.bold, fontSize: 14, color: marketplace.ink },
  tonalButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 12, backgroundColor: marketplace.tonal },
  tonalButtonText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 12, color: marketplace.ink },
  alignStart: { alignSelf: 'flex-start' },
  agencyCard: { padding: 14, gap: 8 },
  agencyIdentity: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  agencyLogo: { width: 48, height: 48, borderRadius: 12, overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: marketplace.gap },
  neighborhood: { flexBasis: '47%', flexGrow: 1, minWidth: 0, padding: 14, minHeight: 108, gap: 4 },
  neighborhoodIcon: { alignSelf: 'flex-end' },
  ownerCard: { overflow: 'hidden', gap: 18, borderRadius: 24, backgroundColor: marketplace.ink, padding: 22, ...elevation.raised },
  featureIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  mintBackground: { backgroundColor: marketplace.mint },
  mintText: { color: marketplace.mint },
  lightText: { color: marketplace.white },
  ownerCopy: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: '#dae2fd' },
  ownerButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: marketplace.mint },
  ownerButtonText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 14, color: marketplace.ink },
  bannerSection: { marginTop: 16, marginHorizontal: marketplace.gutter },
  crmCard: { padding: 16, gap: 8 },
  bannerLink: { alignSelf: 'flex-end', maxWidth: '100%' },
  city: { flexBasis: '47%', flexGrow: 1, minWidth: 0, borderRadius: marketplace.cardRadius, overflow: 'hidden', backgroundColor: marketplace.ink },
  cityContent: { flexGrow: 1, minHeight: 112, justifyContent: 'flex-end', padding: 12 },
  cityImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  cityName: { fontFamily: fonts.bold, fontSize: 18, color: marketplace.white },
  cityCaption: { fontFamily: fonts.semibold, fontSize: 10, color: '#dae2fd' },
  soon: { alignSelf: 'flex-end', marginBottom: 'auto', borderRadius: 999, overflow: 'hidden', backgroundColor: 'rgba(7,27,43,0.86)', paddingHorizontal: 8, paddingVertical: 3, fontFamily: fonts.bold, fontSize: 10, textTransform: 'uppercase', color: '#ffddb8' },
  careBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16 },
  pressed: { opacity: 0.72 },
});
