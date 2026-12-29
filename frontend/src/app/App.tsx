import { Navigate, Route, Routes } from 'react-router-dom'
import { HomeLayout } from '@/components/layout/HomeLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { EventLayout } from '@/features/events/EventLayout'
import { AuditPage } from '@/features/audit/AuditPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { SeatingPage } from '@/features/seating/SeatingPage'
import { Seating3DPage } from '@/features/seating3d/Seating3DPage'
import { EventOverviewPage } from '@/features/events/EventOverviewPage'
import { EventsPage } from '@/features/events/EventsPage'
import { GuestsPage } from '@/features/guests/GuestsPage'
import { FamilyPage } from '@/features/invite/FamilyPage'
import { InvitePage } from '@/features/invite/InvitePage'
import { PublicLayout } from '@/features/invite/PublicLayout'
import { InvitationsPage } from '@/features/invitations/InvitationsPage'
import { WhatsAppPage } from '@/features/whatsapp/WhatsAppPage'
import { HouseholdsPage } from '@/features/households/HouseholdsPage'
import { TeamPage } from '@/features/members/TeamPage'
import { NotFoundPage } from './NotFoundPage'

/** The route table: the whole app's URL structure in one screen. */
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Guest pages: no login, the token in the link is the key. */}
      <Route path="invite/:token" element={<PublicLayout />}>
        <Route index element={<InvitePage />} />
        <Route path="family" element={<FamilyPage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<HomeLayout />}>
          <Route index element={<EventsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        {/* Event pages bring their own sidebar, so no top bar here. */}
        <Route path="events/:eventId" element={<EventLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="settings" element={<EventOverviewPage />} />
          <Route path="guests" element={<GuestsPage />} />
          <Route path="households/:householdId?" element={<HouseholdsPage />} />
          <Route path="seating" element={<SeatingPage />} />
          <Route path="seating-3d" element={<Seating3DPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="invitations" element={<InvitationsPage />} />
          <Route path="whatsapp" element={<WhatsAppPage />} />
          <Route path="team" element={<TeamPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
