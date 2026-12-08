import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Guest } from '@/api/types'
import { renderApp } from '@/test/renderApp'
import { json, page, stubApi, type RecordedCall } from '@/test/stubApi'

const EVENT = {
  id: 'e1',
  name: 'Wedding',
  starts_at: '2027-03-20T18:00:00Z',
  venue: 'Hall',
  timezone: 'UTC',
  created_by_id: 'u1',
  role: 'OWNER',
}
const ME = { user: { id: 'u1', username: 'omar', full_name: 'Omar', email: '' }, events: [] }

const SARAH: Guest = {
  id: 'g1',
  household_id: 'h1',
  category_id: 'c1',
  name: 'Sarah Haddad',
  phone: '+447700900123',
  age: 34,
  is_child: false,
  affiliation: 'BRIDE',
  rsvp_status: 'ATTENDING',
}
const DANIEL: Guest = {
  ...SARAH,
  id: 'g2',
  name: 'Daniel Haddad',
  phone: '',
  age: 9,
  is_child: true,
  rsvp_status: 'PENDING',
}

/** Answers every request the Guests page makes. `extra` goes first so a test can override. */
function stubGuestsApi(extra: Array<[string | RegExp, (call: RecordedCall) => Response]> = [], role = 'OWNER') {
  return stubApi([
    ...extra,
    ['GET /api/v1/auth/me/', () => json(ME)],
    [
      'GET /api/v1/events/e1/dashboard/',
      () => json({ guests: { total: 142, children: 9, attending: 87, pending: 41, not_attending: 11, cancelled: 3 } }),
    ],
    ['GET /api/v1/events/e1/guests/', () => json(page([SARAH, DANIEL], 142))],
    ['GET /api/v1/events/e1/categories/', () => json(page([{ id: 'c1', name: 'Family' }]))],
    [
      'GET /api/v1/events/e1/households/',
      () => json(page([{ id: 'h1', name: 'Haddad family', representative_id: 'g1', member_count: 2 }])),
    ],
    ['GET /api/v1/events/e1/', () => json({ ...EVENT, role })],
  ])
}

describe('Guests page', () => {
  beforeEach(() => {
    document.cookie = 'csrftoken=test-token; path=/'
  })

  it('shows guests with household and category names, a masked phone and RSVP chips', async () => {
    stubGuestsApi()
    renderApp('/events/e1/guests')

    const row = (await screen.findByText('Sarah Haddad')).closest('tr')!
    expect(within(row).getByText('Haddad family')).toBeInTheDocument()
    expect(within(row).getByText('Family')).toBeInTheDocument()
    expect(within(row).getByText('Attending')).toBeInTheDocument()
    expect(within(row).getByText(/0123/)).toBeInTheDocument()
    expect(within(row).queryByText(/447700900123/)).not.toBeInTheDocument() // the full number is never listed

    const child = screen.getByText('Daniel Haddad').closest('tr')!
    expect(within(child).getByText('Child, age 9')).toBeInTheDocument()
    expect(screen.getByText('Showing 2 of 142 guests')).toBeInTheDocument()
  })

  it('shows the totals from the dashboard numbers, in one request', async () => {
    const calls = stubGuestsApi()
    renderApp('/events/e1/guests')
    expect(await screen.findByText('142')).toBeInTheDocument()
    expect(screen.getByText('87')).toBeInTheDocument()
    expect(screen.getByText('41')).toBeInTheDocument()
    expect(calls.filter((c) => c.url.includes('/dashboard/'))).toHaveLength(1)
    expect(calls.some((c) => /[?&]page_size=1(&|$)/.test(c.url))).toBe(false)
  })

  it('sends the chosen filter to the API', async () => {
    const calls = stubGuestsApi()
    const user = userEvent.setup()
    renderApp('/events/e1/guests')
    await screen.findByText('Sarah Haddad')

    await user.selectOptions(screen.getByLabelText('RSVP status'), 'ATTENDING')

    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.url.includes('rsvp_status=ATTENDING') && c.url.includes('page=1') && !c.url.includes('page_size=1'),
        ),
      ).toBe(true),
    )
  })

  it('adds a guest and sends exactly the form values', async () => {
    const calls = stubGuestsApi([['POST /api/v1/events/e1/guests/', () => json(SARAH, 201)]])
    const user = userEvent.setup()
    renderApp('/events/e1/guests')
    await screen.findByText('Sarah Haddad')

    await user.click(screen.getByRole('button', { name: 'Add guest' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Full name'), '  Omar Aziz ')
    await user.type(within(dialog).getByLabelText('WhatsApp number'), '+44 7700 900124')
    await user.type(within(dialog).getByLabelText('Age'), '40')
    await user.selectOptions(within(dialog).getByLabelText('Side'), 'GROOM')
    await user.click(within(dialog).getByRole('button', { name: 'Add guest' }))

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true))
    const post = calls.find((c) => c.method === 'POST')!
    expect(post.body).toEqual({
      name: 'Omar Aziz',
      phone: '+44 7700 900124',
      age: 40,
      affiliation: 'GROOM',
      category_id: null,
      household_id: null,
    })
  })

  it('shows the server validation message under the field', async () => {
    stubGuestsApi([
      [
        'POST /api/v1/events/e1/guests/',
        () =>
          json(
            {
              code: 'validation_error',
              detail: 'Invalid input.',
              fields: { phone: ['This phone number is already used in this event.'] },
            },
            400,
          ),
      ],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/guests')
    await screen.findByText('Sarah Haddad')

    await user.click(screen.getByRole('button', { name: 'Add guest' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Full name'), 'Someone')
    await user.type(within(dialog).getByLabelText('WhatsApp number'), '+447700900123')
    await user.click(within(dialog).getByRole('button', { name: 'Add guest' }))

    expect(await within(dialog).findByText('This phone number is already used in this event.')).toBeInTheDocument()
  })

  it('hides every editing control from a Viewer but keeps export', async () => {
    stubGuestsApi([], 'VIEWER')
    renderApp('/events/e1/guests')
    await screen.findByText('Sarah Haddad')

    expect(screen.queryByRole('button', { name: 'Add guest' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import CSV' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Delete / })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Export' })).toHaveAttribute('href', '/api/v1/events/e1/guests/export/')
  })

  it('confirms before deleting a guest', async () => {
    const calls = stubGuestsApi([['DELETE /api/v1/events/e1/guests/g1/', () => new Response(null, { status: 204 })]])
    const user = userEvent.setup()
    renderApp('/events/e1/guests')
    await screen.findByText('Sarah Haddad')

    await user.click(screen.getByRole('button', { name: 'Delete Sarah Haddad' }))
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete guest' }))

    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true))
  })
})

describe('CSV import', () => {
  beforeEach(() => {
    document.cookie = 'csrftoken=test-token; path=/'
  })

  const csv = (text: string) => new File([text], 'guests.csv', { type: 'text/csv' })

  it('checks the file first, lists row problems, and blocks the import', async () => {
    const calls = stubGuestsApi([
      [
        'POST /api/v1/events/e1/guests/import/?dry_run=true',
        () =>
          json(
            {
              code: 'import_invalid',
              detail: '1 row has problems. Nothing was imported.',
              errors: [{ row: 3, field: 'phone', message: 'A phone number is required for guests aged 18 or over.' }],
            },
            400,
          ),
      ],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/guests')
    await user.click(await screen.findByRole('button', { name: 'Import CSV' }))
    const dialog = await screen.findByRole('dialog')

    await user.upload(within(dialog).getByLabelText('CSV file'), csv('name,phone\nA,\n'))

    expect(
      await within(dialog).findByText('A phone number is required for guests aged 18 or over.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('3')).toBeInTheDocument() // the row number
    expect(within(dialog).getByRole('button', { name: /^Import/ })).toBeDisabled()
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1) // only the dry run
  })

  it('imports for real only after a valid check', async () => {
    const calls = stubGuestsApi([
      ['POST /api/v1/events/e1/guests/import/?dry_run=true', () => json({ created: 2, errors: [] })],
      ['POST /api/v1/events/e1/guests/import/', () => json({ created: 2, errors: [] })],
    ])
    const user = userEvent.setup()
    renderApp('/events/e1/guests')
    await user.click(await screen.findByRole('button', { name: 'Import CSV' }))
    const dialog = await screen.findByRole('dialog')

    await user.upload(within(dialog).getByLabelText('CSV file'), csv('name,phone\nA,+447700900001\nB,+447700900002\n'))
    expect(await within(dialog).findByText(/2 guests will be added/)).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: /^Import 2 guests/ }))
    expect(await within(dialog).findByText('Imported 2 guests.')).toBeInTheDocument()

    const posts = calls.filter((c) => c.method === 'POST').map((c) => c.url)
    expect(posts).toEqual(['/api/v1/events/e1/guests/import/?dry_run=true', '/api/v1/events/e1/guests/import/'])
    const upload = calls.find((c) => c.method === 'POST')!.body as FormData
    expect(upload.get('file')).toBeInstanceOf(File)
  })

  it('refuses a file over the size limit without uploading it', async () => {
    const calls = stubGuestsApi()
    const user = userEvent.setup()
    renderApp('/events/e1/guests')
    await user.click(await screen.findByRole('button', { name: 'Import CSV' }))
    const dialog = await screen.findByRole('dialog')

    await user.upload(within(dialog).getByLabelText('CSV file'), csv('x'.repeat(1_000_001)))

    expect(await within(dialog).findByText('The file is too large (limit 1 MB).')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })
})
