import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { logout } from '@/api/auth'
import { isNotAuthenticated } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import { Button, ThemeToggle } from '@/components/ui'
import { useMe } from '@/features/auth/useMe'
import { paths } from '@/lib/paths'

/** Who is signed in, and the sign-out button. Shown in the top bar and in the sidebar. */
export function UserMenu() {
  const { data: me } = useMe()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const signOut = useMutation({
    mutationFn: logout,
    onSettled: (_data, error) => {
      // Already signed out on the server counts as success.
      if (error && !isNotAuthenticated(error)) return
      queryClient.removeQueries()
      queryClient.setQueryData(queryKeys.me, null)
      navigate(paths.login, { replace: true })
    },
  })

  // Signing out clears the cached user a moment before the redirect lands: render nothing meanwhile.
  if (!me) return null
  const user = me.user

  return (
    <div className="user-menu">
      <ThemeToggle />
      <span>{user.full_name || user.username}</span>
      <Button size="small" onClick={() => signOut.mutate()} loading={signOut.isPending}>
        Sign out
      </Button>
    </div>
  )
}
