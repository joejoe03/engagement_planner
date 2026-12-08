import { apiRequest } from './client'
import type { AuditEntry, AuditType, Page } from './types'

export interface AuditFilters {
  search?: string
  type?: AuditType | ''
  /** "guest", "system" or an admin's user id. */
  actor?: string
  /** Only entries from the last N days. */
  days?: number | ''
}

export function listAudit(eventId: string, filters: AuditFilters, page: number): Promise<Page<AuditEntry>> {
  return apiRequest(`/events/${encodeURIComponent(eventId)}/audit/`, { query: { ...filters, page } })
}

/** A plain link: the browser downloads the CSV with the session cookie. */
export function auditExportUrl(eventId: string, filters: AuditFilters): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  const text = params.toString()
  return `/api/v1/events/${encodeURIComponent(eventId)}/audit/export/${text ? `?${text}` : ''}`
}
