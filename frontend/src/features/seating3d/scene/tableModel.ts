import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { BoardTable } from '@/api/types'
import { chairPositions, shortNames, tableSize } from '../tableGeometry'
import { centrepieceGeometry } from './plants'
import { labelTexture, seededRandom } from './textures'

const TOP = 0.76 // height of the table top

/** Shapes and materials every table shares; made once per scene. */
export class TableParts {
  readonly chair = twoDetails(chairGeometry)
  readonly setting = twoDetails(settingGeometry)
  readonly glass = twoDetails(glassGeometry)
  readonly clothing = twoDetails(clothingGeometry)
  readonly skinParts = twoDetails(skinGeometry)
  readonly hair = twoDetails(hairGeometry)
  readonly centrepiece = twoDetails((d) => centrepieceGeometry(seededRandom(5), d < 1))
  readonly candle = candleGeometry()
  readonly flame = new SphereGeometry(0.014, 8, 6).scale(1, 2, 1).translate(0, TOP + 0.185, 0)

  readonly cloth = new MeshStandardMaterial({ color: '#f7eeeb', roughness: 0.8, side: DoubleSide })
  readonly mirror = new MeshStandardMaterial({ color: '#17141a', roughness: 0.08, metalness: 0.55, envMapIntensity: 1.3 })
  readonly rim = new MeshStandardMaterial({ color: '#fbf6f2', roughness: 0.3 })
  readonly chairWhite = new MeshStandardMaterial({ color: '#fdf9f6', roughness: 0.35 })
  readonly tableware = new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.25, side: DoubleSide })
  readonly crystal = new MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.04,
    metalness: 0.2,
    transparent: true,
    opacity: 0.32,
    envMapIntensity: 2.2,
    depthWrite: false,
    side: DoubleSide,
  })
  readonly fabric = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.75 })
  readonly skin = new MeshStandardMaterial({ color: '#c99673', roughness: 0.6 })
  readonly hairColor = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.55 })
  readonly petals = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.75,
    side: DoubleSide,
    emissive: '#ffb3a6',
    emissiveIntensity: 0.1,
  })
  readonly wax = new MeshStandardMaterial({ color: '#fff3e2', roughness: 0.5, emissive: '#ff9c4a', emissiveIntensity: 0.35 })
  readonly fire = new MeshBasicMaterial({ color: new Color('#ffb25a').multiplyScalar(6) })
  readonly pick = new MeshBasicMaterial()

  dispose() {
    for (const part of Object.values(this) as (Detailed | { dispose: () => void })[]) {
      if ('near' in part) {
        part.near.dispose()
        part.far.dispose()
      } else {
        part.dispose()
      }
    }
  }
}

/** The same thing twice: in full, and with far fewer triangles for tables at a distance. */
interface Detailed {
  near: BufferGeometry
  far: BufferGeometry
}

const twoDetails = (make: (detail: number) => BufferGeometry): Detailed => ({ near: make(1), far: make(0.35) })
/** `n` segments at this level of detail. */
const seg = (n: number, detail: number, least = 4) => Math.max(least, Math.round(n * detail))

function tinted(geometry: BufferGeometry, color: string): BufferGeometry {
  const count = geometry.getAttribute('position').count
  const tint = new Color(color)
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) tint.toArray(colors, i * 3)
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  return geometry
}

/** The white chair with an open oval back. Its back is on +z. */
function chairGeometry(d: number): BufferGeometry {
  const leg = (x: number, z: number, splay: number) =>
    new CylinderGeometry(0.02, 0.012, 0.45, seg(6, d, 3), 1, true).rotateX(splay).translate(x, 0.225, z)
  return mergeGeometries([
    new CylinderGeometry(0.215, 0.2, 0.035, seg(24, d)).translate(0, 0.45, 0),
    new SphereGeometry(0.2, seg(20, d), seg(6, d, 2), 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, 0.2, 1).translate(0, 0.465, 0),
    new TorusGeometry(0.175, 0.021, seg(8, d, 3), seg(32, d)).scale(1, 1.22, 1).rotateX(0.14).translate(0, 0.745, 0.225),
    new CylinderGeometry(0.014, 0.014, 0.1, seg(6, d, 3)).translate(-0.06, 0.5, 0.195),
    new CylinderGeometry(0.014, 0.014, 0.1, seg(6, d, 3)).translate(0.06, 0.5, 0.195),
    leg(-0.15, -0.15, 0.06),
    leg(0.15, -0.15, 0.06),
    leg(-0.15, 0.15, -0.06),
    leg(0.15, 0.15, -0.06),
  ])
}

/** Charger plate, fanned red napkin and cutlery. The guest sits towards +z. */
function settingGeometry(d: number): BufferGeometry {
  const lathe = (points: [number, number][], segments: number) =>
    new LatheGeometry(
      points.map(([r, y]) => new Vector2(r, y)),
      seg(segments, d),
    )
  const parts = [
    tinted(lathe([[0, 0.006], [0.115, 0.006], [0.155, 0.018], [0.158, 0.014], [0.11, 0]], 32), '#cfd2da'),
    tinted(lathe([[0, 0.016], [0.08, 0.016], [0.112, 0.028], [0.115, 0.025]], 28), '#fbfaf8'),
  ]
  for (let i = 0; i < 9; i += d < 1 ? 2 : 1) {
    const fold = new CylinderGeometry(d < 1 ? 0.022 : 0.012, 0.004, 0.13, 4).translate(0, 0.065, 0).rotateZ((i - 4) * 0.24)
    parts.push(tinted(fold.scale(1.25, 1, 1).rotateX(-0.35).translate(0, 0.028, 0.02), i % 2 ? '#7d1526' : '#a42038'))
  }
  for (const [x, w] of [[-0.19, 0.012], [-0.215, 0.012], [0.19, 0.016]] as const) {
    parts.push(tinted(new BoxGeometry(w, 0.004, 0.17).translate(x, 0.004, 0), '#d9d9de'))
  }
  return mergeGeometries(parts.map((p) => p.toNonIndexed()))
}

/** A wine glass and a tumbler, behind the plate. */
function glassGeometry(d: number): BufferGeometry {
  const wine = [[0.032, 0], [0.03, 0.004], [0.005, 0.01], [0.004, 0.085], [0.024, 0.11], [0.036, 0.145], [0.031, 0.195]]
  const tumbler = [[0, 0.004], [0.026, 0.004], [0.032, 0.09]]
  const turn = (points: number[][]) => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), seg(14, d))
  return mergeGeometries([turn(wine).translate(0.11, 0, -0.17), turn(tumbler).translate(0.03, 0, -0.2)])
}

function candleGeometry(): BufferGeometry {
  return mergeGeometries([
    new CylinderGeometry(0.028, 0.028, 0.15, 14).translate(0, TOP + 0.095, 0),
    new CylinderGeometry(0.045, 0.05, 0.02, 18).translate(0, TOP + 0.02, 0),
  ])
}

/** A seated person facing -z: what is covered by clothes. */
function clothingGeometry(d: number): BufferGeometry {
  const torso = new LatheGeometry(
    [[0, 0.46], [0.15, 0.47], [0.152, 0.55], [0.13, 0.68], [0.15, 0.84], [0.165, 0.95], [0.13, 1.02], [0.055, 1.055], [0, 1.06]].map(
      ([r, y]) => new Vector2(r, y),
    ),
    seg(22, d),
  ).scale(1.16, 1, 0.74)
  const parts: BufferGeometry[] = [torso]
  for (const side of [-1, 1]) {
    parts.push(
      new CapsuleGeometry(0.072, 0.3, seg(4, d, 1), seg(12, d)).rotateX(Math.PI / 2).translate(side * 0.085, 0.535, -0.19),
      new CapsuleGeometry(0.052, 0.36, seg(3, d, 1), seg(8, d)).translate(side * 0.085, 0.27, -0.37),
      new SphereGeometry(0.062, seg(12, d), seg(8, d, 3)).translate(side * 0.178, 0.965, 0),
      new CapsuleGeometry(0.042, 0.2, seg(4, d, 1), seg(10, d)).rotateX(0.42).rotateZ(side * 0.12).translate(side * 0.2, 0.86, -0.05),
      new CapsuleGeometry(0.036, 0.17, seg(4, d, 1), seg(10, d)).rotateX(1.42).rotateY(side * 0.3).translate(side * 0.18, 0.775, -0.2),
    )
  }
  return mergeGeometries(parts)
}

function skinGeometry(d: number): BufferGeometry {
  const parts: BufferGeometry[] = [
    new SphereGeometry(0.104, seg(20, d), seg(16, d)).scale(0.94, 1.2, 1).translate(0, 1.225, -0.005),
    new CylinderGeometry(0.044, 0.05, 0.12, seg(12, d)).translate(0, 1.085, 0),
    new SphereGeometry(0.014, 8, 6).scale(0.9, 1.3, 1).translate(0, 1.21, -0.108),
  ]
  for (const side of [-1, 1]) {
    parts.push(
      new SphereGeometry(0.036, seg(10, d), seg(8, d, 3)).scale(0.9, 0.6, 1.3).translate(side * 0.145, 0.785, -0.325),
      new SphereGeometry(0.02, seg(8, d), seg(6, d, 3)).scale(0.5, 1, 0.8).translate(side * 0.098, 1.22, 0.005),
    )
  }
  return mergeGeometries(parts)
}

/** Short hair: from the forehead over the crown down to the neck. */
function hairGeometry(d: number): BufferGeometry {
  return new SphereGeometry(0.111, seg(20, d), seg(14, d), 0, 2 * Math.PI, 0, Math.PI * 0.62)
    .rotateX(0.95)
    .scale(0.97, 1.19, 1.05)
    .translate(0, 1.236, 0.006)
}

/** The edge of a table of this size: points with their outward direction. */
function edge(round: boolean, length: number, width: number, steps: number) {
  const a = length / 2
  const b = width / 2
  if (round) {
    return Array.from({ length: steps + 1 }, (_, i) => {
      const t = (i / steps) * 2 * Math.PI
      const n = new Vector2(Math.cos(t) / a, Math.sin(t) / b).normalize()
      return { x: a * Math.cos(t), z: b * Math.sin(t), nx: n.x, nz: n.y }
    })
  }
  const total = 2 * (length + width)
  return Array.from({ length: steps + 1 }, (_, i) => {
    let d = ((i % steps) / steps) * total
    if (d < width) return { x: a, z: d - b, nx: 1, nz: 0 }
    d -= width
    if (d < length) return { x: a - d, z: b, nx: 0, nz: 1 }
    d -= length
    if (d < width) return { x: -a, z: b - d, nx: -1, nz: 0 }
    return { x: d - width - a, z: -b, nx: 0, nz: -1 }
  })
}

/** Cloth hanging to the ground in soft folds. */
function skirtGeometry(round: boolean, length: number, width: number): BufferGeometry {
  const around = round ? Math.PI * (length + width) * 0.5 : 2 * (length + width)
  const folds = Math.round(around / 0.2)
  const steps = folds * 8
  const rows = 5
  const rim = edge(round, length, width, steps)
  const positions: number[] = []
  const index: number[] = []
  for (let row = 0; row <= rows; row++) {
    const down = row / rows
    rim.forEach((p, i) => {
      const wave = Math.sin((i / steps) * folds * 2 * Math.PI) + 0.35 * Math.sin((i / steps) * folds * 0.5 * 2 * Math.PI)
      const out = -0.015 + down * 0.035 + wave * 0.022 * Math.sqrt(down)
      positions.push(p.x + p.nx * out, (TOP - 0.01) * (1 - down) + 0.005, p.z + p.nz * out)
      if (row < rows && i < steps) {
        const at = row * (steps + 1) + i
        index.push(at, at + 1, at + steps + 1, at + 1, at + steps + 2, at + steps + 1)
      }
    })
  }
  const skirt = new BufferGeometry()
  skirt.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  skirt.setIndex(index)
  skirt.computeVertexNormals()
  return skirt
}

const SELECTED = new Color('#ffc21f')
const CLOTHES = ['#27446f', '#8d3550', '#2d6a58', '#a8743a', '#5b4488', '#2b7282', '#9c4a3c', '#5f6f35']
const HAIR = ['#1d1512', '#2e1f17', '#4a3022', '#100d0d']

function hashOf(key: string): number {
  let hash = 0
  for (const letter of key) hash = (hash * 31 + letter.charCodeAt(0)) % 9973
  return hash
}

/** Families wear the same colour. */
function clothes(guest: BoardTable['guests'][number]): string {
  return CLOTHES[hashOf(guest.household_id ?? guest.id) % CLOTHES.length]!
}

type MakeInstances = (
  shape: BufferGeometry | Detailed,
  material: Material,
  count: number,
  shadow?: boolean,
) => InstancedMesh

/** Everything that changes how the table looks, besides where it stands. */
export function lookOf(table: BoardTable): string {
  const { name, capacity, shape, length, width, guests } = table
  return JSON.stringify([name, capacity, shape, length, width, guests])
}

/** One table with its chairs, seated guests and name tag, at 0,0. */
export class TableModel {
  readonly group = new Group()
  /** Name tags, for a scene of their own: see SeatingScene.draw. */
  readonly tags = new Group()
  /** Invisible block around table and chairs, to click on. */
  readonly hitArea: Mesh
  readonly bodies: InstancedMesh
  readonly heads: InstancedMesh
  readonly names: Sprite[] = []
  readonly radius: number
  readonly look: string
  private readonly detailed: { mesh: InstancedMesh; parts: Detailed }[] = []
  /** A copy: its place is kept up to date here, and the original belongs to the query cache. */
  readonly table: BoardTable

  constructor(table: BoardTable, parts: TableParts) {
    this.table = { ...table }
    this.look = lookOf(table)
    const { length, width } = tableSize(table)
    this.radius = Math.max(length, width) / 2 + 0.7
    const round = table.shape !== 'RECTANGLE'

    const own = (geometry: BufferGeometry, material: Material, y = 0) => {
      const mesh = new Mesh(geometry, material)
      mesh.position.y = y
      mesh.castShadow = mesh.receiveShadow = true
      this.group.add(mesh)
      return mesh
    }
    const slab = (grow: number, height: number) =>
      (round ? new CylinderGeometry(0.5, 0.5, 1, 72) : new BoxGeometry(1, 1, 1)).scale(
        length + grow,
        height,
        width + grow,
      )
    own(skirtGeometry(round, length, width), parts.cloth)
    own(slab(0.03, 0.03), parts.rim, TOP - 0.02)
    own(slab(-0.03, 0.012), parts.mirror, TOP - 0.004)

    const block = round ? new CylinderGeometry(0.5, 0.5, 1.4, 20) : new BoxGeometry(1, 1.4, 1)
    this.hitArea = new Mesh(block.scale(length + 1.3, 1, width + 1.3).translate(0, 0.7, 0), parts.pick)
    this.hitArea.visible = false // raycasts still find it
    this.group.add(this.hitArea)

    const chairs = chairPositions(table)
    const place = new Object3D()
    const instances: MakeInstances = (shape, material, count, shadow = true) => {
      const mesh = new InstancedMesh('near' in shape ? shape.far : shape, material, count)
      if ('near' in shape) this.detailed.push({ mesh, parts: shape })
      mesh.castShadow = shadow
      mesh.receiveShadow = shadow
      this.group.add(mesh)
      return mesh
    }

    const chairMesh = instances(parts.chair, parts.chairWhite, chairs.length)
    const settings = instances(parts.setting, parts.tableware, chairs.length, false)
    const glasses = instances(parts.glass, parts.crystal, chairs.length, false)
    chairs.forEach((chair, i) => {
      place.position.set(chair.x, 0, chair.z)
      place.rotation.set(0, chair.angle, 0)
      place.updateMatrix()
      chairMesh.setMatrixAt(i, place.matrix)
      place.position.set(chair.x - Math.sin(chair.angle) * 0.55, TOP + 0.003, chair.z - Math.cos(chair.angle) * 0.55)
      place.updateMatrix()
      settings.setMatrixAt(i, place.matrix)
      glasses.setMatrixAt(i, place.matrix)
    })

    this.addCentre(parts, length, width, instances)

    const people = table.guests.length
    this.bodies = instances(parts.clothing, parts.fabric, people)
    this.heads = instances(parts.skinParts, parts.skin, people)
    const hair = instances(parts.hair, parts.hairColor, people)
    const shown = shortNames(table.guests.map((g) => g.name))
    table.guests.forEach((guest, i) => {
      // Over capacity (or just shrunk): the extra people sit outside the ring of chairs.
      const chair = chairs[guest.chair] ?? {
        x: Math.cos(guest.chair) * (this.radius + 0.4),
        z: Math.sin(guest.chair) * (this.radius + 0.4),
        angle: Math.PI / 2 - guest.chair,
      }
      const size = guest.is_child ? 0.8 : 1
      place.position.set(chair.x, guest.is_child ? 0.1 : 0, chair.z)
      place.rotation.set(0, chair.angle, 0)
      place.scale.setScalar(size)
      place.updateMatrix()
      for (const mesh of [this.bodies, this.heads, hair]) mesh.setMatrixAt(i, place.matrix)
      this.bodies.setColorAt(i, new Color(clothes(guest)))
      hair.setColorAt(i, new Color(HAIR[hashOf(guest.id) % HAIR.length]))
      const tag = sprite(shown[i]!, '', '', 0.19, true)
      tag.position.set(chair.x, guest.is_child ? 1.36 : 1.56, chair.z)
      tag.visible = false
      this.names.push(tag)
      this.tags.add(tag)
    })

    const dot = people > table.capacity ? '#ff5b6e' : people === table.capacity ? '#f2b84b' : '#5fd98a'
    // "Table 12" is just "12" here: dozens of tags have to fit side by side.
    const title = table.name.replace(/^table\s+(?=\S)/i, '')
    const tag = sprite(title, `${people}/${table.capacity}`, dot, 0.019, false)
    tag.position.y = 2.1
    this.tags.add(tag)
  }

  /** Flowers and candles down the middle. */
  private addCentre(
    parts: TableParts,
    length: number,
    width: number,
    instances: MakeInstances,
  ) {
    const long = this.table.shape === 'RECTANGLE'
    const bunches = long ? Math.max(1, Math.round(length / 1.5)) : 1
    const size = Math.min(1.5, Math.max(0.55, (long ? width : Math.min(length, width)) * 0.62 - 0.05))
    const flowers = instances(parts.centrepiece, parts.petals, bunches)
    const candles = instances(parts.candle, parts.wax, bunches * 2, false)
    const flames = instances(parts.flame, parts.fire, bunches * 2, false)
    const matrix = new Matrix4()
    for (let i = 0; i < bunches; i++) {
      const middle = ((i + 0.5) / bunches - 0.5) * length
      matrix.makeRotationY(i * 1.9).scale(place3(size)).setPosition(middle, TOP + 0.01, 0)
      flowers.setMatrixAt(i, matrix)
      for (const side of [0, 1]) {
        const dx = (side ? 1 : -1) * (long ? Math.min(0.55, length / bunches / 2 - 0.08) : 0.36 * size)
        matrix.makeTranslation(middle + dx, 0, long ? 0 : (side ? 1 : -1) * 0.1)
        candles.setMatrixAt(i * 2 + side, matrix)
        flames.setMatrixAt(i * 2 + side, matrix)
      }
    }
  }

  /** `distance` from the camera to the table, in metres. */
  setDistance(distance: number, showNames: boolean) {
    this.tags.position.copy(this.group.position)
    this.tags.rotation.copy(this.group.rotation)
    const level = distance < 15 ? 'near' : 'far'
    for (const { mesh, parts } of this.detailed) mesh.geometry = parts[level]
    // Names keep a readable size, but never fill the picture up close.
    const height = Math.min(0.19, distance * 0.022)
    for (const name of this.names) {
      name.visible = showNames
      name.scale.set((name.scale.x / name.scale.y) * height, height, 1)
    }
  }

  setSelectedGuest(guestId: string | null) {
    this.table.guests.forEach((guest, i) => {
      this.bodies.setColorAt(i, guest.id === guestId ? SELECTED : new Color(clothes(guest)))
    })
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true
  }

  dispose() {
    this.group.removeFromParent()
    this.tags.removeFromParent()
    for (const tag of this.tags.children as Sprite[]) {
      tag.material.map?.dispose()
      tag.material.dispose()
    }
    this.group.traverse((object) => {
      if (object instanceof InstancedMesh) {
        object.dispose() // its geometry belongs to TableParts
      } else if (object instanceof Mesh) {
        object.geometry.dispose()
      }
    })
  }
}

const place3 = (size: number) => new Vector3(size, size, size)

/** `height` is metres when `inScene`, else a share of the screen, so it stays readable from afar. */
function sprite(title: string, detail: string, dot: string, height: number, inScene: boolean): Sprite {
  const { texture, ratio } = labelTexture(title, detail, dot)
  const tag = new Sprite(
    new SpriteMaterial({ map: texture, depthTest: false, sizeAttenuation: inScene, toneMapped: false, fog: false }),
  )
  tag.scale.set(height * ratio, height, 1)
  tag.renderOrder = inScene ? 10 : 11
  return tag
}
