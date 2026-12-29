import type { SeatingTable } from '@/api/types'
import { obstacleAt, type Point } from './scene/venuePlan'

type Sized = Pick<SeatingTable, 'shape' | 'capacity' | 'length' | 'width'>
type Placed = Sized & Pick<SeatingTable, 'x' | 'z' | 'rotation'>

export interface Chair extends Point {
  /** Turn around the vertical axis (radians) that puts the chair's back away from the table. */
  angle: number
}

const CHAIR_SPACE = 0.75 // table edge per person
const CHAIR_GAP = 0.35 // table edge to the middle of a chair
const CHAIR_REACH = 0.6 // table edge to the back of a chair
const MAX_AUTO = 12

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const round1 = (value: number) => Math.round(value * 10) / 10

/** The table's real size: what was set, else what its seats need. */
export function tableSize({ shape, capacity, length, width }: Sized): { length: number; width: number } {
  const diameter = (capacity * CHAIR_SPACE) / Math.PI - 2 * CHAIR_GAP
  if (shape === 'ROUND') {
    const size = length ?? round1(clamp(diameter, 1, MAX_AUTO))
    return { length: size, width: size }
  }
  if (shape === 'OVAL') {
    const auto = clamp(diameter * 1.25, 1.4, MAX_AUTO)
    return { length: length ?? round1(auto), width: width ?? round1(Math.max(0.9, auto * 0.6)) }
  }
  const w = width ?? 1.1
  const perSide = Math.ceil((capacity - 2 * chairsAtEachEnd(capacity, w)) / 2)
  return { length: length ?? round1(clamp(perSide * CHAIR_SPACE + 0.2, 1.1, MAX_AUTO)), width: w }
}

function chairsAtEachEnd(capacity: number, width: number): number {
  return capacity < 6 ? 0 : Math.min(Math.floor(width / 0.9), Math.floor(capacity / 4))
}

/** One chair per seat, in the table's own coordinates (length along x). */
export function chairPositions(table: Sized): Chair[] {
  const { length, width } = tableSize(table)
  const n = table.capacity
  if (table.shape === 'RECTANGLE') {
    const ends = chairsAtEachEnd(n, width)
    const sides = n - 2 * ends
    const far = Math.ceil(sides / 2)
    const row = (count: number, size: number, place: (offset: number) => Chair) =>
      Array.from({ length: count }, (_, i) => place(((i + 0.5) / count - 0.5) * size))
    const dx = length / 2 + CHAIR_GAP
    const dz = width / 2 + CHAIR_GAP
    return [
      ...row(far, length, (o) => ({ x: o, z: -dz, angle: Math.PI })),
      ...row(ends, width, (o) => ({ x: dx, z: o, angle: Math.PI / 2 })),
      ...row(sides - far, length, (o) => ({ x: -o, z: dz, angle: 0 })),
      ...row(ends, width, (o) => ({ x: -dx, z: -o, angle: -Math.PI / 2 })),
    ]
  }
  // Round and oval: evenly spaced along the ellipse the chairs stand on.
  const a = length / 2 + CHAIR_GAP
  const b = width / 2 + CHAIR_GAP
  const steps = 360
  const walked = [0]
  for (let i = 1; i <= steps; i++) {
    const t0 = ((i - 1) / steps) * 2 * Math.PI
    const t1 = (i / steps) * 2 * Math.PI
    walked.push(walked[i - 1]! + Math.hypot(a * (Math.cos(t1) - Math.cos(t0)), b * (Math.sin(t1) - Math.sin(t0))))
  }
  const total = walked[steps]!
  return Array.from({ length: n }, (_, i) => {
    const at = walked.findIndex((d) => d >= (i / n) * total)
    const t = (at / steps) * 2 * Math.PI
    // The outward direction of an ellipse is (cos t / a, sin t / b), not the direction from its middle.
    return { x: a * Math.cos(t), z: b * Math.sin(t), angle: Math.atan2(Math.cos(t) / a, Math.sin(t) / b) }
  })
}

/** Points around the table and its chairs, in venue coordinates. */
function outline(table: Placed): Point[] {
  const { length, width } = tableSize(table)
  const a = length / 2 + CHAIR_REACH
  const b = width / 2 + CHAIR_REACH
  const turn = (table.rotation * Math.PI) / 180
  return Array.from({ length: 32 }, (_, i) => {
    const t = (i / 32) * 2 * Math.PI
    let x = Math.cos(t)
    let z = Math.sin(t)
    if (table.shape === 'RECTANGLE') {
      const stretch = 1 / Math.max(Math.abs(x), Math.abs(z))
      x *= stretch
      z *= stretch
    }
    x *= a
    z *= b
    return { x: table.x + x * Math.cos(turn) + z * Math.sin(turn), z: table.z - x * Math.sin(turn) + z * Math.cos(turn) }
  })
}

function covers(table: Placed, p: Point): boolean {
  const { length, width } = tableSize(table)
  const turn = (table.rotation * Math.PI) / 180
  const dx = p.x - table.x
  const dz = p.z - table.z
  const x = (dx * Math.cos(turn) - dz * Math.sin(turn)) / (length / 2 + CHAIR_REACH)
  const z = (dx * Math.sin(turn) + dz * Math.cos(turn)) / (width / 2 + CHAIR_REACH)
  return table.shape === 'RECTANGLE' ? Math.abs(x) < 1 && Math.abs(z) < 1 : x * x + z * z < 1
}

/** What the table (chairs included) stands on that it should not, or null. */
export function obstacleUnder(table: Placed): string | null {
  for (const point of [{ x: table.x, z: table.z }, ...outline(table)]) {
    const obstacle = obstacleAt(point)
    if (obstacle) return obstacle
  }
  return null
}

export function overlaps(a: Placed, b: Placed): boolean {
  return covers(a, b) || covers(b, a) || outline(a).some((p) => covers(b, p)) || outline(b).some((p) => covers(a, p))
}

/** First names, with the rest added only where two people at the table share one. */
export function shortNames(names: string[]): string[] {
  const first = names.map((n) => n.trim().split(/\s+/)[0] ?? n)
  return names.map((name, i) => (first.filter((f) => f === first[i]).length > 1 ? name.trim() : first[i]!))
}
