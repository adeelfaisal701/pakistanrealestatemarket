import { marketplaceLabel } from '@/lib/marketplace-label';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { ArrowRight, BadgeCheck, Building2, FileText, MapPin, MessageCircle, Phone, UserRound } from 'lucide-react-native';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { RemoteImage } from '@/components/marketplace/RemoteImage';
import type { PublicAgency, PublicAgent } from '@/features/marketplace/api';
import { formatPKR } from '@/features/marketplace/format';
import { agencyHref, agentHref, projectHref } from '@/features/marketplace/routes';
import { telephoneUrl, whatsappUrl } from '@/features/property-details/contact-actions';
import { mediaUrl } from '@/lib/api-client';
import { safeExternalHttpUrl } from '@/lib/safe-url';
import { marketplace as theme } from '@/theme/marketplace';
import { elevation, fonts, tw } from '@/theme/tokens';
import type { DevelopmentProject } from '@/types/development-project';

async function openExternal(url: string, label: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(`${label} unavailable`, `Could not open ${label}. Please try again.`);
  }
}

export function DirectoryContacts({ name, phone }: { name: string; phone?: string }) {
  const call = telephoneUrl(phone);
  const chat = whatsappUrl(phone, `Salam, I found ${name} on Ghar Safar and would like to inquire about properties.`);
  if (!call || !chat) return null;
  return (
    <View style={styles.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel={`WhatsApp ${name}`} onPress={() => void openExternal(chat, 'WhatsApp')} style={[styles.action, styles.whatsapp]}>
        <MessageCircle size={16} color={theme.ink} /><Text style={styles.actionLabel}>WhatsApp</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Call ${name}`} onPress={() => void openExternal(call, 'Phone')} style={styles.action}>
        <Phone size={16} color={theme.primary} /><Text style={styles.actionLabel}>Call</Text>
      </Pressable>
    </View>
  );
}

function Place({ value, light }: { value?: string; light?: boolean }) {
  return value ? (
    <View style={styles.metaRow}><MapPin size={15} color={light ? theme.mint : theme.primary} /><Text style={[styles.meta, light && styles.lightMuted]}>{value}</Text></View>
  ) : null;
}

function MediaScrim({ id, strength }: { id: string; strength: number }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={theme.ink} stopOpacity={0.08} />
            <Stop offset="0.6" stopColor={theme.ink} stopOpacity={0.22} />
            <Stop offset="1" stopColor={theme.ink} stopOpacity={strength} />
          </LinearGradient>
        </Defs>
        <Rect width={100} height={100} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function AgentDirectoryCard({ agent, spotlight = false }: { agent: PublicAgent; spotlight?: boolean }) {
  const router = useRouter();
  const locality = [agent.city, agent.agencyAddress].filter(Boolean).join(' · ');
  return (
    <View style={[styles.card, styles.directoryCard, spotlight && styles.agentSpotlight]}>
      <Pressable accessibilityRole="link" accessibilityLabel={`View ${agent.name}'s profile`} onPress={() => router.push(agentHref(agent.id))} style={styles.identity}>
        <View>
          <RemoteImage uri={agent.avatarUrl} style={styles.avatar} containerStyle={styles.avatar} fallback={<UserRound size={27} color={theme.primary} />} />
          {agent.isVerified ? <View style={styles.avatarBadge}><BadgeCheck size={16} color={theme.white} /></View> : null}
        </View>
        <View style={styles.copy}>
          <Text style={styles.name}>{agent.name}</Text>
          {agent.agencyName ? <Text style={styles.agency}>{marketplaceLabel(agent.agencyName)}</Text> : null}
          <Place value={locality} />
          {agent.isVerified ? <Text style={styles.verified}>Verified agent</Text> : null}
        </View>
        <ArrowRight size={18} color={theme.primary} />
      </Pressable>
      <DirectoryContacts name={agent.name} phone={agent.phone} />
    </View>
  );
}

export function AgencyDirectoryCard({ agency, spotlight = false }: { agency: PublicAgency; spotlight?: boolean }) {
  const router = useRouter();
  const location = agency.officeAddresses?.find(Boolean) || agency.locations.find(Boolean);
  const open = () => router.push(agencyHref(agency.name));
  return (
    <View style={styles.card}>
      {spotlight ? (
        <Pressable accessibilityRole="link" accessibilityLabel={`Open ${marketplaceLabel(agency.name)} profile`} onPress={open} style={styles.agencyCover}>
          <RemoteImage uri={agency.coverImageUrl} style={styles.mediaImage} containerStyle={[styles.mediaImage, styles.coverFallback]} fallback={<Building2 size={38} color={theme.mint} />} />
          {agency.coverImageUrl ? <MediaScrim id="agencyCover" strength={0.7} /> : null}
        </Pressable>
      ) : null}
      <View style={styles.directoryCard}>
        <Pressable accessibilityRole="link" accessibilityLabel={`View ${marketplaceLabel(agency.name)}`} onPress={open} style={styles.identity}>
          <RemoteImage uri={agency.logoUrl} resizeMode="contain" style={styles.logo} containerStyle={styles.logo} fallback={<Text style={styles.initials}>{agency.name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase()}</Text>} />
          <View style={styles.copy}>
            <Text style={styles.name}>{marketplaceLabel(agency.name)}</Text>
            {agency.isVerified && <Text style={styles.verified}>Verified agency</Text>}
            <Place value={location} />
            <Text style={styles.verified}>{agency.agentCount} {agency.agentCount === 1 ? 'agent' : 'agents'}</Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={open} style={[styles.action, styles.profileButton]}>
          <Text style={styles.actionLabel}>Agency Profile</Text><ArrowRight size={16} color={theme.primary} />
        </Pressable>
      </View>
    </View>
  );
}

export function ProjectDirectoryCard({ project, spotlight = false }: { project: DevelopmentProject; spotlight?: boolean }) {
  const router = useRouter();
  const plan = project.paymentPlan?.enabled ? project.paymentPlan : undefined;
  const document = safeExternalHttpUrl(mediaUrl(plan?.documentUrl));
  const open = () => router.push(projectHref(project.slug));
  const downPayment = plan?.downPaymentPercentage != null ? `${plan.downPaymentPercentage}% down` : plan?.downPaymentAmount != null ? `${formatPKR(plan.downPaymentAmount)} down` : undefined;
  return (
    <View style={[styles.card, spotlight && styles.projectSpotlight]}>
      <Pressable accessibilityRole="link" accessibilityLabel={`View ${project.name}`} onPress={open}>
        <View style={[styles.projectMedia, spotlight && styles.flagshipMedia]}>
          <RemoteImage uri={project.coverImage || project.gallery[0]} style={styles.mediaImage} containerStyle={styles.mediaImage} fallback={<Building2 size={40} color={theme.primary} />} />
          {spotlight ? <MediaScrim id="flagshipCover" strength={1} /> : null}
          <View style={styles.badgeRow} pointerEvents="none">
            {project.isFeatured ? <Text style={[styles.badge, styles.featured]}>Featured</Text> : null}
            <Text style={styles.badge}>{project.status}</Text>
          </View>
          {project.projectType ? <Text style={[styles.badge, styles.typeBadge]}>{project.projectType}</Text> : null}
        </View>
        <View style={styles.directoryCard}>
          <View style={styles.projectHeadline}>
            <Text style={[styles.projectName, spotlight && styles.light]}>{project.name}</Text>
            {project.priceRange ? <Text style={[styles.price, spotlight && styles.lightPrice]}>{project.priceRange}</Text> : null}
          </View>
          <Place value={project.location} light={spotlight} />
          {project.shortDescription ? <Text numberOfLines={3} style={[styles.meta, spotlight && styles.lightMuted]}>{project.shortDescription}</Text> : null}
          <View style={styles.tags}>
            {[plan?.installmentDuration, downPayment, ...project.amenities.slice(0, 3)].filter(Boolean).map((tag, index) => <Text key={`${tag}:${index}`} style={[styles.tag, spotlight && styles.darkTag]}>{tag}</Text>)}
          </View>
        </View>
      </Pressable>
      <View style={[styles.actions, styles.projectActions]}>
        {document ? <Pressable accessibilityRole="link" onPress={() => void openExternal(document, 'Payment plan')} style={styles.action}><FileText size={16} color={theme.primary} /><Text style={styles.actionLabel}>Payment Plan</Text></Pressable> : null}
        <Pressable accessibilityRole="link" onPress={open} style={[styles.action, styles.primaryAction]}><Text style={[styles.actionLabel, styles.light]}>View Project</Text><ArrowRight size={16} color={theme.white} /></Pressable>
      </View>
    </View>
  );
}

export function ContactRow({ label, value, icon = 'location' }: { label: string; value?: string; icon?: 'location' | 'phone' }) {
  if (!value?.trim()) return null;
  return (
    <View style={styles.contactRow}>
      {icon === 'phone' ? <Phone size={16} color={theme.primary} /> : <MapPin size={16} color={theme.primary} />}
      <View style={styles.copy}><Text style={styles.meta}>{label}</Text><Text selectable style={styles.contactValue}>{value}</Text></View>
    </View>
  );
}

export const directoryStyles = StyleSheet.create({
  intro: { gap: 12, marginBottom: 14 },
  summary: { borderRadius: 16, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.tonal },
  summaryIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.primary },
  summaryText: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: theme.ink },
  heading: { fontFamily: fonts.extrabold, fontSize: 19, color: theme.ink },
  banner: { borderRadius: 20, padding: 18, gap: 12, backgroundColor: theme.ink },
  bannerTitle: { fontFamily: fonts.bold, fontSize: 20, color: theme.white },
  bannerButton: { alignSelf: 'flex-start', borderRadius: 999, minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, backgroundColor: theme.emerald },
  bannerLabel: { fontFamily: fonts.bold, fontSize: 13, color: theme.white },
});

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderRadius: 18, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.white, ...elevation.soft },
  directoryCard: { padding: 13, gap: 10 },
  identity: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 11 },
  avatar: { width: 58, height: 58, borderRadius: 16, backgroundColor: theme.tonal },
  avatarBadge: { position: 'absolute', bottom: -4, right: -4, width: 23, height: 23, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: theme.primary },
  agentSpotlight: { backgroundColor: '#ecfdf5' },
  logo: { width: 52, height: 52, borderRadius: 13, backgroundColor: theme.tonal },
  initials: { fontFamily: fonts.extrabold, fontSize: 17, color: theme.primary },
  agencyCover: { height: 120, backgroundColor: theme.ink },
  coverFallback: { backgroundColor: theme.ink },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontFamily: fonts.bold, fontSize: 16, color: theme.ink },
  agency: { fontFamily: fonts.semibold, fontSize: 12, color: theme.primary },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: theme.muted },
  verified: { fontFamily: fonts.bold, fontSize: 11, color: theme.primary },
  actions: { flexDirection: 'row', gap: 8 },
  action: { minHeight: 44, minWidth: 0, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8, borderRadius: 999, backgroundColor: theme.tonal },
  actionLabel: { flexShrink: 1, textAlign: 'center', fontFamily: fonts.bold, fontSize: 12, color: theme.ink },
  whatsapp: { backgroundColor: tw.whatsapp },
  profileButton: { alignSelf: 'flex-start', flex: 0, paddingHorizontal: 14 },
  projectSpotlight: { backgroundColor: theme.ink, borderColor: theme.ink, borderRadius: 24 },
  projectMedia: { aspectRatio: 1.85, backgroundColor: theme.tonal },
  flagshipMedia: { aspectRatio: 1.28 },
  mediaImage: { width: '100%', height: '100%' },
  badgeRow: { position: 'absolute', left: 10, right: 10, top: 11, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { overflow: 'hidden', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: theme.ink, fontFamily: fonts.bold, fontSize: 11, color: theme.white },
  featured: { backgroundColor: theme.emerald },
  typeBadge: { position: 'absolute', left: 10, bottom: 10, maxWidth: '85%' },
  projectHeadline: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  projectName: { flex: 1, fontFamily: fonts.extrabold, fontSize: 18, color: theme.ink },
  price: { maxWidth: '45%', textAlign: 'right', fontFamily: fonts.extrabold, fontSize: 15, color: theme.primary },
  light: { color: theme.white },
  lightMuted: { color: '#dae2fd' },
  lightPrice: { color: theme.mint },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tag: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: tw.slate100, fontFamily: fonts.medium, fontSize: 11, color: theme.ink },
  darkTag: { backgroundColor: '#283044', color: theme.white },
  projectActions: { paddingHorizontal: 13, paddingBottom: 14 },
  primaryAction: { backgroundColor: theme.emerald },
  contactRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.border },
  contactValue: { fontFamily: fonts.regular, fontSize: 13, color: theme.ink },
});
