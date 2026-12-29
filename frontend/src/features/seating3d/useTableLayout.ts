import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/api/queryKeys'
import { updateTable } from '@/api/seating'
import type { BoardTable, SeatingBoard, TableLayout } from '@/api/types'

export type LayoutPatch = Partial<TableLayout & { capacity: number }>

/** The tables as they should be shown: saved, plus changes on their way to the server. */
export function withDrafts(tables: BoardTable[], drafts: Record<string, LayoutPatch>): BoardTable[] {
  return tables.map((t) => (drafts[t.id] ? { ...t, ...drafts[t.id] } : t))
}

const SAVE_DELAY = 400 // ms after the last change, so dragging a slider is one request

/**
 * Changes to how tables stand. They show at once (as drafts on top of the saved board) and are saved shortly
 * after, one request at a time so they arrive in order.
 */
export function useTableLayout(eventId: string) {
  const queryClient = useQueryClient()
  const [drafts, setDrafts] = useState<Record<string, LayoutPatch>>({})
  const [error, setError] = useState<unknown>(null)
  const waiting = useRef(new Map<string, { patch: LayoutPatch; timer: number }>())
  const latest = useRef(new Map<string, number>())
  const queue = useRef<Promise<void>>(Promise.resolve())

  const save = (id: string) => {
    const entry = waiting.current.get(id)
    if (!entry) return
    window.clearTimeout(entry.timer)
    waiting.current.delete(id)
    const version = latest.current.get(id)
    const forgetDraft = () => {
      if (latest.current.get(id) !== version) return // changed again meanwhile: that save will clear it
      setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)))
    }
    queue.current = queue.current.then(async () => {
      try {
        const saved = await updateTable(eventId, id, entry.patch)
        // Tables are shared by every plan, so every plan in the cache gets the new layout.
        queryClient.setQueriesData<SeatingBoard>({ queryKey: queryKeys.seatingBoards(eventId) }, (board) =>
          board ? { ...board, tables: board.tables.map((t) => (t.id === id ? { ...t, ...saved } : t)) } : board,
        )
        if ('capacity' in entry.patch) {
          // The server may give people other chairs.
          await queryClient.invalidateQueries({ queryKey: queryKeys.seatingBoards(eventId) })
        }
        if ('capacity' in entry.patch || 'shape' in entry.patch) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(eventId) })
          void queryClient.invalidateQueries({ queryKey: queryKeys.audit(eventId) })
        }
      } catch (reason) {
        setError(reason)
        void queryClient.invalidateQueries({ queryKey: queryKeys.seating(eventId) })
      }
      forgetDraft()
    })
  }

  const change = (id: string, patch: LayoutPatch) => {
    setError(null)
    setDrafts((all) => ({ ...all, [id]: { ...all[id], ...patch } }))
    const before = waiting.current.get(id)
    if (before) window.clearTimeout(before.timer)
    latest.current.set(id, (latest.current.get(id) ?? 0) + 1)
    waiting.current.set(id, {
      patch: { ...before?.patch, ...patch },
      timer: window.setTimeout(() => save(id), SAVE_DELAY),
    })
  }

  // Leaving the page must not lose a change that is still waiting.
  const saveRef = useRef(save)
  useEffect(() => {
    saveRef.current = save
  })
  useEffect(() => {
    const pending = waiting.current
    return () => [...pending.keys()].forEach((id) => saveRef.current(id))
  }, [])

  return { change, drafts, error, clearError: () => setError(null) }
}
