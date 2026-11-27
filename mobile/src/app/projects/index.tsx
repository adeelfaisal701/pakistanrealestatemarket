import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2 } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { directoryStyles as styles, ProjectDirectoryCard } from '@/components/marketplace/DiscoveryCards';
import { BrowseChips, DirectoryFeed } from '@/components/marketplace/MarketplaceBrowse';
import { fetchLandingProjects } from '@/features/marketplace/api';
import { getApiErrorMessage } from '@/lib/api-client';

const all = 'All Projects';

export default function ProjectsDirectoryScreen() {
  const [type, setType] = useState(all);
  const query = useQuery({ queryKey: ['landing-projects'], queryFn: fetchLandingProjects });
  const projects = query.data ?? [];
  const types = [...new Set(projects.flatMap((project) => [project.projectType, ...project.categories].map((value) => value?.trim()).filter(Boolean)))].sort();
  const selected = types.includes(type) ? type : all;
  const matching = selected === all ? projects : projects.filter((project) => [project.projectType, ...project.categories].some((value) => value?.trim() === selected));
  const spotlight = matching.find((project) => project.isFeatured);
  const items = spotlight ? matching.filter((project) => project.id !== spotlight.id) : matching;
  return (
    <DirectoryFeed
      title="Our Projects"
      projects
      controls={<BrowseChips options={[all, ...types]} value={selected} onChange={setType} label="Project categories" />}
      intro={matching.length ? <View style={styles.intro}>
        <View style={styles.summary}>
          <View style={styles.summaryIcon}><Building2 size={21} color="#ffffff" /></View>
          <Text style={styles.summaryText}>{matching.length} published {matching.length === 1 ? 'development' : 'developments'}</Text>
        </View>
        {spotlight ? <ProjectDirectoryCard project={spotlight} spotlight /> : null}
        {items.length ? <Text accessibilityRole="header" style={styles.heading}>Prime Opportunities</Text> : null}
      </View> : null}
      items={items}
      itemKey={(project) => project.id}
      renderItem={(project) => <ProjectDirectoryCard project={project} />}
      loading={query.isPending}
      error={query.isError && !query.data ? getApiErrorMessage(query.error) : ''}
      stale={query.isRefetchError}
      refresh={() => void query.refetch()}
      refreshing={query.isRefetching}
      empty={spotlight ? '' : 'No published projects match this category.'}
    />
  );
}
