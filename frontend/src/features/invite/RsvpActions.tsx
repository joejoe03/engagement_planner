import type { RsvpAnswer, RsvpStatus } from '@/api/types'
import { Button } from '@/components/ui'

interface RsvpActionsProps {
  status: RsvpStatus
  pending: boolean
  onAnswer: (answer: RsvpAnswer) => void
  /** Set when answering for someone else (a child): changes the wording. */
  forName?: string
}

/** The buttons that fit the current answer. Which changes are allowed is decided by the server too. */
export function RsvpActions({ status, pending, onAnswer, forName }: RsvpActionsProps) {
  const other = forName !== undefined
  // The accessible name starts with the visible text and says who it is for, so several
  // children on one page can be told apart.
  const button = (text: string, answer: RsvpAnswer, variant: 'primary' | 'secondary' | 'danger') => (
    <Button
      variant={variant}
      aria-label={other && !text.includes(forName) ? `${text} for ${forName}` : text}
      loading={pending}
      onClick={() => onAnswer(answer)}
    >
      {text}
    </Button>
  )

  switch (status) {
    case 'PENDING':
      return (
        <div className={other ? 'invite__actions invite__actions--row' : 'invite__actions'}>
          {button(other ? 'Attending' : 'Joyfully accept', 'ATTENDING', 'primary')}
          {button(other ? 'Not attending' : 'Respectfully decline', 'NOT_ATTENDING', 'secondary')}
        </div>
      )
    case 'ATTENDING':
      return (
        <div className="invite__actions">
          {button(other ? `Cancel ${forName}'s attendance` : 'Cancel my attendance', 'CANCELLED', 'danger')}
        </div>
      )
    case 'NOT_ATTENDING':
      return <div className="invite__actions">{button('Change to attending', 'ATTENDING', 'primary')}</div>
    case 'CANCELLED':
      return <div className="invite__actions">{button('Attend again', 'ATTENDING', 'primary')}</div>
  }
}
