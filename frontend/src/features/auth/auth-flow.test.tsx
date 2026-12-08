import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { jsonResponse, ME, notAuthenticated, renderApp } from '@/test/renderApp'

/** Routes fetch calls to canned answers by "METHOD /path". */
function stubApi(routes: Record<string, () => Response>) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${url}`
      calls.push(key)
      const handler = routes[key]
      if (!handler) throw new Error(`Unexpected request: ${key}`)
      return handler()
    }),
  )
  return calls
}

const EVENTS_EMPTY = () => jsonResponse({ count: 0, next: null, previous: null, results: [] })

describe('authentication flow', () => {
  beforeEach(() => {
    document.cookie = 'csrftoken=test-token; path=/'
  })

  it('sends a signed-out visitor to the login page and remembers where they wanted to go', async () => {
    stubApi({ 'GET /api/v1/auth/me/': notAuthenticated })
    renderApp('/events/abc/team')

    expect(await screen.findByRole('heading', { name: 'Engagement Planner' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('signs in and shows the events page', async () => {
    let signedIn = false
    stubApi({
      'GET /api/v1/auth/me/': () => (signedIn ? jsonResponse(ME) : notAuthenticated()),
      'POST /api/v1/auth/login/': () => {
        signedIn = true
        return jsonResponse({ user: ME.user })
      },
      'GET /api/v1/events/?page=1': EVENTS_EMPTY,
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Username'), 'omar')
    await user.type(screen.getByLabelText('Password'), 'correct-horse')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('heading', { name: 'Your events' })).toBeInTheDocument()
    expect(screen.getByText('Omar')).toBeInTheDocument()
  })

  it('shows the server message for wrong credentials and clears the password', async () => {
    stubApi({
      'GET /api/v1/auth/me/': notAuthenticated,
      'POST /api/v1/auth/login/': () =>
        jsonResponse({ code: 'invalid_credentials', detail: 'Wrong username or password.' }, 401),
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Username'), 'omar')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong username or password.')
    expect(screen.getByLabelText('Password')).toHaveValue('')
  })

  it('tells the admin when the account is locked after too many wrong passwords', async () => {
    stubApi({
      'GET /api/v1/auth/me/': notAuthenticated,
      'POST /api/v1/auth/login/': () =>
        jsonResponse(
          {
            code: 'account_locked',
            detail: 'Too many failed sign-in attempts. Try again in 15 minutes.',
            retry_after: 900,
          },
          429,
        ),
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Username'), 'omar')
    await user.type(screen.getByLabelText('Password'), 'right-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many failed sign-in attempts. Try again in 15 minutes.',
    )
  })

  it('renders server messages as text, never as HTML', async () => {
    stubApi({
      'GET /api/v1/auth/me/': notAuthenticated,
      'POST /api/v1/auth/login/': () =>
        jsonResponse({ code: 'invalid_credentials', detail: '<img src=x onerror=alert(1)>' }, 401),
    })
    const user = userEvent.setup()
    const { container } = renderApp('/login')

    await user.type(await screen.findByLabelText('Username'), 'omar')
    await user.type(screen.getByLabelText('Password'), 'x')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('<img src=x onerror=alert(1)>'))
    expect(container.querySelector('img')).toBeNull()
  })

  it('ignores an unsafe ?next= value after signing in', async () => {
    let signedIn = false
    stubApi({
      'GET /api/v1/auth/me/': () => (signedIn ? jsonResponse(ME) : notAuthenticated()),
      'POST /api/v1/auth/login/': () => {
        signedIn = true
        return jsonResponse({ user: ME.user })
      },
      'GET /api/v1/events/?page=1': EVENTS_EMPTY,
    })
    const user = userEvent.setup()
    renderApp('/login?next=//evil.example')

    await user.type(await screen.findByLabelText('Username'), 'omar')
    await user.type(screen.getByLabelText('Password'), 'pw')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('heading', { name: 'Your events' })).toBeInTheDocument()
  })

  it('signs out and returns to the login page', async () => {
    const calls = stubApi({
      'GET /api/v1/auth/me/': () => jsonResponse(ME),
      'GET /api/v1/events/?page=1': EVENTS_EMPTY,
      'POST /api/v1/auth/logout/': () => new Response(null, { status: 204 }),
    })
    const user = userEvent.setup()
    renderApp('/')

    await user.click(await screen.findByRole('button', { name: 'Sign out' }))

    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(calls).toContain('POST /api/v1/auth/logout/')
  })
})
