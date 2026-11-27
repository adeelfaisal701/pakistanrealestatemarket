import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { buyerNotificationsKey } from './notifications-queries';
import type { BuyerSession } from './session';

export function useNotificationsActive(session: BuyerSession) {
  const client = useQueryClient();
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const cancel = useCallback(() => { void client.cancelQueries({ queryKey: buyerNotificationsKey(session) }); }, [client, session]);
  useFocusEffect(useCallback(() => {
    setFocused(true); setForeground(AppState.currentState === 'active');
    return () => { setFocused(false); cancel(); };
  }, [cancel]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => { setForeground(state === 'active'); if (state !== 'active') cancel(); });
    return () => subscription.remove();
  }, [cancel]);
  return focused && foreground;
}
