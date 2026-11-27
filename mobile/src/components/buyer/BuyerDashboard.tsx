import { ScrollView, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { Bell, ClipboardList, Heart, Mail, MessageCircle, Search } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { BuyerNotificationEntry } from '@/components/buyer/BuyerNotificationEntry';
import { QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { getApiErrorMessage } from '@/lib/api-client';
import { buyerQueries } from '@/features/buyer/queries';
import type { BuyerSession } from '@/features/buyer/session';
import type { BuyerOverview } from '@/features/buyer/api';
import type { BuyerView } from '@/features/buyer/routes';
import { colors, fonts, tw } from '@/theme/tokens';

const stats = [
  { key: 'savedProperties', label: 'Saved properties', icon: Heart },
  { key: 'activeSavedSearches', label: 'Active saved searches', icon: Search },
  { key: 'totalInquiries', label: 'Total inquiries', icon: MessageCircle },
  { key: 'unreadMessages', label: 'Unread messages', icon: Mail },
  { key: 'receivedOffers', label: 'Received offers', icon: ClipboardList },
  { key: 'newMatches', label: 'New matches', icon: Bell },
] as const satisfies readonly { key: keyof BuyerOverview; label: string; icon: typeof Heart }[];

const futureAreas = ['Property Care'];

export function BuyerDashboard({ session, name, onProfile, onOpen, onSignOut }: {
  session: BuyerSession;
  name: string;
  onProfile: () => void;
  onOpen: (view: BuyerView) => void;
  onSignOut: () => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const queries = buyerQueries(session);
  const overview = useQuery(queries.overview);
  const profile = useQuery(queries.profile);
  const counts = overview.data;
  const refreshOverview = () => void overview.refetch();
  const refreshProfile = () => void profile.refetch();
  const refreshing = overview.isRefetching || profile.isRefetching;
  const singleColumn = width / fontScale < 350;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} refreshControl={
        <RefreshControl refreshing={refreshing} colors={[colors.brand600]} onRefresh={() => { refreshOverview(); refreshProfile(); }} />
      }>
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>Buyer dashboard</Text>
          <Text accessibilityRole="header" style={styles.heroTitle}>{name.trim() ? `Welcome, ${name}` : 'Welcome to Ghar Safar'}</Text>
        </View>

        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.heading}>Overview</Text>
          {overview.isError && counts ? <RefreshWarning onRetry={refreshOverview} /> : null}
          {counts ? (
            <View style={styles.grid}>
              {stats.map(({ key, label, icon: Icon }) => (
                <View key={key} accessible accessibilityLabel={`${label}, ${counts[key]}`} style={[styles.stat, singleColumn && styles.fullWidth]}>
                  <View style={styles.statIcon}><Icon size={18} color={colors.brand700} /></View>
                  <Text style={styles.count}>{counts[key].toLocaleString('en-PK')}</Text>
                  <Text style={styles.statLabel}>{label}</Text>
                </View>
              ))}
            </View>
          ) : overview.isError ? <QueryError message={getApiErrorMessage(overview.error)} onRetry={refreshOverview} /> : <QueryLoading label="Loading your overview…" />}
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Your listings and searches</Text>
          <Button variant="outline" label="Saved properties" onPress={() => onOpen('saved-properties')} />
          <Button variant="outline" label="Saved searches" onPress={() => onOpen('saved-searches')} />
          <Button variant="outline" label="Recommendations" onPress={() => onOpen('recommendations')} />
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Your conversations</Text>
          <Button variant="outline" label="Inquiries" onPress={() => onOpen('inquiries')} />
          <Button variant="outline" label="Inbox" onPress={() => onOpen('inbox')} />
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Your requirements</Text>
          <Button variant="outline" label="Requirements" onPress={() => onOpen('requirements')} />
          <Button variant="outline" label="Received offers" onPress={() => onOpen('received-offers')} />
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Your notifications</Text>
          <BuyerNotificationEntry session={session} onOpen={() => onOpen('notifications')} />
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Your profile</Text>
          {profile.isError && profile.data ? <RefreshWarning onRetry={refreshProfile} /> : null}
          {profile.data ? (
            <View style={styles.summary}>
              {profile.data.name ? <Text style={styles.profileName}>{profile.data.name}</Text> : null}
              {profile.data.email ? <Text style={styles.body}>{profile.data.email}</Text> : null}
              {profile.data.phone ? <Text style={styles.body}>{profile.data.phone}</Text> : null}
              <Text style={styles.body}>{profile.data.preferences?.preferredCity?.trim() || profile.data.preferences?.preferredLocations?.[0] || 'Preferred location not set'}</Text>
            </View>
          ) : profile.isError ? <QueryError message={getApiErrorMessage(profile.error)} onRetry={refreshProfile} /> : <QueryLoading label="Loading your profile…" />}
          <Button label="Edit profile" onPress={onProfile} />
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Coming soon</Text>
          {futureAreas.map((label) => <Text key={label} style={styles.future}>{label}</Text>)}
        </View>
        <Button label="Sign out" variant="outline" onPress={onSignOut} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 16, paddingBottom: 28, gap: 20 },
  hero: { backgroundColor: colors.ink950, borderRadius: 22, padding: 24, gap: 8 },
  heroLabel: { color: colors.brand200, fontSize: 14, fontFamily: fonts.semibold },
  heroTitle: { color: colors.primaryForeground, fontSize: 26, fontFamily: fonts.extrabold },
  section: { gap: 12 },
  heading: { color: colors.ink950, fontSize: 19, fontFamily: fonts.bold },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  stat: { width: '48%', minHeight: 112, gap: 5, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 12 },
  fullWidth: { width: '100%' },
  statIcon: { alignSelf: 'flex-start', backgroundColor: colors.brand100, borderRadius: 10, padding: 7 },
  count: { color: colors.ink950, fontSize: 22, fontFamily: fonts.extrabold },
  statLabel: { color: tw.slate700, fontSize: 13, fontFamily: fonts.semibold },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 16, gap: 14 },
  summary: { gap: 4 },
  profileName: { color: colors.ink950, fontSize: 16, fontFamily: fonts.bold },
  body: { color: tw.slate600, fontSize: 14, fontFamily: fonts.regular },
  future: { color: tw.slate600, fontSize: 14, fontFamily: fonts.semibold },
});
