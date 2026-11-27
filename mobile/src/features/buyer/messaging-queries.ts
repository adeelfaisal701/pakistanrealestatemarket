import { infiniteQueryOptions, queryOptions, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { getBuyerConversation, getBuyerInquiries, getBuyerMessages, sendBuyerMessage } from './messaging-api';
import { orderedMessages, type BuyerMessagePage } from './messaging';
import { buyerQueries, buyerQueryKey } from './queries';
import { buyerRequest, isCurrentBuyerSession, type BuyerSession } from './session';

export const messagingKey = (session: BuyerSession) => [...buyerQueryKey(session), 'messaging'] as const;
export const conversationKey = (session: BuyerSession, id: string) => [...messagingKey(session), 'conversation', id] as const;

export function inquiriesQuery(session: BuyerSession) {
  return queryOptions({ queryKey: [...messagingKey(session), 'inquiries'], staleTime: 0, refetchOnMount: 'always',
    queryFn: ({ signal }) => buyerRequest(session, (requestSignal) => getBuyerInquiries(requestSignal), signal) });
}

export function conversationQuery(session: BuyerSession, id: string) {
  return queryOptions({ queryKey: [...conversationKey(session, id), 'detail'], staleTime: 0, refetchOnMount: 'always',
    queryFn: ({ signal }) => buyerRequest(session, (requestSignal) => getBuyerConversation(id, requestSignal), signal) });
}

export function messagesQuery(session: BuyerSession, id: string) {
  return infiniteQueryOptions({
    queryKey: [...conversationKey(session, id), 'messages'], staleTime: 0, refetchOnMount: 'always',
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page: BuyerMessagePage) => page.hasMore ? page.nextBefore ?? undefined : undefined,
    queryFn: async ({ signal, pageParam }) => {
      const page = await buyerRequest(session, (requestSignal) => getBuyerMessages(id, requestSignal, pageParam), signal);
      return page;
    },
  });
}

/** GET messages has read side effects. Re-read counts after confirmation instead of fabricating zeros. */
export function refreshBuyerUnread(client: QueryClient, session: BuyerSession) {
  if (!isCurrentBuyerSession(session)) return;
  void client.invalidateQueries({ queryKey: inquiriesQuery(session).queryKey });
  void client.invalidateQueries({ queryKey: buyerQueries(session).overview.queryKey });
}

const pending = new WeakMap<BuyerSession, Set<string>>();

export async function postBuyerMessage(client: QueryClient, session: BuyerSession, id: string, input: { content: string; idempotencyKey: string }) {
  const inFlight = pending.get(session) ?? new Set<string>();
  if (inFlight.has(id)) throw new Error('A message is already sending.');
  pending.set(session, inFlight);
  inFlight.add(id);
  try {
    const saved = await buyerRequest(session, (signal) => sendBuyerMessage(id, input, signal));
    const key = messagesQuery(session, id).queryKey;
    await client.cancelQueries({ queryKey: key });
    if (!isCurrentBuyerSession(session)) return;
    client.setQueryData<InfiniteData<BuyerMessagePage, string | undefined>>(key, (current) => {
      if (!current) return undefined;
      return { ...current, pages: current.pages.map((page, index) => ({ ...page,
        messages: index === 0 ? orderedMessages([...page.messages.filter((item) => item.id !== saved.id), saved]) : page.messages.filter((item) => item.id !== saved.id),
      })) };
    });
    void client.invalidateQueries({ queryKey: key });
    void client.invalidateQueries({ queryKey: conversationQuery(session, id).queryKey });
    refreshBuyerUnread(client, session);
    return saved;
  } finally {
    inFlight.delete(id);
  }
}
