import { useOutletContext } from 'react-router-dom'
import type { Event } from '@/api/types'

/** The event of the current /events/:eventId/... page (loaded by EventLayout). */
export function useEvent(): Event {
  return useOutletContext<Event>()
}
