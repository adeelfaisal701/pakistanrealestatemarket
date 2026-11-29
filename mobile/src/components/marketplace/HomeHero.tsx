import { useState } from 'react';
import { Image, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Bell, Building, Building2, ChevronDown, ChevronRight, House, MapPin, Menu, Ruler, Search, SlidersHorizontal, Store, Wrench } from 'lucide-react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { SelectField } from '@/components/ui/SelectField';
import { useSession } from '@/features/auth/session-store';
import { buyerNotificationsQuery } from '@/features/buyer/notifications-queries';
import { currentBuyerSession, type BuyerSession } from '@/features/buyer/session';
import { useNotificationsActive } from '@/features/buyer/use-notifications-active';
import { currentAccountHref, openAgentPropertyCreate, openBuyerNotifications, openHomeMaintenance } from '@/features/navigation/corrections';
import { CATEGORY_TILES, HOME_TYPE_OPTIONS, HOME_UNIT_OPTIONS, INVALID_NUMBER_MESSAGE, invalidNumber } from '@/features/marketplace/search';
import { agenciesHref, agentsHref } from '@/features/marketplace/routes';
import { colors, elevation, fonts, spacing, surfaceRadius, tw } from '@/theme/tokens';
import { marketplace } from '@/theme/marketplace';

const heroImage = require('../../../assets/marketplace/mobile-hero.png');
const logo = require('../../../assets/ghar-safar-logo.png');
export const DEFAULT_HOME_CITY = 'Lahore';
export type HomeSearchPanel = 'property' | 'filters';

const categoryIcons = { Plots: Ruler, Houses: House, Shops: Store, Commercial: Building2, Apartments: Building, Plaza: Building2 };
const lahoreShortcuts = ['DHA Phase 6', 'Bahria Town', 'Johar Town', 'Gulberg', 'Lake City'];

function initialForm() {
  return { purpose: 'Sale', location: '', propertyType: '', minPrice: '', maxPrice: '', minArea: '', maxArea: '', areaUnit: '' };
}

function NotificationButton({ session }: { session?: BuyerSession }) {
  const router = useRouter();
  if (session) return <BuyerNotificationButton session={session} onPress={() => openBuyerNotifications(router)} />;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Notifications" onPress={() => openBuyerNotifications(router)} style={({ pressed }) => [styles.notificationButton, pressed && styles.headerButtonPressed]}>
      <Bell size={20} color={marketplace.ink} />
    </Pressable>
  );
}

function BuyerNotificationButton({ session, onPress }: { session: BuyerSession; onPress: () => void }) {
  const active = useNotificationsActive(session);
  const query = useQuery({ ...buyerNotificationsQuery(session), enabled: active });
  const unread = query.data && !query.isError ? query.data.unreadCount : 0;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'} onPress={onPress} style={({ pressed }) => [styles.notificationButton, pressed && styles.headerButtonPressed]}>
      <Bell size={20} color={marketplace.ink} />
      {unread > 0 ? (
        <View style={styles.notificationBadge}>
          <Text style={styles.notificationBadgeText}>{unread > 9 ? '9+' : unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function MarketplaceHeader({ city, onEditLocation }: { city: string; onEditLocation: () => void }) {
  const router = useRouter();
  const { height } = useWindowDimensions();
  const user = useSession((state) => state.user);
  const [menuOpen, setMenuOpen] = useState(false);
  const buyerSession = user?.role === 'buyer' ? currentBuyerSession() : undefined;

  const openAgentCrm = () => {
    if (!user) router.push('/login');
    else if (user.role === 'agent') router.push('/agent');
    else router.push('/agent-required');
  };
  const items: { label: string; onPress: () => void }[] = [
    { label: `Search in ${city || 'Pakistan'}`, onPress: onEditLocation },
    { label: 'Explore properties', onPress: () => router.push('/properties') },
    { label: 'Find an agent', onPress: () => router.push(agentsHref()) },
    { label: 'Featured agencies', onPress: () => router.push(agenciesHref()) },
    { label: 'Property Care', onPress: () => void openHomeMaintenance(router) },
    { label: 'Post property', onPress: () => openAgentPropertyCreate(router) },
    { label: 'Agent CRM', onPress: openAgentCrm },
    { label: user ? 'My account' : 'Sign in', onPress: () => router.push(user ? currentAccountHref() : '/login') },
  ];

  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Ghar Safar. Search location: ${city || 'Pakistan'}`} onPress={() => { setMenuOpen(false); onEditLocation(); }} style={styles.brand}>
          <View style={styles.logoBadge}><Image source={logo} accessible={false} style={styles.logo} resizeMode="contain" /></View>
          <View style={styles.brandCopy}>
            <Text numberOfLines={1} style={styles.brandName}>Ghar Safar</Text>
            <View style={styles.city}>
              <MapPin size={12} color={marketplace.primary} />
              <Text numberOfLines={1} style={styles.cityText}>{city || 'Pakistan'}</Text>
              <ChevronDown size={12} color={marketplace.primary} />
            </View>
          </View>
        </Pressable>
        <View style={styles.headerActions}>
          <NotificationButton session={buyerSession} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={menuOpen ? 'Close marketplace menu' : 'Open marketplace menu'}
            accessibilityState={{ expanded: menuOpen }}
            onPress={() => {
              Keyboard.dismiss();
              setMenuOpen((open) => !open);
            }}
            style={({ pressed }) => [styles.menuButton, pressed && styles.headerButtonPressed]}
          >
            <Menu size={20} color={marketplace.white} />
          </Pressable>
        </View>
      </View>
      {menuOpen ? (
        <ScrollView style={[styles.menu, { maxHeight: height * 0.56 }]} contentContainerStyle={styles.menuContent}>
          {items.map((item) => (
            <Pressable
              key={item.label}
              accessibilityRole="link"
              onPress={() => {
                setMenuOpen(false);
                item.onPress();
              }}
              style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
            >
              <Text style={styles.menuText}>{item.label}</Text>
              <ChevronRight size={16} color={colors.brand600} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function SmallInput({ label, value, onChange, placeholder, numeric, error }: { label: string; value: string; onChange: (value: string) => void; placeholder: string; numeric?: boolean; error?: string }) {
  return (
    <View style={styles.inputWrap}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={tw.slate400}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        accessibilityLabel={label}
        style={[styles.input, error ? styles.inputInvalid : null]}
      />
      {error ? <Text accessibilityRole="alert" style={styles.inputError}>{error}</Text> : null}
    </View>
  );
}

export function HomeHero({ city, panel, onCityChange, onPanelChange }: {
  city: string;
  panel: HomeSearchPanel;
  onCityChange: (city: string) => void;
  onPanelChange: (panel: HomeSearchPanel) => void;
}) {
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState<Partial<Record<'minPrice' | 'maxPrice' | 'minArea' | 'maxArea', string>>>({});
  const filtersOpen = panel === 'filters';
  const headingSize = Math.min(36, Math.round((width - 2 * marketplace.gutter) / 10));
  const categoryColumns = fontScale > 1.2 ? 2 : width >= 700 ? 6 : 3;
  const categoryRows = Array.from({ length: Math.ceil(CATEGORY_TILES.length / categoryColumns) }, (_, row) =>
    CATEGORY_TILES.slice(row * categoryColumns, (row + 1) * categoryColumns));

  const set = (key: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (key in errors) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const handleSearch = () => {
    const nextErrors: typeof errors = {};
    (['minPrice', 'maxPrice', 'minArea', 'maxArea'] as const).forEach((key) => {
      if (invalidNumber(form[key])) nextErrors[key] = INVALID_NUMBER_MESSAGE;
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      onPanelChange('filters');
      return;
    }
    const params: Record<string, string> = {};
    if (form.purpose) params.purpose = form.purpose;
    if (city) params.city = city;
    if (form.location.trim()) params.area = form.location.trim();
    if (form.propertyType) params.propertyType = form.propertyType;
    if (form.minPrice) params.minPrice = form.minPrice;
    if (form.maxPrice) params.maxPrice = form.maxPrice;
    if (form.minArea) params.minArea = form.minArea;
    if (form.maxArea) params.maxArea = form.maxArea;
    if (form.areaUnit) params.areaUnit = form.areaUnit;
    Keyboard.dismiss();
    router.push({ pathname: '/properties', params });
  };

  const clearFilters = () => {
    setForm(initialForm());
    onCityChange(DEFAULT_HOME_CITY);
    setErrors({});
  };

  return (
    <View style={styles.discovery}>
      <View style={styles.hero}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image source={heroImage} resizeMode="cover" style={styles.heroImage} />
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="heroScrim" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={marketplace.ink} stopOpacity={0.9} />
                <Stop offset="0.5" stopColor={marketplace.ink} stopOpacity={0.72} />
                <Stop offset="1" stopColor={marketplace.ink} stopOpacity={0.95} />
              </LinearGradient>
            </Defs>
            <Rect width={100} height={100} fill="url(#heroScrim)" />
          </Svg>
        </View>
        <View style={styles.heroBody}>
          <View style={styles.marketBadge}>
            <View style={styles.mintDot} />
            <Text style={styles.marketBadgeText}>Pakistan property marketplace</Text>
          </View>
          <View style={styles.heroCopy}>
            <Text accessibilityRole="header" style={[styles.h1, { fontSize: headingSize, lineHeight: headingSize + 4 }]}>
              Har Khwab{`\n`}<Text style={styles.accent}>Ki Manzil</Text>, Apna Ghar.
            </Text>
            <Text style={styles.subtitle}>Buy, rent or invest in properties across {city || 'Pakistan'}.</Text>
          </View>
          <View style={styles.modeTrack} accessibilityRole="tablist">
            <Pressable accessibilityRole="tab" accessibilityState={{ selected: true }} style={[styles.modeOption, styles.modeActive]}>
              <House size={17} color={marketplace.white} />
              <Text style={styles.modeText}>Property</Text>
            </Pressable>
            <Pressable accessibilityRole="tab" accessibilityState={{ selected: false }} onPress={() => {
              Keyboard.dismiss();
              openHomeMaintenance(router);
            }} style={styles.modeOption}>
              <Wrench size={17} color={marketplace.white} />
              <Text style={styles.modeText}>Maintenance</Text>
            </Pressable>
          </View>
          <View style={styles.searchRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Search properties" onPress={handleSearch} style={styles.searchButton}>
              <Search size={22} color={marketplace.primary} />
            </Pressable>
            <TextInput
              accessibilityLabel="Search by location or society"
              value={form.location}
              onChangeText={(value) => set('location', value)}
              placeholder="Search area or society"
              placeholderTextColor={tw.slate500}
              returnKeyType="search"
              onSubmitEditing={handleSearch}
              style={styles.searchInput}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={filtersOpen ? 'Hide search filters' : 'Show search filters'}
              accessibilityState={{ expanded: filtersOpen }}
              onPress={() => onPanelChange(filtersOpen ? 'property' : 'filters')}
              style={[styles.filterButton, filtersOpen && styles.filterButtonActive]}
            >
              <SlidersHorizontal size={20} color={filtersOpen ? marketplace.white : marketplace.primary} />
            </Pressable>
          </View>

          <View style={styles.purposeTrack} accessibilityRole="tablist" accessibilityLabel="Listing purpose">
            {(['Sale', 'Rent'] as const).map((purpose) => (
              <Pressable key={purpose} accessibilityRole="tab" accessibilityState={{ selected: form.purpose === purpose }} onPress={() => set('purpose', purpose)} style={[styles.purposeOption, form.purpose === purpose && styles.purposeActive]}>
                <Text style={[styles.purposeText, form.purpose === purpose && styles.purposeTextActive]}>{purpose === 'Sale' ? 'Buy' : 'Rent'}</Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="link" onPress={() => router.push('/requirements')} style={styles.purposeOption}>
              <Text style={styles.purposeText}>Requirements</Text>
            </Pressable>
          </View>
          {filtersOpen ? (
            <View style={styles.form}>
              <View style={styles.formRow}>
                <SmallInput label="City" value={city} onChange={onCityChange} placeholder="Any city" />
                <SelectField compact label="Property Type" value={form.propertyType} options={HOME_TYPE_OPTIONS} onChange={(value) => set('propertyType', value)} />
              </View>
              <View style={styles.formRow}>
                <SmallInput numeric label="Minimum Price" value={form.minPrice} onChange={(value) => set('minPrice', value)} placeholder="Any" error={errors.minPrice} />
                <SmallInput numeric label="Maximum Price" value={form.maxPrice} onChange={(value) => set('maxPrice', value)} placeholder="Any" error={errors.maxPrice} />
              </View>
              <View style={styles.formRow}>
                <SmallInput numeric label="Minimum Area" value={form.minArea} onChange={(value) => set('minArea', value)} placeholder="Any" error={errors.minArea} />
                <SmallInput numeric label="Maximum Area" value={form.maxArea} onChange={(value) => set('maxArea', value)} placeholder="Any" error={errors.maxArea} />
              </View>
              <SelectField compact label="Area Unit" value={form.areaUnit} options={HOME_UNIT_OPTIONS} onChange={(value) => set('areaUnit', value)} />
              <View style={styles.formActions}>
                <Pressable accessibilityRole="button" onPress={clearFilters} style={styles.clear}>
                  <Text style={styles.clearText}>Reset</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={handleSearch} style={({ pressed }) => [styles.submit, pressed && styles.submitPressed]}>
                  <Search size={17} color="#ffffff" />
                  <Text style={styles.submitText}>Apply Filters</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          {city.trim().toLowerCase() === 'lahore' ? (
            <View style={styles.shortcuts}>
              <Text style={styles.shortcutsTitle}>Explore Lahore</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shortcutRail} contentContainerStyle={styles.shortcutRailContent}>
                {lahoreShortcuts.map((area) => (
                  <Pressable key={area} accessibilityRole="link" onPress={() => router.push({ pathname: '/properties', params: { city: DEFAULT_HOME_CITY, area, purpose: form.purpose } })} style={styles.shortcut}>
                    <Text style={styles.shortcutText}>{area}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </View>
      <View style={styles.typeSection}>
        <Text accessibilityRole="header" style={styles.typeHeading}>Explore by Type</Text>
        {categoryRows.map((row) => (
          <View key={row[0].label} style={styles.categoryRow}>
            {row.map((category) => {
              const Icon = categoryIcons[category.label];
              return (
                <Pressable
                  key={category.label}
                  accessibilityRole="link"
                  accessibilityLabel={category.label}
                  onPress={() => router.push({ pathname: '/properties', params: { propertyType: category.type, purpose: form.purpose, city } })}
                  style={({ pressed }) => [styles.category, pressed && styles.categoryPressed]}
                >
                  <View style={styles.categoryIcon}><Icon size={23} color={marketplace.primary} /></View>
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.86} style={styles.categoryText}>{category.label}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  discovery: { backgroundColor: marketplace.canvas },
  hero: { overflow: 'hidden', borderBottomLeftRadius: marketplace.heroRadius, borderBottomRightRadius: marketplace.heroRadius, backgroundColor: marketplace.ink },
  heroImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0.35 },
  header: { paddingHorizontal: marketplace.gutter, backgroundColor: marketplace.canvas, zIndex: 1 },
  headerRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  brand: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logoBadge: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: marketplace.primary, overflow: 'hidden' },
  logo: { width: 30, height: 30 },
  brandCopy: { flex: 1, minWidth: 0 },
  brandName: { fontFamily: fonts.extrabold, fontSize: 18, lineHeight: 23, color: marketplace.ink, letterSpacing: -0.4 },
  city: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  cityText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 12, color: marketplace.primary },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  menuButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: marketplace.primary },
  notificationButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  notificationBadge: { position: 'absolute', right: 2, top: 1, minWidth: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#ffffff', alignItems: 'center', justifyContent: 'center', backgroundColor: tw.red600, paddingHorizontal: 2 },
  notificationBadgeText: { fontFamily: fonts.bold, fontSize: 8, color: '#ffffff' },
  headerButtonPressed: { opacity: 0.72 },
  menu: { marginBottom: spacing.sm, borderRadius: marketplace.cardRadius, borderWidth: 1, borderColor: marketplace.border, backgroundColor: marketplace.white },
  menuContent: { padding: spacing.sm },
  menuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, borderRadius: 12 },
  menuItemPressed: { backgroundColor: colors.brand50 },
  menuText: { flex: 1, fontFamily: fonts.semibold, fontSize: 12, color: colors.ink700 },
  heroBody: { paddingHorizontal: marketplace.gutter, paddingTop: 20, paddingBottom: 24, gap: 12 },
  marketBadge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 12, paddingVertical: 6 },
  mintDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: marketplace.mint },
  marketBadgeText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', color: marketplace.mint },
  heroCopy: { gap: spacing.xs },
  h1: { fontFamily: fonts.extrabold, letterSpacing: -1, color: marketplace.white },
  accent: { color: marketplace.mint },
  subtitle: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: '#dae2fd' },
  modeTrack: { alignSelf: 'flex-start', flexDirection: 'row', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 4 },
  modeOption: { minHeight: 44, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, borderRadius: 999 },
  modeActive: { backgroundColor: marketplace.emerald },
  modeText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 12, color: marketplace.white },
  searchRow: { minHeight: 56, marginTop: 6, flexDirection: 'row', alignItems: 'center', borderRadius: 16, backgroundColor: marketplace.white, paddingRight: 6, ...elevation.raised },
  searchButton: { width: 46, height: 48, alignItems: 'center', justifyContent: 'center' },
  searchInput: { flex: 1, minWidth: 0, minHeight: 52, paddingVertical: 6, paddingHorizontal: 0, fontFamily: fonts.medium, fontSize: 14, color: marketplace.ink },
  filterButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: marketplace.tonal },
  filterButtonActive: { backgroundColor: marketplace.primary },
  purposeTrack: { alignSelf: 'flex-start', flexDirection: 'row', gap: spacing.xs },
  purposeOption: { minHeight: 44, minWidth: 60, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)' },
  purposeActive: { backgroundColor: marketplace.mint },
  purposeText: { fontFamily: fonts.bold, fontSize: 12, color: marketplace.white },
  purposeTextActive: { color: marketplace.ink },
  form: { gap: spacing.md, borderRadius: surfaceRadius.card, borderWidth: 1, borderColor: marketplace.border, backgroundColor: marketplace.white, padding: spacing.md },
  formRow: { flexDirection: 'row', gap: spacing.sm },
  inputWrap: { flex: 1, minWidth: 0, gap: spacing.xs },
  inputLabel: { fontFamily: fonts.semibold, fontSize: 11, color: colors.ink700 },
  input: { minHeight: 40, borderWidth: 1, borderColor: colors.border, backgroundColor: tw.slate50, borderRadius: 8, paddingHorizontal: spacing.sm, fontFamily: fonts.regular, fontSize: 14, color: colors.ink700 },
  inputInvalid: { borderColor: tw.red600 },
  inputError: { fontFamily: fonts.regular, fontSize: 10, lineHeight: 14, color: tw.red600 },
  formActions: { flexDirection: 'row', gap: spacing.sm },
  clear: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.lg },
  clearText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink700 },
  submit: { flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: colors.brand600, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  submitPressed: { backgroundColor: colors.brand700 },
  submitText: { fontFamily: fonts.bold, fontSize: 13, color: '#ffffff' },
  shortcuts: { gap: 4 },
  shortcutsTitle: { fontFamily: fonts.bold, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.7, color: '#dae2fd' },
  shortcutRail: { marginHorizontal: -marketplace.gutter },
  shortcutRailContent: { paddingHorizontal: marketplace.gutter, gap: 8 },
  shortcut: { minHeight: 44, justifyContent: 'center' },
  shortcutText: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.15)', fontFamily: fonts.semibold, fontSize: 12, color: marketplace.white },
  typeSection: { paddingTop: 24, paddingHorizontal: marketplace.gutter, gap: marketplace.gap },
  typeHeading: { fontFamily: fonts.bold, fontSize: 18, color: marketplace.ink },
  categoryRow: { flexDirection: 'row', gap: marketplace.gap },
  category: { flex: 1, minWidth: 0, minHeight: 104, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: marketplace.cardRadius, borderWidth: 1, borderColor: marketplace.border, backgroundColor: marketplace.white, ...elevation.soft, elevation: 1 },
  categoryPressed: { backgroundColor: colors.brand50, borderColor: colors.brand200 },
  categoryIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: marketplace.tonal },
  categoryText: { alignSelf: 'stretch', fontFamily: fonts.bold, fontSize: 12, color: marketplace.ink, textAlign: 'center' },
});
