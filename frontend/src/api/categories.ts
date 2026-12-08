import { apiRequest } from './client'
import type { Category, Page } from './types'

const base = (eventId: string) => `/events/${encodeURIComponent(eventId)}/categories/`
const one = (eventId: string, id: string) => `${base(eventId)}${encodeURIComponent(id)}/`

export function listCategories(eventId: string, page: number, pageSize: number): Promise<Page<Category>> {
  return apiRequest(base(eventId), { query: { page, page_size: pageSize } })
}

export function createCategory(eventId: string, name: string): Promise<Category> {
  return apiRequest(base(eventId), { method: 'POST', body: { name } })
}

export function renameCategory(eventId: string, id: string, name: string): Promise<Category> {
  return apiRequest(one(eventId, id), { method: 'PATCH', body: { name } })
}

export function deleteCategory(eventId: string, id: string): Promise<void> {
  return apiRequest(one(eventId, id), { method: 'DELETE' })
}
