import { ApiError, type FieldErrors, type RowError } from './errors'

/**
 * The single place that talks to the backend.
 *
 * Security notes:
 *  - Relative URLs only: requests can never be redirected to another host.
 *  - Authentication is the HttpOnly session cookie set by Django. No token is ever
 *    read, stored or sent by this code (nothing in localStorage / sessionStorage).
 *  - Unsafe methods carry Django's CSRF token in the X-CSRFToken header.
 *  - Error bodies are reduced to plain strings. Raw server output is never shown.
 */

export const API_BASE = '/api/v1'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const MAX_DETAIL_LENGTH = 300

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
type QueryValue = string | number | undefined

interface RequestOptions {
  method?: Method
  /** A plain object is sent as JSON; a FormData is sent as a file upload. */
  body?: unknown
  query?: Record<string, QueryValue>
  signal?: AbortSignal
  /** Guest pages (token link, no login): nothing to protect with a CSRF token, so none is fetched. */
  public?: boolean
}

export function readCookie(name: string): string | undefined {
  for (const part of document.cookie.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return undefined
}

/** Django sets the csrftoken cookie when GET /auth/csrf/ is called. */
async function ensureCsrfToken(): Promise<string> {
  let token = readCookie('csrftoken')
  if (!token) {
    await fetch(`${API_BASE}/auth/csrf/`, { credentials: 'same-origin' })
    token = readCookie('csrftoken')
  }
  if (!token) {
    throw new ApiError(0, 'csrf_unavailable', 'Could not start a secure session. Please reload the page.')
  }
  return token
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = `${API_BASE}${path}`
  if (!query) return url
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  const text = params.toString()
  return text ? `${url}?${text}` : url
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toFieldErrors(value: unknown): FieldErrors {
  if (!isPlainObject(value)) return {}
  const result: FieldErrors = {}
  for (const [name, messages] of Object.entries(value)) {
    if (Array.isArray(messages)) {
      result[name] = messages.filter((m): m is string => typeof m === 'string')
    } else if (typeof messages === 'string') {
      result[name] = [messages]
    }
  }
  return result
}

async function parseJson(response: Response): Promise<unknown> {
  const type = response.headers.get('content-type') ?? ''
  if (!type.includes('application/json')) return undefined
  try {
    return await response.json()
  } catch {
    return undefined
  }
}

function toRowErrors(value: unknown): RowError[] {
  if (!Array.isArray(value)) return []
  const result: RowError[] = []
  for (const item of value) {
    if (isPlainObject(item) && typeof item.row === 'number' && typeof item.message === 'string') {
      result.push({
        row: item.row,
        field: typeof item.field === 'string' ? item.field : '',
        message: item.message.slice(0, MAX_DETAIL_LENGTH),
      })
    }
  }
  return result
}

function toApiError(status: number, body: unknown): ApiError {
  if (isPlainObject(body)) {
    const code = typeof body.code === 'string' ? body.code : 'error'
    const detail = typeof body.detail === 'string' ? body.detail.slice(0, MAX_DETAIL_LENGTH) : 'The request failed.'
    return new ApiError(status, code, detail, toFieldErrors(body.fields), toRowErrors(body.errors))
  }
  if (status >= 500) {
    return new ApiError(status, 'server_error', 'The server had a problem. Please try again later.')
  }
  return new ApiError(status, 'error', 'The request failed.')
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }

  const isUpload = options.body instanceof FormData
  // For uploads the browser sets the Content-Type itself (it must include the boundary).
  if (options.body !== undefined && !isUpload) headers['Content-Type'] = 'application/json'
  if (!SAFE_METHODS.has(method) && !options.public) headers['X-CSRFToken'] = await ensureCsrfToken()

  let response: Response
  try {
    response = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      credentials: 'same-origin',
      body:
        options.body === undefined ? undefined : isUpload ? (options.body as FormData) : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(0, 'network_error', 'Could not reach the server. Check your connection and try again.')
  }

  if (!response.ok) throw toApiError(response.status, await parseJson(response))
  if (response.status === 204) return undefined as T

  const body = await parseJson(response)
  if (body === undefined) {
    throw new ApiError(response.status, 'invalid_response', 'The server sent an unexpected response.')
  }
  return body as T
}
