import { Link } from 'react-router-dom'
import { errorMessage } from '@/api/errors'
import { Alert, Avatar, Badge } from '@/components/ui'
import { formatEventDay } from '@/lib/datetime'
import { RSVP_BADGE, RSVP_LABELS } from '@/lib/labels'
import { paths } from '@/lib/paths'
import { usePageTitle } from '@/lib/usePageTitle'
import { inviteStateView } from './InviteState'
import { RsvpActions } from './RsvpActions'
import { useAnswer, usePublicInvitation, useToken } from './usePublicInvitation'

/** /invite/:token/family : the household's RSVPs, answered one person at a time. */
export function FamilyPage() {
  usePageTitle("Your family's RSVPs")
  const token = useToken()
  const query = usePublicInvitation(token)
  const answer = useAnswer(token)

  const stateView = inviteStateView(query)
  if (stateView || !query.data) return stateView

  const { event, household, locked } = query.data
  const members = household?.members ?? []

  return (
    <>
      <div className="invite__band">
        <Link className="invite__back" to={paths.invite(token)}>
          ‹ Back to my invitation
        </Link>
        <h1 className="invite__title invite__title--left">Your family&apos;s RSVPs</h1>
        <p className="invite__text">Everyone responds individually, so each person gets their own seat.</p>
      </div>

      {answer.isError && <Alert>{errorMessage(answer.error)}</Alert>}

      <ul className="invite__members">
        {members.map((member) => (
          <li key={member.id} className="invite__card invite__member">
            <div className="invite__member-head">
              <Avatar name={member.name} tone={member.is_child ? 'sand' : 'green'} />
              <div className="invite__member-main">
                <div className="invite__member-name">{member.is_me ? `${member.name} (you)` : member.name}</div>
                <div className="invite__sub">{member.is_child ? `Child, age ${member.age}` : 'Adult'}</div>
              </div>
              <Badge variant={RSVP_BADGE[member.rsvp_status]}>{RSVP_LABELS[member.rsvp_status]}</Badge>
            </div>
            {member.can_answer && (
              <RsvpActions
                status={member.rsvp_status}
                pending={answer.isPending}
                forName={member.is_me ? undefined : member.name}
                onAnswer={(next) => answer.mutate({ status: next, guestId: member.id })}
              />
            )}
          </li>
        ))}
      </ul>

      <p className="invite__fine">
        {locked
          ? 'The event has started, so responses are locked.'
          : `You can change any response until the event starts on ${formatEventDay(event.starts_at, event.timezone)}. After that, responses are locked.`}
      </p>
    </>
  )
}
