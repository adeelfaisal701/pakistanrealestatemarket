import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { requirementQuery, requirementsListKey } from './requirements-queries';
import type { BuyerSession } from './session';

export function useRequirementsActive(session: BuyerSession, id?: string) {
  const client = useQueryClient();
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const cancel = useCallback(() => {
    void client.cancelQueries({ queryKey: id ? requirementQuery(session, id).queryKey : requirementsListKey(session) });
  }, [client, session, id]);
  useFocusEffect(useCallback(() => {
    setFocused(true); setForeground(AppState.currentState === 'active');
    return () => { setFocused(false); cancel(); };
  }, [cancel]));
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => { setForeground(state === 'active'); if (state !== 'active') cancel(); });
    return () => listener.remove();
  }, [cancel]);
  return focused && foreground;
}
