import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '@/api/errors'
import { getMessageSummary, listMessages, retryFailed, sendInvitation, type MessageFilters } from '@/api/messages'
import { queryKeys } from '@/api/queryKeys'
import type { MessageStatus, QueueResult, WhatsAppMessage } from '@/api/types'
import { Alert, Badge, Button, EmptyState, PageHeader, Pagination, Spinner, StatTile } from '@/components/ui'
import { useEvent } from '@/features/events/useEvent'
import { Notice } from '@/features/invitations/Notice'
import { formatEventDay, formatWhen } from '@/lib/datetime'
import { MESSAGE_BADGE, MESSAGE_LABELS, MESSAGE_STATUSES, SIDE_LABELS } from '@/lib/labels'
import { useDebouncedValue } from '@/lib/useDebouncedValue'
import { usePageTitle } from '@/lib/usePageTitle'
import { ConnectCard } from './ConnectCard'

/** While messages are waiting, look again every few seconds so progress shows up by itself. */
const POLL_MS = 5000

export function WhatsAppPage() {
  usePageTitle('WhatsApp')
  const event = useEvent()
  const queryClient = useQueryClient()
  const canEdit = event.role === 'OWNER' || event.role === 'EDITOR'

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<MessageStatus | ''>('')
  const [page, setPage] = useState(1)
  const [notice, setNotice] = useState<{
    text: string
    skipped?: QueueResult['skipped']
  } | null>(null)

  const debouncedSearch = useDebouncedValue(search.trim())
  const filters: MessageFilters = { search: debouncedSearch, status }

  const summary = useQuery({
    queryKey: queryKeys.messageSummary(event.id),
    queryFn: () => getMessageSummary(event.id),
    refetchInterval: (query) => ((query.state.data?.queued ?? 0) > 0 ? POLL_MS : false),
  })
  const waiting = (summary.data?.queued ?? 0) > 0
  const messages = useQuery({
    queryKey: queryKeys.messageList(event.id, filters, page),
    queryFn: () => listMessages(event.id, filters, page),
    placeholderData: keepPreviousData,
    refetchInterval: waiting ? POLL_MS : false,
  })

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.messages(event.id) }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.invitations(event.id),
      }),
    ])

  const retry = useMutation({
    mutationFn: () => retryFailed(event.id),
    onSuccess: async (result) => {
      setNotice({
        text:
          result.queued === 0
            ? 'Nothing was queued.'
            : `Queued ${result.queued} message${result.queued === 1 ? '' : 's'} again.`,
        skipped: result.skipped,
      })
      await refresh()
    },
  })
  const resend = useMutation({
    mutationFn: (message: WhatsAppMessage) => sendInvitation(event.id, message.invitation_id),
    onSuccess: async (_data, message) => {
      setNotice({
        text: `Queued the invitation for ${message.guest_name} again.`,
      })
      await refresh()
    },
  })

  const failed = summary.data?.failed ?? 0
  const stat = (value?: number) => value ?? '–'
  const error = retry.error ?? resend.error

  return (
    <>
      <PageHeader
        eyebrow={`${event.name} · ${formatEventDay(event.starts_at, event.timezone)}`}
        title="WhatsApp"
        actions={
          canEdit &&
          failed > 0 && (
            <Button
              variant="primary"
              loading={retry.isPending}
              onClick={() => {
                resend.reset()
                setNotice(null)
                retry.mutate()
              }}
            >
              {`Retry ${failed} failed`}
            </Button>
          )
        }
      />

      <div className="stats">
        <StatTile label="Queued" value={stat(summary.data?.queued)} tone="muted" />
        <StatTile label="Sent" value={stat(summary.data?.sent)} />
        <StatTile label="Failed" value={stat(summary.data?.failed)} tone="danger" />
      </div>

      {error != null && <Alert>{errorMessage(error)}</Alert>}
      {notice && <Notice text={notice.text} skipped={notice.skipped} />}
      {summary.data && summary.data.queued > 0 && (
        <Alert variant="info">
          {summary.data.queued} message
          {summary.data.queued === 1 ? ' is' : 's are'} waiting. They are sent by{' '}
          <code>python manage.py send_messages</code>, at most 10 a minute per number.
        </Alert>
      )}

      <div className="panes panes--wide-left">
        <section className="stack" aria-label="Message log">
          <div className="filters">
            <input
              className="field__control filters__search"
              type="search"
              aria-label="Search messages"
              placeholder="Search by guest"
              value={search}
              maxLength={100}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
            <select
              className="field__control"
              aria-label="Message status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as MessageStatus | '')
                setPage(1)
              }}
            >
              <option value="">Any status</option>
              {MESSAGE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {MESSAGE_LABELS[s]}
                </option>
              ))}
            </select>
          </div>

          {messages.isPending && <Spinner />}
          {messages.isError && <Alert>{errorMessage(messages.error)}</Alert>}
          {messages.data && messages.data.count === 0 && (
            <EmptyState>
              {debouncedSearch || status
                ? 'No messages match these filters.'
                : 'No messages yet. Send invitations from the Invitations page.'}
            </EmptyState>
          )}

          {messages.data && messages.data.count > 0 && (
            <div className="table-wrap">
              <table className="table">
                <caption className="visually-hidden">Message log</caption>
                <thead>
                  <tr>
                    <th scope="col">Guest</th>
                    <th scope="col">Phone</th>
                    <th scope="col">From</th>
                    <th scope="col">Status</th>
                    <th scope="col">Tries</th>
                    <th scope="col">Queued</th>
                    <th scope="col">
                      <span className="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {messages.data.results.map((message) => (
                    <tr key={message.id}>
                      <td>
                        <div className="person__name">{message.guest_name}</div>
                        {message.last_error && (
                          <div className="person__sub person__sub--error">{message.last_error}</div>
                        )}
                      </td>
                      <td>•• •••• {message.phone_last4}</td>
                      <td>{message.sender_name}</td>
                      <td>
                        <Badge variant={MESSAGE_BADGE[message.status]}>{MESSAGE_LABELS[message.status]}</Badge>
                      </td>
                      <td>{message.attempts}</td>
                      <td>{formatWhen(message.queued_at)}</td>
                      <td>
                        {canEdit && (message.status === 'FAILED' || message.status === 'SENT') && (
                          <Button
                            size="small"
                            variant="ghost"
                            aria-label={`Resend to ${message.guest_name}`}
                            onClick={() => {
                              retry.reset()
                              setNotice(null)
                              resend.mutate(message)
                            }}
                          >
                            Resend
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="table-footer">
                <span>
                  Showing {messages.data.results.length} of {messages.data.count} messages
                </span>
                <span>Each resend adds a new line. Nothing is deleted.</span>
              </div>
            </div>
          )}

          {messages.data && <Pagination page={page} count={messages.data.count} onChange={setPage} />}
        </section>

        <aside className="stack" aria-label="Senders">
          {canEdit && <ConnectCard eventId={event.id} />}
          <section className="card side-card" aria-label="Who sends">
            <h2>Who sends</h2>
            {summary.data && summary.data.senders.length === 0 && (
              <p className="note">No sender is set. Choose who sends for each side on the Team page.</p>
            )}
            <ul className="plain-list">
              {summary.data?.senders.map((sender) => (
                <li key={sender.user_id} className="list-line">
                  <span>
                    <strong>{sender.name}</strong>
                    <span className="person__sub">
                      {[
                        sender.sends_for && `Sends for ${SIDE_LABELS[sender.sends_for]}`,
                        sender.is_default_sender && 'Default sender',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <Badge variant={sender.connected ? 'success' : 'warning'}>
                    {sender.connected ? 'Connected' : 'Not connected'}
                  </Badge>
                </li>
              ))}
            </ul>
          </section>
          <section className="card side-card" aria-label="Sending rules">
            <h2>Sending rules</h2>
            <ul className="plain-list plain-list--bullets">
              <li>Each number sends at most 10 messages a minute.</li>
              <li>A failed message is never retried on its own. Check the reason, then resend.</li>
              <li>Messages go out from the sender&apos;s own number.</li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  )
}
