import { PAGE_SIZE } from '@/api/types'
import { Button } from './Button'

interface PaginationProps {
  page: number
  count: number
  onChange: (page: number) => void
}

export function Pagination({ page, count, onChange }: PaginationProps) {
  const pageCount = Math.max(1, Math.ceil(count / PAGE_SIZE))
  if (pageCount <= 1) return null
  return (
    <nav className="pagination" aria-label="Pagination">
      <Button size="small" onClick={() => onChange(page - 1)} disabled={page <= 1}>
        Previous
      </Button>
      <span>
        Page {page} of {pageCount}
      </span>
      <Button size="small" onClick={() => onChange(page + 1)} disabled={page >= pageCount}>
        Next
      </Button>
    </nav>
  )
}
