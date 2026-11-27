import { useMemo, useState } from 'react';
import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Building2, Check, FileText, MapPin } from 'lucide-react-native';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DiscoveryScreen } from '@/components/marketplace/DiscoveryScreen';
import { QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { RemoteImage } from '@/components/marketplace/RemoteImage';
import { fetchPublishedProject } from '@/features/marketplace/api';
import { getApiErrorMessage, mediaUrl } from '@/lib/api-client';
import { queryPresentation } from '@/lib/query-presentation';
import { safeExternalHttpUrl } from '@/lib/safe-url';
import { colors, fonts, tw } from '@/theme/tokens';

function DetailRow({ label, value }: { label: string; value: string | number | undefined }) {
  if (value === undefined || value === '') return null;
  return <View style={styles.detailRow}><Text style={styles.detailLabel}>{label}</Text><Text style={styles.detailValue}>{String(value)}</Text></View>;
}

export default function ProjectDetailScreen() {
  const params = useLocalSearchParams<{ slug?: string | string[] }>();
  const router = useRouter();
  const [documentError, setDocumentError] = useState('');
  const slug = typeof params.slug === 'string' ? params.slug : '';
  const query = useQuery({ queryKey: ['published-project', slug], queryFn: () => fetchPublishedProject(slug), enabled: Boolean(slug) });
  const presentation = queryPresentation({ isPending: query.isPending, isError: query.isError, isRefetchError: query.isRefetchError, hasData: query.data !== undefined });
  const rawDocumentUrl = query.data?.paymentPlan?.documentUrl;
  const paymentDocumentUrl = useMemo(() => safeExternalHttpUrl(mediaUrl(rawDocumentUrl)), [rawDocumentUrl]);

  const openPaymentDocument = async () => {
    if (!paymentDocumentUrl) {
      setDocumentError('The payment plan document is unavailable.');
      return;
    }
    setDocumentError('');
    try {
      await Linking.openURL(paymentDocumentUrl);
    } catch {
      setDocumentError('Could not open the payment plan document. Please try again.');
    }
  };
  return (
    <DiscoveryScreen title="Project Details" subtitle={query.data?.name}>
      {!slug ? <QueryError message="This project link is invalid." onRetry={() => (router.canGoBack() ? router.back() : router.replace('/home'))} /> : presentation.showLoading ? (
        <QueryLoading label="Loading project…" />
      ) : presentation.showBlockingError ? <QueryError message={getApiErrorMessage(query.error)} onRetry={() => void query.refetch()} /> : query.data ? (
        <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={[colors.brand600]} />}>
          {presentation.showRefreshWarning ? <RefreshWarning onRetry={() => void query.refetch()} /> : null}
          <RemoteImage uri={query.data.coverImage} style={styles.cover} containerStyle={styles.cover} accessibilityLabel={query.data.name} fallback={<Building2 size={48} color={colors.brand600} />} failedText="Project image unavailable" />
          <View style={styles.heroBody}>
            <View style={styles.badges}><Text style={styles.status}>{query.data.status}</Text>{query.data.isFeatured ? <Text style={styles.featured}>FEATURED</Text> : null}</View>
            <Text accessibilityRole="header" style={styles.name}>{query.data.name}</Text>
            <View style={styles.location}><MapPin size={16} color={colors.brand600} /><Text style={styles.locationText}>{query.data.location}</Text></View>
            {query.data.priceRange ? <Text style={styles.price}>{query.data.priceRange}</Text> : null}
            <Text style={styles.short}>{query.data.shortDescription}</Text>
          </View>
          <View style={styles.panel}><Text style={styles.sectionTitle}>About this project</Text><Text style={styles.description}>{query.data.description}</Text></View>
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>Project information</Text>
            <DetailRow label="Developer" value={query.data.developer} />
            <DetailRow label="Project type" value={query.data.projectType} />
            <DetailRow label="Categories" value={query.data.categories.join(', ')} />
            {Object.entries(query.data.additionalInformation).map(([label, value]) => <DetailRow key={label} label={label} value={value} />)}
          </View>
          {query.data.amenities.length ? <View style={styles.panel}><Text style={styles.sectionTitle}>Amenities</Text>{query.data.amenities.map((amenity) => <View key={amenity} style={styles.amenity}><Check size={15} color={colors.brand600} /><Text style={styles.amenityText}>{amenity}</Text></View>)}</View> : null}
          {query.data.gallery.length ? <View style={styles.panel}><Text style={styles.sectionTitle}>Gallery</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>{query.data.gallery.map((url, index) => <RemoteImage key={`${url}:${index}`} uri={url} style={styles.gallery} containerStyle={styles.gallery} accessibilityLabel={`${query.data.name} gallery image ${index + 1}`} failedText="Image unavailable" />)}</ScrollView></View> : null}
          {query.data.paymentPlan?.enabled ? (
            <View style={styles.panel}>
              <Text style={styles.sectionTitle}>{query.data.paymentPlan.title || 'Payment plan'}</Text>
              <DetailRow label="Total price" value={query.data.paymentPlan.totalPrice} />
              <DetailRow label="Booking amount" value={query.data.paymentPlan.bookingAmount} />
              <DetailRow label="Confirmation amount" value={query.data.paymentPlan.confirmationAmount} />
              <DetailRow label="Down payment" value={query.data.paymentPlan.downPaymentAmount} />
              <DetailRow label="Installment duration" value={query.data.paymentPlan.installmentDuration} />
              <DetailRow label="Installment frequency" value={query.data.paymentPlan.installmentFrequency} />
              <DetailRow label="Possession amount" value={query.data.paymentPlan.possessionAmount} />
              {query.data.paymentPlan.milestones.map((milestone, index) => <DetailRow key={`${milestone.title}:${index}`} label={milestone.title} value={`${milestone.amount}${milestone.dueAfter ? ` · ${milestone.dueAfter}` : ''}`} />)}
              {query.data.paymentPlan.notes ? <Text style={styles.notes}>{query.data.paymentPlan.notes}</Text> : null}
              {rawDocumentUrl ? paymentDocumentUrl ? (
                <Pressable accessibilityRole="link" accessibilityLabel="View Payment Plan document" onPress={() => void openPaymentDocument()} style={styles.documentButton}>
                  <FileText size={18} color="#ffffff" />
                  <Text style={styles.documentButtonText}>View Payment Plan</Text>
                </Pressable>
              ) : <Text accessibilityRole="alert" style={styles.documentError}>The payment plan document link is invalid.</Text> : null}
              {documentError ? <Text accessibilityRole="alert" style={styles.documentError}>{documentError}</Text> : null}
            </View>
          ) : null}
        </ScrollView>
      ) : null}
    </DiscoveryScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 32 },
  cover: { width: '100%', height: 240, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand100 },
  heroBody: { padding: 18, backgroundColor: '#ffffff' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  status: { borderRadius: 999, backgroundColor: colors.brand100, paddingHorizontal: 9, paddingVertical: 4, fontFamily: fonts.bold, fontSize: 10, color: colors.brand600 },
  featured: { borderRadius: 999, backgroundColor: colors.gold100, paddingHorizontal: 9, paddingVertical: 4, fontFamily: fonts.bold, fontSize: 10, color: colors.ink700 },
  name: { marginTop: 10, fontFamily: fonts.extrabold, fontSize: 24, lineHeight: 30, color: colors.ink700 },
  location: { marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
  locationText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: tw.slate600 },
  price: { marginTop: 10, fontFamily: fonts.extrabold, fontSize: 18, color: colors.brand600 },
  short: { marginTop: 10, fontFamily: fonts.regular, fontSize: 13, lineHeight: 20, color: tw.slate600 },
  panel: { marginHorizontal: 16, marginTop: 14, borderRadius: 16, borderWidth: 1, borderColor: tw.slate200, backgroundColor: '#ffffff', padding: 16 },
  sectionTitle: { marginBottom: 8, fontFamily: fonts.bold, fontSize: 17, color: colors.ink700 },
  description: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 21, color: tw.slate600 },
  detailRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: 1, borderBottomColor: tw.slate100 },
  detailLabel: { flex: 1, fontFamily: fonts.semibold, fontSize: 12, color: tw.slate500 },
  detailValue: { flex: 1, fontFamily: fonts.medium, fontSize: 12, color: colors.ink700, textAlign: 'right' },
  amenity: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 8 },
  amenityText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: tw.slate600 },
  gallery: { width: 230, height: 150, borderRadius: 12, overflow: 'hidden', backgroundColor: tw.slate100 },
  notes: { marginTop: 12, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: tw.slate600 },
  documentButton: { minHeight: 44, marginTop: 14, borderRadius: 12, backgroundColor: colors.brand600, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  documentButtonText: { fontFamily: fonts.bold, fontSize: 13, color: '#ffffff' },
  documentError: { marginTop: 10, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: tw.red700 },
});
