import { createContext, useContext, useEffect, useEffectEvent, useMemo, useRef, type ReactNode } from 'react';

type VisibilityListener = () => void;

interface PromotionVisibilityContextValue {
  notify: () => void;
  subscribe: (listener: VisibilityListener) => () => void;
}

const PromotionVisibilityContext = createContext<PromotionVisibilityContextValue>({
  notify: () => undefined,
  subscribe: () => () => undefined,
});

export function PromotionVisibilityProvider({ children }: { children: ReactNode }) {
  const listeners = useRef(new Set<VisibilityListener>());
  const value = useMemo<PromotionVisibilityContextValue>(() => ({
    notify: () => listeners.current.forEach((listener) => listener()),
    subscribe: (listener) => {
      listeners.current.add(listener);
      return () => listeners.current.delete(listener);
    },
  }), []);
  return <PromotionVisibilityContext.Provider value={value}>{children}</PromotionVisibilityContext.Provider>;
}

export function usePromotionVisibilityNotifier(): () => void {
  return useContext(PromotionVisibilityContext).notify;
}

export function usePromotionVisibilityListener(listener: VisibilityListener): void {
  const { subscribe } = useContext(PromotionVisibilityContext);
  const stableListener = useEffectEvent(listener);
  useEffect(() => subscribe(stableListener), [subscribe]);
}
