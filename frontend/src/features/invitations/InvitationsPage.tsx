import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '@/api/errors'
import {
  createMissingLinks,
  getInvitationLink,
  getInvitationSummary,
  listInvitations,
  regenerateInvitation,
  revokeInvitation,
  type InvitationFilters,
} from '@/api/invitations'
import { sendInvitation, sendUnsent } from '@/api/messages'
import { queryKeys } from '@/api/queryKeys'
import type { Invitation, InvitationStatus, QueueResult } from '@/api/types'
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Pagination,
  Spinner,
  StatTile,
} from '@/components/ui'
import { useEvent } from '@/features/events/useEvent'
import { formatEventDay, formatWhen } from '@/lib/datetime'
import { INVITATION_BADGE, INVITATION_LABELS, INVITATION_STATUSES } from '@/lib/labels'
import { paths } from '@/lib/paths'
import { useDebouncedValue } from '@/lib/useDebouncedValue'
import { usePageTitle } from '@/lib/usePageTitle'
import { LinkDialog } from './LinkDialog'
import { Notice } from './Notice'

type Pending = { kind: 'regenerate' | 'revoke'; invitation: Invitation } | null

export function InvitationsPage() {
  usePageTitle('Invitations')
  const event = useEvent()
  const queryClient = useQueryClient()
  const canEdit = event.role === 'OWNER' || event.role === 'EDITOR'

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<InvitationStatus | ''>('')
  const [page, setPage] = useState(1)
  const [confirm, setConfirm] = useState<Pending>(null)
  const [link, setLink] = useState<{ guestName: string; url: string } | null>(null)
  const [notice, setNotice] = useState<{
    text: string
    skipped?: QueueResult['skipped']
    showLog?: boolean
  } | null>(null)

  const debouncedSearch = useDebouncedValue(search.trim())
  const filters: InvitationFilters = { search: debouncedSearch, status }

  const invitations = useQuery({
    queryKey: queryKeys.invitationList(event.id, filters, page),
    queryFn: () => listInvitations(event.id, filters, page),
    placeholderData: keepPreviousData,
  })
  const summary = useQuery({
    queryKey: queryKeys.invitationSummary(event.id),
    queryFn: () => getInvitationSummary(event.id),
  })

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.invitations(event.id),
      }),
      queryClient.invalidateQueries({ queryKey: queryKeys.messages(event.id) }),
    ])

  const createLinks = useMutation({
    mutationFn: () => createMissingLinks(event.id),
    onSuccess: async (result) => {
      setNotice({
        text: result.created === 1 ? 'Created 1 link.' : `Created ${result.created} links.`,
        skipped: result.skipped,
      })
      await refresh()
    },
  })
  const sendAll = useMutation({
    mutationFn: () => sendUnsent(event.id),
    onSuccess: async (result) => {
      setNotice({
        text:
          result.queued === 0
            ? 'Nothing to send: every invitation has been sent already.'
            : `Queued ${result.queued} invitation${result.queued === 1 ? '' : 's'}. They go out at 10 a minute per number.`,
        skipped: result.skipped,
        showLog: result.queued > 0,
      })
      await refresh()
    },
  })
  const sendOne = useMutation({
    mutationFn: (invitation: Invitation) => sendInvitation(event.id, invitation.id),
    onSuccess: async (_message, invitation) => {
      setNotice({
        text: `Queued the invitation for ${invitation.guest_name}.`,
        showLog: true,
      })
      await refresh()
    },
  })
  const getLink = useMutation({
    mutationFn: (invitation: Invitation) => getInvitationLink(event.id, invitation.id),
    onSuccess: (data, invitation) => setLink({ guestName: invitation.guest_name, url: data.url }),
  })
  const change = useMutation({
    mutationFn: ({ kind, invitation }: NonNullable<Pending>) =>
      kind === 'revoke' ? revokeInvitation(event.id, invitation.id) : regenerateInvitation(event.id, invitation.id),
    onSuccess: refresh,
    onSettled: () => setConfirm(null),
  })

  const error = createLinks.error ?? sendAll.error ?? sendOne.error ?? getLink.error ?? change.error
  const clearMessages = () => {
    createLinks.reset()
    sendAll.reset()
    sendOne.reset()
    getLink.reset()
    change.reset()
    setNotice(null)
  }
  const filterChange = (apply: () => void) => {
    apply()
    setPage(1)
  }
  const missing = summary.data?.missing ?? 0
  const stat = (value?: number) => value ?? '–'

  return (
    <>
      <PageHeader
        eyebrow={`${event.name} · ${formatEventDay(event.starts_at, event.timezone)}`}
        title="Invitations"
        actions={
          canEdit && (
            <>
              {missing > 0 && (
                <Button
                  loading={createLinks.isPending}
                  onClick={() => {
                    clearMessages()
                    createLinks.mutate()
                  }}
                >
                  {`Create ${missing} missing link${missing === 1 ? '' : 's'}`}
                </Button>
              )}
              <Button
                variant="primary"
                loading={sendAll.isPending}
                onClick={() => {
                  clearMessages()
                  sendAll.mutate()
                }}
              >
                Send unsent invitations
              </Button>
            </>
          )
        }
      />

      <div className="stats">
        <StatTile label="Active links" value={stat(summary.data?.active)} tone="success" />
        <StatTile label="Sent" value={stat(summary.data?.sent)} />
        <StatTile label="Viewed" value={stat(summary.data?.viewed)} tone="success" />
        <StatTile label="Revoked" value={stat(summary.data?.revoked)} tone="danger" />
      </div>

      {error != null && <Alert>{errorMessage(error)}</Alert>}
      {notice && (
        <Notice
          text={notice.text}
          skipped={notice.skipped}
          link={
            notice.showLog
              ? {
                  to: paths.eventWhatsApp(event.id),
                  label: 'See the message log',
                }
              : undefined
          }
        />
      )}

      <div className="filters">
        <input
          className="field__control filters__search"
          type="search"
          aria-label="Search invitations"
          placeholder="Search by guest"
          value={search}
          maxLength={100}
          onChange={(e) => filterChange(() => setSearch(e.target.value))}
        />
        <select
          className="field__control"
          aria-label="Link status"
          value={status}
          onChange={(e) => filterChange(() => setStatus(e.target.value as InvitationStatus | ''))}
        >
          <option value="">Any status</option>
          {INVITATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {INVITATION_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {invitations.isPending && <Spinner />}
      {invitations.isError && <Alert>{errorMessage(invitations.error)}</Alert>}
      {invitations.data && invitations.data.count === 0 && (
        <EmptyState>
          {debouncedSearch || status
            ? 'No invitations match these filters.'
            : canEdit
              ? 'No links yet. Adult guests get a personal link; use "Create missing links" or send the invitations.'
              : 'No links yet.'}
        </EmptyState>
      )}

      {invitations.data && invitations.data.count > 0 && (
        <div className="table-wrap">
          <table className="table">
            <caption className="visually-hidden">Invitation links</caption>
            <thead>
              <tr>
                <th scope="col">Guest</th>
                <th scope="col">Token</th>
                <th scope="col">Link</th>
                <th scope="col">Sent</th>
                <th scope="col">Viewed</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {invitations.data.results.map((invitation) => {
                const revoked = invitation.status === 'REVOKED'
                return (
                  <tr key={invitation.id}>
                    <td>
                      <div className="person__name">{invitation.guest_name}</div>
                      <div className="person__sub">Sent by {invitation.sender_name}</div>
                    </td>
                    <td className="mono">••••{invitation.token_hint}</td>
                    <td>
                      <Badge variant={INVITATION_BADGE[invitation.status]}>
                        {INVITATION_LABELS[invitation.status]}
                      </Badge>
                    </td>
                    <td>{formatWhen(invitation.sent_at)}</td>
                    <td>{invitation.viewed_at ? formatWhen(invitation.viewed_at) : 'Not yet'}</td>
                    <td>
                      {canEdit && (
                        <div className="row-actions">
                          {!revoked && (
                            <>
                              <Button
                                size="small"
                                variant="ghost"
                                aria-label={`Show link for ${invitation.guest_name}`}
                                onClick={() => {
                                  clearMessages()
                                  getLink.mutate(invitation)
                                }}
                              >
                                Link
                              </Button>
                              <Button
                                size="small"
                                variant="ghost"
                                aria-label={`${invitation.sent_at ? 'Resend' : 'Send'} invitation to ${invitation.guest_name}`}
                                onClick={() => {
                                  clearMessages()
                                  sendOne.mutate(invitation)
                                }}
                              >
                                {invitation.sent_at ? 'Resend' : 'Send'}
                              </Button>
                            </>
                          )}
                          <Button
                            size="small"
                            variant="ghost"
                            aria-label={`Regenerate link for ${invitation.guest_name}`}
                            onClick={() => {
                              clearMessages()
                              setConfirm({ kind: 'regenerate', invitation })
                            }}
                          >
                            Regenerate
                          </Button>
                          {!revoked && (
                            <Button
                              size="small"
                              variant="ghost"
                              aria-label={`Revoke link for ${invitation.guest_name}`}
                              onClick={() => {
                                clearMessages()
                                setConfirm({ kind: 'revoke', invitation })
                              }}
                            >
                              Revoke
                            </Button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="table-footer">
            <span>
              Showing {invitations.data.results.length} of {invitations.data.count} invitations
            </span>
            <span>Opening a link never changes an RSVP. Children use their parent&apos;s link.</span>
          </div>
        </div>
      )}

      {invitations.data && <Pagination page={page} count={invitations.data.count} onChange={setPage} />}

      <LinkDialog guestName={link?.guestName ?? null} url={link?.url ?? ''} onClose={() => setLink(null)} />
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === 'revoke' ? 'Revoke this link?' : 'Regenerate this link?'}
        confirmLabel={confirm?.kind === 'revoke' ? 'Revoke link' : 'Regenerate link'}
        pending={change.isPending}
        onConfirm={() => confirm && change.mutate(confirm)}
        onClose={() => setConfirm(null)}
      >
        {confirm?.kind === 'revoke' ? (
          <p>{confirm.invitation.guest_name}&apos;s link stops working straight away. Their answer is kept.</p>
        ) : (
          <p>
            {confirm?.invitation.guest_name} gets a brand new link and the old one stops working. The invitation will
            count as not sent, so send it again.
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}
