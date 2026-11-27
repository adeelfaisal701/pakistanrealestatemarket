import { QueryClient } from '@tanstack/react-query';

/**
 * Shared TanStack Query client. Like the website, failed requests are not
 * retried automatically (the user retries explicitly), and data is reused for a
 * minute to avoid repeated requests while moving between screens.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
  },
});
