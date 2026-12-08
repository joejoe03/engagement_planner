import { Link } from 'react-router-dom'
import { paths } from '@/lib/paths'
import { UserMenu } from './UserMenu'

/** Top bar for screens that are not inside an event (the events list). */
export function AppHeader() {
  return (
    <header className="app-header">
      <Link className="app-header__brand" to={paths.home}>
        Engagement Planner
      </Link>
      <UserMenu />
    </header>
  )
}
