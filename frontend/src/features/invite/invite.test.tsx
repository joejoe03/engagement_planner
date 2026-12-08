import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '@/test/renderApp'
import { json, stubApi } from '@/test/stubApi'

const FUTURE = '2099-03-20T18:00:00Z'

function invitation(overrides: Record<string, unknown> = {}) {
  return {
    event: { name: 'Sarah & Omar', starts_at: FUTURE, venue: 'Rose Garden', timezone: 'UTC' },
    guest: { id: 'g1', name: 'Sarah Haddad' },
    rsvp_status: 'PENDING',
    locked: false,
    household: null,
    ...overrides,
  }
}

const FAMILY = {
  name: 'Haddad family',
  members: [
    {
      id: 'g1',
      name: 'Sarah Haddad',
      age: 34,
      is_child: false,
      rsvp_status: 'ATTENDING',
      is_me: true,
      can_answer: true,
    },
    { id: 'g2', name: 'Daniel', age: 9, is_child: true, rsvp_status: 'PENDING', is_me: false, can_answer: true },
    { id: 'g3', name: 'Omar', age: 36, is_child: false, rsvp_status: 'PENDING', is_me: false, can_answer: false },
  ],
}

describe('Guest invitation page', () => {
  it('greets the guest and shows the event, without answering for them', async () => {
    const calls = stubApi([['GET /api/v1/invite/tok/', () => json(invitation())]])
    renderApp('/invite/tok')

    expect(await screen.findByRole('heading', { name: 'Sarah & Omar' })).toBeInTheDocument()
    expect(screen.getByText('Dear Sarah,')).toBeInTheDocument()
    expect(screen.getByText('Rose Garden')).toBeInTheDocument()
    expect(screen.getByText('Awaiting your reply')).toBeInTheDocument()
    expect(calls.every((c) => c.method === 'GET')).toBe(true)
  })

  it('sends the answer without any login or CSRF request, then shows the new state', async () => {
    const calls = stubApi([
      ['POST /api/v1/invite/tok/rsvp/', () => json(invitation({ rsvp_status: 'ATTENDING' }))],
      ['GET /api/v1/invite/tok/', () => json(invitation())],
    ])
    const user = userEvent.setup()
    renderApp('/invite/tok')

    await user.click(await screen.findByRole('button', { name: 'Joyfully accept' }))

    expect(await screen.findByText("You're attending")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel my attendance' })).toBeInTheDocument()
    const post = calls.find((c) => c.method === 'POST')
    expect(post?.body).toEqual({ status: 'ATTENDING' })
    expect(calls.some((c) => c.url.includes('/auth/'))).toBe(false)
  })

  it('lets a guest who declined change their mind', async () => {
    stubApi([
      ['POST /api/v1/invite/tok/rsvp/', () => json(invitation({ rsvp_status: 'ATTENDING' }))],
      ['GET /api/v1/invite/tok/', () => json(invitation({ rsvp_status: 'NOT_ATTENDING' }))],
    ])
    const user = userEvent.setup()
    renderApp('/invite/tok')

    expect(await screen.findByText('You declined')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change to attending' }))
    expect(await screen.findByText("You're attending")).toBeInTheDocument()
  })

  it('shows the answer but no buttons once the event has started', async () => {
    stubApi([['GET /api/v1/invite/tok/', () => json(invitation({ rsvp_status: 'ATTENDING', locked: true }))]])
    renderApp('/invite/tok')

    expect(await screen.findByText(/replies are now closed/)).toBeInTheDocument()
    // No reply buttons. The theme toggle is the only button left on the page.
    expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
      'Switch to dark theme',
    ])
  })

  it('says the link is not valid, without showing server details', async () => {
    stubApi([
      [
        'GET /api/v1/invite/bad/',
        () => json({ code: 'invitation_not_found', detail: 'This invitation link is not valid.' }, 404),
      ],
    ])
    renderApp('/invite/bad')

    expect(await screen.findByText("This link isn't valid")).toBeInTheDocument()
    expect(screen.queryByText(/Sarah/)).not.toBeInTheDocument()
  })

  it('offers the family page only when someone else can be answered for', async () => {
    stubApi([['GET /api/v1/invite/tok/', () => json(invitation({ household: FAMILY }))]])
    renderApp('/invite/tok')

    const link = await screen.findByRole('link', { name: /Answer for your family/ })
    expect(link).toHaveAttribute('href', '/invite/tok/family')
    expect(link).toHaveTextContent('Daniel is waiting for a reply from you.')
  })
})

describe('Family page', () => {
  it("answers for a child with the child's id, and leaves other adults alone", async () => {
    const calls = stubApi([
      [
        'POST /api/v1/invite/tok/rsvp/',
        () =>
          json(
            invitation({
              household: {
                ...FAMILY,
                members: FAMILY.members.map((m) => (m.id === 'g2' ? { ...m, rsvp_status: 'ATTENDING' } : m)),
              },
            }),
          ),
      ],
      ['GET /api/v1/invite/tok/', () => json(invitation({ household: FAMILY }))],
    ])
    const user = userEvent.setup()
    renderApp('/invite/tok/family')

    const daniel = (await screen.findByText('Daniel')).closest('li') as HTMLElement
    expect(within(daniel).getByText('Child, age 9')).toBeInTheDocument()
    // The other adult can only answer for themselves.
    const omar = screen.getByText('Omar').closest('li') as HTMLElement
    expect(within(omar).queryByRole('button')).not.toBeInTheDocument()

    await user.click(within(daniel).getByRole('button', { name: 'Attending for Daniel' }))

    expect(await within(daniel).findByRole('button', { name: "Cancel Daniel's attendance" })).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ status: 'ATTENDING', guest_id: 'g2' })
  })

  it('shows a server refusal as a message and reloads', async () => {
    stubApi([
      [
        'POST /api/v1/invite/tok/rsvp/',
        () =>
          json({ code: 'event_started', detail: 'The event has started, so responses can no longer be changed.' }, 409),
      ],
      ['GET /api/v1/invite/tok/', () => json(invitation({ household: FAMILY }))],
    ])
    const user = userEvent.setup()
    renderApp('/invite/tok/family')

    await user.click(await screen.findByRole('button', { name: 'Attending for Daniel' }))
    expect(await screen.findByText(/responses can no longer be changed/)).toBeInTheDocument()
  })
})
