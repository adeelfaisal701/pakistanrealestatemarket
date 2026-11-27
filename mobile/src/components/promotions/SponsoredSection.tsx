import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import * as Linking from 'expo-linking';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, AppState, Image, Pressable, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { ArrowLeft, ArrowRight, Building2, Play } from 'lucide-react-native';
import { fetchPromotions, trackPromotionEvent } from '@/features/promotions/api';
import {
  ImpressionDeduplicator,
  ImpressionDwellTracker,
  isSufficientlyVisible,
  isWithinViewportDistance,
  recordVisibleImpression,
} from '@/features/promotions/impression-policy';
import type { PromoMedia, PromoPlacement, PromotionContext, ServedCampaign } from '@/features/promotions/types';
import { usePromotionVisibilityListener } from '@/features/promotions/visibility-context';
import { RefreshWarning } from '@/components/marketplace/QueryStates';
import { mediaUrl } from '@/lib/api-client';
import { queryPresentation } from '@/lib/query-presentation';
import { safeExternalHttpUrl } from '@/lib/safe-url';
import { colors, fonts, tw } from '@/theme/tokens';

const impressionDeduplicator = new ImpressionDeduplicator();
export type SponsoredLayout = 'inline' | 'feature';

function SponsoredMedia({ media, title, layout }: { media: PromoMedia; title: string; layout?: SponsoredLayout }) {
  const source = media.kind === 'video' ? media.posterUrl : media.url;
  const resolved = mediaUrl(source);
  return <SponsoredMediaContent key={resolved ?? 'missing'} media={media} title={title} layout={layout} resolved={resolved} />;
}

function SponsoredMediaContent({ media, title, layout, resolved }: { media: PromoMedia; title: string; layout?: SponsoredLayout; resolved?: string }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>(resolved ? 'loading' : 'failed');

  if (!resolved || state === 'failed') {
    return (
      <View style={[styles.mediaFallback, layout === 'inline' ? styles.mediaInline : layout === 'feature' ? styles.mediaFeature : null]} accessibilityLabel={`${title} media unavailable`}>
        {media.kind === 'video' ? <Play size={28} color={tw.slate500} /> : <Building2 size={30} color={tw.slate500} />}
        <Text style={styles.fallbackText}>{media.kind === 'video' ? 'Video preview unavailable' : 'Sponsored image unavailable'}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.mediaFrame, layout === 'inline' ? styles.mediaInline : layout === 'feature' ? styles.mediaFeature : null]}>
      {state === 'loading' ? <ActivityIndicator accessibilityLabel="Loading sponsored media" color={colors.brand600} style={StyleSheet.absoluteFill} /> : null}
      <Image
        source={{ uri: resolved }}
        style={styles.mediaImage}
        resizeMode={layout ? 'contain' : 'cover'}
        accessibilityLabel={media.alt?.trim() || title}
        onLoad={() => setState('loaded')}
        onError={() => setState('failed')}
      />
      {media.kind === 'video' ? (
        <View style={styles.videoBadge}>
          <Play size={12} color="#ffffff" fill="#ffffff" />
          <Text style={styles.videoBadgeText}>VIDEO</Text>
        </View>
      ) : null}
    </View>
  );
}

function CampaignIdentity({ campaign }: { campaign: ServedCampaign }) {
  const logo = mediaUrl(campaign.logoUrl);
  return <CampaignIdentityContent key={logo ?? 'missing'} campaign={campaign} logo={logo} />;
}

function CampaignIdentityContent({ campaign, logo }: { campaign: ServedCampaign; logo?: string }) {
  const [logoFailed, setLogoFailed] = useState(false);
  const initials = campaign.companyName.trim().slice(0, 2).toUpperCase() || 'GS';
  return (
    <View style={styles.identity}>
      {logo && !logoFailed ? (
        <Image
          accessibilityLabel={`${campaign.companyName} logo`}
          source={{ uri: logo }}
          resizeMode="contain"
          onError={() => setLogoFailed(true)}
          style={styles.logo}
        />
      ) : (
        <View accessibilityLabel={`${campaign.companyName} logo unavailable`} style={styles.logoFallback}>
          <Text style={styles.logoFallbackText}>{initials}</Text>
        </View>
      )}
      <Text numberOfLines={1} style={[styles.company, styles.identityCompany]}>{campaign.companyName}</Text>
    </View>
  );
}

function CampaignCard({
  campaign,
  placement,
  layout,
  linkMedia,
  impressionDwellMs,
  pauseImpressionsWhenBackgrounded,
}: {
  campaign: ServedCampaign;
  placement: PromoPlacement;
  layout?: SponsoredLayout;
  linkMedia: boolean;
  impressionDwellMs: number;
  pauseImpressionsWhenBackgrounded: boolean;
}) {
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const { height: viewportHeight } = useWindowDimensions();
  const [mediaIndex, setMediaIndex] = useState(0);
  const media = campaign.media[mediaIndex] ?? campaign.media[0];
  const destination = useMemo(() => safeExternalHttpUrl(campaign.destinationUrl), [campaign.destinationUrl]);
  const impressionKey = `${placement}:${campaign.id}`;
  const appActiveRef = useRef(AppState.currentState === 'active');
  const impressionSettledRef = useRef(false);
  const dwellRef = useRef<ImpressionDwellTracker | null>(null);

  const postImpression = useCallback(
    () => trackPromotionEvent(campaign.id, 'impression', placement),
    [campaign.id, placement],
  );
  const sendImpression = useCallback(() => impressionDeduplicator.record(
    impressionKey,
    postImpression,
  ), [impressionKey, postImpression]);

  useEffect(() => {
    impressionSettledRef.current = false;
    if (impressionDwellMs <= 0) return undefined;
    const tracker = new ImpressionDwellTracker(impressionDwellMs, () => {
      void sendImpression().then((result) => {
        if (result === 'failed') tracker.allowRetry();
        else impressionSettledRef.current = true;
      });
    });
    dwellRef.current = tracker;
    return () => {
      tracker.dispose();
      dwellRef.current = null;
    };
  }, [impressionDwellMs, sendImpression]);

  const checkVisibility = useCallback(() => {
    cardRef.current?.measureInWindow((_x: number, top: number, _width: number, height: number) => {
      if (impressionDwellMs > 0) {
        dwellRef.current?.update(
          !impressionSettledRef.current && isSufficientlyVisible(top, height, viewportHeight),
          !pauseImpressionsWhenBackgrounded || appActiveRef.current,
        );
        return;
      }
      void recordVisibleImpression({ top, height, viewportHeight, key: impressionKey, deduplicator: impressionDeduplicator, send: postImpression });
    });
  }, [impressionDwellMs, impressionKey, pauseImpressionsWhenBackgrounded, postImpression, viewportHeight]);

  usePromotionVisibilityListener(checkVisibility);
  useEffect(() => {
    const frame = requestAnimationFrame(checkVisibility);
    return () => cancelAnimationFrame(frame);
  }, [checkVisibility]);

  useEffect(() => {
    if (!pauseImpressionsWhenBackgrounded) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      appActiveRef.current = state === 'active';
      if (!appActiveRef.current) dwellRef.current?.update(false, false);
      else checkVisibility();
    });
    return () => subscription.remove();
  }, [checkVisibility, pauseImpressionsWhenBackgrounded]);

  const open = () => {
    if (!destination) return;
    void trackPromotionEvent(campaign.id, 'click', placement);
    void Linking.openURL(destination).catch(() => undefined);
  };

  const sponsoredMedia = <SponsoredMedia media={media} title={campaign.title} layout={layout} />;

  return (
    <View ref={cardRef} onLayout={checkVisibility} style={styles.card}>
      <View style={styles.sponsoredLabel}>
        <Text style={styles.sponsoredText}>SPONSORED</Text>
      </View>
      {linkMedia && destination ? (
        <Pressable accessibilityRole="link" accessibilityLabel={`${campaign.title} from ${campaign.companyName}`} onPress={open}>
          {sponsoredMedia}
        </Pressable>
      ) : sponsoredMedia}
      {campaign.media.length > 1 ? (
        <View style={styles.mediaControls}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous sponsored media" hitSlop={8} onPress={() => setMediaIndex((index) => (index - 1 + campaign.media.length) % campaign.media.length)} style={styles.smallControl}>
            <ArrowLeft size={16} color={colors.ink700} />
          </Pressable>
          <Text style={styles.mediaCount}>{mediaIndex + 1} / {campaign.media.length}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Next sponsored media" hitSlop={8} onPress={() => setMediaIndex((index) => (index + 1) % campaign.media.length)} style={styles.smallControl}>
            <ArrowRight size={16} color={colors.ink700} />
          </Pressable>
        </View>
      ) : null}
      <View style={[styles.body, layout === 'inline' ? styles.bodyInline : layout === 'feature' ? styles.bodyFeature : null]}>
        {layout ? <CampaignIdentity campaign={campaign} /> : <Text numberOfLines={1} style={styles.company}>{campaign.companyName}</Text>}
        <Text accessibilityRole="header" style={styles.title}>{campaign.title}</Text>
        {campaign.description ? <Text numberOfLines={layout === 'feature' ? 3 : 2} style={styles.description}>{campaign.description}</Text> : null}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${campaign.ctaText} from ${campaign.companyName}`}
          accessibilityState={{ disabled: !destination }}
          disabled={!destination}
          onPress={open}
          style={[styles.cta, !destination ? styles.disabled : null]}
        >
          <Text style={styles.ctaText}>{destination ? campaign.ctaText : 'Link unavailable'}</Text>
          {destination ? <ArrowRight size={16} color="#ffffff" /> : null}
        </Pressable>
      </View>
    </View>
  );
}

export function SponsoredSection({
  placement,
  context,
  layout,
  linkMedia = false,
  lazyFetchDistance,
  impressionDwellMs = 0,
  pauseImpressionsWhenBackgrounded = false,
  style,
}: {
  placement: PromoPlacement;
  context?: PromotionContext;
  layout?: SponsoredLayout;
  linkMedia?: boolean;
  lazyFetchDistance?: number;
  impressionDwellMs?: number;
  pauseImpressionsWhenBackgrounded?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const sentinelRef = useRef<ComponentRef<typeof View>>(null);
  const { height: viewportHeight } = useWindowDimensions();
  const [nearViewport, setNearViewport] = useState(lazyFetchDistance === undefined);
  const city = context?.city ?? '';
  const propertyType = context?.propertyType ?? '';
  const purpose = context?.purpose ?? '';

  const checkFetchDistance = useCallback(() => {
    if (nearViewport || lazyFetchDistance === undefined) return;
    sentinelRef.current?.measureInWindow((_x: number, top: number, _width: number, height: number) => {
      if (isWithinViewportDistance(top, height, viewportHeight, lazyFetchDistance)) setNearViewport(true);
    });
  }, [lazyFetchDistance, nearViewport, viewportHeight]);

  usePromotionVisibilityListener(checkFetchDistance);
  useEffect(() => {
    const frame = requestAnimationFrame(checkFetchDistance);
    return () => cancelAnimationFrame(frame);
  }, [checkFetchDistance]);

  const query = useQuery({
    queryKey: ['promotions', placement, city, propertyType, purpose],
    queryFn: () => fetchPromotions(placement, { city, propertyType, purpose }),
    enabled: nearViewport,
    staleTime: 5 * 60_000,
  });
  const [campaignIndex, setCampaignIndex] = useState(0);
  const campaigns = query.data?.enabled ? query.data.campaigns : [];
  const presentation = queryPresentation({
    isPending: query.isPending,
    isError: query.isError,
    isRefetchError: query.isRefetchError,
    hasData: query.data !== undefined,
  });

  if (!nearViewport) {
    return <View ref={sentinelRef} collapsable={false} onLayout={checkFetchDistance} style={styles.lazySentinel} />;
  }
  if (presentation.showLoading || presentation.showBlockingError || !campaigns.length) return null;

  const boundedCampaignIndex = Math.min(campaignIndex, campaigns.length - 1);
  const campaign = campaigns[boundedCampaignIndex];
  return (
    <View style={[styles.section, style]}>
      {presentation.showRefreshWarning ? <RefreshWarning message="Sponsored content could not be refreshed." onRetry={() => void query.refetch()} /> : null}
      <CampaignCard
        key={campaign.id}
        campaign={campaign}
        placement={placement}
        layout={layout}
        linkMedia={linkMedia}
        impressionDwellMs={impressionDwellMs}
        pauseImpressionsWhenBackgrounded={pauseImpressionsWhenBackgrounded}
      />
      {campaigns.length > 1 ? (
        <View style={styles.campaignControls}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous sponsored campaign" onPress={() => setCampaignIndex((index) => (index - 1 + campaigns.length) % campaigns.length)} style={styles.control}>
            <ArrowLeft size={17} color={colors.ink700} />
          </Pressable>
          <Text style={styles.campaignCount}>{boundedCampaignIndex + 1} of {campaigns.length}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Next sponsored campaign" onPress={() => setCampaignIndex((index) => (index + 1) % campaigns.length)} style={styles.control}>
            <ArrowRight size={17} color={colors.ink700} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#ffffff' },
  lazySentinel: { height: 0, width: '100%' },
  card: { overflow: 'hidden', borderRadius: 16, borderWidth: 1, borderColor: tw.slate200, backgroundColor: '#ffffff', elevation: 1 },
  sponsoredLabel: { position: 'absolute', zIndex: 2, left: 10, top: 10, borderRadius: 999, backgroundColor: 'rgba(7,27,43,0.88)', paddingHorizontal: 9, paddingVertical: 4 },
  sponsoredText: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 0.8, color: '#ffffff' },
  mediaFrame: { height: 168, backgroundColor: tw.slate100, overflow: 'hidden' },
  mediaInline: { height: 154 },
  mediaFeature: { height: 190 },
  mediaImage: { width: '100%', height: '100%' },
  mediaFallback: { height: 168, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: tw.slate100, paddingHorizontal: 20 },
  fallbackText: { fontFamily: fonts.regular, fontSize: 12, color: tw.slate500, textAlign: 'center' },
  videoBadge: { position: 'absolute', right: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, backgroundColor: 'rgba(7,27,43,0.84)', paddingHorizontal: 8, paddingVertical: 4 },
  videoBadgeText: { fontFamily: fonts.bold, fontSize: 9, color: '#ffffff', letterSpacing: 0.5 },
  mediaControls: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: tw.slate100 },
  smallControl: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  mediaCount: { fontFamily: fonts.semibold, fontSize: 11, color: tw.slate500 },
  body: { padding: 14 },
  bodyInline: { padding: 13 },
  bodyFeature: { padding: 16 },
  identity: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 42, height: 42, borderRadius: 10, borderWidth: 1, borderColor: tw.slate200, backgroundColor: '#ffffff' },
  logoFallback: { width: 42, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink700 },
  logoFallbackText: { fontFamily: fonts.extrabold, fontSize: 13, color: '#ffffff' },
  identityCompany: { flex: 1 },
  company: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.7, color: colors.brand600, textTransform: 'uppercase' },
  title: { marginTop: 3, fontFamily: fonts.extrabold, fontSize: 17, lineHeight: 22, color: colors.ink700 },
  description: { marginTop: 4, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: tw.slate600 },
  cta: { minHeight: 44, marginTop: 12, borderRadius: 12, backgroundColor: colors.brand600, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14 },
  disabled: { backgroundColor: tw.slate400 },
  ctaText: { fontFamily: fonts.bold, fontSize: 13, color: '#ffffff' },
  campaignControls: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  control: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: tw.slate200, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' },
  campaignCount: { minWidth: 52, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 12, color: tw.slate600 },
});
