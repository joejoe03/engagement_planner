import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { queryKeys } from '@/api/queryKeys'
import { getBoard, listPlans, seatGuest } from '@/api/seating'
import type { PlanListItem, SeatingBoard } from '@/api/types'

/** Which plan to open first: the approved one, else the newest. */
function defaultPlan(plans: PlanListItem[]): string {
  return (plans.find((p) => p.status === 'APPROVED') ?? plans[plans.length - 1])?.id ?? ''
}

/**
 * The open plan (from ?plan=) and seating guests on it. The table list and the 3D view both use this, with the
 * same cache entries, which is what keeps them in step.
 */
export function useSeatingPlan(eventId: string, withHousehold: boolean, onSeatSettled: () => void) {
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()

  const plans = useQuery({ queryKey: queryKeys.seatingPlans(eventId), queryFn: () => listPlans(eventId) })
  const planList = plans.data?.results ?? []
  const requested = params.get('plan')
  const planId = planList.some((p) => p.id === requested) ? (requested as string) : defaultPlan(planList)
  const boardKey = queryKeys.seatingBoard(eventId, planId)
  const board = useQuery({ queryKey: boardKey, queryFn: () => getBoard(eventId, planId), enabled: planId !== '' })

  const choosePlan = (id: string) => setParams(id ? { plan: id } : {}, { replace: true })
  const refreshAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.seating(eventId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(eventId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.audit(eventId) }),
    ])
  /** After a change to one plan: use the board the server sent back, refresh the numbers elsewhere. */
  const afterBoardChange = async (data: SeatingBoard) => {
    queryClient.setQueryData(boardKey, data)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.seatingPlans(eventId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(eventId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.audit(eventId) }),
    ])
  }

  const seat = useMutation({
    mutationFn: ({ guestId, tableId }: { guestId: string; tableId: string | null }) =>
      seatGuest(eventId, planId, guestId, tableId, withHousehold),
    onSuccess: afterBoardChange,
    onSettled: onSeatSettled,
  })

  const currentPlan = planList.find((p) => p.id === planId)
  return { plans, planList, planId, currentPlan, board, choosePlan, refreshAll, afterBoardChange, seat }
}
