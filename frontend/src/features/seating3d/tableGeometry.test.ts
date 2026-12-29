import type { TableShape } from '@/api/types'
import { groundHeight, obstacleAt, snapToGround } from './scene/venuePlan'
import { chairPositions, obstacleUnder, overlaps, shortNames, tableSize } from './tableGeometry'

const table = (over: Partial<Parameters<typeof overlaps>[0]> = {}) => ({
  shape: 'ROUND' as TableShape,
  capacity: 10,
  length: null,
  width: null,
  x: 7.2,
  z: 2.5,
  rotation: 0,
  ...over,
})

describe('chairs', () => {
  it.each(['ROUND', 'RECTANGLE', 'OVAL'] as const)('gives every seat of a %s table room for a person', (shape) => {
    for (const capacity of [1, 2, 5, 6, 8, 10, 12, 20, 31]) {
      const chairs = chairPositions(table({ shape, capacity }))
      expect(chairs).toHaveLength(capacity)
      for (const [i, a] of chairs.entries()) {
        expect(Number.isFinite(a.x + a.z + a.angle)).toBe(true)
        for (const b of chairs.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.45)
      }
    }
  })

  it('uses the size that was set, else one that fits the seats', () => {
    expect(tableSize(table())).toEqual({ length: 1.7, width: 1.7 })
    expect(tableSize(table({ length: 3, width: 9 }))).toEqual({ length: 3, width: 3 }) // round: only a diameter
    expect(tableSize(table({ shape: 'RECTANGLE', width: 2 })).width).toBe(2)
  })
})

describe('where tables can stand', () => {
  it('knows the fixed parts of the venue', () => {
    expect(obstacleAt({ x: 0, z: -20 })).toBe('on the stage')
    expect(obstacleAt({ x: 0, z: 0 })).toBe('on the dance floor')
    expect(obstacleAt({ x: 0, z: 24 })).toBe('in the pavilion')
    expect(obstacleAt({ x: 7.2, z: 2.5 })).toBeNull()
  })

  it('counts the chairs too', () => {
    expect(obstacleUnder(table())).toBeNull()
    expect(obstacleUnder(table({ x: 5 }))).toBe('on the dance floor')
  })

  it('notices tables that touch, whichever way they are turned', () => {
    expect(overlaps(table(), table({ x: 11 }))).toBe(false)
    expect(overlaps(table(), table({ x: 9 }))).toBe(true)
    const long = table({ shape: 'RECTANGLE', length: 6, width: 1 })
    expect(overlaps(long, table({ z: 6 }))).toBe(false)
    expect(overlaps({ ...long, rotation: 90 }, table({ z: 6 }))).toBe(true)
  })

  it('never leaves a table half on the steps, and raises it on the side strips', () => {
    expect(snapToGround({ x: 13.5, z: 0 }).x).toBe(12)
    expect(snapToGround({ x: -14.5, z: 0 }).x).toBe(-15.7)
    expect(snapToGround({ x: 99, z: -99 })).toEqual({ x: 18, z: -28 })
    expect(groundHeight({ x: 17, z: 0 })).toBeGreaterThan(0)
    expect(groundHeight({ x: 11, z: 0 })).toBe(0)
  })
})

it('shows first names, and full names where two people share one', () => {
  expect(shortNames(['Sarah Haddad', 'Omar Aziz', 'Sarah Nabil'])).toEqual(['Sarah Haddad', 'Omar', 'Sarah Nabil'])
})
