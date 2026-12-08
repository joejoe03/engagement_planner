import { Navigate, Route, Routes } from 'react-router-dom'
import { HomeLayout } from '@/components/layout/HomeLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { EventLayout } from '@/features/events/EventLayout'
import { EventOverviewPage } from '@/features/events/EventOverviewPage'
import { EventsPage } from '@/features/events/EventsPage'
import { GuestsPage } from '@/features/guests/GuestsPage'
import { HouseholdsPage } from '@/features/households/HouseholdsPage'
import { TeamPage } from '@/features/members/TeamPage'
import { NotFoundPage } from './NotFoundPage'

/** The route table: the whole app's URL structure in one screen. */
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<RequireAuth />}>
        <Route element={<HomeLayout />}>
          <Route index element={<EventsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        {/* Event pages bring their own sidebar, so no top bar here. */}
        <Route path="events/:eventId" element={<EventLayout />}>
          <Route index element={<EventOverviewPage />} />
          <Route path="guests" element={<GuestsPage />} />
          <Route path="households/:householdId?" element={<HouseholdsPage />} />
          <Route path="team" element={<TeamPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
