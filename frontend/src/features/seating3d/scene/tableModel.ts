import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  type BufferGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { BoardTable } from '@/api/types'
import { chairPositions, shortNames, tableSize } from '../tableGeometry'
import { labelTexture } from './textures'

/** Shapes and materials every table shares; made once per scene. */
export class TableParts {
  readonly chair = chairGeometry()
  readonly plate = new CylinderGeometry(0.15, 0.13, 0.025, 14)
  readonly body = new CapsuleGeometry(0.17, 0.34, 4, 12).translate(0, 0.78, 0)
  readonly head = new SphereGeometry(0.125, 14, 10).translate(0, 1.26, 0)
  readonly flower = new IcosahedronGeometry(0.09, 0)

  readonly cloth = new MeshStandardMaterial({ color: '#fbf3f2', roughness: 0.85 })
  readonly chairWhite = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 })
  readonly plateRed = new MeshStandardMaterial({ color: '#9c2f45', roughness: 0.4 })
  readonly people = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 })
  readonly skin = new MeshStandardMaterial({ color: '#d9a784', roughness: 0.7 })
  readonly petals = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, flatShading: true })
  readonly pick = new MeshBasicMaterial()

  dispose() {
    for (const part of Object.values(this) as { dispose: () => void }[]) part.dispose()
  }
}

/** A white chair with a rounded back. Its back is on +z. */
function chairGeometry(): BufferGeometry {
  const leg = (x: number, z: number) => new CylinderGeometry(0.018, 0.015, 0.44, 6).translate(x, 0.22, z)
  return mergeGeometries([
    new BoxGeometry(0.42, 0.06, 0.42).translate(0, 0.46, 0),
    new TorusGeometry(0.18, 0.025, 6, 20).scale(1, 1.25, 1).translate(0, 0.74, 0.2),
    leg(-0.17, -0.17),
    leg(0.17, -0.17),
    leg(-0.17, 0.17),
    leg(0.17, 0.17),
  ])
}

const SELECTED = new Color('#ffd24a')
const CLOTHES = ['#5b8def', '#e07a9b', '#57b894', '#e2a04a', '#9a7fdc', '#4fb3c8', '#d86f5c', '#8fae4c']

/** Families wear the same colour. */
function clothes(guest: BoardTable['guests'][number]): string {
  const key = guest.household_id ?? guest.id
  let hash = 0
  for (const letter of key) hash = (hash * 31 + letter.charCodeAt(0)) % 9973
  return CLOTHES[hash % CLOTHES.length]!
}

/** Everything that changes how the table looks, besides where it stands. */
export function lookOf(table: BoardTable): string {
  const { name, capacity, shape, length, width, guests } = table
  return JSON.stringify([name, capacity, shape, length, width, guests])
}

/** One table with its chairs, seated guests and name tag, at 0,0. */
export class TableModel {
  readonly group = new Group()
  /** Invisible block around table and chairs, to click on. */
  readonly hitArea: Mesh
  readonly bodies: InstancedMesh
  readonly heads: InstancedMesh
  readonly names: Sprite[] = []
  readonly radius: number
  readonly look: string
  /** A copy: its place is kept up to date here, and the original belongs to the query cache. */
  readonly table: BoardTable

  constructor(table: BoardTable, parts: TableParts) {
    this.table = { ...table }
    this.look = lookOf(table)
    const { length, width } = tableSize(table)
    this.radius = Math.max(length, width) / 2 + 0.7
    const round = table.shape !== 'RECTANGLE'

    const clothShape = round ? new CylinderGeometry(0.5, 0.52, 0.76, 48) : new BoxGeometry(1, 0.76, 1)
    const cloth = new Mesh(clothShape.scale(length, 1, width).translate(0, 0.38, 0), parts.cloth)
    cloth.castShadow = cloth.receiveShadow = true
    this.group.add(cloth)

    const block = round ? new CylinderGeometry(0.5, 0.5, 1.4, 20) : new BoxGeometry(1, 1.4, 1)
    this.hitArea = new Mesh(block.scale(length + 1.3, 1, width + 1.3).translate(0, 0.7, 0), parts.pick)
    this.hitArea.visible = false // raycasts still find it
    this.group.add(this.hitArea)

    const chairs = chairPositions(table)
    const place = new Object3D()
    const instances = (geometry: BufferGeometry, material: MeshStandardMaterial, count: number) => {
      const mesh = new InstancedMesh(geometry, material, count)
      mesh.castShadow = true
      this.group.add(mesh)
      return mesh
    }

    const chairMesh = instances(parts.chair, parts.chairWhite, chairs.length)
    const plates = instances(parts.plate, parts.plateRed, chairs.length)
    plates.castShadow = false
    chairs.forEach((chair, i) => {
      place.position.set(chair.x, 0, chair.z)
      place.rotation.set(0, chair.angle, 0)
      place.updateMatrix()
      chairMesh.setMatrixAt(i, place.matrix)
      place.position.set(chair.x - Math.sin(chair.angle) * 0.58, 0.775, chair.z - Math.cos(chair.angle) * 0.58)
      place.updateMatrix()
      plates.setMatrixAt(i, place.matrix)
    })

    this.addFlowers(parts, length, width, instances)

    const people = table.guests.length
    this.bodies = instances(parts.body, parts.people, people)
    this.heads = instances(parts.head, parts.skin, people)
    const shown = shortNames(table.guests.map((g) => g.name))
    table.guests.forEach((guest, i) => {
      // Over capacity (or just shrunk): the extra people stand outside the ring of chairs.
      const chair = chairs[guest.chair] ?? {
        x: Math.cos(guest.chair) * (this.radius + 0.4),
        z: Math.sin(guest.chair) * (this.radius + 0.4),
        angle: 0,
      }
      const size = guest.is_child ? 0.8 : 1
      const matrix = new Matrix4().makeScale(size, size, size).setPosition(chair.x, guest.is_child ? 0.1 : 0, chair.z)
      this.bodies.setMatrixAt(i, matrix)
      this.heads.setMatrixAt(i, matrix)
      this.bodies.setColorAt(i, new Color(clothes(guest)))
      const tag = sprite(shown[i]!, '', '', 0.2, true)
      tag.position.set(chair.x, 1.62, chair.z)
      tag.visible = false
      this.names.push(tag)
      this.group.add(tag)
    })

    const seated = table.guests.length
    const dot = seated > table.capacity ? '#ff5b6e' : seated === table.capacity ? '#f2b84b' : '#5fd98a'
    // "Table 12" is just "12" here: dozens of tags have to fit side by side.
    const title = table.name.replace(/^table\s+(?=\S)/i, '')
    const tag = sprite(title, `${seated}/${table.capacity}`, dot, 0.019, false)
    tag.position.y = 2.1
    this.group.add(tag)
  }

  private addFlowers(
    parts: TableParts,
    length: number,
    width: number,
    instances: (g: BufferGeometry, m: MeshStandardMaterial, count: number) => InstancedMesh,
  ) {
    const bunches = this.table.shape === 'RECTANGLE' ? Math.max(1, Math.round(length / 1.6)) : 1
    const perBunch = 22
    const mesh = instances(parts.flower, parts.petals, bunches * perBunch)
    const spread = Math.min(0.32, width * 0.2)
    const matrix = new Matrix4()
    const colors = ['#fff2f3', '#f6c3cf', '#e98aa4', '#fce6dd'].map((c) => new Color(c))
    for (let i = 0; i < bunches * perBunch; i++) {
      const bunch = Math.floor(i / perBunch)
      const k = i % perBunch
      const turn = k * 2.4 // golden angle: an even, natural looking dome
      const r = Math.sqrt(k / perBunch) * spread
      const middle = ((bunch + 0.5) / bunches - 0.5) * length
      matrix.makeTranslation(middle + Math.cos(turn) * r, 0.84 + (1 - (r / spread) ** 2) * 0.26, Math.sin(turn) * r)
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, colors[i % colors.length]!)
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
    this.group.traverse((object) => {
      if (object instanceof Sprite) {
        object.material.map?.dispose()
        object.material.dispose()
      } else if (object instanceof InstancedMesh) {
        object.dispose() // its geometry belongs to TableParts
      } else if (object instanceof Mesh) {
        object.geometry.dispose()
      }
    })
  }
}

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
