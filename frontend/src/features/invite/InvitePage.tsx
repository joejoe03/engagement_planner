import { Link } from 'react-router-dom'
import { errorMessage } from '@/api/errors'
import type { RsvpStatus } from '@/api/types'
import { Alert, Badge } from '@/components/ui'
import { formatEventDate, formatEventTime } from '@/lib/datetime'
import { paths } from '@/lib/paths'
import { usePageTitle } from '@/lib/usePageTitle'
import { inviteStateView } from './InviteState'
import { RsvpActions } from './RsvpActions'
import { useAnswer, usePublicInvitation, useToken } from './usePublicInvitation'

const CHIP: Record<RsvpStatus, { label: string; variant: 'success' | 'warning' | 'danger' | 'muted' }> = {
  PENDING: { label: 'Awaiting your reply', variant: 'warning' },
  ATTENDING: { label: "You're attending", variant: 'success' },
  NOT_ATTENDING: { label: 'You declined', variant: 'danger' },
  CANCELLED: { label: 'Attendance cancelled', variant: 'muted' },
}

/** /invite/:token : the guest's personal invitation. Opening it never answers for them. */
export function InvitePage() {
  usePageTitle('Your invitation')
  const token = useToken()
  const query = usePublicInvitation(token)
  const answer = useAnswer(token)

  const stateView = inviteStateView(query)
  if (stateView || !query.data) return stateView

  const { event, guest, rsvp_status: status, locked, household } = query.data
  const firstName = guest.name.split(/\s+/)[0] ?? guest.name
  const chip = CHIP[status]
  const family = household?.members.filter((member) => !member.is_me && member.can_answer) ?? []

  return (
    <>
      <header className="invite__hero">
        <div className="invite__eyebrow">You are invited to</div>
        <h1 className="invite__title">{event.name}</h1>
        <div className="invite__ornament" aria-hidden="true">
          <span />
          <svg width="10" height="10" viewBox="0 0 10 10">
            <path d="M5 0 L10 5 L5 10 L0 5 Z" fill="currentColor" />
          </svg>
          <span />
        </div>
      </header>

      <section className="invite__greeting">
        <h2 className="invite__name">Dear {firstName},</h2>
        <p className="invite__text">
          We would be honoured to celebrate with you. Please let us know if you can join us.
        </p>
      </section>

      <dl className="invite__details">
        <div>
          <dt>Date</dt>
          <dd>{formatEventDate(event.starts_at, event.timezone)}</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{formatEventTime(event.starts_at, event.timezone)}</dd>
        </div>
        {event.venue && (
          <div>
            <dt>Place</dt>
            <dd>{event.venue}</dd>
          </div>
        )}
      </dl>

      <section className="invite__card" aria-label="Your RSVP">
        <div className="invite__card-head">
          <h2 className="invite__label">Your RSVP</h2>
          <Badge variant={chip.variant}>{chip.label}</Badge>
        </div>
        <p className="invite__text">{message(status, firstName, locked)}</p>
        {answer.isError && <Alert>{errorMessage(answer.error)}</Alert>}
        {!locked && (
          <RsvpActions
            status={status}
            pending={answer.isPending}
            onAnswer={(next) => answer.mutate({ status: next })}
          />
        )}
      </section>

      {family.length > 0 && !locked && (
        <Link className="invite__link-card" to={paths.inviteFamily(token)}>
          <span>
            <strong>Answer for your family</strong>
            <span className="invite__text">
              {family.length === 1 ? family[0]?.name : `${family.length} people`} {family.length === 1 ? 'is' : 'are'}{' '}
              waiting for a reply from you.
            </span>
          </span>
          <span aria-hidden="true">›</span>
        </Link>
      )}

      <p className="invite__fine">
        This link is personal to you, so please don&apos;t share it. Opening it never confirms your attendance.
      </p>
    </>
  )
}

function message(status: RsvpStatus, name: string, locked: boolean): string {
  if (locked) return 'The event has started, so replies are now closed.'
  switch (status) {
    case 'PENDING':
      return 'You can change your answer at any time before the event begins.'
    case 'ATTENDING':
      return `Thank you, ${name}. We can't wait to celebrate with you. Plans changed? You can cancel until the event starts.`
    case 'NOT_ATTENDING':
      return "We're sorry you can't make it. If that changes, you can update your answer before the event begins."
    case 'CANCELLED':
      return 'Your seat has been released. You can still change your mind until the event begins.'
  }
}
