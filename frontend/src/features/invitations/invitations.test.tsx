import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '@/test/renderApp'
import { json, page, stubApi } from '@/test/stubApi'

const EVENT = {
  id: 'e1',
  name: 'Wedding',
  starts_at: '2027-03-20T18:00:00Z',
  venue: '',
  timezone: 'UTC',
  created_by_id: 'u1',
  role: 'OWNER',
}
const ME = { user: { id: 'u1', username: 'omar', full_name: 'Omar', email: '' }, events: [] }
const ROWS = [
  {
    id: 'i1',
    guest_id: 'g1',
    guest_name: 'Sarah Haddad',
    sender_id: 'u1',
    sender_name: 'Omar',
    status: 'VIEWED',
    token_hint: '9f2c',
    sent_at: '2026-11-20T10:00:00Z',
    viewed_at: '2026-11-21T10:00:00Z',
    created_at: '2026-11-19T10:00:00Z',
  },
  {
    id: 'i2',
    guest_id: 'g2',
    guest_name: 'Karim Nasser',
    sender_id: 'u1',
    sender_name: 'Omar',
    status: 'REVOKED',
    token_hint: '7a03',
    sent_at: null,
    viewed_at: null,
    created_at: '2026-11-19T10:00:00Z',
  },
]
const SUMMARY = { total: 2, active: 1, sent: 1, viewed: 1, revoked: 1, missing: 3 }

function stubInvitationsApi(role = 'OWNER', extra: Parameters<typeof stubApi>[0] = []) {
  return stubApi([
    ...extra,
    ['GET /api/v1/auth/me/', () => json(ME)],
    ['GET /api/v1/events/e1/invitations/summary/', () => json(SUMMARY)],
    ['GET /api/v1/events/e1/invitations/', () => json(page(ROWS))],
    ['GET /api/v1/events/e1/', () => json({ ...EVENT, role })],
  ])
}

describe('Invitations page', () => {
  beforeEach(() => {
    document.cookie = 'csrftoken=test-token; path=/'
  })

  it('shows the numbers and one row per link, with only the end of each token', async () => {
    stubInvitationsApi()
    renderApp('/events/e1/invitations')

    expect(await screen.findByText('Sarah Haddad')).toBeInTheDocument()
    expect(screen.getByText('••••9f2c')).toBeInTheDocument()
    expect(screen.getByText('Viewed', { selector: '.badge' })).toBeInTheDocument()
    expect(screen.getByText('Revoked', { selector: '.badge' })).toBeInTheDocument()
    const tile = screen.getByText('Active links').parentElement as HTMLElement
    expect(within(tile).getByText('1')).toBeInTheDocument()
  })

  it('creates the missing links', async () => {
    const calls = stubInvitationsApi('OWNER', [
      ['POST /api/v1/events/e1/invitations/generate/', () => json({ created: 3, skipped: [] }, 201)],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/invitations')

    await user.click(await screen.findByRole('button', { name: 'Create 3 missing links' }))

    expect(await screen.findByText('Created 3 links.')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/invitations/generate/'))).toBe(true)
  })

  it('queues unsent invitations and says who was skipped and why', async () => {
    stubInvitationsApi('OWNER', [
      [
        'POST /api/v1/events/e1/messages/send/',
        () =>
          json(
            { queued: 2, skipped: [{ guest_id: 'g9', guest_name: 'Lena Okafor', reason: 'sender_not_connected' }] },
            201,
          ),
      ],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/invitations')

    await user.click(await screen.findByRole('button', { name: 'Send unsent invitations' }))

    expect(await screen.findByText(/Queued 2 invitations/)).toBeInTheDocument()
    expect(screen.getByText(/Lena Okafor \(the sender hasn't connected a WhatsApp number\)/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the message log' })).toHaveAttribute('href', '/events/e1/whatsapp')
  })

  it('shows a guest’s personal link only when asked for it', async () => {
    const calls = stubInvitationsApi('OWNER', [
      ['GET /api/v1/events/e1/invitations/i1/link/', () => json({ url: 'http://localhost:5173/invite/abc123' })],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/invitations')

    expect(calls.some((c) => c.url.includes('/link/'))).toBe(false)
    await user.click(await screen.findByRole('button', { name: 'Show link for Sarah Haddad' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText('Personal link')).toHaveValue('http://localhost:5173/invite/abc123')
  })

  it('asks before revoking a link', async () => {
    const calls = stubInvitationsApi('OWNER', [
      ['POST /api/v1/events/e1/invitations/i1/revoke/', () => json({ ...ROWS[0], status: 'REVOKED' })],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/invitations')

    await user.click(await screen.findByRole('button', { name: 'Revoke link for Sarah Haddad' }))
    const dialog = await screen.findByRole('dialog')
    expect(calls.some((c) => c.url.includes('/revoke/'))).toBe(false)
    await user.click(within(dialog).getByRole('button', { name: 'Revoke link' }))

    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/i1/revoke/'))).toBe(true))
  })

  it('does not offer revoked links the actions that no longer make sense', async () => {
    stubInvitationsApi()
    renderApp('/events/e1/invitations')

    await screen.findByText('Karim Nasser')
    expect(screen.queryByRole('button', { name: 'Show link for Karim Nasser' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Revoke link for Karim Nasser' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Regenerate link for Karim Nasser' })).toBeInTheDocument()
  })

  it('is read only for viewers', async () => {
    stubInvitationsApi('VIEWER')
    renderApp('/events/e1/invitations')

    await screen.findByText('Sarah Haddad')
    expect(screen.queryByRole('button', { name: 'Send unsent invitations' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show link/ })).not.toBeInTheDocument()
  })
})
