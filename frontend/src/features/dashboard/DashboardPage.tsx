import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getDashboard } from '@/api/dashboard'
import { errorMessage } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import type { AttentionKey, Dashboard } from '@/api/types'
import { Alert, Badge, EmptyState, PageHeader, Spinner, StatTile } from '@/components/ui'
import { useEvent } from '@/features/events/useEvent'
import { entrySentence } from '@/lib/audit'
import { formatEventDate, formatEventDay, formatRelative } from '@/lib/datetime'
import { PLAN_STATUS_BADGE, PLAN_STATUS_LABELS } from '@/lib/labels'
import { paths } from '@/lib/paths'
import { usePageTitle } from '@/lib/usePageTitle'

const SIDE_LABELS = { BRIDE: 'Bride', GROOM: 'Groom', OTHER: 'Both / neutral' } as const

export function DashboardPage() {
  const event = useEvent()
  usePageTitle('Dashboard')
  const canEdit = event.role === 'OWNER' || event.role === 'EDITOR'
  const dashboard = useQuery({
    queryKey: queryKeys.dashboard(event.id),
    queryFn: () => getDashboard(event.id),
  })

  const ATTENTION: Record<AttentionKey, { text: (n: number) => string; to: string; tone: 'danger' | 'warning' }> = {
    failed_messages: {
      text: (n) => `WhatsApp message${n === 1 ? '' : 's'} failed to send`,
      to: paths.eventWhatsApp(event.id),
      tone: 'danger',
    },
    over_capacity: {
      text: (n) => `${n === 1 ? 'Table is' : 'Tables are'} over capacity`,
      to: paths.eventSeating(event.id),
      tone: 'danger',
    },
    unseated_confirmed: {
      text: (n) => `Confirmed guest${n === 1 ? ' has' : 's have'} no seat`,
      to: paths.eventSeating(event.id),
      tone: 'warning',
    },
    unsent_invitations: {
      text: (n) => `Adult${n === 1 ? ' has' : 's have'} not been sent an invitation`,
      to: paths.eventInvitations(event.id),
      tone: 'warning',
    },
  }

  return (
    <>
      <PageHeader
        eyebrow={[event.name, formatEventDay(event.starts_at, event.timezone), event.venue].filter(Boolean).join(' · ')}
        title="Dashboard"
        actions={
          <>
            <Link className="btn btn--secondary" to={paths.eventSettings(event.id)}>
              Event settings
            </Link>
            {canEdit && (
              <Link className="btn btn--primary" to={paths.eventGuests(event.id)}>
                Add guest
              </Link>
            )}
          </>
        }
      />

      {dashboard.isPending && <Spinner />}
      {dashboard.isError && <Alert>{errorMessage(dashboard.error)}</Alert>}
      {dashboard.data && (
        <DashboardBody
          data={dashboard.data}
          eventId={event.id}
          date={formatEventDate(event.starts_at, event.timezone)}
          attention={ATTENTION}
        />
      )}
    </>
  )
}

function daysLabel(days: number): string {
  if (days === 0) return 'Today'
  return days < 0 ? 'Past' : String(days)
}

function DashboardBody({
  data,
  eventId,
  date,
  attention,
}: {
  data: Dashboard
  eventId: string
  date: string
  attention: Record<AttentionKey, { text: (n: number) => string; to: string; tone: 'danger' | 'warning' }>
}) {
  const { guests, invitations, seating } = data
  const pending = guests.total ? Math.round((guests.pending / guests.total) * 100) : 0
  const segments = [
    { key: 'attending', n: guests.attending, label: 'attending' },
    { key: 'pending', n: guests.pending, label: 'pending' },
    { key: 'not_attending', n: guests.not_attending, label: 'not attending' },
    { key: 'cancelled', n: guests.cancelled, label: 'cancelled' },
  ]
  const seatedPct = seating.confirmed ? Math.round((seating.seated / seating.confirmed) * 100) : 0

  return (
    <>
      <div className="stats">
        <StatTile label="Days until the event" value={daysLabel(data.days_until)} />
        <StatTile label="Attending" value={guests.attending} tone="success" />
        <StatTile label="Awaiting reply" value={guests.pending} tone="warning" />
        <StatTile label="Invitations viewed" value={invitations.viewed} />
      </div>
      <p className="muted">
        {date} · {guests.attending} of {guests.total} invited are attending · {pending}% have not replied ·{' '}
        {invitations.viewed} of {invitations.sent} sent invitations viewed
      </p>

      <div className="panes panes--wide-left">
        <section className="card stack" aria-label="RSVP progress">
          <div className="side-card__head">
            <h2>RSVP progress</h2>
            <span className="muted">{guests.total} invited</span>
          </div>
          <div className="progress" role="img" aria-label={segments.map((s) => `${s.n} ${s.label}`).join(', ')}>
            {segments.map((s) => (
              <div key={s.key} className={`progress__seg progress__seg--${s.key}`} style={{ flexGrow: s.n }} />
            ))}
          </div>
          <div className="legend">
            {segments.map((s) => (
              <span key={s.key}>
                <b className={`legend__n legend__n--${s.key}`}>{s.n}</b> {s.label}
              </span>
            ))}
          </div>
          <div className="stack">
            <h3 className="section-title">Attending by side</h3>
            {data.sides.map((side) => (
              <div key={side.key} className="side-row">
                <span className="side-row__label">{SIDE_LABELS[side.key]}</span>
                <progress
                  className="meter"
                  max={side.total || 1}
                  value={side.attending}
                  aria-label={SIDE_LABELS[side.key]}
                />
                <span className="side-row__count">
                  {side.attending} of {side.total}
                </span>
              </div>
            ))}
          </div>
        </section>

        <aside className="stack" aria-label="Needs attention">
          <section className="card side-card" aria-label="Needs attention">
            <h2>Needs attention</h2>
            {data.attention.length === 0 && <p className="note">Nothing needs attention right now.</p>}
            <ul className="plain-list">
              {data.attention.map((item) => {
                const info = attention[item.key]
                return (
                  <li key={item.key}>
                    <Link className="attention" to={info.to}>
                      <span className={`attention__n attention__n--${info.tone}`}>{item.count}</span>
                      <span className="grow">{info.text(item.count)}</span>
                      <span aria-hidden="true">›</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        </aside>
      </div>

      <div className="panes panes--wide-left">
        <section className="card side-card" aria-label="Recent activity">
          <div className="side-card__head">
            <h2>Recent activity</h2>
            <Link to={paths.eventAudit(eventId)}>View audit log</Link>
          </div>
          {data.activity.length === 0 && <EmptyState>No activity yet.</EmptyState>}
          <ul className="plain-list">
            {data.activity.map((entry) => (
              <li key={entry.id} className="list-line">
                <span>{entrySentence(entry)}</span>
                <span className="muted nowrap">{formatRelative(entry.created_at)}</span>
              </li>
            ))}
          </ul>
        </section>

        <aside className="stack">
          <section className="card side-card" aria-label="Seating status">
            <div className="side-card__head">
              <h2>Seating</h2>
              {seating.plan && (
                <Badge variant={PLAN_STATUS_BADGE[seating.plan.status]}>
                  {PLAN_STATUS_LABELS[seating.plan.status]}
                </Badge>
              )}
            </div>
            {seating.plan ? (
              <>
                <div className="big-number">
                  {seating.seated} <span className="muted">of {seating.confirmed} seated</span>
                </div>
                <progress
                  className="meter"
                  max={seating.confirmed || 1}
                  value={seating.seated}
                  aria-label="Seated guests"
                />
                <p className="note">
                  {seating.unseated} confirmed guest{seating.unseated === 1 ? ' has' : 's have'} no seat.{' '}
                  {seating.over_capacity} table{seating.over_capacity === 1 ? ' is' : 's are'} over capacity.
                  {seating.plan.status === 'APPROVED' ? ' The plan is approved.' : " The plan isn't approved yet."}
                </p>
                <span className="visually-hidden">{seatedPct}% seated</span>
              </>
            ) : (
              <p className="note">
                No seating plan yet. {seating.confirmed} guest{seating.confirmed === 1 ? ' has' : 's have'} accepted.
              </p>
            )}
            <Link className="btn btn--secondary" to={paths.eventSeating(eventId)}>
              Open seating plan
            </Link>
          </section>
        </aside>
      </div>
    </>
  )
}
