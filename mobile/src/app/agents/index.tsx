import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { AgentDirectoryCard, directoryStyles as styles } from '@/components/marketplace/DiscoveryCards';
import { BrowseChips, DirectoryFeed, DirectorySearch } from '@/components/marketplace/MarketplaceBrowse';
import { useSession } from '@/features/auth/session-store';
import { fetchFeaturedAgents, fetchPublicAgents } from '@/features/marketplace/api';
import { currentAccountHref } from '@/features/navigation/corrections';
import { getApiErrorMessage } from '@/lib/api-client';

const all = 'All locations';

export default function AgentsDirectoryScreen() {
  const router = useRouter();
  const user = useSession((state) => state.user);
  const [term, setTerm] = useState('');
  const [city, setCity] = useState(all);
  const query = useQuery({ queryKey: ['public-agents'], queryFn: fetchPublicAgents });
  const featured = useQuery({ queryKey: ['featured-agents'], queryFn: fetchFeaturedAgents });
  const agents = query.data ?? [];
  const locations = [...new Set(agents.map((agent) => agent.city?.trim()).filter((location): location is string => Boolean(location)))].sort();
  const selected = locations.includes(city) ? city : all;
  const needle = term.trim().toLowerCase();
  const matching = agents.filter((agent) => (selected === all || agent.city?.trim() === selected)
    && [agent.name, agent.agencyName, agent.city, agent.agencyAddress].some((value) => value?.toLowerCase().includes(needle)));
  const verified = matching.filter((agent) => agent.isVerified);
  const spotlight = featured.data?.map((item) => verified.find((agent) => agent.id === item.id)).find(Boolean);
  const items = [...verified, ...matching.filter((agent) => !agent.isVerified)].filter((agent) => agent.id !== spotlight?.id);
  const refresh = () => { void query.refetch(); void featured.refetch(); };
  return (
    <DirectoryFeed
      title="Verified Agents"
      controls={<><DirectorySearch label="Search agents or localities" value={term} onChange={setTerm} /><BrowseChips options={[all, ...locations]} value={selected} onChange={setCity} label="Agent locations" /></>}
      intro={matching.length ? <View style={styles.intro}>
        <View style={styles.summary}>
          <View style={styles.summaryIcon}><ShieldCheck size={21} color="#ffffff" /></View>
          <Text style={styles.summaryText}>{verified.length} verified {verified.length === 1 ? 'agent' : 'agents'}</Text>
        </View>
        {spotlight ? <><Text accessibilityRole="header" style={styles.heading}>Featured Agent Spotlight</Text><AgentDirectoryCard agent={spotlight} spotlight /></> : null}
        {items.length ? <Text accessibilityRole="header" style={styles.heading}>{verified.length === matching.length ? 'Top Verified Consultants' : 'Agent Directory'}</Text> : null}
      </View> : null}
      footer={<View style={styles.banner}>
        <Text accessibilityRole="header" style={styles.bannerTitle}>Are you a real estate consultant?</Text>
        <Pressable accessibilityRole="link" onPress={() => router.push(!user ? '/agent-register' : user.role === 'agent' ? currentAccountHref() : '/agent-required')} style={styles.bannerButton}>
          <Text style={styles.bannerLabel}>{user ? 'Agent Workspace' : 'Register as Agent'}</Text>
        </Pressable>
      </View>}
      items={items}
      itemKey={(agent) => agent.id}
      renderItem={(agent) => <AgentDirectoryCard agent={agent} />}
      loading={query.isPending}
      error={query.isError && !query.data ? getApiErrorMessage(query.error) : ''}
      stale={query.isRefetchError || featured.isRefetchError}
      refresh={refresh}
      refreshing={query.isRefetching || featured.isRefetching}
      empty={spotlight ? '' : 'No agents match your search.'}
    />
  );
}
