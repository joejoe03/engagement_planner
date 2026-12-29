import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { BoardTable } from '@/api/types'
import { Alert, Button } from '@/components/ui'
import { SeatingScene, type SceneEvents, type ViewName } from './scene/SeatingScene'

export interface VenueCanvasProps extends SceneEvents {
  tables: BoardTable[]
  selectedTableId: string | null
  selectedGuestId: string | null
  /** Dragging moves tables instead of the camera. */
  arranging: boolean
  /** Fly to this table. A new object means a new request. */
  focus: { tableId: string } | null
  /** A guest from the list was dropped on a table. */
  onDropGuest: (tableId: string) => void
  /** Arrow keys, while arranging: metres to move the selected table. */
  onNudge: (dx: number, dz: number) => void
  /** Shown over the picture. */
  children?: ReactNode
}

const VIEWS: [ViewName, string][] = [
  ['overview', 'Overview'],
  ['top', 'From above'],
  ['stage', 'Stage'],
  ['entrance', 'Entrance'],
]
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-0.25, 0],
  ArrowRight: [0.25, 0],
  ArrowUp: [0, -0.25],
  ArrowDown: [0, 0.25],
}

function has3d(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return context !== null
  } catch {
    return false
  }
}

export default function VenueCanvas(props: VenueCanvasProps) {
  const { tables, selectedTableId, selectedGuestId, arranging, focus, onDropGuest, onNudge, children } = props
  const [supported] = useState(has3d)
  const holder = useRef<HTMLDivElement>(null)
  const scene = useRef<SeatingScene | null>(null)
  const latest = useRef<SceneEvents>(props)
  useEffect(() => {
    latest.current = props
  })

  useEffect(() => {
    if (!supported || !holder.current) return
    const made = new SeatingScene(holder.current, {
      onTable: (id) => latest.current.onTable(id),
      onGuest: (guestId, tableId) => latest.current.onGuest(guestId, tableId),
      onNothing: () => latest.current.onNothing(),
      onMove: (id, to) => latest.current.onMove(id, to),
      onMoveRefused: (id, obstacle) => latest.current.onMoveRefused(id, obstacle),
    })
    scene.current = made
    return () => {
      scene.current = null
      made.dispose()
    }
  }, [supported])

  useEffect(() => scene.current?.setTables(tables), [tables])
  useEffect(() => scene.current?.setSelection(selectedTableId, selectedGuestId), [selectedTableId, selectedGuestId])
  useEffect(() => scene.current?.setArranging(arranging), [arranging])
  useEffect(() => {
    if (focus) scene.current?.focusTable(focus.tableId)
  }, [focus])

  if (!supported) {
    return (
      <Alert>
        This browser cannot show 3D pictures. Everything can still be done here with the lists, or on the Seating plan
        page.
      </Alert>
    )
  }
  return (
    <div className="venue">
      <div
        ref={holder}
        className="venue__picture"
        role="application"
        aria-label="The venue in 3D. The same tables are in the Table list beside it."
        tabIndex={0}
        onKeyDown={(event) => {
          const step = ARROWS[event.key]
          if (!step || !arranging || !selectedTableId) return
          event.preventDefault()
          onNudge(...step)
        }}
        onDragOver={(event) => {
          if (scene.current?.hoverAt(event.clientX, event.clientY)) event.preventDefault() // allow dropping here
        }}
        onDragLeave={() => scene.current?.clearHover()}
        onDrop={(event) => {
          event.preventDefault()
          const tableId = scene.current?.hoverAt(event.clientX, event.clientY)
          scene.current?.clearHover()
          if (tableId) onDropGuest(tableId)
        }}
      />
      <div className="venue__views" role="group" aria-label="Camera">
        {VIEWS.map(([name, label]) => (
          <Button key={name} size="small" onClick={() => scene.current?.view(name)}>
            {label}
          </Button>
        ))}
      </div>
      {children}
    </div>
  )
}
