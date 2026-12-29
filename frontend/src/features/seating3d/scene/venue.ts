import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector2,
  type Material,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildGrass, buildPalms, buildTrees, Flowers, type Tree } from './plants'
import {
  flareTexture,
  grassTexture,
  marbleTexture,
  moonTexture,
  screenTexture,
  seededRandom,
  skyTexture,
  swirlTexture,
  uplightTexture,
} from './textures'
import { DANCE_FLOOR, GARDEN, groundHeight, obstacleAt, PALMS, PAVILION, PERGOLA, STAGE, STRIP, WALKWAY } from './venuePlan'

/** A light source as seen by the camera: brighter than white, so it glows. */
const lamp = (color: string, power = 3) => new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) })

/** Draws everything that shares a material in one go; hundreds of small meshes would be slow. */
function mergeStatic(venue: Group) {
  const byMaterial = new Map<string, Mesh[]>()
  venue.updateMatrixWorld(true)
  venue.traverse((object) => {
    if (!(object instanceof Mesh) || object instanceof InstancedMesh) return
    const key = `${(object.material as Material).uuid} ${object.castShadow} ${object.receiveShadow}`
    byMaterial.set(key, [...(byMaterial.get(key) ?? []), object])
  })
  const used = new Set<BufferGeometry>()
  for (const meshes of byMaterial.values()) {
    if (meshes.length < 2) continue
    const merged = mergeGeometries(
      meshes.map((mesh) => {
        used.add(mesh.geometry)
        const copy = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
        return copy.applyMatrix4(mesh.matrixWorld)
      }),
    )
    const all = new Mesh(merged, meshes[0]!.material)
    all.castShadow = meshes[0]!.castShadow
    all.receiveShadow = meshes[0]!.receiveShadow
    for (const mesh of meshes) mesh.removeFromParent()
    venue.add(all)
  }
  for (const geometry of used) geometry.dispose()
}

/** A fluted column with a base and a leafy capital, standing on y = 0. */
function columnGeometry(height: number, radius: number): BufferGeometry {
  const shaftHeight = height - radius * 3.4
  const shaft = new CylinderGeometry(radius * 0.84, radius, shaftHeight, 40)
  const position = shaft.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const turn = Math.atan2(position.getZ(i), position.getX(i))
    const groove = 1 - 0.07 * Math.abs(Math.sin(turn * 10))
    position.setXYZ(i, position.getX(i) * groove, position.getY(i), position.getZ(i) * groove)
  }
  shaft.computeVertexNormals()
  const top = height - radius * 2
  const parts: BufferGeometry[] = [
    new BoxGeometry(radius * 3, radius * 0.7, radius * 3).translate(0, radius * 0.35, 0),
    new TorusGeometry(radius * 1.08, radius * 0.22, 8, 28).rotateX(Math.PI / 2).translate(0, radius * 0.92, 0),
    shaft.translate(0, radius * 1.1 + shaftHeight / 2, 0),
    new CylinderGeometry(radius * 1.45, radius * 0.85, radius * 1.5, 20).translate(0, top + radius * 0.75, 0),
    new BoxGeometry(radius * 3.1, radius * 0.5, radius * 3.1).translate(0, height - radius * 0.25, 0),
  ]
  for (let i = 0; i < 16; i++) {
    const low = i < 8
    parts.push(
      new SphereGeometry(radius * 0.3, 8, 6)
        .scale(0.75, 1.7, 0.5)
        .rotateX(0.45)
        .translate(0, top + radius * (low ? 0.4 : 1.05), radius * (low ? 1.02 : 1.38))
        .rotateY((i / 8) * 2 * Math.PI + (low ? 0 : Math.PI / 8)),
    )
  }
  return mergeGeometries(parts)
}

/** A doorway or window with a round top, its foot on y = 0. */
function archShape(width: number, height: number): Shape {
  const half = width / 2
  const shape = new Shape()
  shape.moveTo(-half, 0)
  shape.lineTo(half, 0)
  shape.lineTo(half, height - half)
  shape.absarc(0, height - half, half, 0, Math.PI, false)
  shape.lineTo(-half, 0)
  return shape
}

/**
 * Tia Vie at Oro Plaza, by night: stylised, from drone and satellite pictures. Heights, the buildings'
 * details and whatever the pictures left in the dark are guesses.
 *
 * `rich` adds what weaker devices can do without (grass blades, more trees).
 */
export function buildVenue(rich: boolean): Group {
  const venue = new Group()
  const random = seededRandom(42)
  const flowers = new Flowers(random)

  const marbleMap = marbleTexture()
  marbleMap.repeat.set(0.25, 0.25)
  const marble = new MeshStandardMaterial({ map: marbleMap, roughness: 0.22, metalness: 0.02 })
  const white = new MeshStandardMaterial({ color: '#f4eee8', roughness: 0.5 })
  const dark = new MeshStandardMaterial({ color: '#121216', roughness: 0.6 })
  const gold = new MeshStandardMaterial({ color: '#d9ab5c', roughness: 0.25, metalness: 0.9 })
  const uplight = uplightTexture()
  /** Painted wall with coloured lamps along its foot. */
  const litWall = (color: string, glow: string, power: number) =>
    new MeshStandardMaterial({ color, roughness: 0.85, emissive: glow, emissiveMap: uplight, emissiveIntensity: power })
  const wall = litWall('#d8cabd', '#ff4f8d', 0.75)
  const warmBulb = lamp('#ffb45e', 5)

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
    const source = new PointLight(color, power, distance, 1.6)
    source.position.set(x, y, z)
    venue.add(source)
  }
  const softGlow = flareTexture(false)
  const starGlow = flareTexture(true)
  const flare = (color: string, size: number, x: number, y: number, z: number, rays = false, opacity = 0.8) => {
    const sprite = new Sprite(
      new SpriteMaterial({
        map: rays ? starGlow : softGlow,
        color,
        opacity,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    )
    sprite.scale.setScalar(size)
    sprite.position.set(x, y, z)
    venue.add(sprite)
  }
  /** Coloured light falling on the ground, without the cost of a real lamp. */
  const pool = (color: string, w: number, d: number, x: number, z: number, opacity: number, y = 0.03) => {
    const mesh = flat(
      w,
      d,
      new MeshBasicMaterial({
        map: softGlow,
        color,
        opacity,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      x,
      y,
      z,
    )
    mesh.receiveShadow = false
    return mesh
  }

  // Sky, and the lights of the city around
  const sky = add(new SphereGeometry(230, 48, 32), new MeshBasicMaterial({ map: skyTexture(), side: BackSide, fog: false }))
  sky.castShadow = sky.receiveShadow = false
  const city = new Float32Array(700 * 3)
  const cityColors = new Float32Array(700 * 3)
  for (let i = 0; i < 700; i++) {
    const turn = random() * 2 * Math.PI
    const away = 75 + random() * 120
    city.set([Math.cos(turn) * away, 1 + random() ** 3 * 16, Math.sin(turn) * away], i * 3)
    new Color(['#ffb35c', '#ffd9a1', '#ff9440', '#dfe9ff'][i % 4]).multiplyScalar(0.7 + random() * 1.6).toArray(cityColors, i * 3)
  }
  const cityLights = new BufferGeometry()
  cityLights.setAttribute('position', new BufferAttribute(city, 3))
  cityLights.setAttribute('color', new BufferAttribute(cityColors, 3))
  venue.add(new Points(cityLights, new PointsMaterial({ size: 0.55, vertexColors: true, fog: false })))

  // Ground
  const grass = grassTexture()
  grass.repeat.set(9, 16)
  flat(460, 460, new MeshStandardMaterial({ color: '#1b1b20', roughness: 1 }), 0, -0.06, 0)
  flat(
    GARDEN.halfWidth * 2,
    72,
    new MeshStandardMaterial({ map: grass, bumpMap: grass, bumpScale: 1.5, roughness: 0.95 }),
    0,
    0,
    5,
  )
  if (rich) {
    venue.add(
      buildGrass(
        42000,
        random,
        (x, z) => !obstacleAt({ x, z }) && !(Math.abs(x) > STRIP.stepsFromX && groundHeight({ x: 15 * Math.sign(x), z }) > 0),
      ),
    )
  }
  for (const [x, z, w, d] of [
    [-6, 11, 5, 14],
    [5, 15, 4, 11],
    [9, 5, 5, 12],
    [-10, -4, 4, 13],
  ] as const) {
    pool('#a7b52e', w, d, x, z, 0.16).rotation.z = 0.5 * Math.sign(x)
  }

  // Raised strips with lit steps, columns and LED screens along both long sides
  const stripLength = STRIP.zMax - STRIP.zMin
  const stripMiddle = (STRIP.zMax + STRIP.zMin) / 2
  const stripMaterial = new MeshStandardMaterial({ color: '#33272f', roughness: 0.7 })
  const stepMaterial = new MeshStandardMaterial({ color: '#241c22', roughness: 0.5 })
  const stepEdge = lamp('#ffb3cc', 1.3)
  const screen = new MeshBasicMaterial({ map: screenTexture(), color: new Color(1.7, 1.7, 1.7) })
  const tallColumn = columnGeometry(5.2, 0.38)
  const columnLamp = lamp('#ff9ad8', 6)
  const columnLight = litWall('#f1e7e2', '#ff62ac', 0.9)
  for (const side of [-1, 1]) {
    const depth = GARDEN.halfWidth - STRIP.innerX
    box(depth, STRIP.height, stripLength, stripMaterial, side * (STRIP.innerX + depth / 2), 0, stripMiddle)
    const step = (STRIP.innerX - STRIP.stepsFromX) / 2
    box(step, STRIP.height * 0.67, stripLength, stepMaterial, side * (STRIP.innerX - step / 2), 0, stripMiddle)
    box(step, STRIP.height * 0.33, stripLength, stepMaterial, side * (STRIP.innerX - step * 1.5), 0, stripMiddle)
    for (let i = 0; i < 3; i++) {
      box(0.025, 0.02, stripLength, stepEdge, side * (STRIP.innerX - step * i), STRIP.height * (1 - i / 3) - 0.005, stripMiddle)
    }
    box(0.3, 1.9, 58, wall, side * (GARDEN.halfWidth + 0.35), 0, 0)
    box(0.5, 0.12, 58, white, side * (GARDEN.halfWidth + 0.35), 1.9, 0)
    for (let i = 0; i <= 6; i++) {
      const z = STRIP.zMin + 0.6 + (i * (stripLength - 1.2)) / 6
      const x = side * (GARDEN.halfWidth - 0.45)
      add(tallColumn, columnLight, x, STRIP.height, z)
      add(new SphereGeometry(0.11, 12, 8), columnLamp, x, STRIP.height + 5.4, z)
      flare('#ff7cc8', 3.6, x, STRIP.height + 5.4, z, true)
      pool('#ff4fa0', 3, 3, x - side * 0.9, z, 0.5, STRIP.height + 0.02)
      if (i < 6) {
        const middle = z + (stripLength - 1.2) / 12
        for (const offset of [-1.2, 0, 1.2]) {
          box(0.16, 3.5, 0.94, dark, x + side * 0.02, STRIP.height + 0.3, middle + offset)
          box(0.05, 3.36, 0.8, screen, x - side * 0.08, STRIP.height + 0.37, middle + offset)
        }
        pool('#2f8dff', 3.4, 5, x - side * 1.4, middle, 0.22, STRIP.height + 0.025)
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
    const mesh = add(new ExtrudeGeometry(stageShape(grow), { depth: height, bevelEnabled: false, curveSegments: 32 }), marble)
    mesh.rotation.x = -Math.PI / 2
  }

  // Draped backdrop following the stage's curved back, with a doorway in the middle
  const drape = new MeshStandardMaterial({
    color: '#cdb793',
    roughness: 0.75,
    side: DoubleSide,
    emissive: '#ff9d4d',
    emissiveMap: uplight,
    emissiveIntensity: 0.55,
  })
  const backZ = (x: number) => -26 + ((x / STAGE.halfWidth) ** 2) * 3.6
  for (const side of [-1, 1]) {
    const curtain = new PlaneGeometry(1, 4.6, 420, 6)
    const position = curtain.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const x = side * (1.6 + (position.getX(i) + 0.5) * (STAGE.halfWidth - 1.9))
      const fall = 0.5 - position.getY(i) / 4.6 // 0 at the rail, 1 at the floor
      const fold = Math.sin(x * 11 + Math.sin(x * 2.3) * 1.4) * (0.07 + 0.11 * fall) + Math.sin(x * 27) * 0.025
      position.setXYZ(i, x + Math.sin(x * 5) * 0.05 * fall, position.getY(i), backZ(x) + fold)
    }
    curtain.computeVertexNormals()
    add(curtain, drape, 0, STAGE.height + 2.3, 0)
    // Loose swags across the top
    for (let x = 2.9; x < 12.6; x += 2.4) {
      const swag = new PlaneGeometry(2.4, 1, 24, 12)
      const p = swag.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) / 1.2
        const v = 0.5 - p.getY(i)
        const at = side * (x + p.getX(i))
        p.setXYZ(i, at, 5.45 - (0.12 + v * 1.25) * (1 - u * u) - v * 0.12, backZ(at) + 0.28 + Math.sin(v * 24) * 0.05 * (1 - u * u))
      }
      swag.computeVertexNormals()
      add(swag, drape)
    }
    // Chandeliers
    for (const x of [4, 7.5, 11]) {
      const cz = backZ(x) + 0.95
      for (const [ringRadius, y] of [
        [0.5, 3.6],
        [0.28, 3.95],
      ] as const) {
        const ring = add(new TorusGeometry(ringRadius, 0.022, 6, 32), gold, side * x, y, cz)
        ring.rotation.x = Math.PI / 2
        const bulbs = ringRadius > 0.4 ? 10 : 6
        for (let i = 0; i < bulbs; i++) {
          const turn = (i / bulbs) * 2 * Math.PI
          const bx = side * x + Math.cos(turn) * ringRadius
          const bz = cz + Math.sin(turn) * ringRadius
          add(new CylinderGeometry(0.018, 0.018, 0.12, 6), white, bx, y + 0.06, bz)
          add(new SphereGeometry(0.035, 8, 6).scale(1, 1.7, 1), warmBulb, bx, y + 0.17, bz)
        }
      }
      add(new CylinderGeometry(0.012, 0.012, 1.4, 6), gold, side * x, 4.65, cz)
      flare('#ffb768', 2.4, side * x, 3.8, cz, false, 0.5)
    }
    add(columnGeometry(3.9, 0.2), white, side * 1.45, STAGE.height, -25.6)
    flowers.ball(side * 1.5, STAGE.height + 0.1, -25, 0.5, 0.1, 0.8)
    for (const [x, r] of [
      [4.6, 0.55],
      [6.4, 0.75],
      [8.6, 0.6],
    ] as const) {
      flowers.ball(side * x, STAGE.height, -19.4, r, 0.11, 0.75)
    }
  }
  const arch = add(new TorusGeometry(1.45, 0.16, 10, 32, Math.PI), white, 0, STAGE.height + 3.7, -25.6)
  arch.castShadow = false
  add(new ShapeGeometry(archShape(2.8, 5.1), 20), lamp('#33202c', 1), 0, STAGE.height, -26)
  for (let i = 0; i < 5; i++) box(3.4 - i * 0.12, 0.13, 0.42, marble, 0, STAGE.height + i * 0.13, -23.3 - i * 0.42)
  add(new SphereGeometry(4.2, 64, 40), new MeshBasicMaterial({ map: moonTexture(), color: '#dbe6ff' }), 0, 5.6, -31)
  flare('#5f86d8', 17, 0, 5.6, -31.5, false, 0.4)

  // Flower-lined walkway from the stage to the dance floor
  const walkLength = WALKWAY.zMax - WALKWAY.zMin
  for (let i = 0; i < 3; i++) {
    const length = walkLength - (2 - i) * 0.4
    box(WALKWAY.halfWidth * 2, (WALKWAY.height * (3 - i)) / 3, length, marble, 0, 0, WALKWAY.zMin + length / 2)
  }
  for (const side of [-1, 1]) {
    flowers.row(side * (WALKWAY.halfWidth + 0.05), -15.3, WALKWAY.zMax + 0.1, 0.32, 0.62, () => 0.12)
    flowers.ball(side * (WALKWAY.halfWidth + 0.05), 0.1, WALKWAY.zMax, 0.5, 0.1, 1.1)
  }

  // Dance floor, polished
  const danceDepth = DANCE_FLOOR.zMax - DANCE_FLOOR.zMin
  const danceZ = (DANCE_FLOOR.zMax + DANCE_FLOOR.zMin) / 2
  box(DANCE_FLOOR.halfWidth * 2, 0.06, danceDepth, dark, 0, 0, danceZ)
  flat(
    DANCE_FLOOR.halfWidth * 2 - 0.1,
    danceDepth - 0.1,
    new MeshStandardMaterial({ map: swirlTexture(), roughness: 0.12, metalness: 0.05, envMapIntensity: 1.6 }),
    0,
    0.07,
    danceZ,
  )

  // Round pavilion, with flowers climbing four of its columns
  const { x: px, z: pz, radius } = PAVILION
  for (let i = 0; i < 3; i++) {
    add(new CylinderGeometry(radius - i * 0.4, radius - i * 0.4 + 0.04, 0.16, 72), marble, px, 0.08 + i * 0.16, pz)
  }
  const columnRing = radius - 1.25
  const pavilionColumn = columnGeometry(4.1, 0.25)
  const lattice = new MeshStandardMaterial({ color: '#f6efe6', roughness: 0.4 })
  for (let i = 0; i < 8; i++) {
    const turn = ((i + 0.5) / 8) * 2 * Math.PI
    const x = px + Math.cos(turn) * columnRing
    const z = pz + Math.sin(turn) * columnRing
    add(pavilionColumn, white, x, 0.48, z)
    if (i % 2 === 0) {
      const ox = Math.cos(turn) * 0.32
      const oz = Math.sin(turn) * 0.32
      flowers.ball(x + ox * 1.6, 0.42, z + oz * 1.6, 0.72, 0.1, 0.85)
      for (const [y, r] of [
        [1.35, 0.42],
        [1.95, 0.36],
        [2.5, 0.32],
        [3, 0.27],
      ] as const) {
        flowers.ball(x + ox * 0.5, y, z + oz * 0.5, r, 0.09)
      }
      add(new SphereGeometry(0.07, 10, 8), warmBulb, x + ox * 3.4, 0.55, z + oz * 3.4)
      flare('#ff9a4d', 1.8, x + ox * 3.4, 0.6, z + oz * 3.4, false, 0.7)
    }
    // Open screens between the columns at the back
    if (i === 1 || i === 2 || i === 5 || i === 6) {
      const middle = ((i + 1) / 8) * 2 * Math.PI
      if (i === 1 || i === 5) {
        const panel = new Group()
        panel.position.set(px + Math.cos(middle) * columnRing * 0.92, 0.48, pz + Math.sin(middle) * columnRing * 0.92)
        panel.rotation.y = -middle + Math.PI / 2
        for (const bx of [-0.6, -0.2, 0.25, 0.6]) box(0.035, 2.4, 0.035, lattice, bx, 0, 0, panel)
        for (const [bx, y, w] of [
          [0, 2.38, 1.22],
          [0, 0.05, 1.22],
          [-0.4, 0.8, 0.42],
          [0.03, 1.3, 0.45],
          [0.42, 0.6, 0.36],
          [-0.4, 1.75, 0.42],
          [0.42, 1.8, 0.36],
        ] as const) {
          box(w, 0.035, 0.035, lattice, bx, y, 0, panel)
        }
        venue.add(panel)
      }
    }
    const cx = px + Math.cos(turn) * 1.55
    const cz = pz + Math.sin(turn) * 1.55
    const candle = 0.18 + (i % 3) * 0.1
    add(new CylinderGeometry(0.06, 0.06, candle, 12), white, cx, 0.48 + candle / 2, cz)
    add(new SphereGeometry(0.03, 8, 6).scale(1, 1.8, 1), warmBulb, cx, 0.54 + candle, cz)
  }
  const entablature = new LatheGeometry(
    [
      [-0.3, 0],
      [0.3, 0],
      [0.3, 0.16],
      [0.36, 0.2],
      [0.36, 0.38],
      [0.46, 0.46],
      [0.5, 0.56],
      [-0.34, 0.56],
      [-0.3, 0],
    ].map(([out, y]) => new Vector2(columnRing + out!, y)),
    96,
  )
  add(entablature, new MeshStandardMaterial({ color: '#f4eee8', roughness: 0.5, side: DoubleSide }), px, 4.58, pz)

  // Pergola with curtains
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 0, 1]) box(0.16, 2.9, 0.16, white, PERGOLA.x + sx * 1.9, 0, PERGOLA.z + sz * 3)
    for (const sz of [-1, 1]) {
      const sheet = new PlaneGeometry(0.9, 2.85, 40, 4)
      const p = sheet.getAttribute('position')
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 30) * 0.05)
      sheet.computeVertexNormals()
      add(sheet, drape, PERGOLA.x + sx * 1.9, 1.45, PERGOLA.z + sz * 2.5).rotation.y = Math.PI / 2
    }
    box(0.16, 0.18, 6.4, white, PERGOLA.x + sx * 1.9, 2.9, PERGOLA.z)
  }
  for (let i = 0; i <= 12; i++) box(4.3, 0.12, 0.07, white, PERGOLA.x, 3.08, PERGOLA.z - 3 + i * 0.5)
  const cushion = new MeshStandardMaterial({ color: '#eadfd2', roughness: 0.95 })
  box(0.9, 0.42, 4, cushion, PERGOLA.x - 1.2, 0, PERGOLA.z)
  box(0.25, 0.85, 4, cushion, PERGOLA.x - 1.65, 0, PERGOLA.z)
  pool('#ffb066', 5, 7, PERGOLA.x, PERGOLA.z, 0.35)

  // Palms growing out of a glowing curved bench, and more around the garden
  const benchMaterial = new MeshStandardMaterial({
    color: '#ffe3dc',
    emissive: '#ff3324',
    emissiveIntensity: 0.3,
    roughness: 0.35,
  })
  for (const [x, z, w, d] of [
    [0, 0.2, 1.55, 1.05],
    [-1, -0.75, 1, 0.75],
    [0.95, 0.95, 1.05, 0.8],
  ] as const) {
    const seat = add(new SphereGeometry(1, 40, 20), benchMaterial, PALMS.x + x, 0.2, PALMS.z + z)
    seat.scale.set(w, 0.36, d)
  }
  flare('#ff3b28', 5, PALMS.x, 0.7, PALMS.z, false, 0.16)
  pool('#ff3a26', 9, 9, PALMS.x, PALMS.z, 0.3)
  const palms = [
    { x: PALMS.x - 0.3, z: PALMS.z, height: 7.4, leanX: -0.8, leanZ: 0.3 },
    { x: PALMS.x + 0.35, z: PALMS.z + 0.2, height: 6.3, leanX: 0.9, leanZ: 0.5 },
    { x: PALMS.x, z: PALMS.z - 0.3, height: 6.9, leanX: 0.1, leanZ: -0.9 },
  ]
  for (const [x, z] of [
    [-23, 22],
    [-23.5, 6],
    [-23, -12],
    [23, 14],
    [23.5, -3],
    [23, -20],
    [-17, -31.5],
    [17, -31.5],
  ] as const) {
    palms.push({ x, z, height: 6.5 + random() * 2.5, leanX: (random() - 0.5) * 1.2, leanZ: (random() - 0.5) * 1.2 })
  }
  venue.add(buildPalms(palms, random))

  // The curved two-storey building around the entrance
  const columnSmall = columnGeometry(3.3, 0.16)
  /** A lit opening, brighter towards its foot. */
  const opening = (width: number, height: number) => {
    const shape = new ShapeGeometry(archShape(width, height), 16)
    const uv = shape.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, (uv.getY(i) / height) * 0.8)
    return shape
  }
  const doorway = opening(1.5, 2.7)
  const windowPane = opening(0.95, 1.7)
  const litOpening = (color: string, power: number) =>
    new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), map: uplight })
  const doorLight = litOpening('#ff6f9c', 1.3)
  const windowLight = litOpening('#ffa24d', 1.6)
  const facade = litWall('#d9c5b6', '#ff3f7c', 1.05)
  const upper = litWall('#d6c4b6', '#ff8a5a', 0.5)
  const balusters: Matrix4[] = []
  const segment = (x: number, z: number, turn: number, width: number) => {
    const part = new Group()
    part.position.set(x, 0, z)
    part.rotation.y = turn
    // Local -z faces the garden.
    box(width, 3.3, 3, facade, 0, 0, 1.5, part)
    box(width, 3.3, 2.6, upper, 0, 3.4, 1.8, part)
    box(width + 0.1, 0.22, 3.9, white, 0, 3.3, 1.2, part)
    box(width + 0.1, 0.3, 3, white, 0, 6.6, 1.7, part)
    box(width + 0.1, 0.1, 0.24, white, 0, 4.22, -0.55, part)
    // Glazing bars
    for (const bar of [-0.25, 0.25]) box(0.04, 2.5, 0.05, dark, bar, 0.02, -0.05, part)
    box(1.5, 0.05, 0.05, dark, 0, 1.92, -0.05, part)
    box(0.04, 1.65, 0.05, dark, 0, 4.2, 0.45, part)
    box(0.95, 0.04, 0.05, dark, 0, 5.2, 0.45, part)
    const door = add(doorway, doorLight, 0, 0.02, -0.02, part)
    const window = add(windowPane, windowLight, 0, 4.2, 0.48, part)
    door.rotation.y = window.rotation.y = Math.PI
    const frame = add(new TorusGeometry(0.8, 0.07, 8, 24, Math.PI), white, 0, 1.97, -0.03, part)
    frame.castShadow = false
    for (const side of [-1, 1]) add(columnSmall, white, (side * width) / 2, 0, -0.45, part)
    part.updateMatrix()
    for (let b = -width / 2 + 0.12; b < width / 2; b += 0.24) {
      balusters.push(new Matrix4().makeTranslation(b, 3.52, -0.55).premultiply(part.matrix))
    }
    venue.add(part)
  }
  const bay = 11
  const bayZ = 28.5
  for (let i = 0; i < 5; i++) {
    const turn = 0.24 + ((i + 0.5) / 5) * (Math.PI / 2 - 0.24)
    for (const side of [-1, 1]) segment(side * Math.sin(turn) * bay, bayZ + Math.cos(turn) * bay, side * turn, 3.1)
  }
  for (const side of [-1, 1]) for (const x of [12.8, 15.8, 18.8]) segment(side * x, 29.4, 0, 3)
  const railing = new InstancedMesh(
    new LatheGeometry(
      [
        [0.05, 0],
        [0.05, 0.06],
        [0.028, 0.12],
        [0.06, 0.28],
        [0.026, 0.5],
        [0.05, 0.62],
        [0.05, 0.7],
      ].map(([r, y]) => new Vector2(r, y)),
      8,
    ),
    white,
    balusters.length,
  )
  balusters.forEach((matrix, i) => railing.setMatrixAt(i, matrix))
  venue.add(railing)

  // The arch and candlelit walkway guests arrive through
  const gate = bayZ + bay
  const entryWall = litWall('#f0c2a4', '#ff4a1c', 1)
  const gateArch = add(new TorusGeometry(2.1, 0.45, 14, 40, Math.PI), entryWall, 0, 3, gate)
  gateArch.castShadow = false
  for (const side of [-1, 1]) {
    box(0.9, 3, 0.9, entryWall, side * 2.1, 0, gate)
    box(0.25, 1, 22, entryWall, side * 2.6, 0, gate + 11.5)
    flowers.ball(side * 2.1, 0.1, gate - 0.9, 0.6, 0.11, 1.1)
    for (let z = gate - 5; z < gate + 22; z += 1.5) {
      add(new CylinderGeometry(0.07, 0.07, 0.3, 10), white, side * 1.7, 0.15, z)
      add(new SphereGeometry(0.035, 8, 6).scale(1, 1.8, 1), warmBulb, side * 1.7, 0.36, z)
    }
  }
  flat(3.2, 30, new MeshStandardMaterial({ color: '#8f2b1f', roughness: 0.9 }), 0, 0.02, gate + 8)
  pool('#ff6a34', 7, 12, 0, gate - 2, 0.25, 0.04)

  // Trees and bushes of the hotel grounds
  const trees: Tree[] = []
  const treeCount = rich ? 64 : 34
  for (let i = 0; i < treeCount; i++) {
    const side = i % 2 ? 1 : -1
    const bush = i % 3 === 0
    const size = bush ? 0.9 + random() * 0.7 : 1.7 + random() * 1.3
    trees.push({
      x: side * (23.5 + size * 0.4 + random() * 17),
      z: -40 + (i / treeCount) * 78 + random() * 5,
      size,
      height: bush ? size * 0.6 : 2.6 + size * 0.8,
    })
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      trees.push({ x: side * (8.5 + i * 2.1), z: -29.6 - random() * 1.5, size: 1.1 + random() * 0.5, height: 0.9 })
    }
  }
  venue.add(buildTrees(trees, random))

  venue.add(flowers.build())

  // Party lights
  light('#ff9a5c', 20, 13, px, 3.4, pz)
  light('#ff8fc4', 42, 24, -9, 6.5, -15)
  light('#ff8fc4', 42, 24, 9, 6.5, -15)
  light('#ffcf96', 14, 14, 0, 4.2, -21.5)
  light('#ff5fa8', 55, 24, -16.5, 5, 3)
  light('#ff5fa8', 55, 24, 16.5, 5, 3)
  light('#ff6a3c', 45, 18, 0, 4, gate - 3)
  light('#ff5040', 26, 12, PALMS.x, 3, PALMS.z)
  mergeStatic(venue)
  return venue
}
