import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { errorMessage } from '@/api/errors'
import { Alert, Button, Spinner } from '@/components/ui'
import { paths } from '@/lib/paths'
import { useMe } from './useMe'

/** Wrap routes that need a signed-in user. Everyone else is sent to the login page. */
export function RequireAuth() {
  const me = useMe()
  const location = useLocation()

  if (me.isPending) return <Spinner label="Checking your session…" />

  if (me.isError) {
    return (
      <main className="container stack">
        <Alert>{errorMessage(me.error)}</Alert>
        <div>
          <Button onClick={() => void me.refetch()}>Try again</Button>
        </div>
      </main>
    )
  }

  if (!me.data) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`${paths.login}?next=${next}`} replace />
  }

  return <Outlet />
}
