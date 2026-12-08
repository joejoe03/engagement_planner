import { screen, within } from '@testing-library/react'
import { renderApp } from '@/test/renderApp'
import { json, stubApi } from '@/test/stubApi'

const EVENT = {
  id: 'e1',
  name: 'Wedding',
  starts_at: '2099-03-20T18:00:00Z',
  venue: 'Rose Garden',
  timezone: 'UTC',
  created_by_id: 'u1',
  role: 'OWNER',
}
const ME = { user: { id: 'u1', username: 'omar', full_name: 'Omar', email: '' }, events: [] }
const DASHBOARD = {
  days_until: 108,
  guests: { total: 142, children: 9, attending: 87, pending: 41, not_attending: 11, cancelled: 3 },
  invitations: { sent: 112, viewed: 74, unsent_adults: 6 },
  sides: [
    { key: 'BRIDE', attending: 46, total: 71 },
    { key: 'GROOM', attending: 38, total: 63 },
    { key: 'OTHER', attending: 3, total: 8 },
  ],
  seating: {
    plan: {
      id: 'p1',
      name: 'Plan A',
      status: 'DRAFT',
      approved_by_name: '',
      approved_at: null,
      created_at: '2026-12-01T10:00:00Z',
    },
    confirmed: 87,
    seated: 83,
    unseated: 4,
    over_capacity: 1,
  },
  attention: [
    { key: 'failed_messages', count: 3 },
    { key: 'over_capacity', count: 1 },
    { key: 'unseated_confirmed', count: 4 },
    { key: 'unsent_invitations', count: 6 },
  ],
  activity: [
    {
      id: 'a1',
      created_at: new Date(Date.now() - 2 * 60_000).toISOString(),
      type: 'rsvp',
      action: 'rsvp.changed',
      actor_kind: 'GUEST',
      actor_name: '',
      detail: 'Status changed from PENDING to ATTENDING',
      target_label: 'Noor Aziz',
    },
  ],
}

function stubDashboard(data: unknown = DASHBOARD, role = 'OWNER') {
  return stubApi([
    ['GET /api/v1/auth/me/', () => json(ME)],
    ['GET /api/v1/events/e1/dashboard/', () => json(data)],
    ['GET /api/v1/events/e1/', () => json({ ...EVENT, role })],
  ])
}

describe('Dashboard page', () => {
  it('shows the headline numbers, RSVP progress and sides', async () => {
    stubDashboard()
    renderApp('/events/e1')

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    const days = (await screen.findByText('Days until the event')).parentElement as HTMLElement
    expect(within(days).getByText('108')).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: '87 attending, 41 pending, 11 not attending, 3 cancelled' }),
    ).toBeInTheDocument()
    expect(screen.getByText('46 of 71')).toBeInTheDocument()
    expect(screen.getByText('Both / neutral')).toBeInTheDocument()
  })

  it('lists what needs attention, each linking to where it is fixed', async () => {
    stubDashboard()
    renderApp('/events/e1')

    const panel = await screen.findByRole('region', { name: 'Needs attention' })
    expect(within(panel).getByRole('link', { name: /3\s*WhatsApp messages failed to send/ })).toHaveAttribute(
      'href',
      '/events/e1/whatsapp',
    )
    expect(within(panel).getByRole('link', { name: /1\s*Table is over capacity/ })).toHaveAttribute(
      'href',
      '/events/e1/seating',
    )
    expect(within(panel).getByRole('link', { name: /4\s*Confirmed guests have no seat/ })).toHaveAttribute(
      'href',
      '/events/e1/seating',
    )
    expect(within(panel).getByRole('link', { name: /6\s*Adults have not been sent an invitation/ })).toHaveAttribute(
      'href',
      '/events/e1/invitations',
    )
  })

  it('shows recent activity with a link to the audit log, and the seating summary', async () => {
    stubDashboard()
    renderApp('/events/e1')

    const activity = await screen.findByRole('region', { name: 'Recent activity' })
    expect(within(activity).getByText('Noor Aziz: Status changed from PENDING to ATTENDING')).toBeInTheDocument()
    expect(within(activity).getByRole('link', { name: 'View audit log' })).toHaveAttribute('href', '/events/e1/audit')
    const seating = screen.getByRole('region', { name: 'Seating status' })
    expect(within(seating).getByText('Draft, not approved')).toBeInTheDocument()
    expect(within(seating).getByText(/4 confirmed guests have no seat/)).toBeInTheDocument()
    expect(within(seating).getByRole('link', { name: 'Open seating plan' })).toHaveAttribute(
      'href',
      '/events/e1/seating',
    )
  })

  it('handles an event with nothing in it yet', async () => {
    stubDashboard({
      ...DASHBOARD,
      days_until: 0,
      guests: { total: 0, children: 0, attending: 0, pending: 0, not_attending: 0, cancelled: 0 },
      attention: [],
      activity: [],
      seating: { plan: null, confirmed: 0, seated: 0, unseated: 0, over_capacity: 0 },
    })
    renderApp('/events/e1')

    expect(await screen.findByText('Nothing needs attention right now.')).toBeInTheDocument()
    expect(screen.getByText('No activity yet.')).toBeInTheDocument()
    expect(screen.getByText(/No seating plan yet/)).toBeInTheDocument()
    expect(screen.getByText('Today')).toBeInTheDocument()
  })

  it('links to settings and hides "Add guest" from viewers', async () => {
    stubDashboard(DASHBOARD, 'VIEWER')
    renderApp('/events/e1')

    expect(await screen.findByRole('link', { name: 'Event settings' })).toHaveAttribute('href', '/events/e1/settings')
    expect(screen.queryByRole('link', { name: 'Add guest' })).not.toBeInTheDocument()
  })

  it('has a side menu with every section', async () => {
    stubDashboard()
    renderApp('/events/e1')

    const nav = await screen.findByRole('navigation', { name: 'Event' })
    for (const name of [
      'Dashboard',
      'Guests',
      'Households',
      'Invitations',
      'Seating plan',
      'WhatsApp',
      'Audit log',
      'Team',
    ]) {
      expect(within(nav).getByRole('link', { name })).toBeInTheDocument()
    }
  })
})
