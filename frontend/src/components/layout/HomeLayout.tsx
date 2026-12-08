import { Outlet } from 'react-router-dom'
import { AppHeader } from './AppHeader'

/** Header on top, page below. Used by every signed-in screen. */
export function HomeLayout() {
  return (
    <>
      <AppHeader />
      <Outlet />
    </>
  )
}
