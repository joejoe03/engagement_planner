import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { isApiError, isNotAuthenticated } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'

/**
 * Server data cache.
 *
 * If ANY request reports "not signed in" (for example the session expired while the
 * page was open), the cached user is cleared and RequireAuth sends the user to /login.
 */
export function createQueryClient(): QueryClient {
  const handleError = (error: unknown) => {
    if (isNotAuthenticated(error)) client.setQueryData(queryKeys.me, null)
  }

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: handleError }),
    mutationCache: new MutationCache({ onError: handleError }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Retry network/server hiccups, never client errors (400-499).
        retry: (failureCount, error) =>
          failureCount < 2 && !(isApiError(error) && error.status >= 400 && error.status < 500),
      },
    },
  })
  return client
}
