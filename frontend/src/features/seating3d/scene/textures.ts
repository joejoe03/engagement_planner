import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

/** Always the same "random" numbers, so the venue looks identical on every visit. */
export function seededRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

function draw(width: number, height: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')
  if (g) paint(g)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** The black and white swirl of the dance floor. */
export const swirlTexture = () =>
  draw(1024, 1024, (g) => {
    g.fillStyle = '#f6f3f4'
    g.fillRect(0, 0, 1024, 1024)
    g.fillStyle = '#0c0b0d'
    const arms = 15
    const reach = 760
    const edge = (start: number, r: number) => start + (r / reach) * 2.3 + Math.sin(r / 70) * 0.05
    for (let arm = 0; arm < arms; arm++) {
      const start = (arm / arms) * 2 * Math.PI
      const half = Math.PI / arms
      g.beginPath()
      g.moveTo(512, 512)
      for (let r = 0; r <= reach; r += 10) {
        g.lineTo(512 + r * Math.cos(edge(start, r)), 512 + r * Math.sin(edge(start, r)))
      }
      for (let r = reach; r >= 0; r -= 10) {
        g.lineTo(512 + r * Math.cos(edge(start + half, r)), 512 + r * Math.sin(edge(start + half, r)))
      }
      g.fill()
    }
  })

export const grassTexture = () => {
  const texture = draw(256, 256, (g) => {
    const random = seededRandom(3)
    g.fillStyle = '#3f6b35'
    g.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = random() > 0.5 ? 'rgba(96,140,72,0.35)' : 'rgba(24,52,24,0.35)'
      g.fillRect(random() * 256, random() * 256, 1.5, 4)
    }
  })
  texture.wrapS = texture.wrapT = RepeatWrapping
  return texture
}

export const marbleTexture = () => {
  const texture = draw(512, 512, (g) => {
    const random = seededRandom(8)
    g.fillStyle = '#efe9e6'
    g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(150,135,135,${0.1 + random() * 0.2})`
      g.lineWidth = 0.5 + random() * 2
      let x = random() * 512
      let y = random() * 512
      g.beginPath()
      g.moveTo(x, y)
      for (let step = 0; step < 8; step++) {
        x += random() * 90 - 20
        y += random() * 70 - 25
        g.lineTo(x, y)
      }
      g.stroke()
    }
    g.strokeStyle = 'rgba(120,110,110,0.35)'
    g.lineWidth = 2
    g.strokeRect(0, 0, 512, 512)
  })
  texture.wrapS = texture.wrapT = RepeatWrapping
  return texture
}

export const moonTexture = () =>
  draw(1024, 512, (g) => {
    const random = seededRandom(21)
    g.fillStyle = '#a9bdd6'
    g.fillRect(0, 0, 1024, 512)
    for (let i = 0; i < 170; i++) {
      const x = random() * 1024
      const y = random() * 512
      const r = 6 + random() ** 3 * 75
      const shade = g.createRadialGradient(x, y, r * 0.2, x, y, r)
      const tone = random() > 0.4 ? '74,96,130' : '222,232,245'
      shade.addColorStop(0, `rgba(${tone},0.42)`)
      shade.addColorStop(1, `rgba(${tone},0)`)
      g.fillStyle = shade
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
  })

/** The blue flowing pattern on the LED screens. */
export const screenTexture = () =>
  draw(256, 512, (g) => {
    g.fillStyle = '#04122e'
    g.fillRect(0, 0, 256, 512)
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = ['#1c7ce0', '#5fd0ff', '#dff6ff'][i % 3]!
      g.lineWidth = 9 + (i % 4) * 5
      g.beginPath()
      for (let y = 0; y <= 512; y += 8) {
        g.lineTo(i * 32 + Math.sin(y / 62 + i * 0.7) * 34, y)
      }
      g.stroke()
    }
  })

/** A rounded name tag. Returns the texture and its width / height. */
export function labelTexture(title: string, detail: string, dot: string): { texture: CanvasTexture; ratio: number } {
  const font = '600 40px "Albert Sans Variable", system-ui, sans-serif'
  const measure = document.createElement('canvas').getContext('2d')
  if (measure) measure.font = font
  const shown = title.length > 18 ? `${title.slice(0, 17)}…` : title
  const titleWidth = measure?.measureText(shown).width ?? 100
  const detailWidth = detail ? (measure?.measureText(detail).width ?? 50) + 18 : 0
  const dotSpace = dot ? 34 : 0
  const width = Math.ceil(titleWidth + detailWidth + dotSpace + 44)
  const texture = draw(width, 68, (g) => {
    g.fillStyle = 'rgba(12,22,26,0.82)'
    g.beginPath()
    g.roundRect(0, 0, width, 68, 20)
    g.fill()
    if (dot) {
      g.fillStyle = dot
      g.beginPath()
      g.arc(34, 34, 10, 0, 2 * Math.PI)
      g.fill()
    }
    g.font = font
    g.textBaseline = 'middle'
    g.fillStyle = '#ffffff'
    g.fillText(shown, 22 + dotSpace, 36)
    g.fillStyle = '#b9cfd2'
    if (detail) g.fillText(detail, 22 + dotSpace + titleWidth + 18, 36)
  })
  return { texture, ratio: width / 68 }
}
