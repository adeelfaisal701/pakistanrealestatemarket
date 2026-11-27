import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { DiscoveryScreen } from '@/components/marketplace/DiscoveryScreen';
import { QueryEmpty, QueryError, QueryLoading, RefreshWarning } from '@/components/marketplace/QueryStates';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { conversationQuery, messagesQuery, postBuyerMessage, refreshBuyerUnread } from '@/features/buyer/messaging-queries';
import { conversationRouteId, messageContent, messagingAccessLost, messagingError, messagingTime, orderedMessages, type BuyerMessage } from '@/features/buyer/messaging';
import { isCurrentBuyerSession, type BuyerSession } from '@/features/buyer/session';
import { useMessagingActive } from '@/features/buyer/use-messaging-active';
import { createUuidV4 } from '@/features/analytics/identifiers';
import { propertyHref } from '@/features/marketplace/routes';
import { colors, fonts, tw } from '@/theme/tokens';

export function BuyerConversationRoute({ session, params }: { session: BuyerSession; params: Record<string, unknown> }) {
  const id = conversationRouteId(params, session.version);
  return id ? <BuyerConversation key={`${session.version}:${id}`} session={session} id={id} />
    : <DiscoveryScreen title="Conversation"><QueryEmpty message="This conversation link is invalid or belongs to a previous session. Open a conversation from your inbox." /></DiscoveryScreen>;
}

export function BuyerConversation({ session, id }: { session: BuyerSession; id: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const active = useMessagingActive(session, 'conversation', id);
  const detail = useQuery({ ...conversationQuery(session, id), enabled: active });
  const messages = useInfiniteQuery({ ...messagesQuery(session, id), enabled: active && Boolean(detail.data) && !detail.isError });
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const attempt = useRef<{ content: string; idempotencyKey: string } | undefined>(undefined);
  const mounted = useRef(true);
  const list = useRef<FlatList<BuyerMessage>>(null);
  const scrollToLatest = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (messages.dataUpdatedAt && active) refreshBuyerUnread(client, session);
  }, [messages.dataUpdatedAt, active, client, session]);

  function refresh() {
    if (!active) return;
    if (!detail.isFetching) void detail.refetch({ cancelRefetch: false });
    if (detail.data && !messages.isFetching) void messages.refetch({ cancelRefetch: false });
  }

  async function send() {
    if (submitting.current || !active || !isCurrentBuyerSession(session) || !detail.data || detail.isError) return;
    const result = messageContent(draft);
    if (result.content === undefined) { setError(result.error); return; }
    submitting.current = true;
    setSending(true);
    setError('');
    if (attempt.current?.content !== result.content) attempt.current = { content: result.content, idempotencyKey: createUuidV4() };
    try {
      const saved = await postBuyerMessage(client, session, id, attempt.current!);
      if (saved && mounted.current && isCurrentBuyerSession(session)) {
        setDraft('');
        attempt.current = undefined;
        scrollToLatest.current = true;
        list.current?.scrollToOffset({ offset: 0, animated: true });
      }
    } catch (requestError) {
      if (mounted.current && isCurrentBuyerSession(session)) setError(messagingError(requestError));
    } finally {
      submitting.current = false;
      if (mounted.current && isCurrentBuyerSession(session)) setSending(false);
    }
  }

  const conversation = detail.data;
  const rows = orderedMessages(messages.data?.pages.flatMap((page) => page.messages) ?? []).reverse();
  return (
    <DiscoveryScreen title="Conversation" subtitle={conversation?.property?.title || 'Property agent'}>
      {detail.isError || messagingAccessLost(messages.error) ? <QueryError message={messagingError(detail.error ?? messages.error)} onRetry={refresh} />
        : !conversation ? <QueryLoading label="Loading conversation…" /> : (
          <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.context}>
              <Text style={styles.heading}>{conversation.property?.title || 'Property unavailable'}</Text>
              <Text style={styles.help}>Property agent{conversation.status ? ` · Conversation ${conversation.status}` : ''}</Text>
              {conversation.propertyId ? <Button label="View property" variant="outline" onPress={() => router.push(propertyHref(conversation.propertyId!, conversation.property?.title))} /> : null}
              <Button label="Refresh messages" variant="outline" disabled={detail.isFetching || messages.isFetching} onPress={refresh} />
            </View>
            <FlatList ref={list} inverted style={styles.flex} contentContainerStyle={styles.messages} data={rows}
              keyExtractor={(item) => item.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
              maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
              onContentSizeChange={() => { if (scrollToLatest.current && rows.length) { list.current?.scrollToOffset({ offset: 0, animated: false }); scrollToLatest.current = false; } }}
              refreshControl={<RefreshControl refreshing={messages.isRefetching && !messages.isFetchingNextPage} onRefresh={refresh} colors={[colors.brand600]} />}
              ListHeaderComponent={messages.isError && messages.data ? <RefreshWarning message={messagingError(messages.error)} onRetry={refresh} /> : undefined}
              ListEmptyComponent={<View style={styles.upright}>{messages.isPending ? <QueryLoading label="Loading messages…" />
                : messages.isError ? <QueryError message={messagingError(messages.error)} onRetry={refresh} />
                  : <QueryEmpty message="There are no messages in this conversation yet." />}</View>}
              ListFooterComponent={messages.hasNextPage ? <Button label="Load older messages" variant="outline" loading={messages.isFetchingNextPage}
                disabled={messages.isFetching} onPress={() => { if (active && !messages.isFetching) void messages.fetchNextPage({ cancelRefetch: false }); }} /> : undefined}
              renderItem={({ item }) => <MessageBubble message={item} />}
            />
            <View style={styles.composer}>
              {error ? <Notice tone="inlineError">{error}</Notice> : null}
              <TextInput accessibilityLabel="Message the agent" placeholder="Write a message…" placeholderTextColor={tw.slate400}
                multiline maxLength={2000} editable={!sending} value={draft} style={styles.input}
                onChangeText={(value) => { setDraft(value); setError(''); }} />
              <Text style={styles.help}>{draft.length}/2000</Text>
              <Button label="Send message" loading={sending} disabled={!draft.trim() || !active || messages.isPending || messages.isError} onPress={() => void send()} />
            </View>
          </KeyboardAvoidingView>
        )}
    </DiscoveryScreen>
  );
}

function MessageBubble({ message }: { message: BuyerMessage }) {
  // The buyer response omits senderId; the authenticated senderType is authoritative.
  const own = message.senderType === 'buyer';
  const label = own ? 'You' : message.senderType === 'agent' ? 'Property agent' : 'Visitor';
  return <View style={[styles.bubble, own ? styles.own : styles.other]}>
    <Text style={[styles.sender, own && styles.light]}>{label}</Text>
    <Text style={[styles.content, own && styles.light]}>{message.content}</Text>
    <Text style={[styles.help, own && styles.light]}>{messagingTime(message.createdAt)}</Text>
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, context: { padding: 12, gap: 6, borderBottomWidth: 1, borderColor: colors.border },
  heading: { color: colors.ink950, fontFamily: fonts.bold, fontSize: 16 },
  help: { color: tw.slate600, fontFamily: fonts.regular, fontSize: 11, lineHeight: 16 },
  messages: { padding: 12, flexGrow: 1 }, upright: { flex: 1 },
  bubble: { maxWidth: '85%', borderRadius: 16, padding: 12, gap: 5, marginVertical: 5 },
  own: { alignSelf: 'flex-end', backgroundColor: colors.brand700 }, other: { alignSelf: 'flex-start', backgroundColor: tw.slate100 },
  sender: { color: colors.ink700, fontFamily: fonts.semibold, fontSize: 11 },
  content: { color: colors.ink700, fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 }, light: { color: '#ffffff' },
  composer: { padding: 12, gap: 6, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  input: { minHeight: 48, maxHeight: 120, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    color: colors.ink700, backgroundColor: colors.card, fontFamily: fonts.regular, textAlignVertical: 'top' },
});
