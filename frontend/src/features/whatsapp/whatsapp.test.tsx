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
const MESSAGES = [
  {
    id: 'm1',
    invitation_id: 'i1',
    guest_id: 'g1',
    guest_name: 'Sarah Haddad',
    phone_last4: '0123',
    sender_name: 'Omar',
    status: 'SENT',
    attempts: 1,
    last_error: '',
    queued_at: '2026-11-20T10:00:00Z',
    sent_at: '2026-11-20T10:00:05Z',
    resend_of_id: null,
  },
  {
    id: 'm2',
    invitation_id: 'i2',
    guest_id: 'g2',
    guest_name: 'Priya Menon',
    phone_last4: '6142',
    sender_name: 'Omar',
    status: 'FAILED',
    attempts: 1,
    last_error: 'Number is not on WhatsApp',
    queued_at: '2026-11-20T10:01:00Z',
    sent_at: null,
    resend_of_id: null,
  },
]
const SUMMARY = {
  total: 2,
  queued: 0,
  sent: 1,
  delivered: 0,
  failed: 1,
  senders: [
    { user_id: 'u1', name: 'Omar', sends_for: 'GROOM', is_default_sender: true, connected: false },
    { user_id: 'u2', name: 'Lina', sends_for: 'BRIDE', is_default_sender: false, connected: true },
  ],
}
const DISCONNECTED = { status: 'DISCONNECTED', phone_number: '', connected: false, last_connected_at: null }

function stubWhatsAppApi(role = 'OWNER', extra: Parameters<typeof stubApi>[0] = []) {
  return stubApi([
    ...extra,
    ['GET /api/v1/auth/me/', () => json(ME)],
    ['GET /api/v1/whatsapp/session/', () => json(DISCONNECTED)],
    ['GET /api/v1/events/e1/messages/summary/', () => json(SUMMARY)],
    ['GET /api/v1/events/e1/messages/', () => json(page(MESSAGES))],
    ['GET /api/v1/events/e1/', () => json({ ...EVENT, role })],
  ])
}

describe('WhatsApp page', () => {
  beforeEach(() => {
    document.cookie = 'csrftoken=test-token; path=/'
  })

  it('shows the log with masked numbers, the reason a message failed, and who can send', async () => {
    stubWhatsAppApi()
    renderApp('/events/e1/whatsapp')

    expect(await screen.findByText('Priya Menon')).toBeInTheDocument()
    expect(screen.getByText('Number is not on WhatsApp')).toBeInTheDocument()
    expect(screen.getByText('•• •••• 6142')).toBeInTheDocument()
    const senders = screen.getByRole('region', { name: 'Who sends' })
    expect(within(senders).getByText('Sends for Groom · Default sender')).toBeInTheDocument()
    expect(within(senders).getByText('Not connected')).toBeInTheDocument()
    expect(within(senders).getByText('Connected')).toBeInTheDocument()
  })

  it('retries every failed message in one click', async () => {
    const calls = stubWhatsAppApi('OWNER', [
      ['POST /api/v1/events/e1/messages/retry-failed/', () => json({ queued: 1, skipped: [] }, 201)],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/whatsapp')

    await user.click(await screen.findByRole('button', { name: 'Retry 1 failed' }))

    expect(await screen.findByText('Queued 1 message again.')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/retry-failed/'))).toBe(true)
  })

  it('resends one message by its invitation', async () => {
    const calls = stubWhatsAppApi('OWNER', [
      ['POST /api/v1/events/e1/messages/', () => json({ ...MESSAGES[1], id: 'm3', status: 'QUEUED' }, 201)],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/whatsapp')

    await user.click(await screen.findByRole('button', { name: 'Resend to Priya Menon' }))

    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ invitation_id: 'i2' }))
  })

  it('connects my number: sends the key once and clears it from the page', async () => {
    const calls = stubWhatsAppApi('OWNER', [
      [
        'PUT /api/v1/whatsapp/session/',
        () => json({ status: 'CONNECTED', phone_number: '+447700900123', connected: true, last_connected_at: null }),
      ],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/whatsapp')

    const key = await screen.findByLabelText('WaSender session API key')
    expect(key).toHaveAttribute('type', 'password')
    await user.type(screen.getByLabelText('Your WhatsApp number'), '+447700900123')
    await user.type(key, 'secret-session-key')
    await user.click(screen.getByRole('button', { name: 'Connect' }))

    await waitFor(() => {
      const put = calls.find((c) => c.method === 'PUT')
      expect(put?.body).toEqual({ phone_number: '+447700900123', api_key: 'secret-session-key' })
    })
    expect(screen.queryByDisplayValue('secret-session-key')).not.toBeInTheDocument()
  })

  it('shows the server’s reason when the key is refused', async () => {
    stubWhatsAppApi('OWNER', [
      [
        'PUT /api/v1/whatsapp/session/',
        () =>
          json(
            {
              code: 'validation_error',
              detail: 'Invalid input.',
              fields: { api_key: ['WaSender did not accept this API key.'] },
            },
            400,
          ),
      ],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/whatsapp')

    await user.type(await screen.findByLabelText('Your WhatsApp number'), '+447700900123')
    await user.type(screen.getByLabelText('WaSender session API key'), 'wrong-key-123')
    await user.click(screen.getByRole('button', { name: 'Connect' }))

    expect(await screen.findByText('WaSender did not accept this API key.')).toBeInTheDocument()
  })

  it('shows the connected number with a way to disconnect', async () => {
    stubWhatsAppApi('OWNER', [
      [
        'GET /api/v1/whatsapp/session/',
        () => json({ status: 'CONNECTED', phone_number: '+447700900123', connected: true, last_connected_at: null }),
      ],
    ])
    renderApp('/events/e1/whatsapp')

    const card = await screen.findByRole('region', { name: 'My WhatsApp number' })
    expect(await within(card).findByText('+447700900123')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Disconnect' })).toBeInTheDocument()
    expect(within(card).queryByLabelText('WaSender session API key')).not.toBeInTheDocument()
  })

  it('is read only for viewers', async () => {
    stubWhatsAppApi('VIEWER')
    renderApp('/events/e1/whatsapp')

    await screen.findByText('Priya Menon')
    expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Resend/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'My WhatsApp number' })).not.toBeInTheDocument()
  })
})
