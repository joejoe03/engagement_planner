import { Link } from 'react-router-dom'
import { paths } from '@/lib/paths'
import { usePageTitle } from '@/lib/usePageTitle'

export function NotFoundPage() {
  usePageTitle('Page not found')
  return (
    <main className="container stack">
      <h1>Page not found</h1>
      <p>
        <Link to={paths.home}>Back to your events</Link>
      </p>
    </main>
  )
}
