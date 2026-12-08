import { screen, within } from '@testing-library/react'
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
const HOUSEHOLDS = [
  { id: 'h1', name: 'Haddad family', representative_id: 'g1', member_count: 2 },
  { id: 'h2', name: 'Nasser family', representative_id: null, member_count: 0 },
]
const DETAIL = {
  ...HOUSEHOLDS[0],
  members: [
    { id: 'g1', name: 'Sarah Haddad', age: 34, is_child: false, rsvp_status: 'ATTENDING' },
    { id: 'g2', name: 'Daniel Haddad', age: 9, is_child: true, rsvp_status: 'PENDING' },
  ],
}

function stubHouseholdsApi(extra: Parameters<typeof stubApi>[0] = []) {
  return stubApi([
    ...extra,
    ['GET /api/v1/auth/me/', () => json(ME)],
    ['GET /api/v1/events/e1/households/h1/', () => json(DETAIL)],
    ['GET /api/v1/events/e1/households/', () => json(page(HOUSEHOLDS))],
    ['GET /api/v1/events/e1/categories/', () => json(page([]))],
    ['GET /api/v1/events/e1/', () => json(EVENT)],
  ])
}

describe('Households page', () => {
  beforeEach(() => {
    document.cookie = 'csrftoken=test-token; path=/'
  })

  it('lists households and invites you to pick one', async () => {
    stubHouseholdsApi()
    renderApp('/events/e1/households')

    expect(await screen.findByText('Haddad family')).toBeInTheDocument()
    expect(screen.getByText('Nasser family')).toBeInTheDocument()
    expect(screen.getByText('Select a household to see its members.')).toBeInTheDocument()
  })

  it('shows the members, who is the representative and the household rules', async () => {
    stubHouseholdsApi()
    renderApp('/events/e1/households/h1')

    const detail = await screen.findByRole('region', { name: 'Household detail' })
    expect(await within(detail).findByText('Sarah Haddad')).toBeInTheDocument()
    expect(within(detail).getByText('Adult · Representative')).toBeInTheDocument()
    expect(within(detail).getByText('Child, age 9')).toBeInTheDocument()
    expect(within(detail).getByText(/Sarah Haddad is the representative/)).toBeInTheDocument()
  })

  it('filters the list as you type', async () => {
    stubHouseholdsApi()
    const user = userEvent.setup()
    renderApp('/events/e1/households')
    await screen.findByText('Haddad family')

    await user.type(screen.getByLabelText('Search households'), 'nass')

    expect(screen.queryByText('Haddad family')).not.toBeInTheDocument()
    expect(screen.getByText('Nasser family')).toBeInTheDocument()
  })

  it('only offers adults as representative', async () => {
    stubHouseholdsApi()
    const user = userEvent.setup()
    renderApp('/events/e1/households/h1')
    await user.click(await screen.findByRole('button', { name: 'Edit household' }))

    const dialog = await screen.findByRole('dialog')
    const options = within(within(dialog).getByLabelText('Representative')).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['No representative', 'Sarah Haddad'])
  })

  it('removes a member from the household without deleting the guest', async () => {
    const calls = stubHouseholdsApi([
      ['PATCH /api/v1/events/e1/guests/g2/', () => json({ id: 'g2', household_id: null })],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/households/h1')

    await user.click(await screen.findByRole('button', { name: 'Remove Daniel Haddad from household' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/They stay on the guest list/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))

    await vi.waitFor(() => {
      const patch = calls.find((c) => c.method === 'PATCH')
      expect(patch?.url).toBe('/api/v1/events/e1/guests/g2/')
      expect(patch?.body).toEqual({ household_id: null })
    })
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
  })
})
