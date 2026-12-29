/**
 * The fixed parts of the venue (Tia Vie, Oro Plaza), in metres from the middle of the garden.
 * x: -20 to 20 across; z: -30 (stage) to 30 (entrance). Measured from satellite and drone pictures, so
 * expect errors of a metre or so. backend/seating/layout.py places new tables clear of these.
 */
export const GARDEN = { halfWidth: 20, halfLength: 30 }
/** The raised strips along both long sides, reached by steps. */
export const STRIP = { innerX: 14.2, height: 0.45, zMin: -14, zMax: 19, stepsFromX: 13.4 }
export const STAGE = { halfWidth: 14, front: -15.5, back: -26, height: 0.9 }
export const WALKWAY = { halfWidth: 2.4, zMin: -16.5, zMax: -7.4, height: 0.5 }
export const DANCE_FLOOR = { halfWidth: 4.1, zMin: -7.4, zMax: 3 }
export const PAVILION = { x: 0, z: 24, radius: 4.4 }
export const PERGOLA = { x: -13, z: 23.2, halfWidth: 2.2, halfLength: 3.4 }
export const PALMS = { x: 12.5, z: 24, radius: 2.4 }

export interface Point {
  x: number
  z: number
}

/** Tables may stand anywhere the server accepts; see MAX_X and MAX_Z in backend/seating/layout.py. */
const LIMIT = { x: 18, z: 28 }

/** Height of the ground a table stands on. */
export function groundHeight({ x, z }: Point): number {
  return Math.abs(x) >= STRIP.innerX && z >= STRIP.zMin && z <= STRIP.zMax ? STRIP.height : 0
}

/** Which fixed thing is at this point ("on the stage"), or null when a table can stand there. */
export function obstacleAt({ x, z }: Point): string | null {
  const ax = Math.abs(x)
  if (ax < STAGE.halfWidth && z < STAGE.front) return 'on the stage'
  if (ax < WALKWAY.halfWidth + 0.4 && z < WALKWAY.zMax) return 'on the stage walkway'
  if (ax < DANCE_FLOOR.halfWidth && z >= DANCE_FLOOR.zMin && z < DANCE_FLOOR.zMax) return 'on the dance floor'
  if (Math.hypot(x - PAVILION.x, z - PAVILION.z) < PAVILION.radius + 0.3) return 'in the pavilion'
  if (Math.abs(x - PERGOLA.x) < PERGOLA.halfWidth && Math.abs(z - PERGOLA.z) < PERGOLA.halfLength)
    return 'in the pergola'
  if (Math.hypot(x - PALMS.x, z - PALMS.z) < PALMS.radius) return 'on the palm bench'
  if (ax > GARDEN.halfWidth - 0.5 || Math.abs(z) > GARDEN.halfLength - 1) return 'outside the garden'
  return null
}

/** Keeps a table centre inside the garden and off the steps of the side strips. */
export function snapToGround({ x, z }: Point): Point {
  let cx = Math.max(-LIMIT.x, Math.min(LIMIT.x, x))
  const cz = Math.max(-LIMIT.z, Math.min(LIMIT.z, z))
  const ax = Math.abs(cx)
  if (cz > STRIP.zMin - 1 && cz < STRIP.zMax + 1 && ax > 12 && ax < 15.7) {
    cx = Math.sign(cx) * (ax < STRIP.innerX ? 12 : 15.7)
  }
  return { x: Math.round(cx * 100) / 100, z: Math.round(cz * 100) / 100 }
}
