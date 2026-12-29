import {
  BackSide,
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three'

/** What shiny things reflect: a dark sky with the party's coloured lights around. */
export function nightEnvironment(renderer: WebGLRenderer): WebGLRenderTarget {
  const room = new Scene()
  const add = (mesh: Mesh<SphereGeometry | BoxGeometry, MeshBasicMaterial>) => room.add(mesh)
  add(new Mesh(new SphereGeometry(50, 24, 16), new MeshBasicMaterial({ color: '#141a33', side: BackSide })))
  const panel = (color: string, power: number, w: number, h: number, x: number, y: number, z: number) => {
    const mesh = new Mesh(
      new BoxGeometry(w, h, 0.5),
      new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) }),
    )
    mesh.position.set(x, y, z)
    mesh.lookAt(0, 0, 0)
    add(mesh)
  }
  panel('#ffc890', 7, 14, 5, 0, 9, -26)
  panel('#ff8fc0', 6, 5, 9, -24, 9, -8)
  panel('#ff8fc0', 6, 5, 9, 24, 9, -8)
  panel('#5fa8ff', 5, 5, 9, -24, 8, 9)
  panel('#5fa8ff', 5, 5, 9, 24, 8, 9)
  panel('#ff9660', 5, 12, 5, 0, 7, 26)
  panel('#e6ecff', 5, 9, 9, -10, 30, 6)
  const generator = new PMREMGenerator(renderer)
  const target = generator.fromScene(room, 0.03)
  generator.dispose()
  room.traverse((object) => {
    if (!(object instanceof Mesh)) return
    object.geometry.dispose()
    ;(object.material as MeshBasicMaterial).dispose()
  })
  return target
}
