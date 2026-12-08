import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { App } from '@/app/App'
import { createQueryClient } from '@/app/queryClient'

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** Renders the whole app at `route` with a fresh cache. */
export function renderApp(route = '/') {
  const queryClient = createQueryClient()
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

export const notAuthenticated = () =>
  jsonResponse({ code: 'not_authenticated', detail: 'Authentication credentials were not provided.' }, 403)

export const ME = {
  user: { id: 'u1', username: 'omar', full_name: 'Omar', email: '' },
  events: [{ id: 'e1', name: 'Wedding', role: 'OWNER' }],
}
