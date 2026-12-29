import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '@/test/renderApp'
import { json, page, stubApi } from '@/test/stubApi'
import type { VenueCanvasProps } from './VenueCanvas'

// jsdom cannot draw 3D: a stand-in that shows what it is given and lets the tests act as the picture.
let picture: VenueCanvasProps
vi.mock('./VenueCanvas', () => ({
  default: (props: VenueCanvasProps) => {
    picture = props
    return <div data-testid="picture">{props.children}</div>
  },
}))

const LAYOUT = { shape: 'ROUND', z: 2.5, rotation: 0, length: null, width: null }
const SARAH = { id: 'g1', name: 'Sarah Haddad', is_child: false, household_id: 'h1', chair: 0 }
const NOOR = { id: 'g3', name: 'Noor Aziz', is_child: false, household_id: null }

function board(status = 'DRAFT', noorSeated = false) {
  return {
    plan: { id: 'p1', name: 'Plan A', status, approved_by_name: '', approved_at: null, created_at: '2026-12-01T10:00:00Z' },
    tables: [
      { id: 't1', name: 'Table 1', label: '', capacity: 8, x: 7.2, ...LAYOUT, guests: [SARAH] },
      { id: 't2', name: 'Table 2', label: '', capacity: 8, x: -7.2, ...LAYOUT, guests: noorSeated ? [{ ...NOOR, chair: 0 }] : [] },
    ],
    unseated: noorSeated ? [] : [{ ...NOOR, household_name: '' }],
    stats: { confirmed: 2, seated: noorSeated ? 2 : 1, unseated: noorSeated ? 0 : 1, over_capacity: 0 },
  }
}

async function open({ role = 'OWNER', status = 'DRAFT', patch = () => json({ id: 't1' }) } = {}) {
  const calls = stubApi([
    ['POST /api/v1/events/e1/seating/plans/p1/seats/', () => json(board(status, true))],
    ['PATCH /api/v1/events/e1/seating/tables/t1/', patch],
    ['GET /api/v1/auth/me/', () => json({ user: { id: 'u1', username: 'omar', full_name: 'Omar', email: '' }, events: [] })],
    ['GET /api/v1/events/e1/seating/plans/p1/', () => json(board(status))],
    ['GET /api/v1/events/e1/seating/plans/', () => json(page([{ id: 'p1', name: 'Plan A', status, seated: 1, created_at: '2026-12-01T10:00:00Z' }]))],
    ['GET /api/v1/events/e1/', () => json({ id: 'e1', name: 'Wedding', starts_at: '2099-03-20T18:00:00Z', venue: '', timezone: 'UTC', created_by_id: 'u1', role })],
  ])
  renderApp('/events/e1/seating-3d')
  await screen.findByTestId('picture')
  return calls
}

const sent = (calls: { method: string; body: unknown }[], method: string) =>
  calls.filter((c) => c.method === method).map((c) => c.body)

describe('3D seating page', () => {
  beforeEach(() => {
    document.cookie = 'csrftoken=test-token; path=/'
  })

  it('seats the selected guest at the clicked table, and the normal seating page shows it', async () => {
    const user = userEvent.setup()
    const calls = await open()
    await user.click(screen.getByRole('button', { name: 'Noor Aziz' }))
    expect(screen.getByText(/Click a table to seat Noor Aziz/)).toBeInTheDocument()
    act(() => picture.onTable('t2'))

    await waitFor(() => expect(picture.tables[1]?.guests).toHaveLength(1))
    expect(sent(calls, 'POST')).toEqual([{ guest_id: 'g3', table_id: 't2', with_household: true }])

    await user.click(screen.getByRole('link', { name: 'Open as a list' }))
    const list = await screen.findByRole('region', { name: 'Table 2' })
    expect(within(list).getByText('Noor Aziz')).toBeInTheDocument()
  })

  it('seats at the table when the click lands on someone sitting there', async () => {
    const user = userEvent.setup()
    const calls = await open()
    await user.click(screen.getByRole('button', { name: 'Noor Aziz' }))
    act(() => picture.onGuest('g1', 't1'))
    await waitFor(() => expect(sent(calls, 'POST')).toMatchObject([{ guest_id: 'g3', table_id: 't1' }]))
  })

  it('seats a guest dragged from the list onto a table', async () => {
    const calls = await open()
    const noor = screen.getByRole('button', { name: 'Noor Aziz' }).closest('li') as HTMLElement
    fireEvent.dragStart(noor, { dataTransfer: { setData: () => undefined, effectAllowed: '' } })
    act(() => picture.onDropGuest('t2'))
    await waitFor(() => expect(sent(calls, 'POST')).toMatchObject([{ guest_id: 'g3', table_id: 't2' }]))
  })

  it('picks up a seated guest and can take them off the table', async () => {
    const user = userEvent.setup()
    const calls = await open()
    act(() => picture.onGuest('g1', 't1'))
    expect(picture.selectedGuestId).toBe('g1')
    await user.click(screen.getByRole('button', { name: 'Take Sarah Haddad off Table 1' }))
    await waitFor(() => expect(sent(calls, 'POST')).toMatchObject([{ guest_id: 'g1', table_id: null }]))
  })

  it('does nothing when the selected guest already sits at the clicked table', async () => {
    const calls = await open()
    act(() => picture.onGuest('g1', 't1'))
    act(() => picture.onTable('t1'))
    act(() => picture.onTable('t2')) // proves clicks still work: only this one is sent
    await waitFor(() => expect(sent(calls, 'POST')).toMatchObject([{ guest_id: 'g1', table_id: 't2' }]))
  })

  it('says why the seats cannot be reduced', async () => {
    const user = userEvent.setup()
    const reason = '6 guests are already seated here in one of the plans. Move them first.'
    await open({ patch: () => json({ code: 'validation_error', detail: 'Invalid input.', fields: { capacity: [reason] } }, 400) })
    act(() => picture.onTable('t1'))
    await user.click(screen.getByRole('button', { name: 'One seat fewer' }))
    expect(await screen.findByText(reason)).toBeInTheDocument()
    expect(picture.tables[0]?.capacity).toBe(8)
  })

  it('shows layout changes at once and saves them together', async () => {
    const user = userEvent.setup()
    const calls = await open({ patch: () => json({ ...board().tables[0], x: 9, capacity: 9 }) })
    act(() => picture.onMove('t1', { x: 9, z: 3 }))
    expect(picture.tables[0]).toMatchObject({ x: 9, z: 3 })
    await user.click(screen.getByRole('button', { name: 'One seat more' }))
    expect(picture.tables[0]?.capacity).toBe(9)
    await waitFor(() => expect(sent(calls, 'PATCH')).toEqual([{ x: 9, z: 3, capacity: 9 }]))
  })

  it('puts the table back and says why when saving fails', async () => {
    await open({ patch: () => json({ code: 'validation_error', detail: 'No room there.' }, 400) })
    act(() => picture.onMove('t1', { x: 9, z: 3 }))
    expect(await screen.findByText('No room there.')).toBeInTheDocument()
    await waitFor(() => expect(picture.tables[0]?.x).toBe(7.2))
  })

  it('saves a change that is still waiting when the page is left', async () => {
    const user = userEvent.setup()
    const calls = await open()
    act(() => picture.onMove('t1', { x: 9, z: 3 }))
    await user.click(screen.getByRole('link', { name: 'Open as a list' }))
    await waitFor(() => expect(sent(calls, 'PATCH')).toEqual([{ x: 9, z: 3 }]))
  })

  it('warns when tables touch', async () => {
    await open()
    act(() => picture.onMove('t1', { x: -8, z: 3 }))
    expect(screen.getByText('Too close to Table 2.')).toBeInTheDocument()
  })

  it('lets viewers look only', async () => {
    const calls = await open({ role: 'VIEWER' })
    act(() => picture.onGuest('g1', 't1'))
    expect(screen.getByRole('region', { name: 'Chosen table' })).toHaveTextContent('Sarah Haddad')
    expect(picture.selectedGuestId).toBeNull()
    for (const name of ['Arrange tables', 'Add table', 'One seat more', 'Delete']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    expect(sent(calls, 'POST')).toEqual([])
  })

  it('locks the seats of an approved plan', async () => {
    await open({ status: 'APPROVED' })
    expect(screen.getByText(/seats are locked/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Noor Aziz' })).toBeDisabled()
  })
})
