import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '@/lib/api-client';
import { careKey, careMutation, careRequest, currentCare, type CareSession } from './session';
export function useCareActive(session: CareSession) {
  const client = useQueryClient(), [focused,setFocused] = useState(false), [foreground,setForeground] = useState(AppState.currentState === 'active');
  const clear = useCallback(() => { void client.cancelQueries({ queryKey: careKey(session) }); client.removeQueries({ queryKey: [...careKey(session), 'photo'] }); }, [client, session]);
  useFocusEffect(useCallback(() => { setFocused(true); return () => { setFocused(false); clear(); }; }, [clear]));
  useEffect(() => { const sub = AppState.addEventListener('change', state => { setForeground(state === 'active'); if (state !== 'active') clear(); }); return () => sub.remove(); }, [clear]);
  return focused && foreground && currentCare(session);
}
export function useCareRead<T>(session: CareSession, key: readonly unknown[], request: (signal: AbortSignal) => Promise<T>, active: boolean, poll = false) {
  return useQuery({ queryKey: [...careKey(session), ...key], queryFn: ({ signal }) => careRequest(session, request, signal), enabled: active && currentCare(session), staleTime: 0, retry: false, refetchOnMount: 'always', refetchInterval: active && poll ? 15000 : false });
}
export function useCareAction(session: CareSession) {
  const client = useQueryClient(), mounted = useRef(true), pending = useRef(false);
  const [busy,setBusy] = useState(false), [error,setError] = useState(''), [notice,setNotice] = useState('');
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function run<T>(key: string, request: (signal: AbortSignal) => Promise<T>, success?: (value: T) => void) {
    if (!mounted.current || pending.current || !currentCare(session)) return;
    pending.current = true; setBusy(true); setError(''); setNotice('');
    try { const result = await careMutation(session, key, request); if (mounted.current && currentCare(session)) { await client.cancelQueries({ queryKey: careKey(session) }); if (!currentCare(session) || !mounted.current) return;
      if(key.startsWith('request:') && result && typeof result==='object' && 'id' in result && result.id===key.slice(8)) client.setQueryData([...careKey(session),'detail',key.slice(8)],result);
      success?.(result); setNotice('Confirmed by the server.'); void client.invalidateQueries({ queryKey: careKey(session) }); } }
    catch (e) { if (mounted.current && currentCare(session)) { setError(getApiErrorMessage(e)); void client.invalidateQueries({ queryKey: careKey(session) }); } }
    finally { pending.current = false; if (mounted.current && currentCare(session)) setBusy(false); }
  }
  return { busy,error,notice,run,setError };
}
