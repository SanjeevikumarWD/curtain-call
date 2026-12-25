export type PaperId = 'white' | 'pink' | 'cherry' | 'butter' | 'sky' | 'lime' | 'gingham' | 'checks' | 'hearts' | 'daisies' | 'starry' | 'black'
interface Paper { name: string; ink: string; base: string; pattern?: (x: CanvasRenderingContext2D, w: number, h: number) => void }

const HEART = 'M0 34C-12 24-34 10-34-9C-34-30-9-34 0-15C9-34 34-30 34-9C34 10 12 24 0 34Z'
const STAR = 'M0-36C4-10 10-4 36 0C10 4 4 10 0 36C-4 10-10 4-36 0C-10-4-4-10 0-36Z'

/** Scatters a small drawing in staggered rows. */
const scatter = (step: number, draw: (x: CanvasRenderingContext2D, i: number) => void) => (x: CanvasRenderingContext2D, w: number, h: number) => {
  let i = 0
  for (let r = 0; r * step * 0.8 < h + step; r++) for (let c = 0; c * step < w + step; c++, i++) {
    x.save()
    x.translate(c * step + (r % 2) * step * 0.5, r * step * 0.8)
    x.rotate((((i * 47) % 60) - 30) / 60)
    draw(x, i)
    x.restore()
  }
}

/** The card the photos sit on. Patterns are drawn in print pixels, so they look the same at every size. */
export const PAPERS: Record<PaperId, Paper> = {
  white: { name: 'White', base: '#ffffff', ink: '#2b0716' },
  pink: { name: 'Pink', base: '#ff9fcf', ink: '#8d0028' },
  cherry: { name: 'Cherry', base: '#d9002f', ink: '#ffd9ec' },
  butter: { name: 'Butter', base: '#ffe678', ink: '#a3200c' },
  sky: { name: 'Sky', base: '#93d2ff', ink: '#0b2f8f' },
  lime: { name: 'Lime', base: '#d5fb4a', ink: '#22430a' },
  gingham: {
    name: 'Picnic', base: '#ffffff', ink: '#9c0024',
    pattern: (x, w, h) => {
      x.fillStyle = '#ff5c8a59'
      for (let i = 0; i < w; i += 150) x.fillRect(i, 0, 75, h)
      for (let i = 0; i < h; i += 150) x.fillRect(0, i, w, 75)
    },
  },
  checks: {
    name: 'Checks', base: '#fff6ea', ink: '#2b0716',
    pattern: (x, w, h) => {
      x.fillStyle = '#2b0716'
      for (let r = 0; r * 75 < h; r++) for (let c = r % 2; c * 75 < w; c += 2) x.fillRect(c * 75, r * 75, 75, 75)
    },
  },
  hearts: { name: 'Hearts', base: '#ffd3e8', ink: '#a3002c', pattern: scatter(150, (x, i) => { x.fillStyle = i % 3 ? '#ff4f8b' : '#d9002f'; x.fill(new Path2D(HEART)) }) },
  daisies: {
    name: 'Daisies', base: '#8fd0ff', ink: '#0b2f8f',
    pattern: scatter(210, (x) => {
      x.fillStyle = '#ffffff'
      for (let p = 0; p < 6; p++) { x.beginPath(); x.ellipse(0, -34, 17, 27, 0, 0, 7); x.fill(); x.rotate(Math.PI / 3) }
      x.fillStyle = '#ffc928'; x.beginPath(); x.arc(0, 0, 19, 0, 7); x.fill()
    }),
  },
  starry: { name: 'Starry', base: '#1a2370', ink: '#ffe9a3', pattern: scatter(170, (x, i) => { const k = 0.45 + (i % 3) * 0.3; x.scale(k, k); x.fillStyle = i % 4 ? '#ffe38a' : '#ff9fcf'; x.fill(new Path2D(STAR)) }) },
  black: { name: 'Black', base: '#1b1016', ink: '#ffb8dd' },
}
export const PAPER_IDS = Object.keys(PAPERS) as PaperId[]

export function paintPaper(x: CanvasRenderingContext2D, id: PaperId, w: number, h: number) {
  const p = PAPERS[id]
  x.save()
  x.fillStyle = p.base
  x.fillRect(0, 0, w, h)
  x.beginPath(); x.rect(0, 0, w, h); x.clip()
  p.pattern?.(x, w, h)
  x.restore()
}
