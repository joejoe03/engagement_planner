import { vi } from 'vitest'

export interface RecordedCall {
  method: string
  url: string
  body: unknown
}

type Handler = (call: RecordedCall) => Response

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

export const page = <T,>(results: T[], count = results.length) => ({ count, next: null, previous: null, results })

/**
 * Replaces fetch with canned answers. `routes` maps "METHOD /path" (a string prefix of the
 * request, or a RegExp) to a handler; the first match wins. Unmatched requests fail the test.
 */
export function stubApi(routes: Array<[string | RegExp, Handler]>) {
  const calls: RecordedCall[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const body =
        init?.body instanceof FormData ? init.body : typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      const call = { method: init?.method ?? 'GET', url, body }
      calls.push(call)
      const key = `${call.method} ${call.url}`
      const match = routes.find(([pattern]) => (typeof pattern === 'string' ? key.startsWith(pattern) : pattern.test(key)))
      if (!match) throw new Error(`Unexpected request: ${key}`)
      return match[1](call)
    }),
  )
  return calls
}
