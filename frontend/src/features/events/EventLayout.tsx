import { useQuery } from '@tanstack/react-query'
import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import { getEvent } from '@/api/events'
import { errorMessage, isApiError } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import { UserMenu } from '@/components/layout/UserMenu'
import { Alert, Button, Spinner } from '@/components/ui'
import { ROLE_LABELS } from '@/lib/labels'
import { paths } from '@/lib/paths'

/** Shell for every /events/:eventId/... page: loads the event and shows the side menu. */
export function EventLayout() {
  const { eventId = '' } = useParams()
  const event = useQuery({
    queryKey: queryKeys.event(eventId),
    queryFn: () => getEvent(eventId),
    // A missing event will not appear by retrying.
    retry: false,
  })

  if (event.isPending) return <Spinner />

  if (event.isError) {
    const notFound = isApiError(event.error) && event.error.code === 'event_not_found'
    return (
      <main className="container stack">
        <Alert>{notFound ? 'This event does not exist, or you are not part of it.' : errorMessage(event.error)}</Alert>
        <div className="inline-controls">
          <Link className="btn btn--secondary" to={paths.home}>
            Back to your events
          </Link>
          {!notFound && <Button onClick={() => void event.refetch()}>Try again</Button>}
        </div>
      </main>
    )
  }

  const data = event.data
  return (
    <div className="event-shell">
      <aside className="sidebar">
        <Link className="sidebar__back" to={paths.home}>
          ← All events
        </Link>
        <div className="sidebar__brand">
          <div className="sidebar__event">{data.name}</div>
          <div className="sidebar__subtitle">Event dashboard{data.role && ` · ${ROLE_LABELS[data.role]}`}</div>
        </div>
        <nav className="sidebar__nav" aria-label="Event">
          <NavLink className="sidebar__link" to={paths.event(data.id)} end>
            Dashboard
          </NavLink>
          <NavLink className="sidebar__link" to={paths.eventGuests(data.id)}>
            Guests
          </NavLink>
          <NavLink className="sidebar__link" to={paths.eventHouseholds(data.id)}>
            Households
          </NavLink>
          <NavLink className="sidebar__link" to={paths.eventInvitations(data.id)}>
            Invitations
          </NavLink>
          <NavLink className="sidebar__link" to={paths.eventSeating(data.id)}>
            Seating plan
          </NavLink>
          <NavLink className="sidebar__link" to={paths.eventSeating3d(data.id)}>
            3D seating
          </NavLink>
          <NavLink className="sidebar__link" to={paths.eventWhatsApp(data.id)}>
            WhatsApp
          </NavLink>
          <NavLink className="sidebar__link" to={paths.eventAudit(data.id)}>
            Audit log
          </NavLink>
          <NavLink className="sidebar__link" to={paths.eventTeam(data.id)}>
            Team
          </NavLink>
        </nav>
        <UserMenu />
      </aside>
      <main className="container stack">
        <Outlet context={data} />
      </main>
    </div>
  )
}
