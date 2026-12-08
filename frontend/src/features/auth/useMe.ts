import { useQuery } from '@tanstack/react-query'
import { getMe } from '@/api/auth'
import { queryKeys } from '@/api/queryKeys'

/** The signed-in user and their events. `data` is null when nobody is signed in. */
export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: getMe,
    staleTime: 5 * 60_000,
    retry: false,
  })
}

/** For components that only render inside <RequireAuth>. */
export function useCurrentUser() {
  const { data } = useMe()
  if (!data) throw new Error('useCurrentUser must be used inside <RequireAuth>')
  return data.user
}
