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
  const texture = draw(512, 512, (g) => {
    const random = seededRandom(3)
    g.fillStyle = '#35592a'
    g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 16000; i++) {
      const tone = random()
      g.strokeStyle = tone > 0.66 ? 'rgba(96,142,66,0.4)' : tone > 0.33 ? 'rgba(66,92,42,0.5)' : 'rgba(24,42,18,0.45)'
      const x = random() * 512
      const y = random() * 512
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + (random() - 0.5) * 5, y - 3 - random() * 7)
      g.stroke()
    }
  })
  texture.wrapS = texture.wrapT = RepeatWrapping
  return texture
}

/** A spray of small leaves on a transparent ground. */
export const foliageTexture = () =>
  draw(256, 256, (g) => {
    const random = seededRandom(12)
    for (let i = 0; i < 95; i++) {
      const away = Math.sqrt(random()) * 100
      const around = random() * 6.28
      g.save()
      g.translate(128 + Math.cos(around) * away, 128 + Math.sin(around) * away)
      g.rotate(random() * 6.28)
      const light = 34 + random() * 34
      g.fillStyle = `hsl(${88 + random() * 22} 38% ${light}%)`
      g.beginPath()
      g.ellipse(0, 0, 15, 6, 0, 0, 6.28)
      g.fill()
      g.strokeStyle = `hsl(88 30% ${light + 14}%)`
      g.beginPath()
      g.moveTo(-14, 0)
      g.lineTo(14, 0)
      g.stroke()
      g.restore()
    }
  })

export const barkTexture = () => {
  const texture = draw(128, 256, (g) => {
    const random = seededRandom(17)
    g.fillStyle = '#9a8468'
    g.fillRect(0, 0, 128, 256)
    for (let y = 0; y < 256; y += 16) {
      g.fillStyle = 'rgba(40,28,18,0.55)'
      g.fillRect(0, y, 128, 4)
      g.fillStyle = 'rgba(230,205,170,0.3)'
      g.fillRect(0, y + 4, 128, 3)
    }
    for (let i = 0; i < 700; i++) {
      g.fillStyle = `rgba(50,36,24,${random() * 0.35})`
      g.fillRect(random() * 128, random() * 256, 1.5, 7)
    }
  })
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(1, 1)
  return texture
}

/** Light that is strongest at the foot of a wall and fades upwards. */
export const uplightTexture = () =>
  draw(8, 256, (g) => {
    const fade = g.createLinearGradient(0, 256, 0, 0)
    fade.addColorStop(0, '#ffffff')
    fade.addColorStop(0.25, '#9a9a9a')
    fade.addColorStop(0.7, '#2c2c2c')
    fade.addColorStop(1, '#0c0c0c')
    g.fillStyle = fade
    g.fillRect(0, 0, 8, 256)
  })

/** A soft round glow, with faint rays for lamps seen head on. */
export const flareTexture = (rays: boolean) =>
  draw(256, 256, (g) => {
    const glow = g.createRadialGradient(128, 128, 0, 128, 128, 126)
    glow.addColorStop(0, 'rgba(255,255,255,1)')
    glow.addColorStop(0.08, 'rgba(255,255,255,0.65)')
    glow.addColorStop(0.3, 'rgba(255,255,255,0.13)')
    glow.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = glow
    g.fillRect(0, 0, 256, 256)
    if (!rays) return
    g.translate(128, 128)
    for (let i = 0; i < 8; i++) {
      const ray = g.createLinearGradient(0, 0, 120, 0)
      ray.addColorStop(0, 'rgba(255,255,255,0.7)')
      ray.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = ray
      g.beginPath()
      g.moveTo(0, -2.5)
      g.lineTo(i % 2 ? 70 : 122, 0)
      g.lineTo(0, 2.5)
      g.fill()
      g.rotate(Math.PI / 4)
    }
  })

/** Night sky for the whole horizon: stars above, the city's glow below. */
export const skyTexture = () =>
  draw(2048, 1024, (g) => {
    const random = seededRandom(77)
    const sky = g.createLinearGradient(0, 0, 0, 1024)
    sky.addColorStop(0, '#04060f')
    sky.addColorStop(0.3, '#0a1024')
    sky.addColorStop(0.44, '#1b1c36')
    sky.addColorStop(0.495, '#45303f')
    sky.addColorStop(0.505, '#181419')
    sky.addColorStop(1, '#0c0b0f')
    g.fillStyle = sky
    g.fillRect(0, 0, 2048, 1024)
    for (let i = 0; i < 1100; i++) {
      const y = random() ** 1.2 * 450
      g.fillStyle = `rgba(${random() > 0.8 ? '255,226,196' : '222,232,255'},${(0.15 + random() * 0.75) * (1 - y / 520)})`
      g.beginPath()
      g.arc(random() * 2048, y, 0.4 + random() ** 4 * 1.5, 0, 6.28)
      g.fill()
    }
  })

export const marbleTexture = () => {
  const texture = draw(512, 512, (g) => {
    const random = seededRandom(8)
    g.fillStyle = '#efe9e6'
    g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(128,112,116,${0.08 + random() * 0.22})`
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

/** The mirrored, butterfly-like blue pattern on the LED screens. */
export const screenTexture = () =>
  draw(256, 768, (g) => {
    g.fillStyle = '#020a1c'
    g.fillRect(0, 0, 256, 768)
    for (const side of [-1, 1]) {
      for (let wing = 0; wing < 4; wing++) {
        for (let line = 0; line < 9; line++) {
          g.strokeStyle = ['#0e4fb8', '#2f9cf2', '#8fe4ff', '#eafaff'][line % 4]!
          g.lineWidth = 3 + (line % 3) * 2.5
          g.beginPath()
          g.moveTo(128, 96 + wing * 192)
          g.bezierCurveTo(
            128 + side * (30 + line * 12),
            20 + wing * 192 - line * 5,
            128 + side * (90 + line * 9),
            60 + wing * 192 + line * 13,
            128 + side * 6 * line,
            192 + wing * 192 - line * 5,
          )
          g.stroke()
        }
      }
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
