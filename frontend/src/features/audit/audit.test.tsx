import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '@/test/renderApp'
import { json, page, stubApi } from '@/test/stubApi'

const EVENT = {
  id: 'e1',
  name: 'Wedding',
  starts_at: '2099-03-20T18:00:00Z',
  venue: '',
  timezone: 'UTC',
  created_by_id: 'u1',
  role: 'VIEWER',
}
const ME = { user: { id: 'u1', username: 'omar', full_name: 'Omar', email: '' }, events: [] }
const ENTRIES = [
  {
    id: 'a1',
    created_at: '2026-12-02T14:03:00Z',
    type: 'rsvp',
    action: 'rsvp.changed',
    actor_kind: 'GUEST',
    actor_name: '',
    detail: 'Status changed from PENDING to ATTENDING',
    target_label: 'Noor Aziz',
  },
  {
    id: 'a2',
    created_at: '2026-12-02T13:51:00Z',
    type: 'whatsapp',
    action: 'whatsapp.failed',
    actor_kind: 'SYSTEM',
    actor_name: '',
    detail: 'Message failed: number is not on WhatsApp',
    target_label: 'Priya Menon',
  },
  {
    id: 'a3',
    created_at: '2026-12-01T16:05:00Z',
    type: 'seating',
    action: 'seating.moved',
    actor_kind: 'USER',
    actor_name: 'Planner',
    detail: 'Moved from Table 3 to Table 4',
    target_label: 'Grace Lin',
  },
]
const MEMBERS = [
  {
    id: 'm1',
    user: { id: 'u1', username: 'omar', full_name: 'Omar', email: '' },
    role: 'OWNER',
    sends_for: '',
    is_default_sender: true,
  },
  {
    id: 'm2',
    user: { id: 'u2', username: 'lina', full_name: 'Lina', email: '' },
    role: 'EDITOR',
    sends_for: 'BRIDE',
    is_default_sender: false,
  },
]

function stubAudit() {
  return stubApi([
    ['GET /api/v1/auth/me/', () => json(ME)],
    ['GET /api/v1/events/e1/audit/', () => json(page(ENTRIES, 1206))],
    ['GET /api/v1/events/e1/members/', () => json(page(MEMBERS))],
    ['GET /api/v1/events/e1/', () => json(EVENT)],
  ])
}

const auditUrls = (calls: { url: string }[]) =>
  calls.filter((c) => c.url.includes('/audit/')).map((c) => new URL(c.url, 'http://x'))

describe('Audit log page', () => {
  it('shows who did what, with guests and the system named as such', async () => {
    stubAudit()
    renderApp('/events/e1/audit')

    const table = await screen.findByRole('table', { name: 'Audit log' })
    const rows = within(table).getAllByRole('row')
    expect(within(rows[1] as HTMLElement).getByText('Guest (via link)')).toBeInTheDocument()
    expect(within(rows[1] as HTMLElement).getByText('RSVP')).toBeInTheDocument()
    expect(within(rows[1] as HTMLElement).getByText('Status changed from PENDING to ATTENDING')).toBeInTheDocument()
    expect(within(rows[1] as HTMLElement).getByText('Noor Aziz')).toBeInTheDocument()
    expect(within(rows[2] as HTMLElement).getByText('System')).toBeInTheDocument()
    expect(within(rows[3] as HTMLElement).getByText('Planner')).toBeInTheDocument()
    expect(screen.getByText('Showing 3 of 1206 entries')).toBeInTheDocument()
    expect(screen.getByText("Entries can't be edited or deleted.")).toBeInTheDocument()
  })

  it('starts with the last 7 days and sends each filter to the server', async () => {
    const calls = stubAudit()
    const user = userEvent.setup()
    renderApp('/events/e1/audit')
    await screen.findByRole('table', { name: 'Audit log' })

    expect(auditUrls(calls)[0]?.searchParams.get('days')).toBe('7')

    await user.selectOptions(screen.getByLabelText('Event type'), 'seating')
    await user.selectOptions(screen.getByLabelText('Actor'), 'Lina')
    await user.selectOptions(screen.getByLabelText('Date range'), 'All time')

    await waitFor(() => {
      const last = auditUrls(calls).at(-1)
      expect(last?.searchParams.get('type')).toBe('seating')
      expect(last?.searchParams.get('actor')).toBe('u2')
      expect(last?.searchParams.has('days')).toBe(false)
    })
  })

  it('offers guests, the system and each team member as actors', async () => {
    stubAudit()
    renderApp('/events/e1/audit')

    const actor = await screen.findByLabelText('Actor')
    await waitFor(() => expect(within(actor).getByRole('option', { name: 'Lina' })).toBeInTheDocument())
    expect(
      within(actor)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Any actor', 'Guest (via link)', 'System', 'Omar', 'Lina'])
  })

  it('exports the current filters as a plain download link and has no edit controls', async () => {
    stubAudit()
    const user = userEvent.setup()
    renderApp('/events/e1/audit')
    await screen.findByRole('table', { name: 'Audit log' })

    await user.selectOptions(screen.getByLabelText('Event type'), 'rsvp')
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Export CSV' })).toHaveAttribute(
        'href',
        '/api/v1/events/e1/audit/export/?type=rsvp&days=7',
      ),
    )
    expect(screen.queryByRole('button', { name: /delete|edit/i })).not.toBeInTheDocument()
  })
})
