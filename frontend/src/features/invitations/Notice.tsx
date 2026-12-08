import { Link } from 'react-router-dom'
import type { SkippedGuest } from '@/api/types'
import { Alert } from '@/components/ui'
import { SKIP_REASONS } from '@/lib/labels'

const SHOWN = 5

/** The result of a bulk action: what happened, and which guests were left out and why. */
export function Notice({
  text,
  skipped = [],
  link,
}: {
  text: string
  skipped?: SkippedGuest[]
  link?: { to: string; label: string }
}) {
  return (
    <Alert variant={skipped.length > 0 ? 'info' : 'success'}>
      <div>{text}</div>
      {skipped.length > 0 && (
        <div>
          {skipped.length} skipped:{' '}
          {skipped
            .slice(0, SHOWN)
            .map((s) => `${s.guest_name} (${SKIP_REASONS[s.reason] ?? s.reason})`)
            .join(', ')}
          {skipped.length > SHOWN && ` and ${skipped.length - SHOWN} more`}.
        </div>
      )}
      {link && <Link to={link.to}>{link.label}</Link>}
    </Alert>
  )
}
