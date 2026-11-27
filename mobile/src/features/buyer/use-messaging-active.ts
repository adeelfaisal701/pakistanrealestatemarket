import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { messagingKey } from './messaging-queries';
import type { BuyerSession } from './session';

/** Scope belongs to one focused messaging screen; blur/background abort its reads. */
export function useMessagingActive(session: BuyerSession, scope: 'inquiries' | 'conversation', id?: string) {
  const client = useQueryClient();
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const cancel = useCallback(() => {
    void client.cancelQueries({ queryKey: [...messagingKey(session), scope, ...(id ? [id] : [])] });
  }, [client, session, scope, id]);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    setForeground(AppState.currentState === 'active');
    return () => { setFocused(false); cancel(); };
  }, [cancel]));

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      setForeground(state === 'active');
      if (state !== 'active') cancel();
    });
    return () => listener.remove();
  }, [cancel]);
  return focused && foreground;
}
