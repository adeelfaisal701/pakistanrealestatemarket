import { marketplaceLabel } from '@/lib/marketplace-label';
import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DiscoveryScreen } from '@/components/marketplace/DiscoveryScreen';
import { QueryEmpty, QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { RemoteImage } from '@/components/marketplace/RemoteImage';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { BuyerRequirementEditor } from './BuyerRequirementEditor';
import { canRespondToOffer, receivedOffers, requirementActions, requirementError, type BuyerRequirement, type ReceivedOffer, type RequirementAction } from '@/features/buyer/requirements';
import { changeRequirement, requirementQuery, requirementsQuery, type RequirementChange } from '@/features/buyer/requirements-queries';
import { useRequirementsActive } from '@/features/buyer/use-requirements-active';
import { isCurrentBuyerSession, type BuyerSession } from '@/features/buyer/session';
import { buyerConversationHref, buyerHref, buyerRequirementHref } from '@/features/buyer/routes';
import { isMessagingId, messagingAccessLost, messagingTime } from '@/features/buyer/messaging';
import { formatLandArea, formatPKR } from '@/features/marketplace/format';
import { propertyHref } from '@/features/marketplace/routes';
import { colors, fonts, tw } from '@/theme/tokens';

function useRequirementActions(session: BuyerSession) {
  const client = useQueryClient();
  const router = useRouter();
  const submitting = useRef(false);
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function run(change: RequirementChange, onDone?: () => void) {
    if (submitting.current || !isCurrentBuyerSession(session)) return;
    submitting.current = true; setBusy(true); setError(''); setSuccess('');
    try {
      const saved = await changeRequirement(client, session, change);
      if (!saved || !mounted.current || !isCurrentBuyerSession(session)) return;
      if (change.action === 'conversation' && typeof saved.result === 'string') router.push(buyerConversationHref(saved.result, session.version));
      else { setSuccess('Your change was saved.'); onDone?.(); }
    } catch (error) {
      if (mounted.current && isCurrentBuyerSession(session)) setError(requirementError(error));
    } finally {
      submitting.current = false;
      if (mounted.current && isCurrentBuyerSession(session)) setBusy(false);
    }
  }
  function confirm(change: RequirementChange, onDone?: () => void) {
    if (submitting.current || !isCurrentBuyerSession(session)) return;
    if (change.action === 'accept' || change.action === 'close' || change.action === 'delete') {
      const title = change.action === 'accept' ? 'Accept this offer?' : change.action === 'close' ? 'Close this requirement?' : 'Delete this draft?';
      const message = change.action === 'accept' ? 'You can continue with the agent in your inbox. Other offers will remain pending.'
        : change.action === 'close' ? 'Agents can no longer submit offers. Pending offers will be rejected.' : 'This draft will be permanently deleted.';
      Alert.alert(title, message, [
        { text: 'Cancel', style: 'cancel' },
        { text: change.action === 'accept' ? 'Accept offer' : change.action === 'close' ? 'Close requirement' : 'Delete draft', style: change.action === 'accept' ? 'default' : 'destructive', onPress: () => void run(change, onDone) },
      ]);
    } else void run(change, onDone);
  }
  return { busy, error, success, confirm };
}

export function BuyerRequirements({ session, offersOnly = false }: { session: BuyerSession; offersOnly?: boolean }) {
  const router = useRouter();
  const active = useRequirementsActive(session);
  const query = useQuery({ ...requirementsQuery(session), enabled: active, refetchInterval: active ? 10000 : false, refetchIntervalInBackground: false });
  const actions = useRequirementActions(session);
  const refresh = () => { if (active && !query.isFetching && !actions.busy) void query.refetch({ cancelRefetch: false }); };
  const items = query.data;
  const empty = query.isPending ? <QueryLoading label={offersOnly ? 'Loading received offers…' : 'Loading requirements…'} />
    : query.isError && !items ? <QueryError message={requirementError(query.error)} onRetry={refresh} />
      : <QueryEmpty message={offersOnly ? 'No property offers received yet.' : 'No requirements yet. Create a draft to get started.'} />;
  const header = <View style={styles.header}>
    {!offersOnly ? <Button label="Create requirement" onPress={() => router.push(buyerRequirementHref('create-requirement', session.version))} /> : null}
    {query.isError && items ? <RefreshWarning message={requirementError(query.error)} onRetry={refresh} /> : null}
    {actions.error ? <Notice tone="inlineError">{actions.error}</Notice> : null}
    {actions.success ? <Notice tone="inlineSuccess">{actions.success}</Notice> : null}
    {actions.busy ? <Text accessibilityLiveRegion="polite" style={styles.help}>Saving change…</Text> : null}
  </View>;
  const refreshControl = <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} colors={[colors.brand600]} />;
  return (
    <DiscoveryScreen title={offersOnly ? 'Received offers' : 'My requirements'}>
      {offersOnly ? <FlatList data={receivedOffers(items ?? [])} keyExtractor={({ offer }) => offer.id} contentContainerStyle={styles.list}
        ListHeaderComponent={header} ListEmptyComponent={empty} refreshControl={refreshControl}
        renderItem={({ item }) => <OfferCard requirement={item.requirement} offer={item.offer} session={session} busy={actions.busy}
          onRespond={(action) => actions.confirm({ action, id: item.requirement.id, offerId: item.offer.id })}
          onStart={() => { if (item.offer.property) actions.confirm({ action: 'conversation', id: item.requirement.id, propertyId: item.offer.property.id, title: item.requirement.title }); }} />}
      /> : <FlatList data={items ?? []} keyExtractor={(item) => item.id} contentContainerStyle={styles.list}
        ListHeaderComponent={header} ListEmptyComponent={empty} refreshControl={refreshControl}
        renderItem={({ item }) => <View style={styles.card}>
          <RequirementSummary item={item} />
          <Text style={styles.body}>{item.offerCount ?? item.offers?.length ?? 0} offers</Text>
          <Button label="View requirement and offers" onPress={() => router.push(buyerRequirementHref('requirement', session.version, item.id))} />
          <RequirementButtons item={item} session={session} busy={actions.busy} onAction={(action) => actions.confirm({ action, id: item.id })} />
        </View>}
      />}
    </DiscoveryScreen>
  );
}

export function BuyerRequirementRoute({ session, params }: { session: BuyerSession; params: Record<string, unknown> }) {
  const router = useRouter();
  const markerValid = params.buyerSession === undefined || params.buyerSession === String(session.version);
  const id = isMessagingId(params.id) ? params.id.toLowerCase() : undefined;
  const offerId = isMessagingId(params.offerId) ? params.offerId.toLowerCase() : undefined;
  const onDone = () => router.canGoBack() ? router.back() : router.replace(buyerHref('requirements'));
  if (!markerValid || (params.view !== 'create-requirement' && !id) || (params.view === 'offer' && !offerId)) {
    return <DiscoveryScreen title="Requirements"><QueryEmpty message="This link is invalid or belongs to a previous session. Open the item from your requirements." /></DiscoveryScreen>;
  }
  if (params.view === 'create-requirement') return <DiscoveryScreen title="New requirement"><BuyerRequirementEditor key={session.version} session={session} onDone={onDone} /></DiscoveryScreen>;
  return <RequirementDetails key={`${session.version}:${id}:${params.view}:${offerId ?? ''}`} session={session} id={id!} edit={params.view === 'edit-requirement'} offerId={params.view === 'offer' ? offerId : undefined} onDone={onDone} />;
}

function RequirementDetails({ session, id, edit, offerId, onDone }: { session: BuyerSession; id: string; edit: boolean; offerId?: string; onDone: () => void }) {
  const router = useRouter();
  const active = useRequirementsActive(session, id);
  const query = useQuery({ ...requirementQuery(session, id), enabled: active, refetchInterval: active && !edit ? 10000 : false, refetchIntervalInBackground: false });
  const actions = useRequirementActions(session);
  const refresh = () => { if (active && !query.isFetching && !actions.busy) void query.refetch({ cancelRefetch: false }); };
  const item = query.data;
  let body;
  if (query.isError && (!item || messagingAccessLost(query.error))) body = <QueryError message={requirementError(query.error)} onRetry={refresh} />;
  else if (!item) body = <QueryLoading label="Loading requirement…" />;
  else if (edit) body = <BuyerRequirementEditor session={session} original={item} onDone={onDone} />;
  else {
    const offers = offerId ? item.offers?.filter((offer) => offer.id === offerId) ?? [] : item.offers ?? [];
    body = <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} colors={[colors.brand600]} />}>
      {query.isError ? <RefreshWarning message={requirementError(query.error)} onRetry={refresh} /> : null}
      {actions.error ? <Notice tone="inlineError">{actions.error}</Notice> : null}
      {actions.success ? <Notice tone="inlineSuccess">{actions.success}</Notice> : null}
      {actions.busy ? <Text accessibilityLiveRegion="polite" style={styles.help}>Saving change…</Text> : null}
      <View style={styles.card}>
        <RequirementSummary item={item} />
        {offerId ? <Button label="View requirement" variant="outline" onPress={() => router.push(buyerRequirementHref('requirement', session.version, item.id))} />
          : <RequirementButtons item={item} session={session} busy={actions.busy} onAction={(action) => actions.confirm({ action, id: item.id }, action === 'delete' ? onDone : undefined)} />}
      </View>
      <Text style={styles.heading}>{offerId ? 'Offer details' : 'Received offers'}</Text>
      {offers.length ? offers.map((offer) => <OfferCard key={offer.id} requirement={item} offer={offer} session={session} busy={actions.busy}
        details={Boolean(offerId)} onRespond={(action) => actions.confirm({ action, id: item.id, offerId: offer.id })}
        onStart={() => { if (offer.property) actions.confirm({ action: 'conversation', id: item.id, propertyId: offer.property.id, title: item.title }); }} />)
        : <QueryEmpty message={offerId ? 'This offer is no longer available for this requirement.' : 'No offers received for this requirement yet.'} />}
    </ScrollView>;
  }
  return <DiscoveryScreen title={edit ? 'Edit draft requirement' : offerId ? 'Offer details' : 'Requirement details'}>{body}</DiscoveryScreen>;
}

function RequirementButtons({ item, session, busy, onAction }: { item: BuyerRequirement; session: BuyerSession; busy: boolean; onAction: (action: RequirementAction) => void }) {
  const router = useRouter();
  return <View style={styles.header}>
    {item.status === 'draft' ? <Button label="Edit draft" variant="outline" disabled={busy} onPress={() => router.push(buyerRequirementHref('edit-requirement', session.version, item.id))} /> : null}
    {requirementActions(item).map((action) => <Button key={action} label={{ publish: 'Publish', pause: 'Pause', close: 'Close requirement', delete: 'Delete draft' }[action]}
      variant="outline" disabled={busy} onPress={() => onAction(action)} />)}
  </View>;
}

function RequirementSummary({ item }: { item: BuyerRequirement }) {
  return <View style={styles.header}>
    <Text style={styles.heading}>{item.title}</Text>
    <Text style={styles.status}>{item.status}</Text>
    <Text style={styles.body}>{item.location.area}, {item.location.city} · {item.purpose === 'buy' ? 'Buy' : 'Rent'} · {item.propertyType}</Text>
    {item.minBudget !== undefined ? <Text style={styles.body}>Minimum budget: {formatPKR(item.minBudget)}</Text> : null}
    {item.maxBudget !== undefined ? <Text style={styles.body}>Maximum budget: {formatPKR(item.maxBudget)}</Text> : null}
    {item.minArea !== undefined ? <Text style={styles.body}>Minimum area: {item.areaUnit ? formatLandArea(item.minArea, item.areaUnit) : item.minArea}</Text> : null}
    {item.maxArea !== undefined ? <Text style={styles.body}>Maximum area: {item.areaUnit ? formatLandArea(item.maxArea, item.areaUnit) : item.maxArea}</Text> : null}
    {item.bedrooms !== undefined ? <Text style={styles.body}>{item.bedrooms}+ bedrooms</Text> : null}
    {item.bathrooms !== undefined ? <Text style={styles.body}>{item.bathrooms}+ bathrooms</Text> : null}
    <Text style={styles.body}>{item.description}</Text>
    {item.createdAt ? <Text style={styles.help}>Created {messagingTime(item.createdAt)}</Text> : null}
    {item.moderationReason ? <Text style={styles.body}>Moderation note: {item.moderationReason}</Text> : null}
  </View>;
}

function OfferCard({ requirement, offer, session, busy, onRespond, onStart, details = false }: {
  requirement: BuyerRequirement; offer: ReceivedOffer; session: BuyerSession; busy: boolean; details?: boolean;
  onRespond: (action: 'accept' | 'reject') => void; onStart: () => void;
}) {
  const router = useRouter();
  const property = offer.property;
  return <View style={styles.card}>
    <Text style={styles.heading}>{property?.title || 'Property listing unavailable'}</Text>
    <Text style={styles.body}>For: {requirement.title}</Text>
    <Text style={styles.status}>{offer.status}</Text>
    {property ? <View style={styles.header}>
      {(details ? property.images : property.images.slice(0, 1)).map((uri, index) => <RemoteImage key={`${uri}:${index}`} uri={uri} style={styles.image} containerStyle={styles.image} accessibilityLabel={property.title || 'Offered property'} failedText="Property image unavailable" />)}
      {property.price !== undefined ? <Text style={styles.body}>Listing price: {formatPKR(property.price)}</Text> : null}
      <Text style={styles.body}>{[property.purpose, property.propertyType, property.location?.area, property.location?.city].filter(Boolean).join(' · ')}</Text>
      {property.areaSize !== undefined ? <Text style={styles.body}>{property.areaUnit ? formatLandArea(property.areaSize, property.areaUnit) : property.areaSize}</Text> : null}
      {property.bedrooms !== undefined ? <Text style={styles.body}>{property.bedrooms} bedrooms</Text> : null}
      {property.bathrooms !== undefined ? <Text style={styles.body}>{property.bathrooms} bathrooms</Text> : null}
      {property.inventoryStatus ? <Text style={styles.body}>Listing availability: {property.inventoryStatus}</Text> : null}
      {details && property.description ? <Text style={styles.body}>{property.description}</Text> : null}
      <Button label="View property" variant="outline" onPress={() => router.push(propertyHref(property.id, property.title))} />
    </View> : null}
    <Text style={styles.body}>Requirement: {requirement.title}</Text>
    <Text style={styles.body}>{offer.message || 'No message included.'}</Text>
    {offer.agent?.name ? <Text style={styles.body}>Agent: {offer.agent.name}</Text> : null}
    {offer.agent?.agencyName ? <Text style={styles.body}>{marketplaceLabel(offer.agent.agencyName)}</Text> : null}
    {offer.agent?.isVerified !== undefined ? <Text style={styles.help}>{offer.agent.isVerified ? 'Verified agent' : 'Agent verification not confirmed'}</Text> : null}
    {offer.createdAt ? <Text style={styles.help}>Submitted {messagingTime(offer.createdAt)}</Text> : null}
    {offer.respondedAt ? <Text style={styles.help}>Responded {messagingTime(offer.respondedAt)}</Text> : null}
    {!details ? <Button label="View offer details" variant="outline" onPress={() => router.push(buyerRequirementHref('offer', session.version, requirement.id, offer.id))} /> : null}
    {canRespondToOffer(requirement, offer) ? <View style={styles.header}>
      <Button label="Accept offer" disabled={busy} onPress={() => onRespond('accept')} />
      <Button label="Reject offer" variant="outline" disabled={busy} onPress={() => onRespond('reject')} />
    </View> : null}
    {offer.status === 'accepted' && offer.conversationId ? <Button label="Continue conversation" onPress={() => router.push(buyerConversationHref(offer.conversationId!, session.version))} />
      : offer.status === 'accepted' && property ? <Button label="Start conversation" variant="outline" disabled={busy} onPress={onStart} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: 720, alignSelf: 'center', flexGrow: 1, padding: 16, paddingBottom: 28, gap: 12 },
  header: { gap: 8 }, card: { padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.card, gap: 10, marginBottom: 12 },
  heading: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink950 }, body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: tw.slate700 },
  help: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: tw.slate600 }, status: { fontFamily: fonts.semibold, fontSize: 13, color: colors.brand700, textTransform: 'capitalize' },
  image: { height: 160, width: '100%', borderRadius: 12 },
});
