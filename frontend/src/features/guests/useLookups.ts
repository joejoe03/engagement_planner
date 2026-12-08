import { useQuery } from '@tanstack/react-query'
import { listCategories } from '@/api/categories'
import { listHouseholds } from '@/api/households'
import { fetchAllPages } from '@/api/pagination'
import { queryKeys } from '@/api/queryKeys'

/** Every category of the event (small list used for filters, forms and labels). */
export function useCategories(eventId: string) {
  return useQuery({
    queryKey: queryKeys.categories(eventId),
    queryFn: () => fetchAllPages((page, size) => listCategories(eventId, page, size)),
  })
}

/** Every household of the event. */
export function useHouseholds(eventId: string) {
  return useQuery({
    queryKey: queryKeys.householdList(eventId),
    queryFn: () => fetchAllPages((page, size) => listHouseholds(eventId, page, size)),
  })
}
