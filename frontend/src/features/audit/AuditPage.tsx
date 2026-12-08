import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { auditExportUrl, listAudit, type AuditFilters } from '@/api/audit'
import { errorMessage } from '@/api/errors'
import { listMembers } from '@/api/members'
import { fetchAllPages } from '@/api/pagination'
import { queryKeys } from '@/api/queryKeys'
import type { AuditType } from '@/api/types'
import { Alert, Badge, EmptyState, PageHeader, Pagination, Spinner } from '@/components/ui'
import { useEvent } from '@/features/events/useEvent'
import { actorLabel } from '@/lib/audit'
import { formatEventDay, formatWhen } from '@/lib/datetime'
import { AUDIT_TYPES, AUDIT_TYPE_BADGE, AUDIT_TYPE_LABELS } from '@/lib/labels'
import { useDebouncedValue } from '@/lib/useDebouncedValue'
import { usePageTitle } from '@/lib/usePageTitle'

const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '', label: 'All time' },
]

export function AuditPage() {
  usePageTitle('Audit log')
  const event = useEvent()
  const [search, setSearch] = useState('')
  const [type, setType] = useState<AuditType | ''>('')
  const [actor, setActor] = useState('')
  const [days, setDays] = useState('7')
  const [page, setPage] = useState(1)

  const debouncedSearch = useDebouncedValue(search.trim())
  const filters: AuditFilters = { search: debouncedSearch, type, actor, days: days ? Number(days) : '' }
  const filtered = Boolean(debouncedSearch || type || actor)

  const entries = useQuery({
    queryKey: queryKeys.auditList(event.id, filters, page),
    queryFn: () => listAudit(event.id, filters, page),
    placeholderData: keepPreviousData,
  })
  const members = useQuery({
    queryKey: queryKeys.members(event.id),
    queryFn: () => fetchAllPages((p) => listMembers(event.id, p)),
  })

  const change = (apply: () => void) => {
    apply()
    setPage(1)
  }

  return (
    <>
      <PageHeader
        eyebrow={`${event.name} · ${formatEventDay(event.starts_at, event.timezone)}`}
        title="Audit log"
        actions={
          <a className="btn btn--secondary" href={auditExportUrl(event.id, filters)}>
            Export CSV
          </a>
        }
      />

      <div className="filters">
        <input
          className="field__control filters__search"
          type="search"
          aria-label="Search the log"
          placeholder="Search by guest or detail"
          value={search}
          maxLength={100}
          onChange={(e) => change(() => setSearch(e.target.value))}
        />
        <select
          className="field__control"
          aria-label="Event type"
          value={type}
          onChange={(e) => change(() => setType(e.target.value as AuditType | ''))}
        >
          <option value="">All types</option>
          {AUDIT_TYPES.map((t) => (
            <option key={t} value={t}>
              {AUDIT_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select
          className="field__control"
          aria-label="Actor"
          value={actor}
          onChange={(e) => change(() => setActor(e.target.value))}
        >
          <option value="">Any actor</option>
          <option value="guest">Guest (via link)</option>
          <option value="system">System</option>
          {members.data?.map((m) => (
            <option key={m.id} value={m.user.id}>
              {m.user.full_name || m.user.username}
            </option>
          ))}
        </select>
        <select
          className="field__control"
          aria-label="Date range"
          value={days}
          onChange={(e) => change(() => setDays(e.target.value))}
        >
          {RANGES.map((r) => (
            <option key={r.label} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      {entries.isPending && <Spinner />}
      {entries.isError && <Alert>{errorMessage(entries.error)}</Alert>}
      {entries.data && entries.data.count === 0 && (
        <EmptyState>{filtered || days ? 'No entries match these filters.' : 'Nothing has happened yet.'}</EmptyState>
      )}

      {entries.data && entries.data.count > 0 && (
        <div className="table-wrap">
          <table className="table">
            <caption className="visually-hidden">Audit log</caption>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Actor</th>
                <th scope="col">Type</th>
                <th scope="col">What changed</th>
                <th scope="col">Target</th>
              </tr>
            </thead>
            <tbody>
              {entries.data.results.map((entry) => (
                <tr key={entry.id}>
                  <td className="nowrap">{formatWhen(entry.created_at)}</td>
                  <td>{actorLabel(entry)}</td>
                  <td>
                    <Badge variant={AUDIT_TYPE_BADGE[entry.type]}>{AUDIT_TYPE_LABELS[entry.type]}</Badge>
                  </td>
                  <td>{entry.detail || entry.action}</td>
                  <td>{entry.target_label || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="table-footer">
            <span>
              Showing {entries.data.results.length} of {entries.data.count} entries
            </span>
            <span>Entries can&apos;t be edited or deleted.</span>
          </div>
        </div>
      )}

      {entries.data && <Pagination page={page} count={entries.data.count} onChange={setPage} />}
    </>
  )
}
