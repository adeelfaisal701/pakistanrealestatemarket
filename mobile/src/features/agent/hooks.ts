import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '@/lib/api-client';
import { agentKey, agentMutation, agentRequest, isCurrentAgentSession, type AgentSession } from './session';
export function useAgentActive(session: AgentSession) {
  const client = useQueryClient();
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useFocusEffect(useCallback(() => { setFocused(true); return () => { setFocused(false); void client.cancelQueries({ queryKey: agentKey(session) }); }; }, [client, session]));
  useEffect(() => { const subscription = AppState.addEventListener('change', state => { setForeground(state === 'active'); if (state !== 'active') void client.cancelQueries({ queryKey: agentKey(session) }); }); return () => subscription.remove(); }, [client, session]);
  return focused && foreground && isCurrentAgentSession(session);
}
export function useAgentRead<T>(session: AgentSession, key: readonly unknown[], read: (signal: AbortSignal) => Promise<T>, active: boolean, interval?: number) {
  return useQuery({ queryKey: [...agentKey(session), ...key], queryFn: ({ signal }) => agentRequest(session, read, signal), enabled: active && isCurrentAgentSession(session), staleTime: 0, refetchOnMount: 'always', refetchInterval: active ? interval ?? false : false, retry: false });
}
export function useAgentAction(session: AgentSession) {
  const client = useQueryClient();
  const mounted = useRef(true);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function run<T>(key: string, request: (signal: AbortSignal) => Promise<T>, success?: (value: T) => void): Promise<T | undefined> {
    if (submitting.current || !isCurrentAgentSession(session)) return;
    submitting.current = true;
    setBusy(true); setError(''); setNotice('');
    try {
      const value = await agentMutation(session, key, request);
      if (mounted.current && isCurrentAgentSession(session)) {
        const affected = key === 'notifications' ? ['notifications']
          : key === 'verification' ? ['verification', 'notifications']
          : key === 'promotion-credits' ? ['promotion-credits', 'promotion-credit-packages', 'promotion-credit-advertisements', 'promotion-credit-detail', 'notifications', 'ads']
          : key.startsWith('message:') ? ['messages', 'conversation', 'unread', 'inbox']
          : key.startsWith('lead:') || key === 'create-lead' ? ['leads', 'stats', 'crmActivity']
          : key === 'profile' ? ['profile'] : key === 'agency' ? ['agency', 'agency-listings', 'profile']
          : key.startsWith('offer:') ? ['requirements', 'offers', 'eligible']
          : key.startsWith('share:') || key.startsWith('location:') ? ['shares', 'location']
          : ['listing', 'listings', 'ads', 'analytics', 'activity', 'eligible', 'shares', 'availability-history'];
        const filters = { queryKey: agentKey(session), predicate: (query: { queryKey: readonly unknown[] }) => affected.includes(String(query.queryKey[4])) };
        await client.cancelQueries(filters);
        if (!isCurrentAgentSession(session) || !mounted.current) return;
        success?.(value); setNotice('Saved.');
        void client.invalidateQueries(filters);
        if (key === 'promotion-credits') {
          void client.invalidateQueries({ queryKey: ['properties'] });
          void client.invalidateQueries({ queryKey: ['property'], predicate: query => query.queryKey[2] === 'similar' });
        }
        if (key.startsWith('listing:') || key === 'save-listing') {
          const id = key.startsWith('listing:') ? key.slice(8) : typeof value === 'string' ? value : undefined;
          if (id) void client.invalidateQueries({ queryKey: ['property', id] });
          void client.invalidateQueries({ queryKey: ['properties', 'search'] });
        }
      }
      return value;
    } catch (e) { if (mounted.current && isCurrentAgentSession(session)) setError(getApiErrorMessage(e)); }
    finally { submitting.current = false; if (mounted.current && isCurrentAgentSession(session)) setBusy(false); }
  }
  return { busy, error, notice, run, setError };
}
