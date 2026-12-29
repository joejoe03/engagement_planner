import {
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three'
import {
  grassTexture,
  marbleTexture,
  moonTexture,
  screenTexture,
  seededRandom,
  swirlTexture,
} from './textures'
import { DANCE_FLOOR, GARDEN, PALMS, PAVILION, PERGOLA, STAGE, STRIP, WALKWAY } from './venuePlan'

const FLOWERS = ['#fff4f4', '#f7c9d2', '#ef9fb3', '#fbe3da', '#d9718f']

/**
 * Tia Vie at Oro Plaza, by night: stylised, from drone and satellite pictures. Heights, the buildings'
 * details and whatever the pictures left in the dark are guesses.
 */
export function buildVenue(): Group {
  const venue = new Group()
  const random = seededRandom(42)

  const marbleMap = marbleTexture()
  marbleMap.repeat.set(0.25, 0.25)
  const marble = new MeshStandardMaterial({ map: marbleMap, roughness: 0.45 })
  const white = new MeshStandardMaterial({ color: '#f1ebe6', roughness: 0.7 })
  const wall = new MeshStandardMaterial({ color: '#e9ddd2', roughness: 0.9 })
  const dark = new MeshStandardMaterial({ color: '#15161a', roughness: 0.9 })
  const glow = (color: string) => new MeshBasicMaterial({ color })
  const warm = glow('#ffc37a')

  const add = (geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0, parent: Group = venue) => {
    const mesh = new Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  /** A box standing on `y`. */
  const box = (w: number, h: number, d: number, material: Material, x: number, y: number, z: number, parent?: Group) =>
    add(new BoxGeometry(w, h, d), material, x, y + h / 2, z, parent)
  const flat = (w: number, d: number, material: Material, x: number, y: number, z: number) => {
    const mesh = add(new PlaneGeometry(w, d), material, x, y, z)
    mesh.rotation.x = -Math.PI / 2
    mesh.castShadow = false
    return mesh
  }
  const light = (color: string, power: number, distance: number, x: number, y: number, z: number) => {
    const lamp = new PointLight(color, power, distance, 1.6)
    lamp.position.set(x, y, z)
    venue.add(lamp)
  }
  /** Many little blossoms in one draw call. */
  const blossoms = (spots: { x: number; y: number; z: number; size: number }[]) => {
    const mesh = new InstancedMesh(
      new IcosahedronGeometry(1, 0),
      new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, flatShading: true }),
      spots.length,
    )
    const matrix = new Matrix4()
    spots.forEach((s, i) => {
      matrix.makeScale(s.size, s.size, s.size).setPosition(s.x, s.y, s.z)
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new Color(FLOWERS[Math.floor(random() * FLOWERS.length)]))
    })
    venue.add(mesh)
  }
  const cluster = (x: number, y: number, z: number, radius: number, count: number) =>
    Array.from({ length: count }, () => ({
      x: x + (random() - 0.5) * 2 * radius,
      y: y + random() * radius * 1.2,
      z: z + (random() - 0.5) * 2 * radius,
      size: 0.1 + random() * 0.13,
    }))

  // Ground
  const grass = grassTexture()
  grass.repeat.set(14, 24)
  flat(260, 260, new MeshStandardMaterial({ color: '#23262b', roughness: 1 }), 0, -0.06, 0)
  flat(GARDEN.halfWidth * 2, 72, new MeshStandardMaterial({ map: grass, roughness: 1 }), 0, 0, 5)

  // Raised strips with steps, columns and LED screens along both long sides
  const stripLength = STRIP.zMax - STRIP.zMin
  const stripMiddle = (STRIP.zMax + STRIP.zMin) / 2
  const stripMaterial = new MeshStandardMaterial({ color: '#4b3a45', roughness: 0.9 })
  const stepMaterial = new MeshStandardMaterial({ color: '#75606c', roughness: 0.8 })
  const screen = new MeshBasicMaterial({ map: screenTexture() })
  for (const side of [-1, 1]) {
    const depth = GARDEN.halfWidth - STRIP.innerX
    box(depth, STRIP.height, stripLength, stripMaterial, side * (STRIP.innerX + depth / 2), 0, stripMiddle)
    const step = (STRIP.innerX - STRIP.stepsFromX) / 2
    box(step, STRIP.height * 0.67, stripLength, stepMaterial, side * (STRIP.innerX - step / 2), 0, stripMiddle)
    box(step, STRIP.height * 0.33, stripLength, stepMaterial, side * (STRIP.innerX - step * 1.5), 0, stripMiddle)
    box(0.3, 1.6, 58, wall, side * (GARDEN.halfWidth + 0.35), 0, 0)
    for (let i = 0; i <= 6; i++) {
      const z = STRIP.zMin + 0.6 + (i * (stripLength - 1.2)) / 6
      const x = side * (GARDEN.halfWidth - 0.3)
      box(0.9, 0.5, 0.9, white, x, STRIP.height, z)
      add(new CylinderGeometry(0.3, 0.36, 3.6, 16), white, x, STRIP.height + 2.3, z)
      box(1, 0.35, 1, white, x, STRIP.height + 4.1, z)
      add(new SphereGeometry(0.16, 10, 8), glow('#ff9ad0'), side * (GARDEN.halfWidth - 0.95), STRIP.height + 0.2, z)
      if (i < 6) {
        const middle = z + (stripLength - 1.2) / 12
        for (const offset of [-1.1, 0, 1.1]) box(0.12, 2.9, 0.75, screen, x, STRIP.height + 0.5, middle + offset)
      }
    }
  }

  // Stage: curved back, narrower front with steps
  const stageShape = (grow: number) => {
    const s = new Shape()
    // Shape coordinates are (x, -z): the stage's back is up.
    s.moveTo(-STAGE.halfWidth, 22.5)
    s.quadraticCurveTo(0, 30, STAGE.halfWidth, 22.5)
    s.quadraticCurveTo(11.5 + grow, 18.5 - grow, 7.5 + grow, 17.6 - grow)
    s.lineTo(4.5 + grow, 17.3 - grow)
    s.lineTo(3.6 + grow, 16.1 - grow)
    s.lineTo(-3.6 - grow, 16.1 - grow)
    s.lineTo(-4.5 - grow, 17.3 - grow)
    s.lineTo(-7.5 - grow, 17.6 - grow)
    s.quadraticCurveTo(-11.5 - grow, 18.5 - grow, -STAGE.halfWidth, 22.5)
    return s
  }
  for (const [grow, height] of [
    [0, STAGE.height],
    [0.35, STAGE.height * 0.67],
    [0.7, STAGE.height * 0.33],
  ] as const) {
    const mesh = add(new ExtrudeGeometry(stageShape(grow), { depth: height, bevelEnabled: false }), marble)
    mesh.rotation.x = -Math.PI / 2
  }

  // Draped backdrop following the stage's curved back, with a doorway in the middle
  const drape = new MeshStandardMaterial({ color: '#d9c7a8', roughness: 0.85, side: DoubleSide })
  const backZ = (x: number) => -26 + ((x / STAGE.halfWidth) ** 2) * 3.6
  for (const side of [-1, 1]) {
    const curtain = new PlaneGeometry(1, 4.4, 220, 1)
    const position = curtain.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const x = side * (1.5 + (position.getX(i) + 0.5) * (STAGE.halfWidth - 1.8))
      position.setXYZ(i, x, position.getY(i), backZ(x) + Math.sin(x * 9) * 0.13)
    }
    curtain.computeVertexNormals()
    add(curtain, drape, 0, STAGE.height + 2.2, 0)
    for (const x of [4, 7.5, 11]) {
      const swag = add(new TorusGeometry(1.5, 0.12, 6, 20, Math.PI), drape, side * x, 5, backZ(x) + 0.3)
      swag.rotation.z = Math.PI
      for (let i = 0; i < 6; i++) {
        const turn = (i / 6) * 2 * Math.PI
        add(
          new SphereGeometry(0.07, 8, 6),
          warm,
          side * x + Math.cos(turn) * 0.45,
          3.9 + (i % 2) * 0.2,
          backZ(x) + 0.8 + Math.sin(turn) * 0.3,
        )
      }
    }
    box(0.35, 3.6, 0.35, white, side * 1.4, STAGE.height, -25.7)
  }
  const arch = add(new TorusGeometry(1.4, 0.2, 8, 24, Math.PI), white, 0, STAGE.height + 3.5, -25.7)
  arch.castShadow = false
  box(2.6, 4.2, 0.1, dark, 0, STAGE.height, -26.1)
  for (let i = 0; i < 4; i++) box(3.4 - i * 0.2, 0.16, 0.5, marble, 0, STAGE.height + i * 0.16, -23.4 - i * 0.5)
  add(new SphereGeometry(4.2, 48, 32), new MeshBasicMaterial({ map: moonTexture() }), 0, 5.6, -31)

  // Flower-lined walkway from the stage to the dance floor
  const walkLength = WALKWAY.zMax - WALKWAY.zMin
  for (let i = 0; i < 3; i++) {
    const length = walkLength - (2 - i) * 0.4
    box(WALKWAY.halfWidth * 2, (WALKWAY.height * (3 - i)) / 3, length, marble, 0, 0, WALKWAY.zMin + length / 2)
  }
  const hedge: { x: number; y: number; z: number; size: number }[] = []
  for (let z = -14.5; z < WALKWAY.zMax; z += 0.35) {
    for (const side of [-1, 1]) hedge.push(...cluster(side * (WALKWAY.halfWidth + 0.05), 0.3, z, 0.32, 5))
  }
  for (const side of [-1, 1]) for (const x of [5.5, 8, 10.5]) hedge.push(...cluster(side * x, 0.85, -19.2, 0.55, 16))
  blossoms(hedge)

  // Dance floor
  const danceDepth = DANCE_FLOOR.zMax - DANCE_FLOOR.zMin
  const danceZ = (DANCE_FLOOR.zMax + DANCE_FLOOR.zMin) / 2
  box(DANCE_FLOOR.halfWidth * 2, 0.06, danceDepth, dark, 0, 0, danceZ)
  flat(
    DANCE_FLOOR.halfWidth * 2 - 0.1,
    danceDepth - 0.1,
    new MeshStandardMaterial({ map: swirlTexture(), roughness: 0.25 }),
    0,
    0.07,
    danceZ,
  )

  // Round pavilion
  const { x: px, z: pz, radius } = PAVILION
  for (let i = 0; i < 3; i++) {
    add(new CylinderGeometry(radius - i * 0.35, radius - i * 0.35, 0.16, 48), marble, px, 0.08 + i * 0.16, pz)
  }
  const columnRing = radius - 1.05
  const pavilionFlowers = []
  for (let i = 0; i < 8; i++) {
    const turn = ((i + 0.5) / 8) * 2 * Math.PI
    const x = px + Math.cos(turn) * columnRing
    const z = pz + Math.sin(turn) * columnRing
    box(0.65, 0.5, 0.65, white, x, 0.48, z)
    add(new CylinderGeometry(0.21, 0.26, 3.4, 16), white, x, 2.68, z)
    box(0.62, 0.22, 0.62, white, x, 4.35, z)
    if (i % 2 === 0) pavilionFlowers.push(...cluster(x, 0.6, z, 0.65, 34), ...cluster(x, 1.6, z, 0.4, 16))
    add(new CylinderGeometry(0.07, 0.07, 0.25, 8), warm, px + Math.cos(turn) * 1.5, 0.6, pz + Math.sin(turn) * 1.5)
  }
  blossoms(pavilionFlowers)
  for (const [y, tube] of [
    [4.65, 0.26],
    [5, 0.34],
  ] as const) {
    const ring = add(new TorusGeometry(columnRing, tube, 10, 64), white, px, y, pz)
    ring.rotation.x = Math.PI / 2
  }

  // Pergola with curtains
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 0, 1]) {
      box(0.18, 2.9, 0.18, white, PERGOLA.x + sx * 1.9, 0, PERGOLA.z + sz * 3)
      if (sz) box(0.08, 2.7, 0.7, drape, PERGOLA.x + sx * 1.9, 0, PERGOLA.z + sz * 2.6)
    }
    box(0.18, 0.18, 6.4, white, PERGOLA.x + sx * 1.9, 2.9, PERGOLA.z)
  }
  for (let i = 0; i <= 8; i++) box(4.2, 0.1, 0.12, white, PERGOLA.x, 3.08, PERGOLA.z - 3 + i * 0.75)
  box(1.2, 0.5, 4, new MeshStandardMaterial({ color: '#efe3d8' }), PERGOLA.x - 0.9, 0, PERGOLA.z)

  // Palms growing out of a glowing curved bench
  const bench = add(
    new TorusGeometry(1.5, 0.5, 14, 40, Math.PI * 1.7),
    new MeshStandardMaterial({ color: '#ff8a7a', emissive: '#ff4a3c', emissiveIntensity: 0.75, roughness: 0.6 }),
    PALMS.x,
    0.3,
    PALMS.z,
  )
  bench.rotation.x = Math.PI / 2
  bench.scale.z = 0.8
  const trunk = new MeshStandardMaterial({ color: '#8a6a48', roughness: 1 })
  const leaf = new MeshStandardMaterial({ color: '#5f8a3f', roughness: 0.9, flatShading: true })
  const palm = (x: number, z: number, height: number, leanX: number, leanZ: number) => {
    const top = new Vector3(x + leanX, height, z + leanZ)
    const curve = new CatmullRomCurve3([
      new Vector3(x, 0, z),
      new Vector3(x + leanX * 0.3, height * 0.5, z + leanZ * 0.3),
      top,
    ])
    add(new TubeGeometry(curve, 12, 0.15, 8), trunk)
    const fronds = new InstancedMesh(new ConeGeometry(0.24, 2.5, 4).translate(0, 1.25, 0), leaf, 26)
    const matrix = new Matrix4()
    for (let i = 0; i < 26; i++) {
      const droop = i < 12 ? 1.95 : 1.15
      matrix
        .makeRotationY((i / (i < 12 ? 12 : 14)) * 2 * Math.PI + (i < 12 ? 0 : 0.2))
        .multiply(new Matrix4().makeRotationZ(droop))
        .setPosition(top)
      fronds.setMatrixAt(i, matrix)
    }
    fronds.castShadow = true
    venue.add(fronds)
  }
  palm(PALMS.x - 0.3, PALMS.z, 7.2, -0.7, 0.3)
  palm(PALMS.x + 0.3, PALMS.z + 0.2, 6.2, 0.8, 0.4)
  palm(PALMS.x, PALMS.z - 0.3, 6.7, 0.1, -0.8)

  // The curved two-storey building around the entrance, and its arch
  const pinkWindow = glow('#ff9fb4')
  const amberWindow = glow('#ffb36b')
  const segment = (x: number, z: number, turn: number, width: number) => {
    const part = new Group()
    part.position.set(x, 0, z)
    part.rotation.y = turn
    // Local -z faces the garden.
    box(width, 6.6, 3, wall, 0, 0, 1.5, part)
    box(width + 0.1, 0.25, 3.6, white, 0, 3.3, 1.3, part)
    box(width + 0.1, 0.3, 3.4, white, 0, 6.6, 1.4, part)
    box(width, 0.7, 0.15, white, 0, 3.55, -0.4, part)
    box(width * 0.5, 2.3, 0.1, pinkWindow, 0, 0.2, -0.03, part)
    box(width * 0.4, 1.5, 0.1, amberWindow, 0, 4.4, -0.03, part)
    for (const side of [-1, 1]) add(new CylinderGeometry(0.16, 0.19, 3.3, 12), white, (side * width) / 2, 1.65, -0.35, part)
    venue.add(part)
  }
  const bay = 11
  const bayZ = 28.5
  for (let i = 0; i < 5; i++) {
    const turn = 0.24 + ((i + 0.5) / 5) * (Math.PI / 2 - 0.24)
    for (const side of [-1, 1]) {
      segment(side * Math.sin(turn) * bay, bayZ + Math.cos(turn) * bay, side * turn, 3.1)
    }
  }
  for (const side of [-1, 1]) for (const x of [12.8, 15.8, 18.8]) segment(side * x, 29.4, 0, 3)

  const gate = bayZ + bay
  const entryWall = new MeshStandardMaterial({ color: '#f3b193', emissive: '#ff5a2c', emissiveIntensity: 0.28 })
  const gateArch = add(new TorusGeometry(2.1, 0.45, 10, 28, Math.PI), entryWall, 0, 3, gate)
  gateArch.castShadow = false
  for (const side of [-1, 1]) {
    box(0.9, 3, 0.9, entryWall, side * 2.1, 0, gate)
    box(0.25, 1, 22, entryWall, side * 2.6, 0, gate + 11.5)
    for (let z = gate - 5; z < gate + 22; z += 1.5) {
      add(new CylinderGeometry(0.08, 0.08, 0.35, 8), warm, side * 1.7, 0.18, z)
    }
  }
  flat(3.2, 30, new MeshStandardMaterial({ color: '#b5432f', roughness: 0.9 }), 0, 0.02, gate + 8)

  // Some of the hotel grounds, so the garden does not float in the dark
  const canopy = new MeshStandardMaterial({ color: '#1f3b26', roughness: 1 })
  const bushes = new InstancedMesh(new IcosahedronGeometry(1, 1), canopy, 70)
  const bush = new Matrix4()
  for (let i = 0; i < 70; i++) {
    const size = 1 + random() * 1.6
    const side = i % 2 ? 1 : -1
    bush.makeScale(size, size * 1.3, size).setPosition(side * (24 + random() * 14), size * 0.8, -42 + random() * 88)
    bushes.setMatrixAt(i, bush)
  }
  venue.add(bushes)
  const stars = new InstancedMesh(new CircleGeometry(0.22, 5), glow('#cfd8ea'), 160)
  const star = new Matrix4()
  for (let i = 0; i < 160; i++) {
    const turn = random() * 2 * Math.PI
    const up = 0.15 + random() * 1.1
    const at = new Vector3(Math.cos(turn) * Math.cos(up), Math.sin(up), Math.sin(turn) * Math.cos(up)).multiplyScalar(150)
    star.lookAt(new Vector3(), at, new Vector3(0, 1, 0)).setPosition(at)
    stars.setMatrixAt(i, star)
  }
  stars.frustumCulled = false
  venue.add(stars)

  // Party lights
  light('#ffb27a', 60, 16, px, 3.4, pz)
  light('#ff9ccb', 110, 26, -9, 6, -18)
  light('#ff9ccb', 110, 26, 9, 6, -18)
  light('#ffd9a0', 50, 14, 0, 4.5, -23)
  light('#ff6fae', 90, 26, -17, 5, 3)
  light('#ff6fae', 90, 26, 17, 5, 3)
  light('#ff7a4a', 90, 20, 0, 4, gate - 3)
  light('#ff5a48', 40, 12, PALMS.x, 2.5, PALMS.z)
  return venue
}
