import { apiRequest } from './client'
import { ApiError } from './errors'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubFetch(...responses: Response[]) {
  const fetchMock = vi.fn()
  for (const response of responses) fetchMock.mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('apiRequest', () => {
  it('sends same-origin credentials and no CSRF header on GET', async () => {
    const fetchMock = stubFetch(jsonResponse({ ok: true }))
    await apiRequest('/events/', { query: { page: 2 } })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/v1/events/?page=2')
    expect(init.credentials).toBe('same-origin')
    expect(init.headers['X-CSRFToken']).toBeUndefined()
  })

  it('adds the CSRF token from the cookie on unsafe methods', async () => {
    document.cookie = 'csrftoken=abc123; path=/'
    const fetchMock = stubFetch(jsonResponse({ id: 1 }, 201))
    await apiRequest('/events/', { method: 'POST', body: { name: 'x' } })

    const [, init] = fetchMock.mock.calls[0]!
    expect(init.headers['X-CSRFToken']).toBe('abc123')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe('{"name":"x"}')
  })

  it('fetches the CSRF cookie first when it is missing', async () => {
    const fetchMock = vi.fn().mockImplementationOnce(async () => {
      document.cookie = 'csrftoken=fresh; path=/'
      return new Response(null, { status: 204 })
    })
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await apiRequest('/auth/logout/', { method: 'POST' })

    expect(fetchMock.mock.calls[0]![0]).toBe('/api/v1/auth/csrf/')
    expect(fetchMock.mock.calls[1]![1].headers['X-CSRFToken']).toBe('fresh')
  })

  it('returns undefined for 204', async () => {
    document.cookie = 'csrftoken=abc; path=/'
    stubFetch(new Response(null, { status: 204 }))
    await expect(apiRequest('/x/', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('turns the API error shape into an ApiError', async () => {
    stubFetch(
      jsonResponse(
        { code: 'validation_error', detail: 'Invalid input.', fields: { timezone: ['Bad zone.'] } },
        400,
      ),
    )
    const error = await apiRequest('/events/').catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    const apiError = error as ApiError
    expect(apiError.status).toBe(400)
    expect(apiError.code).toBe('validation_error')
    expect(apiError.fieldError('timezone')).toBe('Bad zone.')
  })

  it('never exposes a non-JSON error body (e.g. an HTML debug page)', async () => {
    stubFetch(new Response('<html>Traceback: SECRET_KEY=...</html>', { status: 500, headers: { 'Content-Type': 'text/html' } }))
    const error = (await apiRequest('/events/').catch((e: unknown) => e)) as ApiError

    expect(error.code).toBe('server_error')
    expect(error.message).not.toContain('Traceback')
    expect(error.message).not.toContain('SECRET_KEY')
  })

  it('reports a network failure as an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const error = (await apiRequest('/events/').catch((e: unknown) => e)) as ApiError

    expect(error).toBeInstanceOf(ApiError)
    expect(error.code).toBe('network_error')
  })

  it('ignores malformed field data in an error body', async () => {
    stubFetch(jsonResponse({ code: 'validation_error', detail: 'x', fields: { a: [1, {}], b: 'text', c: null } }, 400))
    const error = (await apiRequest('/events/').catch((e: unknown) => e)) as ApiError

    expect(error.fields).toEqual({ a: [], b: ['text'] })
  })
})
