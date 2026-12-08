import { apiRequest } from './client'
import type { Dashboard } from './types'

export function getDashboard(eventId: string): Promise<Dashboard> {
  return apiRequest(`/events/${encodeURIComponent(eventId)}/dashboard/`)
}
