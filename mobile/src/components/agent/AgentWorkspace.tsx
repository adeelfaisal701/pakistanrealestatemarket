import { useIsFetching } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  BadgeCheck,
  Bell,
  Building2,
  ChevronRight,
  Crown,
  ExternalLink,
  Eye,
  Home,
  LineChart,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Search,
  Settings,
  Share2,
  TrendingUp,
  UserRound,
  Users,
  Zap,
  X,
} from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { useSession } from '@/features/auth/session-store';
import { currentAgentSession, agentKey, type AgentSession } from '@/features/agent/session';
import { useAgentActive, useAgentRead } from '@/features/agent/hooks';
import { agentApi, objectId } from '@/features/agent/api';
import { Card, Choice, Result, TextLine, contact, s, shareText } from './shared';
import { AgentAds, AgentEditor } from './Listings';
import { AgentLeads, AgentInbox, AgentConversation } from './Messaging';
import { AgentProfile, AgentAgency, AgentRequirements, AgentLocation } from './Tools';
import { AgentNotifications } from './AgentNotifications';
import { Verification } from './Verification';
import { PromotionCredits } from './PromotionCredits';
import { RemoteImage } from '@/components/marketplace/RemoteImage';
import { colors, elevation, fonts, tw } from '@/theme/tokens';
const views = ['dashboard', 'listings', 'create', 'edit', 'ads', 'leads', 'inbox', 'conversation', 'profile', 'agency', 'requirements', 'location', 'notifications', 'verification', 'agency-verification', 'promotion-credits', 'agency-promotion-credits'] as const;
export type AgentView = typeof views[number];
export type OpenAgent = (view: AgentView, id?: string) => void;
export interface AgentScreenProps { session: AgentSession; active: boolean; open: OpenAgent }
export function AgentWorkspace() {
  const user = useSession(state => state.user);
  const session = currentAgentSession();
  return session ? <Workspace key={session.version} session={session} accountName={user?.name ?? 'Agent'} /> : null;
}

function Workspace({ session, accountName }: { session: AgentSession; accountName: string }) {
  const router = useRouter(), params = useLocalSearchParams();
  const fetching = useIsFetching({ queryKey: agentKey(session) });
  const client = useQueryClient(), active = useAgentActive(session);
  const [moreOpen, setMoreOpen] = useState(false);
  const view = views.includes(params.view as AgentView) ? params.view as AgentView : 'dashboard';
  const id = objectId(params.id) && params.agentSession === String(session.version) ? params.id : undefined;
  const open: OpenAgent = (view, id) => { if (currentAgentSession() === session) router.push({ pathname: '/agent', params: { view, ...(id ? { id } : {}), agentSession: String(session.version) } }); };
  const props = { session, active, open };
  const unread = useAgentRead(session, ['unread'], agentApi.unread, active, 15000);
  const notifications = useAgentRead(session, ['notifications'], agentApi.notifications, active && view === 'dashboard', 15000);
  const identity = useAgentRead(session, ['profile'], agentApi.profile, active);
  const navigationStats = useAgentRead(session, ['stats'], agentApi.stats, active);
  const navigate = (destination: AgentView, destinationId?: string) => { setMoreOpen(false); open(destination, destinationId); };
  const unreadCount = unread.data?.count ?? 0;
  return <SafeAreaView style={styles.screen}>
    <View style={styles.shell}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={fetching > 0} colors={[colors.brand600]} onRefresh={() => { if (active) void client.invalidateQueries({ queryKey: agentKey(session) }); }} />}>
        {view === 'dashboard' ? <AgentHeader accountName={identity.data?.name ?? accountName} avatarUrl={identity.data?.avatarUrl} unreadCount={notifications.data?.unreadCount ?? 0} onNotifications={() => open('notifications')} onProfile={() => open('agency')} /> : null}
        <View style={styles.mainContent}>
          {view === 'notifications' ? <AgentNotifications {...props} /> : view === 'verification' || view === 'agency-verification' ? <Verification key={view} {...props} kind={view === 'verification' ? 'agent' : 'agency'} /> : view === 'promotion-credits' || view === 'agency-promotion-credits' ? <PromotionCredits key={view + (id ?? '')} {...props} kind={view === 'promotion-credits' ? 'agent' : 'agency'} advertisementId={id} /> : view === 'dashboard' ? <Dashboard {...props} accountName={accountName} /> : view === 'create' || view === 'edit' ? view === 'edit' && !id ? <TextLine>Open this listing from your current account's collection.</TextLine> : <AgentEditor key={id ?? 'new'} {...props} id={id} /> : view === 'ads' || view === 'listings' ? <AgentAds key={view} {...props} initialSection={view === 'listings' ? 'listings' : 'ads'} /> : view === 'leads' ? <AgentLeads {...props} /> : view === 'inbox' ? <AgentInbox {...props} /> : view === 'conversation' && id ? <AgentConversation key={id} {...props} id={id} /> : view === 'profile' ? <AgentProfile {...props} /> : view === 'agency' ? <AgentAgency {...props} /> : view === 'requirements' ? <AgentRequirements {...props} /> : view === 'location' && id ? <AgentLocation key={id} {...props} id={id} /> : <TextLine>Open this tool from your current account.</TextLine>}
        </View>
      </ScrollView>
      <AgentBottomNavigation view={view} unreadCount={unreadCount} open={navigate} onMore={() => setMoreOpen(true)} />
    </View>
    <Modal visible={moreOpen} transparent animationType="slide" onRequestClose={() => setMoreOpen(false)}>
      <View accessibilityViewIsModal style={styles.modalRoot}>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss More menu" onPress={() => setMoreOpen(false)} style={styles.backdrop} />
        <SafeAreaView edges={['bottom']} style={styles.moreSheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}><View><Text accessibilityRole="header" style={styles.sheetTitle}>More</Text><Text style={styles.sheetSubtitle}>Agent business tools</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close More menu" onPress={() => setMoreOpen(false)} style={styles.closeButton}><X size={21} color={tw.slate600} /></Pressable></View>
          <AgentMenuItem label="Leads" icon={Users} active={view === 'leads'} badge={navigationStats.data?.newLeads} onPress={() => navigate('leads')} />
          <AgentMenuItem label="Agency Profile" icon={Building2} active={view === 'agency'} onPress={() => navigate('agency')} />
          <AgentMenuItem label="Profile & Office" icon={UserRound} active={view === 'profile'} onPress={() => navigate('profile')} />
          <View style={styles.sheetDivider} />
          <AgentMenuItem label="Public Marketplace" icon={Home} onPress={() => { setMoreOpen(false); router.push('/home'); }} />
          <AgentMenuItem label="Sign out" icon={LogOut} destructive onPress={() => { setMoreOpen(false); void useSession.getState().signOut(null, '/login'); }} />
        </SafeAreaView>
      </View>
    </Modal>
  </SafeAreaView>;
}
export function Dashboard({ session, active, open, accountName }: AgentScreenProps & { accountName?: string }) {
  const router = useRouter();
  const [days, setDays] = useState('7');
  const [openListingActions, setOpenListingActions] = useState('');
  const profile = useAgentRead(session, ['profile'], agentApi.profile, active);
  const listings = useAgentRead(session, ['listings'], agentApi.listings, active);
  const stats = useAgentRead(session, ['stats'], agentApi.stats, active);
  const metrics = useAgentRead(session, ['analytics', days], signal => agentApi.analytics(Number(days), signal), active);
  const leads = useAgentRead(session, ['leads'], agentApi.leads, active);
  const analytics = metrics.data;
  const recentListings = [...(listings.data ?? [])].sort((a, b) => String(b.createdAt ?? b._id).localeCompare(String(a.createdAt ?? a._id))).slice(0, 3);
  const recentLeads = [...(leads?.data ?? [])].sort((a, b) => String(b.createdAt ?? b._id).localeCompare(String(a.createdAt ?? a._id))).slice(0, 3);
  const top = analytics ? [...analytics.properties].sort((a, b) => (b.propertyViews + b.callClicks + b.whatsappClicks) - (a.propertyViews + a.callClicks + a.whatsappClicks))[0] : undefined;
  const topListing = top ? (listings.data ?? []).find(item => item._id === top.propertyId) : undefined;
  const openProperty = (id: string) => router.push({ pathname: '/property/[id]', params: { id } });
  const summaryCards: { label: string; value: number | undefined; Icon: typeof Eye; backgroundColor: string; color: string }[] = [
    { label: 'Property Views', value: analytics?.totals.propertyViews, Icon: Eye, backgroundColor: '#EAF8F1', color: '#006B45' },
    { label: 'People Reached', value: analytics?.totals.peopleReached, Icon: Users, backgroundColor: '#EEF4FF', color: '#244B82' },
    { label: 'Call Clicks', value: analytics?.totals.callClicks, Icon: Phone, backgroundColor: '#FFF6EB', color: '#9A5B18' },
    { label: 'WhatsApp Clicks', value: analytics?.totals.whatsappClicks, Icon: MessageCircle, backgroundColor: '#EAF8F1', color: '#009B56' },
  ];
  return <View style={styles.dashboard}>
    <View style={styles.welcomeCard}>
      <View style={styles.welcomeOrnament} />
      <View style={styles.welcomeIcon}><TrendingUp size={27} color="#B8E9D1" /></View>
      <View style={styles.welcomeDivider} />
      <View style={styles.welcomeCopy}>
        <Text style={styles.welcomeLabel}>Welcome back,</Text>
        <View style={styles.welcomeNameRow}><Text numberOfLines={1} accessibilityRole="header" style={styles.welcomeName}>{profile.data?.name || accountName || 'Agent'}</Text>{profile.data?.isVerified ? <BadgeCheck size={17} color="#00D6A0" /> : null}</View>
        <View style={styles.welcomeStatus}>{profile.data?.isVerified ? <BadgeCheck size={12} color="#00D6A0" /> : null}<Text style={styles.welcomeStatusText}>{profile.data?.isVerified ? 'Top Performing Agent' : 'Agent verification pending'}</Text></View>
      </View>
    </View>
    <View accessibilityRole="tablist" style={styles.rangeRow}>{[['1', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days']].map(([value, label]) => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: days === value }} onPress={() => setDays(value)} style={[styles.rangeChoice, days === value && styles.rangeChoiceActive]}><Text style={[styles.rangeChoiceText, days === value && styles.rangeChoiceTextActive]}>{label}</Text></Pressable>)}</View>

    <View accessibilityRole="summary" style={styles.websiteStats}>{summaryCards.map(({ label, value, Icon, backgroundColor, color }) => <View key={label} style={[styles.websiteStat, { backgroundColor }]}><Icon size={27} color={color} /><Text style={styles.websiteStatLabel}>{label}</Text><Text style={styles.websiteStatValue}>{formatCount(value)}</Text></View>)}</View>

    <View style={styles.websitePanel}>
      <View style={styles.panelHeading}><View style={styles.panelTitleRow}><BarChart3 size={20} color="#069755" /><Text style={styles.panelTitle}>Ad Performance</Text></View><Pressable onPress={() => open('ads')} style={styles.textAction}><Text style={styles.textActionLabel}>View Details</Text><ChevronRight size={14} color="#08783D" /></Pressable></View>
      <Result query={metrics}>{data => {
        const top = [...data.properties].sort((a, b) => (b.propertyViews + b.callClicks + b.whatsappClicks) - (a.propertyViews + a.callClicks + a.whatsappClicks))[0];
        return <View style={styles.analyticsContent}>
          <PerformanceChart daily={data.daily} />
          <View style={styles.topHeading}><Crown size={20} color="#E7A321" /><Text style={styles.panelTitle}>Top Performing Property</Text></View>
          {top ? <View style={styles.topProperty}><View style={styles.topPhotoWrap}>{topListing?.images?.[0] ? <RemoteImage uri={topListing.images[0]} style={styles.topPhoto} containerStyle={styles.topPhoto} accessibilityLabel={top.propertyTitle} failedText="Image unavailable" /> : <View style={styles.topPhotoPlaceholder}><Building2 size={34} color="#08783D" /></View>}<Text style={styles.mostViewed}>Most Viewed</Text></View><View style={styles.topPropertyCopy}><Text numberOfLines={2} style={styles.topPropertyTitle}>{top.propertyTitle}</Text><View style={styles.topLocationRow}><MapPin size={14} color="#08783D" /><Text numberOfLines={1} style={styles.topPropertyMeta}>{topListing ? `${topListing.location.area}, ${topListing.location.city}` : 'Location unavailable'}</Text></View><Text style={styles.topPrice}>{topListing ? formatPrice(topListing.price) : 'Price unavailable'}</Text><View style={styles.topMetrics}>{[['Views', top.propertyViews], ['Reach', top.peopleReached], ['Calls', top.callClicks], ['WhatsApp', top.whatsappClicks]].map(([label, value]) => <View key={label} style={styles.topMetric}><Text style={styles.topMetricLabel}>{label}</Text><Text style={styles.topMetricValue}>{Number(value).toLocaleString('en-US')}</Text></View>)}</View><Pressable onPress={() => topListing ? openProperty(topListing._id) : open('listings')} style={styles.viewProperty}><Text style={styles.viewPropertyText}>View Property</Text><ChevronRight size={14} color="#17643B" /></Pressable></View></View> : <Text style={styles.emptyPanelText}>No property performance data yet.</Text>}
        </View>;
      }}</Result>
    </View>

    <View style={[styles.websitePanel, styles.quickPanelWeb]}><View style={styles.panelTitleRow}><Zap size={18} color="#08783D" /><Text style={styles.panelTitle}>Quick Actions</Text></View><View style={styles.quickGridWeb}><WebQuickAction label="Post New Listing" icon={Plus} onPress={() => open('create')} /><WebQuickAction label="Search Leads" icon={Search} onPress={() => open('leads')} /><WebQuickAction label="View Reports" icon={LineChart} onPress={() => open('ads')} /><WebQuickAction label="Manage Ads" icon={Settings} onPress={() => open('ads')} /></View></View>

    <View accessibilityLabel={stats.data ? `${stats.data.totalLeads} total leads` : undefined} style={styles.websitePanel}><View style={styles.panelHeading}><View style={styles.panelTitleRow}><Users size={18} color="#08783D" /><Text style={styles.panelTitle}>Recent Leads</Text></View><Pressable onPress={() => open('leads')} style={styles.textAction}><Text style={styles.textActionLabel}>View All</Text><ChevronRight size={14} color="#08783D" /></Pressable></View>{recentLeads.length ? <View style={styles.compactList}>{recentLeads.map(lead => <View key={lead._id} style={styles.leadCard}><View style={styles.leadAvatar}><Text style={styles.leadAvatarText}>{initials(lead.clientName).slice(0, 1)}</Text></View><View style={styles.compactCopy}><Text numberOfLines={1} style={styles.compactTitle}>{lead.clientName}</Text><Text numberOfLines={1} style={styles.compactMeta}>{lead.propertyTitle || lead.interestedCity || 'Property inquiry'}</Text></View><View style={styles.leadActions}><Pressable accessibilityLabel={`Call ${lead.clientName}`} onPress={() => contact(lead.clientPhone)} style={styles.leadAction}><Phone size={13} color="#1C2A3D" /></Pressable><Pressable accessibilityLabel={`WhatsApp ${lead.clientName}`} onPress={() => contact(lead.clientPhone, `Hello ${lead.clientName}`)} style={[styles.leadAction, styles.whatsappAction]}><MessageCircle size={13} color="#047857" /></Pressable></View></View>)}</View> : <Text style={styles.emptyPanelText}>Nothing here yet. Add your first lead to start tracking inquiries.</Text>}</View>
    <View style={styles.websitePanel}><View style={styles.panelHeading}><Text style={styles.panelTitle}>Recent Listings</Text><Pressable onPress={() => open('listings')} style={styles.textAction}><Text style={styles.textActionLabel}>View All</Text><ChevronRight size={14} color="#08783D" /></Pressable></View>{recentListings.length ? <View style={styles.compactList}>{recentListings.map(property => <View key={property._id} style={styles.listingRow}>{property.images?.[0] ? <RemoteImage uri={property.images[0]} style={styles.listingThumb} containerStyle={styles.listingThumb} accessibilityLabel={property.title} failedText="" /> : <View style={styles.listingPlaceholder}><Building2 size={20} color="#08783D" /></View>}<View style={styles.compactCopy}><Text numberOfLines={1} style={styles.compactTitle}>{property.title}</Text><View style={styles.locationLine}><MapPin size={12} color="#08783D" /><Text numberOfLines={1} style={styles.compactMeta}>{property.location.area}, {property.location.city}</Text></View><View style={styles.listingMeta}><Text style={styles.statusPill}>{(property.status || 'draft').replaceAll('_', ' ')}</Text><Text style={styles.listingPrice}>{formatPrice(property.price)}</Text></View></View><Pressable accessibilityLabel={`More actions for ${property.title}`} onPress={() => setOpenListingActions(current => current === property._id ? '' : property._id)} style={styles.moreButton}><MoreHorizontal size={18} color={tw.slate400} /></Pressable>{openListingActions === property._id ? <View style={styles.listingMenu}><Pressable onPress={() => openProperty(property._id)} style={styles.listingMenuItem}><ExternalLink size={14} color={colors.ink700} /><Text style={styles.listingMenuText}>View</Text></Pressable><Pressable onPress={() => open('edit', property._id)} style={styles.listingMenuItem}><Pencil size={14} color={colors.ink700} /><Text style={styles.listingMenuText}>Manage</Text></Pressable><Pressable onPress={() => void shareText(`${property.title}\n/property/${property._id}`)} style={styles.listingMenuItem}><Share2 size={14} color={colors.ink700} /><Text style={styles.listingMenuText}>Share</Text></Pressable></View> : null}</View>)}</View> : <Text style={styles.emptyPanelText}>No property listings are available yet.</Text>}</View>
  </View>;
}

function PerformanceChart({ daily }: { daily: import('@/features/agent/types').Analytics['daily'] }) {
  const buckets = daily.slice(-7);
  if (!buckets.length) return <Text style={styles.emptyPanelText}>No analytics data yet.</Text>;
  const values = buckets.map(item => item.propertyViews + item.callClicks + item.whatsappClicks);
  const max = Math.max(1, ...values);
  return <View><View style={styles.chartBubble}><Text style={styles.chartBubbleText}>{values[values.length - 1]} Views</Text></View><View style={styles.nativeChart}>{buckets.map((bucket, index) => <View key={bucket.date} style={styles.nativeChartColumn}><View style={styles.nativeChartTrack}><View style={[styles.nativeChartBar, { height: `${Math.max(8, Math.round(values[index] / max * 100))}%` }]} /><View style={styles.nativeChartPoint} /></View><Text style={styles.chartLabel}>{new Date(`${bucket.date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })}</Text></View>)}</View></View>;
}

function WebQuickAction({ label, icon: Icon, onPress }: { label: string; icon: typeof Home; onPress: () => void }) { return <Pressable onPress={onPress} style={styles.webQuickAction}><Icon size={20} color="#08783D" /><Text style={styles.webQuickLabel}>{label}</Text></Pressable>; }

function formatPrice(price: number) { return `PKR ${new Intl.NumberFormat('en-PK').format(price)}`; }

function AgentHeader({ accountName, avatarUrl, unreadCount, onNotifications, onProfile }: { accountName: string; avatarUrl?: string | null; unreadCount: number; onNotifications: () => void; onProfile: () => void }) {
  return <View style={styles.header}>
    <View style={styles.brand}><Image accessibilityIgnoresInvertColors source={require('../../../assets/ghar-safar-logo.png')} resizeMode="contain" style={styles.logo} /><View style={styles.brandCopy}><Text style={styles.brandName}>Ghar Safar</Text><Text style={styles.brandRole}>Agent CRM</Text></View></View>
    <View style={styles.headerActions}>
      <Pressable accessibilityRole="button" accessibilityLabel={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'} onPress={onNotifications} style={styles.headerButton}><Bell size={21} color={tw.slate100} />{unreadCount ? <View style={styles.unreadBadge}><Text style={styles.unreadText}>{unreadCount > 9 ? '9+' : unreadCount}</Text></View> : null}</Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Open agency profile" onPress={onProfile} style={styles.headerAvatar}><Text style={styles.headerAvatarText}>{initials(accountName)}</Text>{avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.headerAvatarImage} accessibilityLabel="" /> : null}<View style={styles.onlineDot} /></Pressable>
    </View>
  </View>;
}

function AgentBottomNavigation({ view, unreadCount, open, onMore }: { view: AgentView; unreadCount: number; open: OpenAgent; onMore: () => void }) {
  const moreActive = ['leads', 'profile', 'agency', 'requirements'].includes(view);
  return <View accessibilityRole="tablist" style={styles.bottomNav}>
    <NavTab label="Dashboard" icon={Home} active={view === 'dashboard'} onPress={() => open('dashboard')} />
    <NavTab label="Calls" icon={Phone} badge={unreadCount} active={view === 'inbox' || view === 'conversation'} onPress={() => open('inbox')} />
    <Pressable accessibilityRole="button" accessibilityLabel="Add Listing" onPress={() => open('create')} style={styles.addTab}><View style={styles.addButton}><Plus size={28} color={colors.primaryForeground} strokeWidth={2.8} /></View><Text style={styles.addLabel}>Add Listing</Text></Pressable>
    <NavTab label="My Ads" icon={Megaphone} active={view === 'ads' || view === 'listings' || view === 'edit' || view === 'location'} onPress={() => open('ads')} />
    <NavTab label="More" icon={Menu} active={moreActive} onPress={onMore} />
  </View>;
}

function NavTab({ label, icon: Icon, active, badge = 0, onPress }: { label: string; icon: typeof Home; active: boolean; badge?: number; onPress: () => void }) {
  return <Pressable accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={onPress} style={styles.navTab}><View><Icon size={21} color={active ? colors.brand700 : tw.slate500} strokeWidth={active ? 2.6 : 2} />{badge ? <View style={styles.navBadge}><Text style={styles.navBadgeText}>{badge > 9 ? '9+' : badge}</Text></View> : null}</View><Text style={[styles.navLabel, active && styles.navLabelActive]}>{label}</Text></Pressable>;
}

function AgentMenuItem({ label, icon: Icon, active = false, destructive = false, badge, onPress }: { label: string; icon: typeof Home; active?: boolean; destructive?: boolean; badge?: number; onPress: () => void }) {
  const color = destructive ? tw.rose700 : active ? colors.brand700 : tw.slate600;
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[styles.menuItem, active && styles.menuItemActive, destructive && styles.menuItemDestructive]}><View style={[styles.menuIcon, active && styles.menuIconActive]}><Icon size={20} color={color} /></View><Text style={[styles.menuLabel, active && styles.menuLabelActive, destructive && styles.menuLabelDestructive]}>{label}</Text>{badge ? <View style={styles.menuBadge}><Text style={styles.menuBadgeText}>{badge > 99 ? '99+' : badge}</Text></View> : null}{!destructive ? <ChevronRight size={17} color={tw.slate400} /> : null}</Pressable>;
}

function SectionHeading({ title, subtitle, action, onAction }: { title: string; subtitle?: string; action?: string; onAction?: () => void }) {
  return <View style={styles.sectionHeading}><View style={styles.sectionHeadingCopy}><Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>{subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}</View>{action && onAction ? <Pressable accessibilityRole="button" onPress={onAction} style={styles.sectionAction}><Text style={styles.sectionActionText}>{action}</Text><ChevronRight size={15} color={colors.brand700} /></Pressable> : null}</View>;
}

function QuickAction({ label, icon: Icon, primary = false, onPress }: { label: string; icon: typeof Home; primary?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={[styles.quickAction, primary && styles.quickActionPrimary]}><View style={[styles.quickIcon, primary && styles.quickIconPrimary]}><Icon size={21} color={primary ? colors.primaryForeground : colors.brand700} /></View><Text style={[styles.quickLabel, primary && styles.quickLabelPrimary]}>{label}</Text></Pressable>;
}

const statTones = {
  green: { backgroundColor: colors.brand100, color: colors.brand700 }, blue: { backgroundColor: colors.care100, color: colors.care700 },
  gold: { backgroundColor: colors.gold100, color: colors.gold600 }, slate: { backgroundColor: tw.slate100, color: tw.slate600 },
} as const;

function StatTile({ label, value, icon: Icon, tone }: { label: string; value: number | undefined; icon: typeof Home; tone: keyof typeof statTones }) {
  const palette = statTones[tone];
  return <View style={styles.statTile}><View style={[styles.statIcon, { backgroundColor: palette.backgroundColor }]}><Icon size={19} color={palette.color} /></View><Text style={styles.statValue}>{formatCount(value)}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

function MiniCount({ label, value }: { label: string; value: number | undefined }) { return <View style={styles.miniCount}><Text style={styles.miniValue}>{formatCount(value)}</Text><Text style={styles.miniLabel}>{label}</Text></View>; }

function ActivityPanel({ title, query, hideTime = false }: { title: string; query: ReturnType<typeof useAgentRead<import('@/features/agent/types').Activity[]>>; hideTime?: boolean }) {
  return <View style={styles.dashboardSection}><SectionHeading title={title} /><Result query={query}>{items => <View style={styles.activityList}>{items.slice(0, 5).map((item, index) => <View key={item.id} style={styles.activityRow}><View style={styles.activityRail}><View style={styles.activityDot} />{index < items.slice(0, 5).length - 1 ? <View style={styles.activityLine} /> : null}</View><View style={styles.activityCopy}><Text style={styles.activityTitle}>{item.title}</Text><Text style={styles.activityDescription}>{item.description}</Text>{!hideTime ? <Text style={styles.activityTime}>{new Date(item.occurredAt).toLocaleString()}</Text> : null}</View></View>)}</View>}</Result></View>;
}

function initials(name?: string) { return name?.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || 'A'; }
function formatCount(value: number | undefined) { return Number.isFinite(value) ? Number(value).toLocaleString('en-US') : '—'; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  shell: { flex: 1 },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 112 },
  header: { minHeight: 72, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.ink950 },
  brand: { minWidth: 0, flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 42, height: 42 },
  brandCopy: { minWidth: 0 },
  brandName: { color: colors.primaryForeground, fontFamily: fonts.extrabold, fontSize: 17, letterSpacing: -0.3 },
  brandRole: { marginTop: 1, color: tw.slate400, fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  headerButton: { position: 'relative', width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink800 },
  unreadBadge: { position: 'absolute', right: 3, top: 3, minWidth: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, backgroundColor: tw.rose600 },
  unreadText: { color: colors.primaryForeground, fontFamily: fonts.bold, fontSize: 8 },
  headerAvatar: { position: 'relative', width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', backgroundColor: colors.brand100 },
  headerAvatarText: { color: colors.brand700, fontFamily: fonts.bold, fontSize: 12 },
  headerAvatarImage: { ...StyleSheet.absoluteFill, width: 40, height: 40, borderRadius: 20 },
  onlineDot: { position: 'absolute', right: 0, bottom: 1, width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: colors.ink950, backgroundColor: colors.brand500 },
  pageHeading: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16 },
  backButton: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  pageHeadingCopy: { flex: 1, minWidth: 0 },
  eyebrow: { color: colors.brand700, fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8 },
  pageTitle: { marginTop: 1, color: colors.ink950, fontFamily: fonts.extrabold, fontSize: 22 },
  mainContent: { padding: 16, gap: 16 },
  dashboard: { gap: 16 },
  dashboardHero: { position: 'relative', overflow: 'hidden', minHeight: 220, borderRadius: 26, padding: 20, backgroundColor: colors.ink950, ...elevation.raised },
  heroGlow: { position: 'absolute', width: 180, height: 180, borderRadius: 90, right: -70, top: -72, backgroundColor: 'rgba(0,184,137,0.16)' },
  heroKicker: { color: colors.brand200, fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1.2 },
  heroTitle: { maxWidth: '85%', marginTop: 6, color: colors.primaryForeground, fontFamily: fonts.extrabold, fontSize: 25, lineHeight: 31 },
  heroText: { maxWidth: 430, marginTop: 8, color: tw.slate300, fontFamily: fonts.regular, fontSize: 13, lineHeight: 20 },
  heroIdentity: { marginTop: 20, flexDirection: 'row', alignItems: 'center', gap: 11, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', padding: 11, backgroundColor: 'rgba(19,50,74,0.74)' },
  heroAvatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand600 },
  heroAvatarText: { color: colors.primaryForeground, fontFamily: fonts.bold, fontSize: 12 },
  heroIdentityCopy: { flex: 1, minWidth: 0 },
  heroName: { color: colors.primaryForeground, fontFamily: fonts.bold, fontSize: 14 },
  heroAgency: { marginTop: 2, color: tw.slate400, fontFamily: fonts.regular, fontSize: 11 },
  heroProfileButton: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,184,137,0.15)' },
  quickPanel: { borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 16, backgroundColor: colors.card, ...elevation.soft },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  sectionHeadingCopy: { flex: 1, minWidth: 0 },
  sectionTitle: { color: colors.ink950, fontFamily: fonts.bold, fontSize: 17 },
  sectionSubtitle: { marginTop: 3, color: tw.slate500, fontFamily: fonts.regular, fontSize: 11, lineHeight: 16 },
  sectionAction: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: 9, paddingHorizontal: 7 },
  sectionActionText: { color: colors.brand700, fontFamily: fonts.bold, fontSize: 11 },
  quickGrid: { marginTop: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  quickAction: { width: '48%', minHeight: 78, flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.brand200, padding: 12, backgroundColor: colors.brand50 },
  quickActionPrimary: { borderColor: colors.brand600, backgroundColor: colors.brand600 },
  quickIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand100 },
  quickIconPrimary: { backgroundColor: 'rgba(255,255,255,0.16)' },
  quickLabel: { flexShrink: 1, color: colors.ink700, fontFamily: fonts.bold, fontSize: 12 },
  quickLabelPrimary: { color: colors.primaryForeground },
  dashboardSection: { gap: 14, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 16, backgroundColor: colors.card, ...elevation.soft },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  statTile: { width: '47%', minHeight: 112, flexGrow: 1, borderRadius: 16, borderWidth: 1, borderColor: tw.slate100, padding: 12, backgroundColor: tw.slate50 },
  statIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  statValue: { marginTop: 9, color: colors.ink950, fontFamily: fonts.extrabold, fontSize: 21 },
  statLabel: { marginTop: 2, color: tw.slate500, fontFamily: fonts.semibold, fontSize: 10 },
  crmSummary: { overflow: 'hidden', flexDirection: 'row', borderRadius: 17, backgroundColor: colors.ink900 },
  crmPrimary: { width: 100, alignItems: 'center', justifyContent: 'center', padding: 13, backgroundColor: colors.brand600 },
  crmValue: { color: colors.primaryForeground, fontFamily: fonts.extrabold, fontSize: 22 },
  crmLabel: { marginTop: 2, color: colors.brand100, fontFamily: fonts.semibold, fontSize: 9 },
  crmDetails: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', padding: 8 },
  miniCount: { width: '50%', paddingVertical: 5, paddingHorizontal: 7 },
  miniValue: { color: colors.primaryForeground, fontFamily: fonts.bold, fontSize: 13 },
  miniLabel: { marginTop: 1, color: tw.slate400, fontFamily: fonts.medium, fontSize: 8 },
  periodTabs: { flexDirection: 'row', gap: 7, borderRadius: 13, padding: 4, backgroundColor: tw.slate100 },
  periodTab: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  periodTabActive: { backgroundColor: colors.brand600 },
  periodText: { color: tw.slate600, fontFamily: fonts.semibold, fontSize: 11 },
  periodTextActive: { color: colors.primaryForeground },
  analyticsContent: { gap: 13 },
  definition: { color: tw.slate500, fontFamily: fonts.regular, fontSize: 11, lineHeight: 17 },
  chartCard: { gap: 9, borderRadius: 16, padding: 13, backgroundColor: tw.slate50 },
  chartTitle: { color: colors.ink700, fontFamily: fonts.bold, fontSize: 12 },
  chartRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chartDate: { width: 72, color: tw.slate500, fontFamily: fonts.medium, fontSize: 8 },
  chartTrack: { flex: 1, height: 8, overflow: 'hidden', borderRadius: 4, backgroundColor: tw.slate200 },
  chartBar: { height: 8, borderRadius: 4, backgroundColor: colors.brand500 },
  chartValue: { width: 28, color: colors.ink700, textAlign: 'right', fontFamily: fonts.bold, fontSize: 9 },
  topHeading: { marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 7 },
  topProperty: { gap: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.brand200, padding: 10, backgroundColor: colors.brand50 },
  topPhotoWrap: { position: 'relative', height: 140, overflow: 'hidden', borderRadius: 12, backgroundColor: colors.brand100 },
  topPhoto: { width: '100%', height: 140, borderRadius: 12 },
  topPhotoPlaceholder: { width: '100%', height: 140, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand100 },
  mostViewed: { position: 'absolute', left: 10, top: 10, overflow: 'hidden', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 5, color: '#fff', fontFamily: fonts.semibold, fontSize: 9, backgroundColor: '#08783D' },
  topPropertyCopy: { flex: 1, minWidth: 0 },
  topPropertyLabel: { color: colors.brand700, fontFamily: fonts.bold, fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.5 },
  topPropertyTitle: { color: colors.ink950, fontFamily: fonts.bold, fontSize: 16, lineHeight: 21 },
  topLocationRow: { marginTop: 7, flexDirection: 'row', alignItems: 'center', gap: 4 },
  topPropertyMeta: { flex: 1, color: tw.slate500, fontFamily: fonts.regular, fontSize: 11 },
  topPrice: { marginTop: 5, color: '#08783D', fontFamily: fonts.bold, fontSize: 13 },
  topMetrics: { marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  topMetric: { width: '48%', flexGrow: 1, borderRadius: 10, borderWidth: 1, borderColor: '#E3ECE9', padding: 8, backgroundColor: '#F8FBF9' },
  topMetricLabel: { color: '#64748B', fontFamily: fonts.regular, fontSize: 9 },
  topMetricValue: { marginTop: 2, color: '#101D32', fontFamily: fonts.semibold, fontSize: 12 },
  viewProperty: { alignSelf: 'flex-start', minHeight: 40, marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 12, borderWidth: 1, borderColor: '#18844B', paddingHorizontal: 13 },
  viewPropertyText: { color: '#17643B', fontFamily: fonts.semibold, fontSize: 11 },
  activityList: { gap: 0 },
  activityRow: { flexDirection: 'row', gap: 10 },
  activityRail: { width: 16, alignItems: 'center' },
  activityDot: { width: 10, height: 10, marginTop: 5, borderRadius: 5, borderWidth: 2, borderColor: colors.brand200, backgroundColor: colors.brand600 },
  activityLine: { width: 2, flex: 1, minHeight: 42, backgroundColor: colors.brand200 },
  activityCopy: { flex: 1, minWidth: 0, paddingBottom: 15 },
  activityTitle: { color: colors.ink700, fontFamily: fonts.bold, fontSize: 12 },
  activityDescription: { marginTop: 2, color: tw.slate600, fontFamily: fonts.regular, fontSize: 11, lineHeight: 16 },
  activityTime: { marginTop: 4, color: tw.slate400, fontFamily: fonts.medium, fontSize: 9 },
  accountLinks: { gap: 9 },
  accountLink: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 11, borderRadius: 17, borderWidth: 1, borderColor: colors.border, padding: 14, backgroundColor: colors.card },
  accountLinkCopy: { flex: 1, minWidth: 0 },
  accountLinkTitle: { color: colors.ink700, fontFamily: fonts.bold, fontSize: 13 },
  accountLinkText: { marginTop: 2, color: tw.slate500, fontFamily: fonts.regular, fontSize: 10 },
  bottomNav: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 78, flexDirection: 'row', alignItems: 'flex-end', borderTopWidth: 1, borderTopColor: tw.slate200, paddingHorizontal: 4, backgroundColor: colors.card, ...elevation.raised },
  navTab: { flex: 1, height: 70, alignItems: 'center', justifyContent: 'center', gap: 4 },
  navLabel: { color: tw.slate500, fontFamily: fonts.semibold, fontSize: 9 },
  navLabelActive: { color: colors.brand700 },
  navBadge: { position: 'absolute', right: -8, top: -6, minWidth: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, backgroundColor: tw.rose600 },
  navBadgeText: { color: colors.primaryForeground, fontFamily: fonts.bold, fontSize: 7 },
  addTab: { flex: 1.12, height: 78, alignItems: 'center', justifyContent: 'flex-start' },
  addButton: { width: 50, height: 50, marginTop: -16, borderRadius: 25, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: colors.card, backgroundColor: colors.brand600, shadowColor: colors.brand700, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 7 },
  addLabel: { marginTop: 2, color: colors.brand700, fontFamily: fonts.bold, fontSize: 8 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(7,27,43,0.48)' },
  moreSheet: { width: '100%', maxWidth: 720, alignSelf: 'center', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, backgroundColor: colors.card, ...elevation.raised },
  sheetHandle: { width: 42, height: 4, alignSelf: 'center', borderRadius: 2, backgroundColor: tw.slate300 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  sheetTitle: { color: colors.ink950, fontFamily: fonts.extrabold, fontSize: 20 },
  sheetSubtitle: { marginTop: 1, color: tw.slate500, fontFamily: fonts.medium, fontSize: 11 },
  closeButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: tw.slate100 },
  menuItem: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 13, paddingHorizontal: 10 },
  menuItemActive: { backgroundColor: colors.brand100 },
  menuItemDestructive: { backgroundColor: tw.rose50 },
  menuIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: tw.slate100 },
  menuIconActive: { backgroundColor: colors.brand200 },
  menuLabel: { flex: 1, color: tw.slate700, fontFamily: fonts.semibold, fontSize: 14 },
  menuLabelActive: { color: colors.brand700 },
  menuLabelDestructive: { color: tw.rose700 },
  menuBadge: { borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: colors.brand600 },
  menuBadgeText: { color: colors.primaryForeground, fontFamily: fonts.bold, fontSize: 9 },
  welcomeCard: { position: 'relative', overflow: 'hidden', height: 80, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 22, borderWidth: 1, borderColor: '#D9ECE3', paddingHorizontal: 16, backgroundColor: '#00633F', shadowColor: '#005737', shadowOpacity: 0.16, shadowRadius: 15, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  welcomeOrnament: { position: 'absolute', right: -12, bottom: -22, width: 126, height: 58, borderTopLeftRadius: 64, borderLeftWidth: 2, borderTopWidth: 2, borderColor: '#B8E9D1', opacity: 0.35 },
  welcomeIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)' },
  welcomeDivider: { width: 1, height: 48, backgroundColor: 'rgba(255,255,255,0.65)' },
  welcomeCopy: { flex: 1, minWidth: 0 },
  welcomeLabel: { color: '#E4F4EB', fontFamily: fonts.medium, fontSize: 12 },
  welcomeNameRow: { marginTop: 2, flexDirection: 'row', alignItems: 'center', gap: 5 },
  welcomeName: { flexShrink: 1, color: '#fff', fontFamily: fonts.bold, fontSize: 16 },
  welcomeStatus: { marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 4 },
  welcomeStatusText: { color: '#E4F4EB', fontFamily: fonts.regular, fontSize: 10 },
  rangeRow: { alignSelf: 'flex-start', flexDirection: 'row', gap: 4, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, padding: 3, backgroundColor: '#F8FAFC' },
  rangeChoice: { minHeight: 30, justifyContent: 'center', borderRadius: 7, paddingHorizontal: 10 },
  rangeChoiceActive: { backgroundColor: '#fff', shadowColor: colors.ink950, shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  rangeChoiceText: { color: '#64748B', fontFamily: fonts.semibold, fontSize: 10 },
  rangeChoiceTextActive: { color: '#101D32' },
  websiteStats: { flexDirection: 'row', gap: 7 },
  websiteStat: { flex: 1, minWidth: 0, minHeight: 94, alignItems: 'center', justifyContent: 'center', gap: 2, borderWidth: 1, borderColor: '#DDEBE7', borderRadius: 18, paddingHorizontal: 2, paddingVertical: 8, shadowColor: '#10362D', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  websiteStatLabel: { minHeight: 24, color: '#243247', textAlign: 'center', fontFamily: fonts.medium, fontSize: 9, lineHeight: 11 },
  websiteStatValue: { color: '#101D32', fontFamily: fonts.bold, fontSize: 20 },
  websitePanel: { gap: 12, borderRadius: 22, borderWidth: 1, borderColor: '#E3ECE9', padding: 14, backgroundColor: '#fff', shadowColor: '#10362D', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  panelHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  panelTitle: { color: '#101D32', fontFamily: fonts.bold, fontSize: 14 },
  textAction: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 2 },
  textActionLabel: { color: '#08783D', fontFamily: fonts.semibold, fontSize: 11 },
  chartBubble: { alignSelf: 'flex-end', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: '#fff', shadowColor: colors.ink950, shadowOpacity: 0.1, shadowRadius: 5, elevation: 2 },
  chartBubbleText: { color: '#17643B', fontFamily: fonts.semibold, fontSize: 11 },
  nativeChart: { height: 104, flexDirection: 'row', alignItems: 'flex-end', gap: 5, borderBottomWidth: 1, borderBottomColor: '#E8EFEC' },
  nativeChartColumn: { flex: 1, height: 100, alignItems: 'center', justifyContent: 'flex-end' },
  nativeChartTrack: { width: '100%', flex: 1, alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: 1, borderBottomColor: '#E8EFEC' },
  nativeChartBar: { width: 5, minHeight: 7, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: 'rgba(43,169,107,0.22)' },
  nativeChartPoint: { position: 'absolute', bottom: 0, width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: '#fff', backgroundColor: '#08743D' },
  chartLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  chartLabel: { flex: 1, color: '#44546A', textAlign: 'center', fontFamily: fonts.medium, fontSize: 9 },
  emptyPanelText: { borderRadius: 12, borderWidth: 1, borderColor: '#E5ECE9', padding: 14, color: '#64748B', fontFamily: fonts.regular, fontSize: 12, backgroundColor: '#F8FBF9' },
  quickPanelWeb: { padding: 8 },
  quickGridWeb: { flexDirection: 'row', gap: 7 },
  webQuickAction: { flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 16, borderWidth: 1, borderColor: '#D8E7E1', paddingHorizontal: 2, backgroundColor: '#F2F9F5' },
  webQuickLabel: { color: '#17643B', textAlign: 'center', fontFamily: fonts.semibold, fontSize: 8, lineHeight: 10 },
  compactList: { gap: 8 },
  compactCopy: { flex: 1, minWidth: 0 },
  compactTitle: { color: '#101D32', fontFamily: fonts.bold, fontSize: 11 },
  compactMeta: { color: '#64748B', fontFamily: fonts.regular, fontSize: 9 },
  leadCard: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: '#E3ECE9', padding: 10, backgroundColor: '#F8FBF9' },
  leadAvatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2F7DE9' },
  leadAvatarText: { color: '#fff', fontFamily: fonts.bold, fontSize: 13 },
  leadActions: { flexDirection: 'row', gap: 5 },
  leadAction: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#D8E7E1', backgroundColor: '#fff' },
  whatsappAction: { borderColor: '#A7F3D0', backgroundColor: '#ECFDF5' },
  listingRow: { position: 'relative', minHeight: 82, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: '#E3ECE9', padding: 8, backgroundColor: '#F8FBF9' },
  listingThumb: { width: 64, height: 64, borderRadius: 8 },
  listingPlaceholder: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#EAF8F1' },
  locationLine: { marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 3 },
  listingMeta: { marginTop: 5, flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusPill: { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, color: '#065F46', fontFamily: fonts.semibold, fontSize: 8, textTransform: 'capitalize', backgroundColor: '#D1FAE5' },
  listingPrice: { flexShrink: 1, color: '#08783D', fontFamily: fonts.semibold, fontSize: 9 },
  moreButton: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  listingMenu: { position: 'absolute', zIndex: 5, right: 4, bottom: 48, width: 124, borderRadius: 12, borderWidth: 1, borderColor: '#E3ECE9', padding: 4, backgroundColor: '#fff', shadowColor: colors.ink950, shadowOpacity: 0.16, shadowRadius: 10, elevation: 6 },
  listingMenuItem: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 8, paddingHorizontal: 8 },
  listingMenuText: { color: '#1C2A3D', fontFamily: fonts.medium, fontSize: 10 },
  sheetDivider: { height: 1, marginVertical: 6, backgroundColor: tw.slate100 },
});
