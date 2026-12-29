import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  TubeGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { barkTexture, foliageTexture } from './textures'

type Random = () => number

const UP = new Vector3(0, 1, 0)
const BLUSH = ['#fffaf4', '#fff0e8', '#ffdcd8', '#fbc3c8', '#fff3e4', '#f4a9b4', '#fffdf8']
const GREENS = ['#3f6b35', '#557f42', '#2f5630', '#6d9150']

/** Bakes one colour per vertex, so that differently coloured parts can share a draw call. */
function paint(geometry: BufferGeometry, colorAt: (x: number, y: number, z: number) => Color): BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry
  const position = plain.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    colorAt(position.getX(i), position.getY(i), position.getZ(i)).toArray(colors, i * 3)
  }
  plain.setAttribute('color', new BufferAttribute(colors, 3))
  return plain
}

/** A cupped petal (or leaf) growing up from the origin, one unit tall, darker at its base. */
function petal(width: number, cup: number, curl: number, pointed = false): BufferGeometry {
  const sheet = new PlaneGeometry(1, 1, 2, 2).translate(0, 0.5, 0)
  const position = sheet.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const t = position.getY(i)
    const across = position.getX(i) * 2
    const outline = pointed ? Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.06)) : Math.sin(Math.PI * (0.12 + t * 0.66))
    const x = across * outline * width * 0.5
    position.setXYZ(i, x, t * (1 - 0.08 * across * across), curl * t * t - cup * across * across * t)
  }
  sheet.computeVertexNormals()
  const shade = new Color()
  return paint(sheet, (_x, y) => shade.setScalar(0.6 + 0.4 * Math.min(1, y * 1.15)))
}

/** A garden rose about one unit in radius, opening upwards. */
function roseGeometry(): BufferGeometry {
  const rings = [
    { count: 3, tilt: 0.12, size: 0.62, width: 0.62 },
    { count: 4, tilt: 0.5, size: 0.8, width: 0.8 },
    { count: 5, tilt: 0.95, size: 0.95, width: 0.95 },
    { count: 6, tilt: 1.35, size: 1.02, width: 1 },
  ]
  const petals = rings.flatMap(({ count, tilt, size, width }, ring) =>
    Array.from({ length: count }, (_, i) =>
      petal(width, 0.2, 0.16)
        .scale(size, size, size)
        .rotateX(tilt)
        .translate(0, -0.1 * ring, 0.05 * ring)
        .rotateY((i / count) * 2 * Math.PI + ring * 0.7),
    ),
  )
  return mergeGeometries(petals)
}

/** A round hydrangea head of many small four-petalled flowers. */
function hydrangeaGeometry(): BufferGeometry {
  const florets: BufferGeometry[] = []
  const count = 30
  const shade = new Color()
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / count) * 1.55
    const around = i * 2.39996 // golden angle
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const out = new Vector3(Math.cos(around) * r, y, Math.sin(around) * r)
    const turn = new Quaternion().setFromUnitVectors(UP, out)
    const tone = (0.78 + 0.22 * ((i * 7) % 5) * 0.25) * (0.85 + 0.15 * (y * 0.5 + 0.5))
    for (let p = 0; p < 4; p++) {
      const leaf = new PlaneGeometry(0.31, 0.31).rotateX(-Math.PI / 2 + 0.25).translate(0, 0.04, 0.17)
      leaf.rotateY((p / 4) * 2 * Math.PI + i)
      leaf.applyQuaternion(turn).translate(out.x * 0.9, out.y * 0.9, out.z * 0.9)
      florets.push(paint(leaf, () => shade.setScalar(tone)))
    }
  }
  florets.push(paint(new IcosahedronGeometry(0.86, 0), () => shade.setScalar(0.55)))
  return mergeGeometries(florets)
}

const flowerMaterial = () =>
  new MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.75,
    side: DoubleSide,
    // Petals let light through: without this the shaded ones turn grey.
    emissive: '#ffb3a6',
    emissiveIntensity: 0.12,
  })
const leafMaterial = () =>
  new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.6, side: DoubleSide })

interface Placed {
  matrix: Matrix4
  color: Color
}

/** Collects blossoms and leaves all over the venue, then draws them in a few large batches. */
export class Flowers {
  private readonly roses: Placed[] = []
  private readonly hydrangeas: Placed[] = []
  private readonly leaves: Placed[] = []

  constructor(private readonly random: Random) {}

  private put(list: Placed[], at: Vector3, out: Vector3, size: number, palette: string[]) {
    const lean = out.clone().add(new Vector3(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).multiplyScalar(0.7))
    const turn = new Quaternion()
      .setFromUnitVectors(UP, lean.normalize())
      .multiply(new Quaternion().setFromAxisAngle(UP, this.random() * 6.28))
    list.push({
      matrix: new Matrix4().compose(at, turn, new Vector3(size, size, size)),
      color: new Color(palette[Math.floor(this.random() * palette.length)]),
    })
  }

  /** One bloom facing `out`, with a leaf or two peeking out beside it. */
  bloom(at: Vector3, out: Vector3, size: number) {
    this.put(this.random() < 0.42 ? this.hydrangeas : this.roses, at, out, size * (0.8 + this.random() * 0.45), BLUSH)
    if (this.random() < 0.75) {
      const beside = at.clone().add(new Vector3(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).multiplyScalar(size * 2))
      this.put(this.leaves, beside, out, size * (1.6 + this.random()), GREENS)
    }
  }

  /** A ball of flowers; `flat` squashes it into a mound on the ground. */
  ball(x: number, y: number, z: number, radius: number, size = 0.1, flat = 1) {
    const count = Math.round((9 * radius * radius) / (size * size) / 2.6)
    for (let i = 0; i < count; i++) {
      const up = 1 - (i / count) * (flat < 1 ? 1 : 2)
      const r = Math.sqrt(Math.max(0, 1 - up * up))
      const out = new Vector3(Math.cos(i * 2.39996) * r, up, Math.sin(i * 2.39996) * r)
      const bulge = radius * (0.86 + this.random() * 0.24)
      this.bloom(new Vector3(x + out.x * bulge, y + out.y * bulge * flat, z + out.z * bulge), out, size)
    }
  }

  /** A dense low hedge of flowers running along z. */
  row(x: number, zFrom: number, zTo: number, halfWidth: number, height: number, base: (z: number) => number) {
    for (let z = zFrom; z < zTo; z += 0.15) {
      const swell = 0.9 + 0.2 * Math.sin(z * 3.1 + x)
      for (let k = 0; k < 7; k++) {
        const angle = ((k + 0.5 + (this.random() - 0.5) * 0.7) / 7) * Math.PI
        const out = new Vector3(Math.cos(angle), Math.sin(angle), 0)
        const at = new Vector3(
          x + out.x * halfWidth * swell,
          base(z) + out.y * height * swell,
          z + (this.random() - 0.5) * 0.15,
        )
        this.bloom(at, out, 0.095)
      }
    }
  }

  build(): Group {
    const group = new Group()
    const add = (geometry: BufferGeometry, material: MeshStandardMaterial, list: Placed[]) => {
      // In stretches along the garden, so that those out of view are skipped.
      const stretches = new Map<number, Placed[]>()
      for (const one of list) {
        const stretch = Math.floor(one.matrix.elements[14] / 14)
        const part = stretches.get(stretch)
        if (part) part.push(one)
        else stretches.set(stretch, [one])
      }
      for (const part of stretches.values()) {
        const mesh = new InstancedMesh(geometry, material, part.length)
        part.forEach(({ matrix, color }, i) => {
          mesh.setMatrixAt(i, matrix)
          mesh.setColorAt(i, color)
        })
        mesh.castShadow = mesh.receiveShadow = true
        group.add(mesh)
      }
    }
    const petals = flowerMaterial()
    add(roseGeometry(), petals, this.roses)
    add(hydrangeaGeometry(), petals, this.hydrangeas)
    add(petal(0.55, 0.12, 0.3, true), leafMaterial(), this.leaves)
    return group
  }
}

/**
 * The arrangement on the tables: one geometry with its colours baked in. Stands on y = 0.
 * `far` is a much lighter version for tables at a distance.
 */
export function centrepieceGeometry(random: Random, far = false): BufferGeometry {
  const simple = far ? paint(new IcosahedronGeometry(0.95, 0), () => new Color(0.85, 0.85, 0.85)) : null
  const rose = simple ?? roseGeometry()
  const head = simple ?? hydrangeaGeometry()
  const leaf = petal(0.5, 0.12, 0.35, true)
  const parts: BufferGeometry[] = []
  const place = (source: BufferGeometry, at: Vector3, out: Vector3, size: number, color: string) => {
    const copy = source.clone()
    const tint = new Color(color)
    const colors = copy.getAttribute('color')
    for (let i = 0; i < colors.count; i++) {
      colors.setXYZ(i, colors.getX(i) * tint.r, colors.getY(i) * tint.g, colors.getZ(i) * tint.b)
    }
    const turn = new Quaternion().setFromUnitVectors(UP, out)
    parts.push(copy.applyMatrix4(new Matrix4().compose(at, turn, new Vector3(size, size, size))))
  }
  const blooms = 24
  for (let i = 0; i < blooms; i++) {
    const up = 1 - (i / blooms) * 0.95
    const r = Math.sqrt(1 - up * up)
    const out = new Vector3(Math.cos(i * 2.39996) * r, up, Math.sin(i * 2.39996) * r)
    const at = new Vector3(out.x * 0.25, 0.1 + out.y * 0.2, out.z * 0.25)
    place(i % 4 === 1 ? head : rose, at, out, 0.075 + random() * 0.025, BLUSH[i % BLUSH.length]!)
  }
  for (let i = 0; i < 18; i++) {
    const around = i * 2.39996
    const out = new Vector3(Math.cos(around), 0.1 + random() * 0.5, Math.sin(around)).normalize()
    place(leaf, new Vector3(out.x * 0.2, 0.08 + random() * 0.1, out.z * 0.2), out, 0.15 + random() * 0.08, GREENS[i % 4]!)
  }
  return mergeGeometries(parts)
}

/** One feathery palm frond along +z, hanging more the larger `droop` is. */
function frondGeometry(droop: number): BufferGeometry {
  const points: number[] = []
  const colors: number[] = []
  const spine = (t: number) => new Vector3(0, 0.75 * t - droop * t * t, 2.5 * t * (1 - 0.22 * droop * t))
  const triangle = (a: Vector3, b: Vector3, c: Vector3, shade: number) => {
    for (const p of [a, b, c]) points.push(p.x, p.y, p.z)
    for (let i = 0; i < 3; i++) colors.push(shade, shade, shade)
  }
  const pairs = 40
  for (let i = 0; i < pairs; i++) {
    const t = 0.1 + (i / pairs) * 0.9
    const root = spine(t)
    const along = spine(Math.min(1, t + 0.02)).sub(root).normalize()
    const length = 0.8 * Math.sin(Math.PI * (0.18 + t * 0.74))
    for (const side of [-1, 1]) {
      const middle = root
        .clone()
        .add(new Vector3(side * length * 0.5, -length * 0.1, 0))
        .addScaledVector(along, length * 0.3)
      const tip = root
        .clone()
        .add(new Vector3(side * length * 0.72, -length * 0.78, 0))
        .addScaledVector(along, length * 0.5)
      const half = along.clone().multiplyScalar(0.017)
      const shade = 0.7 + ((i * 5 + (side > 0 ? 2 : 0)) % 7) * 0.05
      triangle(root.clone().sub(half), root.clone().add(half), middle.clone().add(half), shade * 0.7)
      triangle(root.clone().sub(half), middle.clone().add(half), middle.clone().sub(half), shade * 0.7)
      triangle(middle.clone().sub(half), middle.clone().add(half), tip, shade)
    }
    const next = spine(Math.min(1, t + 0.9 / pairs))
    const thick = new Vector3(0.022 * (1.1 - t), 0, 0)
    triangle(root.clone().sub(thick), root.clone().add(thick), next, 1)
  }
  const frond = new BufferGeometry()
  frond.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
  frond.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  frond.computeVertexNormals()
  return frond
}

export interface Palm {
  x: number
  z: number
  height: number
  leanX: number
  leanZ: number
}

/** Slender palms with full, shaggy crowns. */
export function buildPalms(palms: Palm[], random: Random): Group {
  const group = new Group()
  const bark = new MeshStandardMaterial({ map: barkTexture(), color: '#b08f6b', roughness: 1 })
  const layers = [
    { droop: 0.55, count: 11, pitch: -0.75, color: '#7da04f' }, // young, upright
    { droop: 1.15, count: 15, pitch: -0.25, color: '#668b42' },
    { droop: 1.75, count: 15, pitch: 0.25, color: '#5c7438' },
    { droop: 1.5, count: 12, pitch: 0.95, color: '#94794a' }, // old and dry, hanging along the trunk
  ]
  const crowns = palms.map(({ x, z, height, leanX, leanZ }) => {
    const top = new Vector3(x + leanX, height, z + leanZ)
    const curve = new CatmullRomCurve3([
      new Vector3(x, -0.1, z),
      new Vector3(x + leanX * 0.25, height * 0.45, z + leanZ * 0.25),
      top,
    ])
    const trunk = new Mesh(new TubeGeometry(curve, 24, 0.13, 10), bark)
    trunk.castShadow = trunk.receiveShadow = true
    const knob = new Mesh(new IcosahedronGeometry(0.26, 1), bark)
    knob.position.copy(top)
    group.add(trunk, knob)
    return top
  })
  for (const { droop, count, pitch, color } of layers) {
    const mesh = new InstancedMesh(
      frondGeometry(droop),
      new MeshStandardMaterial({ color, vertexColors: true, roughness: 0.7, side: DoubleSide }),
      count * palms.length,
    )
    crowns.forEach((top, p) => {
      for (let i = 0; i < count; i++) {
        const size = 0.82 + random() * 0.3
        const matrix = new Matrix4()
          .makeRotationY((i / count) * 2 * Math.PI + random() * 0.35 + droop)
          .multiply(new Matrix4().makeRotationX(pitch + (random() - 0.5) * 0.3))
          .multiply(new Matrix4().makeRotationZ((random() - 0.5) * 0.5))
          .scale(new Vector3(size, size, size))
        mesh.setMatrixAt(p * count + i, matrix.setPosition(top))
      }
    })
    mesh.castShadow = true
    group.add(mesh)
  }
  return group
}

/** A leafy crown: many cards of painted leaves around an egg shape, lit as if it were solid. */
function crownGeometry(random: Random, cards: number): BufferGeometry {
  const parts: BufferGeometry[] = []
  const shade = new Color()
  for (let i = 0; i < cards; i++) {
    const up = 1 - (i / cards) * 1.75
    const r = Math.sqrt(Math.max(0, 1 - up * up))
    const out = new Vector3(Math.cos(i * 2.39996) * r, up, Math.sin(i * 2.39996) * r)
    // Uneven, like real branches, rather than a ball.
    const lobes = 1 + 0.24 * Math.sin(out.x * 5 + 1) * Math.cos(out.z * 5.5) + 0.12 * Math.sin(out.y * 9)
    const reach = (0.6 + random() * 0.42) * lobes
    const card = new PlaneGeometry(0.85, 0.85)
      .rotateZ(random() * 6.28)
      .applyQuaternion(
        new Quaternion().setFromUnitVectors(
          new Vector3(0, 0, 1),
          out.clone().add(new Vector3(random() - 0.5, random() - 0.5, random() - 0.5)).normalize(),
        ),
      )
      .translate(out.x * reach, out.y * reach, out.z * reach)
    const plain = paint(card, () => shade.setScalar(0.35 + 0.65 * Math.max(0.1, reach - 0.4) * (0.75 + 0.35 * up)))
    const normal = plain.getAttribute('normal')
    for (let v = 0; v < normal.count; v++) normal.setXYZ(v, out.x, out.y, out.z)
    parts.push(plain)
  }
  return mergeGeometries(parts)
}

export interface Tree {
  x: number
  z: number
  /** Radius of the crown; its middle stands at `height`. */
  size: number
  height: number
}

/** Broad-leaved trees, and (with a low height) bushes. */
export function buildTrees(trees: Tree[], random: Random): Group {
  const group = new Group()
  const crowns = new InstancedMesh(
    crownGeometry(random, 170),
    new MeshStandardMaterial({
      map: foliageTexture(),
      alphaTest: 0.45,
      vertexColors: true,
      roughness: 0.85,
      side: DoubleSide,
    }),
    trees.length,
  )
  const trunks = new InstancedMesh(
    new CylinderGeometry(0.07, 0.13, 1, 8).translate(0, 0.5, 0),
    new MeshStandardMaterial({ map: barkTexture(), color: '#8d7358', roughness: 1 }),
    trees.length,
  )
  trees.forEach(({ x, z, size, height }, i) => {
    const matrix = new Matrix4()
      .makeRotationY(random() * 6.28)
      .scale(new Vector3(size, size * (0.85 + random() * 0.3), size))
      .setPosition(x, height, z)
    crowns.setMatrixAt(i, matrix)
    crowns.setColorAt(i, new Color().setHSL(0.24 + random() * 0.09, 0.32 + random() * 0.15, 0.42 + random() * 0.16))
    trunks.setMatrixAt(i, new Matrix4().makeScale(size * 0.8, height, size * 0.8).setPosition(x, 0, z))
  })
  crowns.castShadow = true
  group.add(crowns, trunks)
  return group
}

/** So the scene can hide the blades when they are too far away to see. */
export const GRASS = 'grass'

/** Short blades of grass, so the lawn is not a flat picture up close. */
export function buildGrass(count: number, random: Random, free: (x: number, z: number) => boolean): InstancedMesh {
  const blades: number[] = []
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05
    const x = Math.cos(a) * 0.07
    const z = Math.sin(a) * 0.07
    const w = 0.005
    blades.push(x - w, 0, z, x + w, 0, z + w, x * 1.4, 0.02 + (i % 3) * 0.009, z * 1.4)
  }
  const tuft = new BufferGeometry()
  tuft.setAttribute('position', new BufferAttribute(new Float32Array(blades), 3))
  tuft.setAttribute('normal', new BufferAttribute(new Float32Array(blades.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3))
  const mesh = new InstancedMesh(tuft, new MeshStandardMaterial({ roughness: 0.9, side: DoubleSide }), count)
  for (let i = 0; i < count; i++) {
    let x = 0
    let z = 0
    do {
      x = (random() - 0.5) * 40
      z = -29 + random() * 58
    } while (!free(x, z))
    const size = 0.7 + random() * 0.8
    mesh.setMatrixAt(i, new Matrix4().makeRotationY(random() * 6.28).scale(new Vector3(size, size, size)).setPosition(x, 0, z))
    mesh.setColorAt(i, new Color().setHSL(0.24 + random() * 0.06, 0.45, 0.13 + random() * 0.1))
  }
  mesh.receiveShadow = true
  mesh.name = GRASS
  return mesh
}
