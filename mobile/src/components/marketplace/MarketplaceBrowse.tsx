import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { ArrowLeft, Bell, Building2, Compass, Heart, HousePlus, Search, UserRound } from 'lucide-react-native';
import { FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { QueryEmpty, QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { useSession } from '@/features/auth/session-store';
import { buyerHref } from '@/features/buyer/routes';
import { currentBuyerSession } from '@/features/buyer/session';
import { projectsHref } from '@/features/marketplace/routes';
import { currentAccountHref, openAgentPropertyCreate, openBuyerNotifications } from '@/features/navigation/corrections';
import { marketplace as theme } from '@/theme/marketplace';
import { fonts } from '@/theme/tokens';

const logo = require('../../../assets/ghar-safar-logo.png');

export function MarketplaceBrowseHeader({ title, locality = 'Pakistan' }: { title: string; locality?: string }) {
  const router = useRouter();
  return (
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} style={styles.iconButton}>
        <ArrowLeft size={20} color={theme.ink} />
      </Pressable>
      <Pressable accessibilityRole="link" accessibilityLabel="Ghar Safar Home" onPress={() => router.push('/home')} style={styles.brand}>
        <View style={styles.logo}><Image source={logo} style={styles.logoImage} resizeMode="contain" /></View>
        <View style={styles.heading}>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</Text>
        <Text numberOfLines={1} style={styles.locality}>{locality}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Notifications" onPress={() => openBuyerNotifications(router)} style={styles.iconButton}>
        <Bell size={21} color={theme.ink} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Post property" onPress={() => openAgentPropertyCreate(router)} style={styles.post}>
        <HousePlus size={17} color={theme.white} />
        <Text style={styles.postLabel}>Post</Text>
      </Pressable>
    </View>
  );
}

export function MarketplaceBrowseDock({ active, onActivePress }: { active?: 'Explore' | 'Projects'; onActivePress?: () => void }) {
  const router = useRouter();
  const user = useSession((state) => state.user);
  const openAccount = (view: 'saved-properties' | 'profile') => {
    const session = currentBuyerSession();
    router.push(user?.role === 'buyer' && session?.accountId === user.id ? buyerHref(view) : user ? currentAccountHref() : '/login');
  };
  const items = [
    { label: 'Explore', Icon: Compass, action: () => router.push('/properties') },
    { label: 'Saved', Icon: Heart, action: () => openAccount('saved-properties') },
    { label: 'Post Free', Icon: HousePlus, action: () => openAgentPropertyCreate(router) },
    { label: 'Projects', Icon: Building2, action: () => router.push(projectsHref()) },
    { label: 'Profile', Icon: UserRound, action: () => openAccount('profile') },
  ] as const;
  return (
    <View accessibilityRole="tablist" style={styles.dock}>
      <View pointerEvents="none" style={styles.dockSurface} />
      {items.map(({ label, Icon, action }) => {
        const raised = label === 'Post Free';
        const selected = label === active;
        return (
          <Pressable key={label} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }} onPress={selected && onActivePress ? onActivePress : action} style={[styles.tab, raised && styles.raisedTab]}>
            <View style={[styles.tabIcon, selected && styles.selectedIcon, raised && styles.raisedIcon]}>
              <Icon size={raised ? 25 : 19} color={raised ? theme.white : selected ? theme.primary : theme.muted} />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.tabLabel, (selected || raised) && styles.activeLabel]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function DirectorySearch({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <View style={styles.search}>
      <Search size={19} color={theme.primary} />
      <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={theme.muted} value={value} onChangeText={onChange} returnKeyType="search" autoCorrect={false} style={styles.input} />
      {value ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChange('')} style={styles.iconButton}><Text style={styles.clear}>×</Text></Pressable> : null}
    </View>
  );
}

export function BrowseChips({ options, value, onChange, label = 'Filter results' }: { options: readonly string[]; value: string; onChange: (value: string) => void; label?: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} keyboardShouldPersistTaps="handled" style={styles.chipRail} contentContainerStyle={styles.chips}>
      {options.map((option) => (
        <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: value === option }} onPress={() => onChange(option)} style={[styles.chip, value === option && styles.chipActive]}>
          <Text style={[styles.chipLabel, value === option && styles.chipLabelActive]}>{option}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function DirectoryFeed<T>({ title, controls, intro, footer, items, itemKey, renderItem, loading, error, stale, refresh, refreshing, projects, empty }: {
  title: string; controls: ReactNode; intro: ReactNode; footer?: ReactNode; items: T[];
  itemKey: (item: T) => string; renderItem: (item: T) => ReactNode; loading: boolean; error: string;
  stale: boolean; refresh: () => void; refreshing: boolean; projects?: boolean; empty: string;
}) {
  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      <MarketplaceBrowseHeader title="Ghar Safar" />
      <Text accessibilityRole="header" style={styles.screenTitle}>{title}</Text>
      {controls}
      <FlatList
        data={items}
        keyExtractor={itemKey}
        renderItem={({ item }) => renderItem(item)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.feed}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={<>{stale ? <RefreshWarning onRetry={refresh} /> : null}{intro}</>}
        ListFooterComponent={!loading && footer ? <View style={styles.footer}>{footer}</View> : undefined}
        ListEmptyComponent={loading ? <QueryLoading label={`Loading ${title.toLowerCase()}…`} /> : error ? <QueryError message={error} onRetry={refresh} /> : empty ? <QueryEmpty message={empty} /> : undefined}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[theme.emerald]} />}
      />
      <MarketplaceBrowseDock active={projects ? 'Projects' : undefined} onActivePress={projects ? refresh : undefined} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.canvas },
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 5, backgroundColor: theme.canvas },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  brand: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  logo: { width: 34, height: 34, borderRadius: 11, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' },
  logoImage: { width: 26, height: 26 },
  heading: { flex: 1, minWidth: 0, paddingLeft: 4 },
  title: { fontFamily: fonts.extrabold, fontSize: 16, color: theme.ink },
  screenTitle: { paddingHorizontal: theme.gutter, marginBottom: 8, fontFamily: fonts.extrabold, fontSize: 20, color: theme.ink },
  locality: { fontFamily: fonts.semibold, fontSize: 11, color: theme.primary },
  post: { minHeight: 44, borderRadius: 999, backgroundColor: theme.emerald, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 5 },
  postLabel: { fontFamily: fonts.bold, fontSize: 12, color: theme.white },
  dock: { zIndex: 1, flexDirection: 'row', alignItems: 'stretch', marginTop: -16, paddingHorizontal: 4, backgroundColor: 'transparent' },
  dockSurface: { position: 'absolute', top: 16, right: 0, bottom: 0, left: 0, borderTopWidth: 1, borderTopColor: theme.border, backgroundColor: theme.white },
  tab: { flex: 1, minWidth: 0, minHeight: 61, marginTop: 16, alignItems: 'center', justifyContent: 'flex-end', gap: 3, paddingBottom: 7 },
  raisedTab: { marginTop: 0, minHeight: 77, justifyContent: 'flex-start', zIndex: 1 },
  tabIcon: { minWidth: 44, height: 27, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  selectedIcon: { backgroundColor: '#ecfdf5' },
  raisedIcon: { width: 54, height: 54, borderRadius: 27, borderWidth: 4, borderColor: theme.white, backgroundColor: theme.emerald },
  tabLabel: { maxWidth: '100%', fontFamily: fonts.semibold, fontSize: 11, color: theme.muted },
  activeLabel: { fontFamily: fonts.bold, color: theme.primary },
  search: { minHeight: 49, marginHorizontal: theme.gutter, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 4, gap: 8, borderColor: theme.border, borderWidth: 1, borderRadius: 999, backgroundColor: theme.white },
  input: { flex: 1, minWidth: 0, minHeight: 46, paddingVertical: 6, fontFamily: fonts.regular, fontSize: 13, color: theme.ink },
  clear: { fontSize: 24, color: theme.muted },
  chipRail: { flexGrow: 0, flexShrink: 0 },
  chips: { gap: 8, paddingVertical: 7, paddingHorizontal: theme.gutter },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.white },
  chipActive: { backgroundColor: theme.primary, borderColor: theme.primary },
  chipLabel: { fontFamily: fonts.semibold, color: theme.ink, fontSize: 12 },
  chipLabelActive: { color: theme.white },
  feed: { paddingHorizontal: theme.gutter, paddingTop: 10, paddingBottom: 35 },
  separator: { height: 12 },
  footer: { marginTop: 14 },
});
