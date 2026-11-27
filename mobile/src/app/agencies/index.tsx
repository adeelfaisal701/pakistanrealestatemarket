import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2 } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { AgencyDirectoryCard, directoryStyles as styles } from '@/components/marketplace/DiscoveryCards';
import { BrowseChips, DirectoryFeed, DirectorySearch } from '@/components/marketplace/MarketplaceBrowse';
import { fetchFeaturedAgencies } from '@/features/marketplace/api';
import { getApiErrorMessage } from '@/lib/api-client';

const all = 'All locations';

export default function AgenciesDirectoryScreen() {
  const [term, setTerm] = useState('');
  const [location, setLocation] = useState(all);
  const query = useQuery({ queryKey: ['featured-agencies'], queryFn: fetchFeaturedAgencies });
  const agencies = query.data ?? [];
  const locations = [...new Set(agencies.flatMap((agency) => agency.locations.map((value) => value.trim()).filter(Boolean)))].sort();
  const selected = locations.includes(location) ? location : all;
  const needle = term.trim().toLowerCase();
  const matching = agencies.filter((agency) => (selected === all || agency.locations.some((value) => value.trim() === selected))
    && [agency.name, ...agency.locations, ...(agency.officeAddresses ?? [])].some((value) => value.toLowerCase().includes(needle)));
  const [spotlight, ...items] = matching;
  return (
    <DirectoryFeed
      title="Featured Agencies"
      controls={<><DirectorySearch label="Search agencies or offices" value={term} onChange={setTerm} /><BrowseChips options={[all, ...locations]} value={selected} onChange={setLocation} label="Agency locations" /></>}
      intro={spotlight ? <View style={styles.intro}>
        <View style={styles.summary}>
          <View style={styles.summaryIcon}><Building2 size={21} color="#ffffff" /></View>
          <Text style={styles.summaryText}>{matching.length} featured {matching.length === 1 ? 'agency' : 'agencies'}</Text>
        </View>
        <Text accessibilityRole="header" style={styles.heading}>Agency Spotlight</Text>
        <AgencyDirectoryCard agency={spotlight} spotlight />
        {items.length ? <Text accessibilityRole="header" style={styles.heading}>Estate Agencies</Text> : null}
      </View> : null}
      items={items}
      itemKey={(agency) => agency.name}
      renderItem={(agency) => <AgencyDirectoryCard agency={agency} />}
      loading={query.isPending}
      error={query.isError && !query.data ? getApiErrorMessage(query.error) : ''}
      stale={query.isRefetchError}
      refresh={() => void query.refetch()}
      refreshing={query.isRefetching}
      empty={spotlight ? '' : 'No featured agencies match your search.'}
    />
  );
}
