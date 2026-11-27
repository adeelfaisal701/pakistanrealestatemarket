import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { isAxiosError } from 'axios';
import { MessageCircle, RefreshCw, Send, X } from 'lucide-react-native';
import {
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  createVisitorSession,
  fetchCurrentPropertyAvailability,
  fetchVisitorConversation,
  fetchVisitorMessages,
  sendVisitorMessage,
  startVisitorConversation,
} from '@/features/property-conversations/api';
import {
  clearVisitorConversationId,
  clearVisitorCredentials,
  getVisitorCredentials,
  saveVisitorConversationId,
  saveVisitorSession,
} from '@/features/property-conversations/storage';
import type {
  IdentityValidationResult,
  StoredVisitorConversation,
  VisitorConversation,
  VisitorMessage,
} from '@/features/property-conversations/types';
import {
  canStartVisitorConversation,
  ConversationPollGate,
  mergeVisitorMessages,
  shouldPollVisitorConversation,
  validateVisitorIdentity,
  validateVisitorMessage,
} from '@/features/property-conversations/validation';
import { createUuidV4 } from '@/features/analytics/identifiers';
import { getApiErrorMessage } from '@/lib/api-client';
import { formatAvailabilityStatus } from '@/features/property-details/presentation';
import type { MarketplaceProperty } from '@/types/marketplace';
import { colors, fonts, tw } from '@/theme/tokens';

const POLL_INTERVAL_MS = 3000;

type ConversationPhase = 'loading' | 'identity' | 'unavailable' | 'chat' | 'error';
type FailedDraft = { content: string; idempotencyKey: string };

function responseStatus(error: unknown): number | undefined {
  return isAxiosError(error) ? error.response?.status : undefined;
}

function messageTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function unavailableMessage(status: string | null | undefined): string {
  if (!status?.trim()) {
    return 'This property is not accepting new chats because its availability could not be confirmed.';
  }
  return `This property is ${formatAvailabilityStatus(status).toLowerCase()} and is not accepting new chats. Existing saved conversations remain available.`;
}

export function PropertyVisitorConversation({ property, children }: { property: MarketplaceProperty; children: (open: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<ConversationPhase>('loading');
  const [credentials, setCredentials] = useState<StoredVisitorConversation | null>(null);
  const [conversation, setConversation] = useState<VisitorConversation | null>(null);
  const [messages, setMessages] = useState<VisitorMessage[]>([]);
  const [visitorName, setVisitorName] = useState('');
  const [visitorEmail, setVisitorEmail] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [identityErrors, setIdentityErrors] = useState<IdentityValidationResult['errors']>({});
  const [draft, setDraft] = useState('');
  const [failedDraft, setFailedDraft] = useState<FailedDraft | null>(null);
  const [error, setError] = useState('');
  const [connectionWarning, setConnectionWarning] = useState('');
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [checkedAvailability, setCheckedAvailability] = useState<string | undefined>();
  const [foregrounded, setForegrounded] = useState(AppState.currentState === 'active');
  const [openRequest, setOpenRequest] = useState(0);
  const pollGate = useRef(new ConversationPollGate());
  const messageScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const openingSequence = useRef(0);

  const activeConversationId = conversation?.id;
  const activeVisitorToken = credentials?.token;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForegrounded(state === 'active'));
    return () => subscription.remove();
  }, []);

  const prepareNewConversation = useCallback(async (
    existingCredentials: StoredVisitorConversation | null,
    notice = '',
    sequence?: number,
  ) => {
    setConversation(null);
    setMessages([]);
    setHasMore(false);
    setNextBefore(null);
    let currentAvailability = property.availabilityStatus;

    try {
      currentAvailability = await fetchCurrentPropertyAvailability(property.id);
      if (sequence !== undefined && sequence !== openingSequence.current) return;
      setCheckedAvailability(currentAvailability);
      if (!canStartVisitorConversation(currentAvailability)) {
        setCredentials(existingCredentials);
        setError(notice || unavailableMessage(currentAvailability));
        setPhase('unavailable');
        return;
      }
      const nextCredentials = existingCredentials ?? await (async () => {
        const session = await createVisitorSession(property.id);
        return saveVisitorSession(property.id, session);
      })();
      if (sequence !== undefined && sequence !== openingSequence.current) return;
      setCredentials(nextCredentials);
      setError(notice);
      setPhase('identity');
    } catch (requestError) {
      if (sequence !== undefined && sequence !== openingSequence.current) return;
      const status = responseStatus(requestError);
      if (status === 404) setCheckedAvailability(undefined);
      setCredentials(null);
      setError(status === 404
        ? unavailableMessage(undefined)
        : getApiErrorMessage(requestError));
      setPhase(status === 404 ? 'unavailable' : 'error');
    }
  }, [property.availabilityStatus, property.id]);

  const recoverAccess = useCallback(async (status: 401 | 404, notice: string) => {
    setConnectionWarning('');
    try {
      if (status === 401) {
        await clearVisitorCredentials(property.id);
        setCredentials(null);
        await prepareNewConversation(null, notice);
      } else {
        const remaining = await clearVisitorConversationId(property.id);
        setCredentials(remaining);
        await prepareNewConversation(remaining, notice);
      }
    } catch (storageError) {
      setCredentials(null);
      setConversation(null);
      setMessages([]);
      setError(getApiErrorMessage(storageError));
      setPhase('error');
    }
  }, [prepareNewConversation, property.id]);

  const loadSavedConversation = useCallback(async (
    saved: StoredVisitorConversation,
    sequence: number,
  ) => {
    try {
      const [savedConversation, page] = await Promise.all([
        fetchVisitorConversation(saved.conversationId!, saved.token),
        fetchVisitorMessages(saved.conversationId!, saved.token, { limit: 30 }),
      ]);
      if (sequence !== openingSequence.current) return;
      if (savedConversation.propertyId !== property.id.toLowerCase()) {
        await clearVisitorCredentials(property.id);
        await prepareNewConversation(null, 'The saved chat did not belong to this property and was removed.', sequence);
        return;
      }
      setCredentials(saved);
      setConversation(savedConversation);
      setMessages(page.messages);
      setHasMore(page.hasMore);
      setNextBefore(page.nextBefore);
      setConnectionWarning('');
      setError('');
      setPhase('chat');
      requestAnimationFrame(() => messageScroll.current?.scrollToEnd({ animated: false }));
    } catch (requestError) {
      if (sequence !== openingSequence.current) return;
      const status = responseStatus(requestError);
      if (status === 401) {
        await recoverAccess(401, 'Your saved chat session expired. Start a new conversation to continue.');
      } else if (status === 404) {
        await recoverAccess(404, 'This saved chat is no longer available. You can start a new conversation if the property is available.');
      } else {
        setError(getApiErrorMessage(requestError));
        setPhase('error');
      }
    }
  }, [prepareNewConversation, property.id, recoverAccess]);

  const loadConversation = useCallback(async () => {
    const sequence = openingSequence.current + 1;
    openingSequence.current = sequence;
    setOpen(true);
    setPhase('loading');
    setError('');
    setConnectionWarning('');
    setIdentityErrors({});
    try {
      const saved = await getVisitorCredentials(property.id);
      if (sequence !== openingSequence.current) return;
      if (saved?.conversationId) {
        await loadSavedConversation(saved, sequence);
      } else {
        await prepareNewConversation(saved, '', sequence);
      }
    } catch (storageError) {
      if (sequence !== openingSequence.current) return;
      setError(getApiErrorMessage(storageError));
      setPhase('error');
    }
  }, [loadSavedConversation, prepareNewConversation, property.id]);

  const openConversation = () => setOpenRequest((request) => request + 1);

  useEffect(() => {
    if (openRequest === 0) return;
    void Promise.resolve().then(loadConversation);
  }, [loadConversation, openRequest]);

  const closeConversation = () => {
    openingSequence.current += 1;
    setOpen(false);
  };

  const submitIdentity = async () => {
    const validation = validateVisitorIdentity({ visitorName, visitorEmail, visitorPhone });
    setIdentityErrors(validation.errors);
    if (!validation.value || starting) return;
    if (!credentials) {
      setError('A secure visitor session is required. Reopen chat and try again.');
      setPhase('error');
      return;
    }

    setStarting(true);
    setError('');
    try {
      const currentAvailability = await fetchCurrentPropertyAvailability(property.id);
      setCheckedAvailability(currentAvailability);
      if (!canStartVisitorConversation(currentAvailability)) {
        setError(unavailableMessage(currentAvailability));
        setPhase('unavailable');
        return;
      }
      const startedConversation = await startVisitorConversation(
        property.id,
        credentials.token,
        validation.value,
      );
      if (startedConversation.propertyId !== property.id.toLowerCase()) {
        throw new Error('The server returned a conversation for a different property.');
      }
      setConversation(startedConversation);
      setMessages([]);
      setHasMore(false);
      setNextBefore(null);
      setPhase('chat');
      try {
        const saved = await saveVisitorConversationId(property.id, startedConversation.id);
        setCredentials(saved);
      } catch (storageError) {
        setConnectionWarning(getApiErrorMessage(storageError));
      }
    } catch (requestError) {
      const status = responseStatus(requestError);
      if (status === 401) {
        await recoverAccess(401, 'Your chat session expired. A new secure session is ready; submit your details again.');
      } else if (status === 404) {
        try {
          const remaining = await clearVisitorConversationId(property.id);
          setCredentials(remaining);
          setConversation(null);
          setMessages([]);
          setError('This property is not accepting new conversations.');
          setPhase('unavailable');
        } catch (storageError) {
          setError(getApiErrorMessage(storageError));
          setPhase('error');
        }
      } else {
        setError(getApiErrorMessage(requestError));
      }
    } finally {
      setStarting(false);
    }
  };

  const refreshConversation = useCallback(async () => {
    if (!activeConversationId || !activeVisitorToken) return;
    await pollGate.current.run(async () => {
      try {
        const [updatedConversation, page] = await Promise.all([
          fetchVisitorConversation(activeConversationId, activeVisitorToken),
          fetchVisitorMessages(activeConversationId, activeVisitorToken, { limit: 30 }),
        ]);
        setConversation(updatedConversation);
        setMessages((current) => mergeVisitorMessages(current, page.messages));
        setConnectionWarning('');
      } catch (requestError) {
        const status = responseStatus(requestError);
        if (status === 401) {
          await recoverAccess(401, 'Your chat session expired. Start a new conversation to continue.');
        } else if (status === 404) {
          await recoverAccess(404, 'This saved chat is no longer available.');
        } else {
          setConnectionWarning('Messages could not be refreshed. The app will try again automatically.');
        }
      }
    });
  }, [activeConversationId, activeVisitorToken, recoverAccess]);

  useEffect(() => {
    if (!shouldPollVisitorConversation({
      open,
      foregrounded,
      hasConversation: Boolean(activeConversationId),
      hasCredentials: Boolean(activeVisitorToken),
    })) return;
    void refreshConversation();
    const timer = setInterval(() => void refreshConversation(), POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [activeConversationId, activeVisitorToken, foregrounded, open, refreshConversation]);

  const loadOlderMessages = async () => {
    if (!conversation || !credentials || !hasMore || !nextBefore || loadingOlder) return;
    setLoadingOlder(true);
    setConnectionWarning('');
    try {
      const page = await fetchVisitorMessages(conversation.id, credentials.token, {
        limit: 30,
        before: nextBefore,
      });
      setMessages((current) => mergeVisitorMessages(current, page.messages));
      setHasMore(page.hasMore);
      setNextBefore(page.nextBefore);
    } catch (requestError) {
      const status = responseStatus(requestError);
      if (status === 401) {
        await recoverAccess(401, 'Your chat session expired. Start a new conversation to continue.');
      } else if (status === 404) {
        await recoverAccess(404, 'This saved chat is no longer available.');
      } else {
        setConnectionWarning(getApiErrorMessage(requestError));
      }
    } finally {
      setLoadingOlder(false);
    }
  };

  const submitMessage = async (content: string, idempotencyKey: string) => {
    if (!conversation || !credentials || sending) return;
    const validation = validateVisitorMessage(content);
    if (!validation.value) {
      setError(validation.error ?? 'Write a valid message.');
      return;
    }
    setSending(true);
    setError('');
    try {
      const sent = await sendVisitorMessage(conversation.id, credentials.token, {
        content: validation.value,
        idempotencyKey,
      });
      setMessages((current) => mergeVisitorMessages(current, [sent]));
      setDraft('');
      setFailedDraft(null);
      setConnectionWarning('');
      requestAnimationFrame(() => messageScroll.current?.scrollToEnd({ animated: true }));
    } catch (requestError) {
      setFailedDraft({ content: validation.value, idempotencyKey });
      setError(getApiErrorMessage(requestError));
      const status = responseStatus(requestError);
      if (status === 401) {
        await recoverAccess(401, 'Your chat session expired. Start a new conversation, then retry your unsent message.');
      } else if (status === 404) {
        await recoverAccess(404, 'This saved chat is no longer available.');
      }
    } finally {
      setSending(false);
    }
  };

  const currentAvailability = conversation?.property?.availability ?? checkedAvailability ?? property.availabilityStatus;
  const chatPropertyUnavailable = phase === 'chat' && !canStartVisitorConversation(currentAvailability);

  return (
    <>
      {children(() => void openConversation())}
      <Modal animationType="slide" visible={open} onRequestClose={closeConversation} presentationStyle="fullScreen">
        <SafeAreaView style={styles.safeArea}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.keyboardView}
          >
            <View style={styles.modalHeader}>
              <View style={styles.headerText}>
                <Text accessibilityRole="header" numberOfLines={1} style={styles.modalTitle}>Property conversation</Text>
                <Text numberOfLines={2} style={styles.propertyTitle}>{property.title}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close property conversation"
                hitSlop={8}
                onPress={closeConversation}
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
              >
                <X size={22} color={colors.ink700} />
              </Pressable>
            </View>

            <View style={styles.securityNotice}>
              <Text style={styles.securityText}>For your safety, never share passwords, financial credentials, identity documents, or one-time codes in chat.</Text>
            </View>

            {phase === 'loading' ? (
              <View style={styles.centerState}>
                <Text accessibilityLiveRegion="polite" style={styles.stateText}>Opening your secure conversation…</Text>
              </View>
            ) : phase === 'identity' ? (
              <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
                <Text accessibilityRole="header" style={styles.formTitle}>Start a conversation</Text>
                <Text style={styles.formHelp}>Your name is required. Email and phone are optional.</Text>
                {error ? <InlineNotice text={error} /> : null}
                <Field
                  label="Name"
                  value={visitorName}
                  onChangeText={setVisitorName}
                  error={identityErrors.visitorName}
                  autoCapitalize="words"
                  maxLength={100}
                />
                <Field
                  label="Email (optional)"
                  value={visitorEmail}
                  onChangeText={setVisitorEmail}
                  error={identityErrors.visitorEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  maxLength={254}
                />
                <Field
                  label="Phone (optional)"
                  value={visitorPhone}
                  onChangeText={setVisitorPhone}
                  error={identityErrors.visitorPhone}
                  autoCapitalize="none"
                  keyboardType="phone-pad"
                  maxLength={16}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Start property conversation"
                  accessibilityState={{ disabled: starting }}
                  disabled={starting}
                  onPress={() => void submitIdentity()}
                  style={({ pressed }) => [styles.primaryButton, starting && styles.disabled, pressed && !starting && styles.pressed]}
                >
                  <MessageCircle size={18} color="#ffffff" />
                  <Text style={styles.primaryButtonText}>{starting ? 'Starting…' : 'Start conversation'}</Text>
                </Pressable>
              </ScrollView>
            ) : phase === 'unavailable' ? (
              <View style={styles.centerState}>
                <Text accessibilityRole="header" style={styles.formTitle}>New conversation unavailable</Text>
                <Text accessibilityLiveRegion="polite" style={styles.stateText}>{error || unavailableMessage(property.availabilityStatus)}</Text>
                <Pressable accessibilityRole="button" onPress={closeConversation} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Close</Text>
                </Pressable>
              </View>
            ) : phase === 'error' ? (
              <View style={styles.centerState}>
                <Text accessibilityRole="header" style={styles.formTitle}>Chat could not be opened</Text>
                <Text accessibilityLiveRegion="assertive" style={styles.stateText}>{error}</Text>
                <Pressable accessibilityRole="button" onPress={() => void openConversation()} style={styles.primaryButton}>
                  <RefreshCw size={18} color="#ffffff" />
                  <Text style={styles.primaryButtonText}>Try again</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.chatBody}>
                {chatPropertyUnavailable ? (
                  <InlineNotice text="This listing is no longer available, but you may continue this existing conversation." />
                ) : null}
                {connectionWarning ? <InlineNotice text={connectionWarning} /> : null}
                {hasMore ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: loadingOlder }}
                    disabled={loadingOlder}
                    onPress={() => void loadOlderMessages()}
                    style={styles.loadOlderButton}
                  >
                    <Text style={styles.loadOlderText}>{loadingOlder ? 'Loading…' : 'Load older messages'}</Text>
                  </Pressable>
                ) : null}
                <ScrollView
                  ref={messageScroll}
                  contentContainerStyle={styles.messageList}
                  keyboardShouldPersistTaps="handled"
                >
                  {messages.length ? messages.map((message) => (
                    <MessageBubble key={message.id} message={message} />
                  )) : (
                    <Text style={styles.emptyMessages}>No messages yet. Ask the agent about this property.</Text>
                  )}
                </ScrollView>
                {error ? <InlineNotice text={error} /> : null}
                {failedDraft ? (
                  <View style={styles.retryRow}>
                    <Text numberOfLines={2} style={styles.retryText}>Your message was not sent.</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Retry unsent message"
                      accessibilityState={{ disabled: sending }}
                      disabled={sending}
                      onPress={() => void submitMessage(failedDraft.content, failedDraft.idempotencyKey)}
                      style={styles.retryButton}
                    >
                      <Text style={styles.retryButtonText}>Retry</Text>
                    </Pressable>
                  </View>
                ) : null}
                <View style={styles.composer}>
                  <TextInput
                    accessibilityLabel="Property conversation message"
                    multiline
                    maxLength={2000}
                    onChangeText={setDraft}
                    placeholder="Write a message"
                    placeholderTextColor={tw.slate400}
                    style={styles.messageInput}
                    value={draft}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Send property conversation message"
                    accessibilityState={{ disabled: sending }}
                    disabled={sending}
                    onPress={() => void submitMessage(draft, createUuidV4())}
                    style={({ pressed }) => [styles.sendButton, sending && styles.disabled, pressed && !sending && styles.pressed]}
                  >
                    <Send size={20} color="#ffffff" />
                  </Pressable>
                </View>
                <Text style={styles.messageLimit}>{draft.length.toLocaleString()} / 2,000</Text>
              </View>
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </>
  );
}


function Field({
  label,
  value,
  onChangeText,
  error,
  autoCapitalize,
  keyboardType = 'default',
  maxLength,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
  autoCapitalize: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'email-address' | 'phone-pad';
  maxLength: number;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        maxLength={maxLength}
        onChangeText={onChangeText}
        style={[styles.input, error && styles.inputError]}
        value={value}
      />
      {error ? <Text accessibilityLiveRegion="polite" style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

function InlineNotice({ text }: { text: string }) {
  return <Text accessibilityLiveRegion="polite" style={styles.inlineNotice}>{text}</Text>;
}

function MessageBubble({ message }: { message: VisitorMessage }) {
  const own = message.senderType === 'visitor';
  const sender = own ? 'You' : message.senderType === 'agent' ? 'Agent' : 'Buyer';
  return (
    <View
      accessibilityLabel={`${sender}: ${message.content}`}
      style={[styles.messageBubble, own ? styles.ownMessage : styles.incomingMessage]}
    >
      <Text style={[styles.sender, own && styles.ownMessageText]}>{sender}</Text>
      <Text style={[styles.messageText, own && styles.ownMessageText]}>{message.content}</Text>
      <Text style={[styles.messageTime, own && styles.ownMessageTime]}>{messageTime(message.createdAt)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#ffffff' },
  keyboardView: { flex: 1 },
  modalHeader: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: tw.slate200, paddingHorizontal: 16, paddingVertical: 10 },
  headerText: { flex: 1, minWidth: 0 },
  modalTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.ink700 },
  propertyTitle: { marginTop: 2, fontFamily: fonts.regular, fontSize: 11, lineHeight: 16, color: tw.slate500 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: tw.slate100 },
  securityNotice: { borderBottomWidth: 1, borderBottomColor: tw.amber200, backgroundColor: tw.amber50, paddingHorizontal: 16, paddingVertical: 9 },
  securityText: { fontFamily: fonts.regular, fontSize: 10, lineHeight: 15, color: tw.amber900 },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  stateText: { marginTop: 10, maxWidth: 420, fontFamily: fonts.regular, fontSize: 13, lineHeight: 20, color: tw.slate600, textAlign: 'center' },
  form: { flexGrow: 1, padding: 20, paddingBottom: 40 },
  formTitle: { fontFamily: fonts.bold, fontSize: 19, color: colors.ink700, textAlign: 'center' },
  formHelp: { marginTop: 6, marginBottom: 10, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: tw.slate500, textAlign: 'center' },
  field: { marginTop: 13 },
  fieldLabel: { marginBottom: 6, fontFamily: fonts.semibold, fontSize: 12, color: colors.ink700 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tw.slate300, backgroundColor: '#ffffff', paddingHorizontal: 13, fontFamily: fonts.regular, fontSize: 14, color: colors.ink700 },
  inputError: { borderColor: tw.red600 },
  fieldError: { marginTop: 5, fontFamily: fonts.regular, fontSize: 11, lineHeight: 16, color: tw.red700 },
  primaryButton: { minHeight: 48, marginTop: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, backgroundColor: colors.brand600, paddingHorizontal: 18 },
  primaryButtonText: { fontFamily: fonts.bold, fontSize: 13, color: '#ffffff' },
  secondaryButton: { minWidth: 120, minHeight: 48, marginTop: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: tw.slate300, backgroundColor: '#ffffff' },
  secondaryButtonText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink700 },
  inlineNotice: { marginHorizontal: 12, marginTop: 8, borderRadius: 10, backgroundColor: tw.amber50, padding: 10, fontFamily: fonts.regular, fontSize: 11, lineHeight: 17, color: tw.amber900 },
  chatBody: { flex: 1, minHeight: 0 },
  loadOlderButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  loadOlderText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.brand600 },
  messageList: { flexGrow: 1, justifyContent: 'flex-end', gap: 9, padding: 14 },
  emptyMessages: { marginVertical: 32, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: tw.slate500, textAlign: 'center' },
  messageBubble: { maxWidth: '84%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9 },
  ownMessage: { alignSelf: 'flex-end', backgroundColor: colors.brand600, borderBottomRightRadius: 4 },
  incomingMessage: { alignSelf: 'flex-start', backgroundColor: tw.slate100, borderBottomLeftRadius: 4 },
  sender: { marginBottom: 3, fontFamily: fonts.bold, fontSize: 9, color: tw.slate500 },
  messageText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.ink700 },
  messageTime: { marginTop: 4, fontFamily: fonts.regular, fontSize: 8, color: tw.slate500, textAlign: 'right' },
  ownMessageText: { color: '#ffffff' },
  ownMessageTime: { color: colors.brand100 },
  retryRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: tw.rose200, backgroundColor: tw.rose50, paddingHorizontal: 14 },
  retryText: { flex: 1, fontFamily: fonts.regular, fontSize: 11, color: tw.rose700 },
  retryButton: { minWidth: 64, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: tw.rose600 },
  retryButtonText: { fontFamily: fonts.bold, fontSize: 11, color: '#ffffff' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 9, borderTopWidth: 1, borderTopColor: tw.slate200, backgroundColor: '#ffffff', paddingHorizontal: 12, paddingTop: 10 },
  messageInput: { minHeight: 48, maxHeight: 120, flex: 1, borderRadius: 12, borderWidth: 1, borderColor: tw.slate300, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.regular, fontSize: 13, color: colors.ink700, textAlignVertical: 'top' },
  sendButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.brand600 },
  messageLimit: { paddingHorizontal: 14, paddingTop: 3, paddingBottom: 7, fontFamily: fonts.regular, fontSize: 9, color: tw.slate400, textAlign: 'right' },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.72 },
});
