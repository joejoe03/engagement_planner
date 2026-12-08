import { fireEvent, screen, waitFor, within } from '@testing-library/react'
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
  role: 'OWNER',
}
const ME = { user: { id: 'u1', username: 'omar', full_name: 'Omar', email: '' }, events: [] }

const PLAN = {
  id: 'p1',
  name: 'Plan A',
  status: 'DRAFT',
  approved_by_name: '',
  approved_at: null,
  created_at: '2026-12-01T10:00:00Z',
}
const PLANS = [{ id: 'p1', name: 'Plan A', status: 'DRAFT', seated: 2, created_at: PLAN.created_at }]

function board(overrides: Record<string, unknown> = {}, plan: Record<string, unknown> = {}) {
  return {
    plan: { ...PLAN, ...plan },
    tables: [
      {
        id: 't1',
        name: 'Table 1',
        label: "Bride's family",
        capacity: 2,
        guests: [
          { id: 'g1', name: 'Sarah Haddad', is_child: false, household_id: 'h1' },
          { id: 'g2', name: 'Daniel Haddad', is_child: true, household_id: 'h1' },
        ],
      },
      { id: 't2', name: 'Table 2', label: 'Friends', capacity: 8, guests: [] },
    ],
    unseated: [{ id: 'g3', name: 'Noor Aziz', is_child: false, household_id: null, household_name: '' }],
    stats: { confirmed: 3, seated: 2, unseated: 1, over_capacity: 0 },
    ...overrides,
  }
}

function stubSeating(data = board(), role = 'OWNER', extra: Parameters<typeof stubApi>[0] = []) {
  return stubApi([
    ...extra,
    ['GET /api/v1/auth/me/', () => json(ME)],
    ['GET /api/v1/events/e1/seating/plans/p1/', () => json(data)],
    ['GET /api/v1/events/e1/seating/plans/', () => json(page(PLANS))],
    ['GET /api/v1/events/e1/', () => json({ ...EVENT, role })],
  ])
}

const posts = (calls: { method: string; url: string; body: unknown }[], suffix: string) =>
  calls.filter((c) => c.method === 'POST' && c.url.endsWith(suffix))

describe('Seating page', () => {
  beforeEach(() => {
    document.cookie = 'csrftoken=test-token; path=/'
  })

  it('shows the plan: unseated confirmed guests, and each table with its seats', async () => {
    stubSeating()
    renderApp('/events/e1/seating')

    expect(await screen.findByText('Draft, not approved', { selector: '.badge' })).toBeInTheDocument()
    const unseated = screen.getByRole('region', { name: 'Unseated guests' })
    expect(within(unseated).getByText('Noor Aziz')).toBeInTheDocument()
    expect(within(unseated).getByText('1 of 3 confirmed')).toBeInTheDocument()
    const table = screen.getByRole('region', { name: 'Table 1' })
    expect(within(table).getByText('2 / 2')).toBeInTheDocument()
    expect(within(table).getByText("Bride's family")).toBeInTheDocument()
    expect(within(table).getByText('Sarah Haddad')).toBeInTheDocument()
  })

  it('seats a selected guest with the "Seat here" button, bringing the household by default', async () => {
    const calls = stubSeating(board(), 'OWNER', [
      ['POST /api/v1/events/e1/seating/plans/p1/seats/', () => json(board())],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/seating')

    await user.click(await screen.findByRole('button', { name: 'Noor Aziz' }))
    expect(screen.getByRole('button', { name: 'Table 1 is full' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Seat Noor Aziz here' }))

    await waitFor(() =>
      expect(posts(calls, '/seats/')[0]?.body).toEqual({ guest_id: 'g3', table_id: 't2', with_household: true }),
    )
  })

  it('can seat one guest without their household', async () => {
    const calls = stubSeating(board(), 'OWNER', [
      ['POST /api/v1/events/e1/seating/plans/p1/seats/', () => json(board())],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/seating')

    await user.click(await screen.findByLabelText('Seat their household together'))
    await user.click(screen.getByRole('button', { name: 'Noor Aziz' }))
    await user.click(screen.getByRole('button', { name: 'Seat Noor Aziz here' }))

    await waitFor(() => expect(posts(calls, '/seats/')[0]?.body).toMatchObject({ with_household: false }))
  })

  it('seats a guest dropped on a table, and takes a seat away when dropped back on the unseated list', async () => {
    const calls = stubSeating(board(), 'OWNER', [
      ['POST /api/v1/events/e1/seating/plans/p1/seats/', () => json(board())],
    ])
    renderApp('/events/e1/seating')

    const noor = (await screen.findByRole('button', { name: 'Noor Aziz' })).closest('li') as HTMLElement
    const transfer = { setData: () => undefined, effectAllowed: '' }
    fireEvent.dragStart(noor, { dataTransfer: transfer })
    fireEvent.drop(screen.getByRole('region', { name: 'Table 2' }), { dataTransfer: transfer })
    await waitFor(() => expect(posts(calls, '/seats/')[0]?.body).toMatchObject({ guest_id: 'g3', table_id: 't2' }))

    const sarah = within(screen.getByRole('region', { name: 'Table 1' }))
      .getByRole('button', { name: 'Sarah Haddad' })
      .closest('li') as HTMLElement
    fireEvent.dragStart(sarah, { dataTransfer: transfer })
    fireEvent.drop(screen.getByRole('region', { name: 'Unseated guests' }), { dataTransfer: transfer })
    await waitFor(() => expect(posts(calls, '/seats/')[1]?.body).toMatchObject({ guest_id: 'g1', table_id: null }))
  })

  it('ignores a drop when no guest is being dragged', async () => {
    const calls = stubSeating()
    renderApp('/events/e1/seating')

    await screen.findByRole('region', { name: 'Table 2' })
    fireEvent.drop(screen.getByRole('region', { name: 'Table 2' }), {
      dataTransfer: { getData: () => 'some text dragged in' },
    })
    expect(posts(calls, '/seats/')).toHaveLength(0)
  })

  it('takes a guest off a table with the remove button', async () => {
    const calls = stubSeating(board(), 'OWNER', [
      ['POST /api/v1/events/e1/seating/plans/p1/seats/', () => json(board())],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/seating')

    await user.click(await screen.findByRole('button', { name: 'Take Sarah Haddad off Table 1' }))
    await waitFor(() => expect(posts(calls, '/seats/')[0]?.body).toMatchObject({ guest_id: 'g1', table_id: null }))
  })

  it("shows the server's reason when a table is full", async () => {
    stubSeating(board(), 'OWNER', [
      [
        'POST /api/v1/events/e1/seating/plans/p1/seats/',
        () => json({ code: 'table_full', detail: 'Table 2 has 0 free seats, but 1 needs one.' }, 409),
      ],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/seating')

    await user.click(await screen.findByRole('button', { name: 'Noor Aziz' }))
    await user.click(screen.getByRole('button', { name: 'Seat Noor Aziz here' }))
    expect(await screen.findByText('Table 2 has 0 free seats, but 1 needs one.')).toBeInTheDocument()
  })

  it('warns about an overfull table', async () => {
    const data = board()
    data.tables[0]!.capacity = 1
    stubSeating(data)
    renderApp('/events/e1/seating')

    const table = await screen.findByRole('region', { name: 'Table 1' })
    expect(within(table).getByText('2 / 1')).toBeInTheDocument()
    expect(within(table).getByRole('alert')).toHaveTextContent('Over capacity: move 1 guest away')
  })

  it('locks the seats of an approved plan until an owner reopens it', async () => {
    const calls = stubSeating(board({}, { status: 'APPROVED', approved_by_name: 'Omar' }), 'OWNER', [
      ['POST /api/v1/events/e1/seating/plans/p1/reopen/', () => json(board())],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/seating')

    expect(await screen.findByText(/seats are locked/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Noor Aziz' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Take Sarah Haddad off/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve plan' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reopen plan' }))
    await waitFor(() => expect(posts(calls, '/reopen/')).toHaveLength(1))
  })

  it('lets an owner approve, and an editor only submit', async () => {
    const calls = stubSeating(board(), 'OWNER', [
      ['POST /api/v1/events/e1/seating/plans/p1/approve/', () => json(board())],
    ])
    const user = userEvent.setup()
    const { unmount } = renderApp('/events/e1/seating')
    await user.click(await screen.findByRole('button', { name: 'Approve plan' }))
    await waitFor(() => expect(posts(calls, '/approve/')).toHaveLength(1))
    unmount()

    stubSeating(board(), 'EDITOR')
    renderApp('/events/e1/seating')
    expect(await screen.findByRole('button', { name: 'Submit for approval' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve plan' })).not.toBeInTheDocument()
  })

  it('is read only for viewers, who can still print and export', async () => {
    stubSeating(board(), 'VIEWER')
    renderApp('/events/e1/seating')

    await screen.findByRole('region', { name: 'Table 1' })
    expect(screen.getByRole('button', { name: 'Noor Aziz' })).toBeDisabled()
    for (const name of ['New plan', 'Add table', 'Submit for approval', 'Approve plan']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'Export CSV' })).toHaveAttribute(
      'href',
      '/api/v1/events/e1/seating/plans/p1/export/',
    )
    expect(screen.getByRole('button', { name: 'Print / PDF' })).toBeInTheDocument()
  })

  it('creates a plan as a copy of another and opens it', async () => {
    const calls = stubSeating(board(), 'OWNER', [
      ['POST /api/v1/events/e1/seating/plans/', () => json(board({}, { id: 'p2', name: 'Plan B' }), 201)],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/seating')

    await user.click(await screen.findByRole('button', { name: 'New plan' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Plan name'), 'Plan B')
    await user.selectOptions(within(dialog).getByLabelText('Start from'), 'A copy of Plan A')
    await user.click(within(dialog).getByRole('button', { name: 'Create plan' }))

    await waitFor(() => expect(posts(calls, '/seating/plans/')[0]?.body).toEqual({ name: 'Plan B', copy_from: 'p1' }))
  })

  it('adds a table and shows field errors from the server', async () => {
    stubSeating(board(), 'OWNER', [
      [
        'POST /api/v1/events/e1/seating/tables/',
        () =>
          json(
            {
              code: 'validation_error',
              detail: 'Invalid input.',
              fields: { name: ['There is already a table with this name.'] },
            },
            400,
          ),
      ],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/seating')

    await user.click(await screen.findByRole('button', { name: 'Add table' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Table name'), 'Table 1')
    await user.click(within(dialog).getByRole('button', { name: 'Add table' }))
    expect(await within(dialog).findByText('There is already a table with this name.')).toBeInTheDocument()
  })

  it('invites you to create the first plan', async () => {
    stubApi([
      ['GET /api/v1/auth/me/', () => json(ME)],
      ['GET /api/v1/events/e1/seating/plans/', () => json(page([]))],
      ['GET /api/v1/events/e1/', () => json(EVENT)],
    ])
    renderApp('/events/e1/seating')

    expect(await screen.findByRole('button', { name: 'Create the first plan' })).toBeInTheDocument()
  })
})
