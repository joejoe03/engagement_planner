import type { UseQueryResult } from '@tanstack/react-query'
import { errorMessage, isApiError } from '@/api/errors'
import type { PublicInvitation } from '@/api/types'
import { Alert, Button, Spinner } from '@/components/ui'

/** Loading and error screens shared by the guest pages. Returns null when the invitation is ready. */
export function inviteStateView(query: UseQueryResult<PublicInvitation>) {
  if (query.isPending) return <Spinner />
  if (query.isError) {
    if (isApiError(query.error) && query.error.code === 'invitation_not_found') {
      return (
        <div className="invite__card invite__card--center" role="alert">
          <h1 className="invite__title">This link isn&apos;t valid</h1>
          <p className="invite__text">
            It may have been replaced by a newer one. Please use the latest message you received, or ask the couple for
            a new link.
          </p>
        </div>
      )
    }
    return (
      <div className="stack">
        <Alert>{errorMessage(query.error)}</Alert>
        <Button onClick={() => void query.refetch()}>Try again</Button>
      </div>
    )
  }
  return null
}
