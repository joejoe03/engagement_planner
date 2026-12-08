import { Outlet } from 'react-router-dom'
import { ThemeToggle } from '@/components/ui'

/** The frame of every guest page: one calm column, made for a phone. No menu, no login. */
export function PublicLayout() {
  return (
    <main className="invite">
      <ThemeToggle floating />
      <div className="invite__column">
        <Outlet />
      </div>
    </main>
  )
}
