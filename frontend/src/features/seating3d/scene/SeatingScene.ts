import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Fog,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  Points,
  Raycaster,
  RingGeometry,
  Scene,
  Sprite,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { BoardTable } from '@/api/types'
import { obstacleUnder } from '../tableGeometry'
import { nightEnvironment } from './environment'
import { lookOf, TableModel, TableParts } from './tableModel'
import { GRASS } from './plants'
import { buildVenue } from './venue'
import { groundHeight, snapToGround, type Point } from './venuePlan'

export type ViewName = 'overview' | 'top' | 'stage' | 'entrance'

export interface SceneEvents {
  onTable: (tableId: string) => void
  onGuest: (guestId: string, tableId: string) => void
  onNothing: () => void
  onMove: (tableId: string, to: Point) => void
  /** Dropped somewhere a table cannot stand ("on the stage"); it went back. */
  onMoveRefused: (tableId: string, obstacle: string) => void
}

const VIEWS: Record<ViewName, { from: Vector3; to: Vector3 }> = {
  overview: { from: new Vector3(0, 46, 41), to: new Vector3(0, 0, -1) },
  top: { from: new Vector3(0, 74, 0.5), to: new Vector3(0, 0, 0) },
  stage: { from: new Vector3(0, 6, 13), to: new Vector3(0, 2.5, -18) },
  entrance: { from: new Vector3(0, 7, -13), to: new Vector3(0, 1.5, 22) },
}
const NAMES_WITHIN = 13 // metres from the camera at which guests' names appear
const CLICK_SLOP = 5 // pixels a click may wander

/** The 3D picture. Knows nothing of React or the server: it draws what it is given and reports clicks. */
export class SeatingScene {
  private readonly renderer: WebGLRenderer
  /** Adds the glow around lights. Phones and tablets draw straight to the screen instead. */
  private readonly composer: EffectComposer | null = null
  private readonly environment: WebGLRenderTarget
  private readonly scene = new Scene()
  /**
   * Name tags, drawn last so the glow does not touch them. In the main scene, a second pass without its lights
   * would make three.js set up every material again on each frame.
   */
  private readonly tagScene = new Scene()
  private readonly camera = new PerspectiveCamera(45, 1, 0.3, 400)
  private readonly controls: OrbitControls
  private readonly parts = new TableParts()
  private readonly models = new Map<string, TableModel>()
  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>
  private readonly raycaster = new Raycaster()
  private readonly resize: ResizeObserver
  private readonly grass: Object3D | undefined
  private frame = 0
  private lastFrame = 0
  private slowFrames = 0
  private flight: { from: Vector3; to: Vector3; fromTarget: Vector3; toTarget: Vector3; start: number } | null = null
  private press: { x: number; y: number; id: number } | null = null
  private drag: { id: string; offset: Vector3; plane: Plane; at: Point; obstacle: string | null } | null = null
  private selectedTable: string | null = null
  private selectedGuest: string | null = null
  private hovered: string | null = null
  private arranging = false

  constructor(
    private readonly container: HTMLElement,
    private readonly events: SceneEvents,
  ) {
    const rich = !window.matchMedia('(pointer: coarse)').matches
    this.renderer = new WebGLRenderer({ antialias: !rich })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.3
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false // only when something moved
    const canvas = this.renderer.domElement
    canvas.style.display = 'block'
    canvas.style.touchAction = 'none'
    container.appendChild(canvas)

    this.renderer.autoClear = false
    this.scene.fog = new Fog('#17172b', 60, 220)
    this.environment = nightEnvironment(this.renderer)
    this.scene.environment = this.environment.texture
    this.scene.environmentIntensity = 0.55
    this.scene.add(new HemisphereLight('#aab6f0', '#3a2c36', 0.9))
    const moon = new DirectionalLight('#ccd8ff', 1.6)
    moon.position.set(-22, 40, 18)
    moon.castShadow = true
    moon.shadow.mapSize.set(2048, 2048)
    Object.assign(moon.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 110 })
    moon.shadow.normalBias = 0.05
    moon.shadow.radius = 3
    this.scene.add(moon, buildVenue(rich))
    this.grass = this.scene.getObjectByName(GRASS)

    this.ring = new Mesh(
      new RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: '#ffd24a', toneMapped: false }),
    )
    this.ring.visible = false
    this.scene.add(this.ring)

    // Before OrbitControls, so that grabbing a table can keep the camera still.
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointercancel', this.onPointerCancel)
    canvas.addEventListener('pointerleave', this.onPointerLeave)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.minDistance = 3
    this.controls.maxDistance = 110
    this.controls.maxPolarAngle = 1.5
    this.controls.addEventListener('change', this.invalidate)
    this.controls.addEventListener('start', this.stopFlight)

    if (rich) {
      this.composer = new EffectComposer(
        this.renderer,
        new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }),
      )
      this.composer.addPass(new RenderPass(this.scene, this.camera))
      this.composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.24, 0.5, 1.15))
      this.composer.addPass(new OutputPass())
    }

    this.resize = new ResizeObserver(this.fit)
    this.resize.observe(container)
    this.fit()
    this.jump('overview')
  }

  setTables(tables: BoardTable[]) {
    const current = new Set(tables.map((t) => t.id))
    for (const [id, model] of this.models) {
      if (current.has(id)) continue
      model.dispose()
      this.models.delete(id)
    }
    for (const table of tables) {
      let model = this.models.get(table.id)
      if (!model || model.look !== lookOf(table)) {
        model?.dispose()
        model = new TableModel(table, this.parts)
        model.setSelectedGuest(this.selectedGuest)
        this.models.set(table.id, model)
        this.scene.add(model.group)
        this.tagScene.add(model.tags)
      }
      if (this.drag?.id !== table.id) model.group.position.set(table.x, groundHeight(table), table.z)
      model.group.rotation.y = (table.rotation * Math.PI) / 180
      // The model may be older than the last move.
      Object.assign(model.table, { x: table.x, z: table.z, rotation: table.rotation })
    }
    this.renderer.shadowMap.needsUpdate = true
    this.placeRing()
  }

  setSelection(tableId: string | null, guestId: string | null) {
    this.selectedTable = tableId
    if (guestId !== this.selectedGuest) {
      this.selectedGuest = guestId
      for (const model of this.models.values()) model.setSelectedGuest(guestId)
    }
    this.placeRing()
  }

  setArranging(arranging: boolean) {
    this.arranging = arranging
    if (!arranging) this.cancelDrag()
  }

  /** Marks the table under a guest being dragged in from the list, and returns its id. */
  hoverAt(clientX: number, clientY: number): string | null {
    this.hover(this.pick(clientX, clientY)?.tableId ?? null)
    return this.hovered
  }

  clearHover() {
    this.hover(null)
  }

  view(name: ViewName) {
    const { from, to } = this.viewpoint(name)
    this.fly(from, to)
  }

  focusTable(id: string) {
    const model = this.models.get(id)
    if (!model) return
    const { x, y, z } = model.group.position
    const back = 5 + model.radius * 2.2
    this.fly(new Vector3(x, y + back * 0.75, z + back), new Vector3(x, y + 0.7, z))
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.resize.disconnect()
    this.controls.dispose()
    for (const model of this.models.values()) model.dispose()
    this.parts.dispose()
    this.scene.traverse((object) => {
      if (object instanceof InstancedMesh) object.dispose()
      if (!(object instanceof Mesh || object instanceof Sprite || object instanceof Points)) return
      object.geometry.dispose()
      for (const material of [object.material].flat() as Material[]) {
        for (const value of Object.values(material)) if (value instanceof Texture) value.dispose()
        material.dispose()
      }
    })
    this.composer?.passes.forEach((pass) => pass.dispose())
    this.composer?.dispose()
    this.environment.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss() // browsers allow only a few 3D pages at once
    this.renderer.domElement.remove()
  }

  // Drawing: only when something changed, to spare the battery.

  private readonly invalidate = () => {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw)
  }

  private readonly draw = (now: number) => {
    this.frame = 0
    if (this.flight) {
      const t = Math.min(1, Math.max(0, (now - this.flight.start) / 900))
      const eased = t * t * (3 - 2 * t)
      this.camera.position.lerpVectors(this.flight.from, this.flight.to, eased)
      this.controls.target.lerpVectors(this.flight.fromTarget, this.flight.toTarget, eased)
      if (t === 1) this.flight = null
      this.invalidate()
    }
    this.controls.update() // fires 'change' while still gliding, which asks for the next frame
    for (const model of this.models.values()) {
      const distance = this.camera.position.distanceTo(model.group.position)
      model.setDistance(distance, model.table.id === this.selectedTable || distance < NAMES_WITHIN)
    }
    if (this.grass) this.grass.visible = this.camera.position.y < 16
    this.keepSmooth(now)
    this.renderer.clear()
    if (this.composer) this.composer.render()
    else this.renderer.render(this.scene, this.camera)
    this.renderer.render(this.tagScene, this.camera)
  }

  /** On a device that cannot keep up, trade some sharpness for smooth movement. */
  private keepSmooth(now: number) {
    const took = now - this.lastFrame
    this.lastFrame = now
    if (took > 250) this.slowFrames = 0 // a pause between two movements, not a slow frame
    else this.slowFrames = Math.max(0, this.slowFrames + (took > 45 ? 1 : -1))
    const ratio = this.renderer.getPixelRatio()
    if (this.slowFrames < 15 || ratio <= 0.8) return
    this.slowFrames = 0
    this.renderer.setPixelRatio(Math.max(0.8, ratio * 0.8))
    this.fit()
  }

  private readonly fit = () => {
    const { clientWidth, clientHeight } = this.container
    if (!clientWidth || !clientHeight) return
    this.camera.aspect = clientWidth / clientHeight
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(clientWidth, clientHeight)
    this.composer?.setPixelRatio(this.renderer.getPixelRatio())
    this.composer?.setSize(clientWidth, clientHeight)
    this.invalidate()
  }

  /** Narrow screens need to stand further back to fit the same width. */
  private viewpoint(name: ViewName) {
    const { from, to } = VIEWS[name]
    const back = name === 'overview' || name === 'top' ? Math.max(1, 1.15 / this.camera.aspect) : 1
    return { from: to.clone().add(from.clone().sub(to).multiplyScalar(Math.min(back, 1.45))), to: to.clone() }
  }

  private jump(name: ViewName) {
    const { from, to } = this.viewpoint(name)
    this.camera.position.copy(from)
    this.controls.target.copy(to)
    this.invalidate()
  }

  private fly(to: Vector3, toTarget: Vector3) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.camera.position.copy(to)
      this.controls.target.copy(toTarget)
    } else {
      const from = this.camera.position.clone()
      this.flight = { from, to, fromTarget: this.controls.target.clone(), toTarget, start: performance.now() }
    }
    this.invalidate()
  }

  private readonly stopFlight = () => {
    this.flight = null
  }

  private placeRing() {
    const model = this.models.get(this.drag?.id ?? this.hovered ?? this.selectedTable ?? '')
    this.ring.visible = model !== undefined
    if (model) {
      this.ring.position.copy(model.group.position).setY(model.group.position.y + 0.03)
      this.ring.scale.setScalar(model.radius + 0.15)
      this.ring.material.color.set(this.drag?.obstacle ? '#ff4d5e' : this.hovered ? '#7fe3ff' : '#ffd24a')
    }
    this.invalidate()
  }

  // Pointer

  private aim(clientX: number, clientY: number) {
    const area = this.renderer.domElement.getBoundingClientRect()
    const at = new Vector2(
      ((clientX - area.left) / area.width) * 2 - 1,
      -((clientY - area.top) / area.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(at, this.camera)
  }

  private pick(clientX: number, clientY: number): { tableId: string; guestId: string | null; point: Vector3 } | null {
    this.aim(clientX, clientY)
    let best: { model: TableModel; distance: number; point: Vector3 } | null = null
    for (const model of this.models.values()) {
      const hit = this.raycaster.intersectObject(model.hitArea, false)[0]
      if (hit && (!best || hit.distance < best.distance)) best = { model, distance: hit.distance, point: hit.point }
    }
    if (!best) return null
    const { model, point } = best
    const person = this.raycaster.intersectObjects([model.bodies, model.heads], false)[0]?.instanceId
    const guestId = person === undefined ? null : (model.table.guests[person]?.id ?? null)
    return { tableId: model.table.id, guestId, point }
  }

  private hover(id: string | null) {
    if (id === this.hovered) return
    this.hovered = id
    this.placeRing()
  }

  private readonly onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) {
      this.press = null
      this.cancelDrag() // a second finger means pinching, not moving a table
      return
    }
    this.press = { x: event.clientX, y: event.clientY, id: event.pointerId }
    if (!this.arranging) return
    const hit = this.pick(event.clientX, event.clientY)
    const model = hit && this.models.get(hit.tableId)
    if (!model) return
    // Slide along a level plane through the point that was grabbed.
    const plane = new Plane(new Vector3(0, 1, 0), -hit.point.y)
    const { x, z } = model.group.position
    this.drag = { id: hit.tableId, offset: new Vector3(x - hit.point.x, 0, z - hit.point.z), plane, at: { x, z }, obstacle: null }
    this.controls.enabled = false
    this.renderer.domElement.setPointerCapture(event.pointerId)
  }

  private readonly onPointerMove = (event: PointerEvent) => {
    if (!this.drag) {
      if (event.pointerType === 'mouse' && event.buttons === 0) {
        const over = this.pick(event.clientX, event.clientY)
        this.renderer.domElement.style.cursor = over ? (this.arranging ? 'grab' : 'pointer') : ''
        this.hover(over?.tableId ?? null)
      }
      return
    }
    if (event.pointerId !== this.press?.id || !this.wandered(event)) return
    const model = this.models.get(this.drag.id)
    this.aim(event.clientX, event.clientY)
    const point = this.raycaster.ray.intersectPlane(this.drag.plane, new Vector3())
    if (!model || !point) return
    this.drag.at = snapToGround({ x: point.x + this.drag.offset.x, z: point.z + this.drag.offset.z })
    this.drag.obstacle = obstacleUnder({ ...model.table, ...this.drag.at })
    model.group.position.set(this.drag.at.x, groundHeight(this.drag.at), this.drag.at.z)
    this.renderer.domElement.style.cursor = 'grabbing'
    this.renderer.shadowMap.needsUpdate = true
    this.placeRing()
  }

  private wandered(event: PointerEvent): boolean {
    if (!this.press) return false
    if (Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) <= CLICK_SLOP) return false
    this.press.x = Infinity // from now on it is a drag, even back at the start
    return true
  }

  private readonly onPointerUp = (event: PointerEvent) => {
    if (!this.press || event.pointerId !== this.press.id) return
    const isClick = Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) <= CLICK_SLOP
    const drag = this.drag
    this.press = null
    this.drag = null
    this.controls.enabled = true
    if (drag && !isClick) {
      if (drag.obstacle) {
        this.putBack(drag.id)
        this.events.onMoveRefused(drag.id, drag.obstacle)
      } else {
        this.events.onMove(drag.id, drag.at)
      }
    } else if (isClick) {
      const hit = this.pick(event.clientX, event.clientY)
      if (!hit) this.events.onNothing()
      else if (hit.guestId) this.events.onGuest(hit.guestId, hit.tableId)
      else this.events.onTable(hit.tableId)
    }
    this.placeRing()
  }

  private readonly onPointerCancel = () => {
    this.press = null
    this.cancelDrag()
  }

  private readonly onPointerLeave = () => this.hover(null)

  private cancelDrag() {
    if (!this.drag) return
    const { id } = this.drag
    this.drag = null
    this.controls.enabled = true
    this.putBack(id)
    this.placeRing()
  }

  private putBack(id: string) {
    const model = this.models.get(id)
    model?.group.position.set(model.table.x, groundHeight(model.table), model.table.z)
    this.renderer.shadowMap.needsUpdate = true
  }
}
