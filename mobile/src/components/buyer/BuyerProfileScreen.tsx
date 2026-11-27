import { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, ChevronLeft, ChevronRight, ClipboardList, Heart, Home, LayoutDashboard, LogOut, Menu, MessageCircle, Plus, Search, UserRound, Wrench, X } from 'lucide-react-native';
import { QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { getApiErrorMessage } from '@/lib/api-client';
import type { BuyerNotificationPreferences, BuyerProfile } from '@/features/buyer/api';
import { buildProfilePatch, profileFormFrom, PROPERTY_TYPES, PURPOSES, type ProfileErrors, type ProfileForm } from '@/features/buyer/profile-form';
import { buyerQueries, saveBuyerNotificationPreferences, saveBuyerProfile } from '@/features/buyer/queries';
import type { BuyerView } from '@/features/buyer/routes';
import { isCurrentBuyerSession, type BuyerSession } from '@/features/buyer/session';
import { colors, elevation, fonts, tw } from '@/theme/tokens';

interface BuyerProfileScreenProps {
  session: BuyerSession;
  onBack: () => void;
  onDashboard?: () => void;
  onOpen?: (view: BuyerView) => void;
  onCreateRequirement?: () => void;
  onPropertyCare?: () => void;
  onExplore?: () => void;
  onSignOut?: () => void;
}

export function BuyerProfileScreen({
  session, onBack, onDashboard = onBack, onOpen, onCreateRequirement, onPropertyCare, onExplore, onSignOut,
}: BuyerProfileScreenProps) {
  const queries = buyerQueries(session);
  const profile = useQuery(queries.profile);
  const notifications = useQuery(queries.notifications);
  const refreshProfile = () => void profile.refetch();
  const refreshNotifications = () => void notifications.refetch();
  const name = profile.data?.name.trim() || 'Buyer';

  return (
    <BuyerAccountShell name={name} email={profile.data?.email} refreshing={profile.isRefetching || notifications.isRefetching}
      onRefresh={() => { refreshProfile(); refreshNotifications(); }} onBack={onBack} onDashboard={onDashboard} onOpen={onOpen}
      onCreateRequirement={onCreateRequirement} onPropertyCare={onPropertyCare} onExplore={onExplore} onSignOut={onSignOut}>
      {profile.isError && profile.data ? <RefreshWarning onRetry={refreshProfile} /> : null}
      {profile.data ? <ProfileFormSection session={session} profile={profile.data} />
        : profile.isError ? <QueryError message={getApiErrorMessage(profile.error)} onRetry={refreshProfile} /> : <QueryLoading label="Loading your profile…" />}
      <View style={styles.card}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.sectionIcon}><Bell size={18} color={colors.brand700} /></View>
          <Text accessibilityRole="header" style={styles.heading}>Notification preferences</Text>
        </View>
        <Text style={styles.help}>Choose how you receive real-estate updates. Email delivery is used only when that channel is configured.</Text>
        {notifications.isError && notifications.data ? <RefreshWarning onRetry={refreshNotifications} /> : null}
        {notifications.data ? <NotificationForm session={session} preferences={notifications.data} />
          : notifications.isError ? <QueryError message={getApiErrorMessage(notifications.error)} onRetry={refreshNotifications} /> : <QueryLoading label="Loading notification preferences…" />}
      </View>
    </BuyerAccountShell>
  );
}

function BuyerAccountShell({ name, email, refreshing, onRefresh, onBack, onDashboard, onOpen, onCreateRequirement, onPropertyCare, onExplore, onSignOut, children }: {
  name: string; email?: string; refreshing: boolean; onRefresh: () => void; onBack: () => void; onDashboard: () => void;
  onOpen?: (view: BuyerView) => void; onCreateRequirement?: () => void; onPropertyCare?: () => void; onExplore?: () => void;
  onSignOut?: () => void; children: React.ReactNode;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'B';
  function open(action?: () => void) { setMoreOpen(false); action?.(); }
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.shell}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            refreshControl={<RefreshControl refreshing={refreshing} colors={[colors.brand600]} onRefresh={onRefresh} />}>
            <View style={styles.topBar}>
              <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.iconButton}><ChevronLeft size={23} color={colors.ink700} /></Pressable>
              <View style={styles.brandLockup}>
                <Image accessibilityIgnoresInvertColors source={require('../../../assets/ghar-safar-logo.png')} resizeMode="contain" style={styles.brandIcon} />
                <View><Text style={styles.brandName}>Ghar Safar</Text><Text style={styles.brandTagline}>Har Khwab Ki Manzil, Apna Ghar.</Text></View>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Open More menu" onPress={() => setMoreOpen(true)} style={styles.iconButton}><Menu size={22} color={colors.ink700} /></Pressable>
            </View>
            <View style={styles.hero}>
              <View style={styles.avatar}><Text style={styles.avatarText}>{initials}</Text></View>
              <View style={styles.identity}>
                <Text numberOfLines={1} style={styles.profileName}>{name}</Text><Text numberOfLines={1} style={styles.profileEmail}>{email || 'Buyer account'}</Text>
                <View style={styles.roleBadge}><Text style={styles.roleText}>Buyer</Text></View>
              </View>
              <UserRound size={36} color={colors.brand200} strokeWidth={1.7} />
            </View>
            <View style={styles.pageIntro}>
              <Text style={styles.breadcrumb}>Buyer Account / Profile</Text><Text accessibilityRole="header" style={styles.title}>Profile & Preferences</Text>
              <Text style={styles.subtitle}>Update your contact details and property matching preferences.</Text>
            </View>
            {children}
            <View style={styles.exploreCard}>
              <View style={styles.exploreCopy}><Text style={styles.exploreTitle}>Find Your Dream Home With Ghar Safar</Text><Text style={styles.exploreText}>Explore verified properties selected for buyers.</Text></View>
              <Pressable accessibilityRole="button" onPress={() => open(onExplore)} style={styles.exploreButton}><Text style={styles.exploreButtonText}>Explore Homes</Text><ChevronRight size={17} color={colors.primaryForeground} /></Pressable>
            </View>
          </ScrollView>
          <BuyerBottomNavigation onDashboard={onDashboard} onSaved={() => onOpen?.('saved-properties')} onCreateRequirement={onCreateRequirement}
            onInquiries={() => onOpen?.('inquiries')} onMore={() => setMoreOpen(true)} />
        </View>
      </KeyboardAvoidingView>
      <Modal visible={moreOpen} transparent animationType="slide" onRequestClose={() => setMoreOpen(false)}>
        <View accessibilityViewIsModal style={styles.modalRoot}>
          <Pressable accessibilityRole="button" accessibilityLabel="Dismiss More menu" onPress={() => setMoreOpen(false)} style={styles.backdrop} />
          <SafeAreaView edges={['bottom']} style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <View><Text accessibilityRole="header" style={styles.sheetTitle}>More</Text><Text style={styles.sheetSubtitle}>Buyer account</Text></View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close More menu" onPress={() => setMoreOpen(false)} style={styles.closeButton}><X size={21} color={tw.slate600} /></Pressable>
            </View>
            <AccountMenuItem label="Saved Searches" icon={Search} onPress={() => open(() => onOpen?.('saved-searches'))} />
            <AccountMenuItem label="My Requirements" icon={ClipboardList} onPress={() => open(() => onOpen?.('requirements'))} />
            <AccountMenuItem label="Property Care" icon={Wrench} onPress={() => open(onPropertyCare)} />
            <AccountMenuItem label="Notifications" icon={Bell} onPress={() => open(() => onOpen?.('notifications'))} />
            <AccountMenuItem label="Profile & Preferences" icon={UserRound} active onPress={() => setMoreOpen(false)} />
            <View style={styles.sheetDivider} />
            <AccountMenuItem label="Sign Out" icon={LogOut} destructive onPress={() => open(onSignOut)} />
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function BuyerBottomNavigation({ onDashboard, onSaved, onCreateRequirement, onInquiries, onMore }: {
  onDashboard: () => void;
  onSaved: () => void;
  onCreateRequirement?: () => void;
  onInquiries: () => void;
  onMore: () => void;
}) {
  return (
    <View accessibilityRole="tablist" style={styles.bottomNav}>
      <BottomTab label="Dashboard" icon={LayoutDashboard} onPress={onDashboard} />
      <BottomTab label="Saved" icon={Heart} onPress={onSaved} />
      <Pressable accessibilityRole="button" accessibilityLabel="Add Requirement" onPress={onCreateRequirement} style={styles.addTab}>
        <View style={styles.addButton}><Plus size={27} color={colors.primaryForeground} strokeWidth={2.8} /></View>
        <Text style={styles.addLabel}>Add Requirement</Text>
      </Pressable>
      <BottomTab label="Inquiries" icon={MessageCircle} onPress={onInquiries} />
      <BottomTab label="More" icon={Menu} active onPress={onMore} />
    </View>
  );
}

function BottomTab({ label, icon: Icon, active = false, onPress }: { label: string; icon: typeof Home; active?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={onPress} style={styles.bottomTab}>
      <Icon size={21} color={active ? colors.brand700 : tw.slate500} strokeWidth={active ? 2.5 : 2} />
      <Text style={[styles.bottomLabel, active && styles.bottomLabelActive]}>{label}</Text>
    </Pressable>
  );
}

function AccountMenuItem({ label, icon: Icon, active = false, destructive = false, onPress }: {
  label: string; icon: typeof Home; active?: boolean; destructive?: boolean; onPress: () => void;
}) {
  const color = destructive ? tw.rose700 : active ? colors.brand700 : tw.slate600;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}
      style={[styles.menuItem, active && styles.menuItemActive, destructive && styles.menuItemDestructive]}>
      <View style={[styles.menuIcon, active && styles.menuIconActive]}><Icon size={20} color={color} /></View>
      <Text style={[styles.menuLabel, active && styles.menuLabelActive, destructive && styles.menuLabelDestructive]}>{label}</Text>
      {!destructive ? <ChevronRight size={17} color={tw.slate400} /> : null}
    </Pressable>
  );
}

function useSave(session: BuyerSession) {
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; message: string }>();

  async function save(work: () => Promise<void>, success: string, reset: (failed: boolean) => void) {
    if (busy.current || !isCurrentBuyerSession(session)) return;
    busy.current = true;
    setSaving(true);
    setFeedback(undefined);
    try {
      await work();
      if (!isCurrentBuyerSession(session)) return;
      reset(false);
      setFeedback({ tone: 'success', message: success });
    } catch (error) {
      if (!isCurrentBuyerSession(session)) return;
      reset(true);
      setFeedback({ tone: 'error', message: getApiErrorMessage(error) });
    } finally {
      busy.current = false;
      if (isCurrentBuyerSession(session)) setSaving(false);
    }
  }

  return { save, saving, feedback, clearFeedback: () => setFeedback(undefined) };
}

function ProfileFormSection({ session, profile }: { session: BuyerSession; profile: BuyerProfile }) {
  const client = useQueryClient();
  const { save, saving, feedback, clearFeedback } = useSave(session);
  const [edits, setEdits] = useState<Partial<ProfileForm>>({});
  const [errors, setErrors] = useState<ProfileErrors>({});
  const current = profileFormFrom(profile);
  const form = { ...current, ...edits };

  function change<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    setEdits((previous) => {
      const next = { ...previous, [key]: value };
      const original = current[key];
      if (original === value || (Array.isArray(original) && Array.isArray(value) &&
        original.length === value.length && original.every((item) => (value as string[]).includes(item)))) {
        delete next[key];
      }
      return next;
    });
    setErrors({});
    clearFeedback();
  }

  function submit() {
    const result = buildProfilePatch(current, form);
    setErrors(result.errors);
    if (Object.keys(result.errors).length) return;
    if (!Object.keys(result.patch).length) {
      setEdits({});
      return;
    }
    void save(() => saveBuyerProfile(client, session, result.patch), 'Profile saved.', (failed) => {
      if (!failed) setEdits({});
    });
  }

  return (
    <>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Contact details</Text>
        <Field label="Name" accessibilityLabel="Name" value={form.name} onChangeText={(value) => change('name', value)} error={errors.name} editable={!saving} autoComplete="name" />
        <Field label="Email" accessibilityLabel="Email" value={form.email} onChangeText={(value) => change('email', value)} error={errors.email} editable={!saving} autoComplete="email" autoCapitalize="none" keyboardType="email-address" />
        <Field label="Phone" accessibilityLabel="Phone" value={form.phone} onChangeText={(value) => change('phone', value)} error={errors.phone} editable={!saving} autoComplete="tel" keyboardType="phone-pad" />
      </View>

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Property preferences</Text>
        <Field label="Preferred city" accessibilityLabel="Preferred city" value={form.preferredCity} onChangeText={(value) => change('preferredCity', value)} error={errors.preferredCity} editable={!saving} />
        <Field label="Preferred locations (one per line)" accessibilityLabel="Preferred locations, one per line" multilineRows={3} value={form.preferredLocations} onChangeText={(value) => change('preferredLocations', value)} error={errors.preferredLocations} editable={!saving} />
        <Field label="Minimum budget (PKR)" accessibilityLabel="Minimum budget in PKR" value={form.budgetMin} onChangeText={(value) => change('budgetMin', value)} error={errors.budgetMin} editable={!saving} keyboardType="decimal-pad" />
        <Field label="Maximum budget (PKR)" accessibilityLabel="Maximum budget in PKR" value={form.budgetMax} onChangeText={(value) => change('budgetMax', value)} error={errors.budgetMax} editable={!saving} keyboardType="decimal-pad" />
        <ChoiceGroup label="Property types" options={PROPERTY_TYPES} values={form.propertyTypes} onChange={(values) => change('propertyTypes', values)} disabled={saving} />
        <ChoiceGroup label="Purposes" options={PURPOSES} values={form.purposes} onChange={(values) => change('purposes', values)} disabled={saving} />
        {feedback ? <Notice tone={feedback.tone}>{feedback.message}</Notice> : null}
        <Button label="Save profile" disabled={!Object.keys(edits).length} loading={saving} onPress={submit} />
      </View>
    </>
  );
}

function NotificationForm({ session, preferences }: { session: BuyerSession; preferences: BuyerNotificationPreferences }) {
  const client = useQueryClient();
  const { save, saving, feedback, clearFeedback } = useSave(session);
  const [edits, setEdits] = useState<Partial<BuyerNotificationPreferences>>({});
  const values = { ...preferences, ...edits };
  const patch: Partial<BuyerNotificationPreferences> = {};
  if (values.inApp !== preferences.inApp) patch.inApp = values.inApp;
  if (values.email !== preferences.email) patch.email = values.email;

  function change(key: keyof BuyerNotificationPreferences, value: boolean) {
    setEdits((previous) => {
      const next = { ...previous, [key]: value };
      if (value === preferences[key]) delete next[key];
      return next;
    });
    clearFeedback();
  }

  function submit() {
    if (!Object.keys(patch).length) return;
    void save(() => saveBuyerNotificationPreferences(client, session, patch), 'Notification preferences saved.', () => setEdits({}));
  }

  return (
    <>
      <View style={styles.switchRow}>
        <Text style={styles.label}>In-app notifications</Text>
        <Switch accessibilityLabel="In-app notifications" disabled={saving} value={values.inApp} onValueChange={(value) => change('inApp', value)} trackColor={{ true: colors.brand600 }} />
      </View>
      <View style={styles.switchRow}>
        <Text style={styles.label}>Email notifications</Text>
        <Switch accessibilityLabel="Email notifications" disabled={saving} value={values.email} onValueChange={(value) => change('email', value)} trackColor={{ true: colors.brand600 }} />
      </View>
      {feedback ? <Notice tone={feedback.tone}>{feedback.message}</Notice> : null}
      <Button label="Save preferences" disabled={!Object.keys(patch).length} loading={saving} onPress={submit} />
    </>
  );
}

function ChoiceGroup<T extends string>({ label, options, values, disabled, onChange }: {
  label: string;
  options: readonly T[];
  values: T[];
  disabled: boolean;
  onChange: (values: T[]) => void;
}) {
  return (
    <View style={styles.choices}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.chips}>
        {options.map((option) => {
          const checked = values.includes(option);
          return (
            <Pressable key={option} disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} onPress={() => onChange(checked ? values.filter((value) => value !== option) : [...values, option])} style={[styles.chip, checked && styles.checkedChip, disabled && styles.disabledChip]}>
              <Text style={[styles.chipText, checked && styles.checkedText]}>{option}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  keyboard: { flex: 1 },
  shell: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 116, gap: 16 },
  topBar: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  iconButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  brandLockup: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  brandIcon: { width: 38, height: 38 },
  brandName: { color: colors.ink950, fontSize: 16, lineHeight: 19, fontFamily: fonts.extrabold },
  brandTagline: { color: tw.slate500, fontSize: 8, lineHeight: 11, fontFamily: fonts.medium },
  hero: { overflow: 'hidden', minHeight: 116, flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 24, padding: 18, backgroundColor: colors.ink950, ...elevation.raised },
  avatar: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.brand500, backgroundColor: colors.ink800 },
  avatarText: { color: colors.brand200, fontSize: 21, fontFamily: fonts.extrabold },
  identity: { flex: 1, minWidth: 0, gap: 3 },
  profileName: { color: colors.primaryForeground, fontSize: 19, fontFamily: fonts.bold },
  profileEmail: { color: tw.slate300, fontSize: 12, fontFamily: fonts.regular },
  roleBadge: { alignSelf: 'flex-start', marginTop: 4, borderRadius: 999, backgroundColor: 'rgba(0,184,137,0.18)', paddingHorizontal: 10, paddingVertical: 4 },
  roleText: { color: colors.brand200, fontSize: 11, fontFamily: fonts.bold },
  pageIntro: { gap: 4, paddingHorizontal: 2 },
  breadcrumb: { color: tw.slate500, fontSize: 12, fontFamily: fonts.medium },
  title: { color: colors.ink950, fontSize: 25, fontFamily: fonts.extrabold },
  subtitle: { color: tw.slate600, fontSize: 13, lineHeight: 20, fontFamily: fonts.regular },
  heading: { color: colors.ink950, fontSize: 18, fontFamily: fonts.bold },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: 16, gap: 14, ...elevation.soft },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand100 },
  help: { fontSize: 14, lineHeight: 21, fontFamily: fonts.regular, color: tw.slate600 },
  label: { flexShrink: 1, color: tw.slate700, fontSize: 14, fontFamily: fonts.semibold },
  choices: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: tw.slate200, paddingHorizontal: 12, justifyContent: 'center' },
  checkedChip: { backgroundColor: colors.brand100, borderColor: colors.brand600 },
  disabledChip: { opacity: 0.55 },
  chipText: { fontFamily: fonts.semibold, fontSize: 13, color: tw.slate700 },
  checkedText: { color: colors.brand700 },
  switchRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  exploreCard: { overflow: 'hidden', borderRadius: 22, padding: 18, gap: 15, backgroundColor: colors.ink900 },
  exploreCopy: { gap: 4 },
  exploreTitle: { maxWidth: 310, color: colors.primaryForeground, fontSize: 17, lineHeight: 23, fontFamily: fonts.bold },
  exploreText: { color: tw.slate300, fontSize: 12, lineHeight: 18, fontFamily: fonts.regular },
  exploreButton: { alignSelf: 'flex-start', minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, paddingHorizontal: 14, backgroundColor: colors.brand600 },
  exploreButtonText: { color: colors.primaryForeground, fontSize: 12, fontFamily: fonts.bold },
  bottomNav: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 78, flexDirection: 'row', alignItems: 'flex-end', borderTopWidth: 1, borderTopColor: tw.slate200, backgroundColor: colors.card, paddingHorizontal: 4, ...elevation.raised },
  bottomTab: { flex: 1, height: 70, alignItems: 'center', justifyContent: 'center', gap: 4 },
  bottomLabel: { color: tw.slate500, fontSize: 9, fontFamily: fonts.semibold },
  bottomLabelActive: { color: colors.brand700 },
  addTab: { flex: 1.12, height: 78, alignItems: 'center', justifyContent: 'flex-start' },
  addButton: { width: 50, height: 50, marginTop: -16, borderRadius: 25, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: colors.card, backgroundColor: colors.brand600, shadowColor: colors.brand700, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 7 },
  addLabel: { width: 68, marginTop: 2, color: colors.brand700, textAlign: 'center', fontSize: 8, lineHeight: 10, fontFamily: fonts.bold },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(7,27,43,0.48)' },
  sheet: { width: '100%', maxWidth: 720, alignSelf: 'center', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, backgroundColor: colors.card, ...elevation.raised },
  sheetHandle: { width: 42, height: 4, alignSelf: 'center', borderRadius: 2, backgroundColor: tw.slate300 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  sheetTitle: { color: colors.ink950, fontSize: 20, fontFamily: fonts.extrabold },
  sheetSubtitle: { marginTop: 1, color: tw.slate500, fontSize: 11, fontFamily: fonts.medium },
  closeButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: tw.slate100 },
  menuItem: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 13, paddingHorizontal: 10 },
  menuItemActive: { backgroundColor: colors.brand100 },
  menuItemDestructive: { backgroundColor: tw.rose50 },
  menuIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: tw.slate100 },
  menuIconActive: { backgroundColor: colors.brand200 },
  menuLabel: { flex: 1, color: tw.slate700, fontSize: 14, fontFamily: fonts.semibold },
  menuLabelActive: { color: colors.brand700 },
  menuLabelDestructive: { color: tw.rose700 },
  sheetDivider: { height: 1, marginVertical: 6, backgroundColor: tw.slate100 },
});
