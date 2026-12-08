import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { logout } from '@/api/auth'
import { isNotAuthenticated } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import { Button } from '@/components/ui'
import { useCurrentUser } from '@/features/auth/useMe'
import { paths } from '@/lib/paths'

/** Who is signed in, and the sign-out button. Shown in the top bar and in the sidebar. */
export function UserMenu() {
  const user = useCurrentUser()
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

  return (
    <div className="user-menu">
      <span>{user.full_name || user.username}</span>
      <Button size="small" onClick={() => signOut.mutate()} loading={signOut.isPending}>
        Sign out
      </Button>
    </div>
  )
}
