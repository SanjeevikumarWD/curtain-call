import { LAYOUT_IDS, type LayoutId } from '../../shared/protocol'

/** One thing stuck on or drawn over a print. Friends in the booth share these live. */
export interface Item {
  id: string
  /** Who added it. */
  by: string
  /** Each layout keeps its own stickers, because positions only make sense on one shape. */
  layout: LayoutId
  kind: 'emoji' | 'sticker' | 'word' | 'pen'
  /** The emoji, sticker id or words. */
  v: string
  colour: string
  /** Centre, 0-1 of the print. */
  x: number; y: number
  /** Size, as a share of the print's average side. */
  s: number
  /** Turn, in radians. */
  r: number
  /** Pen strokes: x, y, x, y… 0-1 of the print. */
  pts?: number[]
  /** Counts changes, so the newest version always wins. */
  n: number
  gone?: boolean
}

export const MAX_ITEMS = 150
export const MAX_POINTS = 600
export const INKS = ['#ffffff', '#2b0716', '#d9002f', '#ff5fa8', '#ff8a1f', '#ffd426', '#8fd617', '#18a5ff']

const O = '#ffffff'
/** Stickers: [path, fill, stroke colour?, stroke width?] layers in a 100-unit box around the centre. */
export type Art = [d: string, fill: string, line?: string, width?: number][]
const HEART = 'M0 42C-14 30-46 10-46-14C-46-42-12-48 0-22C12-48 46-42 46-14C46 10 14 30 0 42Z'
const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`
const petals = Array.from({ length: 6 }, (_, i) => circle(+(Math.sin(i * 1.047) * 25).toFixed(1), +(Math.cos(i * 1.047) * 25).toFixed(1), 18)).join('')
export const STICKERS: Record<string, { name: string; art: Art }> = {
  heart: { name: 'Heart', art: [[HEART, '#f0134d'], ['M-32-14C-32-24-24-30-16-29', 'none', '#ffb3cd', 8]] },
  sparkle: { name: 'Sparkle', art: [['M0-48C5-14 14-5 48 0C14 5 5 14 0 48C-5 14-14 5-48 0C-14-5-5-14 0-48Z', '#ffd426'], ['M34-46C36-36 38-34 48-32C38-30 36-28 34-18C32-28 30-30 20-32C30-34 32-36 34-46Z', '#ff8fc4']] },
  bow: { name: 'Bow', art: [['M-6 4L-26 42L-10 38L0 10L10 38L26 42L6 4Z', '#ff5fa8'], ['M0 0C-14-26-46-32-47-14C-48 6-44 24-34 22C-20 20-6 10 0 0C6 10 20 20 34 22C44 24 48 6 47-14C46-32 14-26 0 0Z', '#ff8fc4'], ['M-12-2C-22-10-34-14-38-10M12-2C22-10 34-14 38-10', 'none', '#e0317f', 4], ['M-11-9H11V11H-11Z', '#e0317f']] },
  smiley: { name: 'Smiley', art: [[circle(0, 0, 45), '#ffd426'], ['M-17-20V-5M17-20V-5', 'none', '#2b0716', 9], ['M-25 9C-17 30 17 30 25 9', 'none', '#2b0716', 7]] },
  daisy: { name: 'Daisy', art: [[petals, O], [circle(0, 0, 13), '#ffb81f']] },
  cherry: { name: 'Cherries', art: [['M-20 16C-16-14 0-34 24-44C22-20 24 0 24 12', 'none', '#3f9a2f', 6], ['M22-43C2-52-14-44-20-34C-4-26 14-28 22-43Z', '#62c23f'], [circle(-21, 24, 20), '#e3062f'], [circle(24, 26, 19), '#e3062f'], ['M-31 20C-30 14-26 12-22 12M15 22C16 16 20 15 23 15', 'none', '#ff9db4', 5]] },
  bolt: { name: 'Lightning', art: [['M12-48L-32 8H-6L-14 48L32-12H6Z', '#ffd426']] },
  star: { name: 'Star', art: [['M0-46L13-16L46-13L21 9L29 42L0 24L-29 42L-21 9L-46-13L-13-16Z', '#ff8a1f']] },
  cloud: { name: 'Cloud', art: [['M-28 26C-54 26-54-6-30-8C-28-36 12-42 20-14C50-18 54 26 26 26Z', '#bfe6ff'], ['M-12 0V6M12 0V6', 'none', '#2b4f8f', 6], ['M-6 11C-3 15 3 15 6 11', 'none', '#2b4f8f', 4]] },
  rainbow: { name: 'Rainbow', art: [['M-46 28C-46-46 46-46 46 28H14C14 0-14 0-14 28Z', O], ['M-40 28C-40-36 40-36 40 28', 'none', '#f0134d', 9], ['M-31 28C-31-23 31-23 31 28', 'none', '#ffd426', 9], ['M-22 28C-22-10 22-10 22 28', 'none', '#18a5ff', 9]] },
  lips: { name: 'Lips', art: [['M-47-2C-32-22-16-34 0-20C16-34 32-22 47-2C32 26 16 32 0 32C-16 32-32 26-47-2Z', '#e3062f'], ['M-36-1C-18-6 18-6 36-1C20 10-20 10-36-1Z', O], ['M-20 21C-10 25 2 25 10 23', 'none', '#ff7d9c', 5]] },
  butterfly: { name: 'Butterfly', art: [['M0 2C-10-40-48-44-47-16C-46 4-24 8-6 6C-30 10-36 38-18 38C-6 38 0 20 0 8C0 20 6 38 18 38C36 38 30 10 6 6C24 8 46 4 47-16C48-44 10-40 0 2Z', '#18a5ff'], [circle(-28, -16, 8) + circle(28, -16, 8), '#c4ebff'], ['M0-14V26M0-14C-4-26-10-30-14-32M0-14C4-26 10-30 14-32', 'none', '#2b0716', 5]] },
  crown: { name: 'Crown', art: [['M-44 28L-48-22L-22-2L0-38L22-2L48-22L44 28Z', '#ffc928'], ['M-44 28L-43 14H43L44 28Z', '#f0134d'], [circle(0, -38, 6) + circle(-47, -23, 6) + circle(47, -23, 6), '#ff8fc4']] },
  disco: { name: 'Disco ball', art: [[circle(0, 6, 40), '#b9c4dd'], ['M-40 6H40M-34-14H34M-34 26H34M0-34V46M-20-28C-32-6-32 18-20 40M20-28C32-6 32 18 20 40', 'none', '#7483a8', 3], ['M-20-14H-4V4H-20ZM8 8H24V24H8Z', O], ['M0-34V-48', 'none', '#7483a8', 5]] },
  berry: { name: 'Strawberry', art: [['M0 46C-26 34-44 4-34-14C-24-28-8-24 0-20C8-24 24-28 34-14C44 4 26 34 0 46Z', '#f0134d'], ['M0-14C-12-12-24-18-28-30C-16-32-6-30 0-42C6-30 16-32 28-30C24-18 12-12 0-14Z', '#62c23f'], ['M-16 0V4M0-2V2M16 0V4M-8 16V20M8 16V20M0 30V33', 'none', '#ffe38a', 5]] },
  ghost: { name: 'Ghost', art: [['M-34 42V-6C-34-58 34-58 34-6V42L20 30L8 42L-8 30L-20 42Z', '#f3e8ff'], ['M-12-10V-2M12-10V-2', 'none', '#2b0716', 8], [circle(-20, 8, 5) + circle(20, 8, 5), '#ff9fcf'], ['M-6 9C-3 14 3 14 6 9', 'none', '#2b0716', 4]] },
}

export const EMOJIS = ['😂', '🥹', '😍', '😭', '😎', '🤪', '🥳', '😴', '🤡', '👻', '💀', '🫶', '✌️', '🤞', '👑', '💅', '💋', '❤️‍🔥', '💖', '💔', '✨', '🔥', '💯', '🎀', '🌈', '⭐', '🌙', '☁️', '🌸', '🌻', '🍓', '🍒', '🍑', '🍕', '🧋', '🍩', '🎂', '🎉', '🪩', '🎧', '📸', '🎮', '✈️', '🌍', '🐱', '🐶', '🐸', '🦋']
export const WORDS = ['BFFs', 'miss u', 'iconic', 'so real', 'no thoughts', 'main character', 'long distance', 'love u']
export const REACTIONS = ['😂', '😍', '🔥', '🫶', '😭']

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'
const WORD_FONT = '"Bagel Fat One",sans-serif'
let ruler: CanvasRenderingContext2D | null = null

/** Half width and half height of an item, as a share of the print's average side. */
export function reach(i: Item): [number, number] {
  if (i.kind !== 'word') return [i.s * 0.5, i.s * 0.5]
  ruler ??= document.createElement('canvas').getContext('2d')!
  ruler.font = `100px ${WORD_FONT}`
  return [(ruler.measureText(i.v).width / 100) * i.s * 0.21 + i.s * 0.09, i.s * 0.27]
}

export const side = (w: number, h: number) => Math.sqrt(w * h)

export function drawArt(ctx: CanvasRenderingContext2D, art: Art, rim = 0) {
  ctx.lineCap = ctx.lineJoin = 'round'
  if (rim) {
    ctx.strokeStyle = ctx.fillStyle = '#fff'
    for (const [d, fill, , width = 0] of art) { ctx.lineWidth = rim * 2 + (fill === 'none' ? width : 0); ctx.stroke(new Path2D(d)) }
  }
  for (const [d, fill, line, width = 0] of art) {
    const p = new Path2D(d)
    if (fill !== 'none') { ctx.fillStyle = fill; ctx.fill(p) }
    if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.stroke(p) }
  }
}

export function drawItems(ctx: CanvasRenderingContext2D, items: Item[], w: number, h: number) {
  const unit = side(w, h)
  for (const i of items) {
    ctx.save()
    ctx.lineCap = ctx.lineJoin = 'round'
    if (i.kind === 'pen') {
      const p = i.pts ?? []
      ctx.beginPath()
      ctx.moveTo(p[0] * w, p[1] * h)
      if (p.length === 2) ctx.lineTo(p[0] * w + 0.1, p[1] * h)
      for (let k = 2; k < p.length; k += 2) {
        const nx = k + 2 < p.length ? (p[k] + p[k + 2]) / 2 : p[k], ny = k + 2 < p.length ? (p[k + 1] + p[k + 3]) / 2 : p[k + 1]
        ctx.quadraticCurveTo(p[k] * w, p[k + 1] * h, nx * w, ny * h)
      }
      ctx.strokeStyle = i.colour
      ctx.lineWidth = i.s * unit
      ctx.stroke()
      ctx.restore()
      continue
    }
    ctx.translate(i.x * w, i.y * h)
    ctx.rotate(i.r)
    const size = i.s * unit
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (i.kind === 'sticker') {
      ctx.scale(size / 112, size / 112)
      const s = STICKERS[i.v]
      if (s) drawArt(ctx, s.art, 6)
    } else if (i.kind === 'emoji') {
      ctx.font = `${size * 0.82}px ${EMOJI_FONT}`
      ctx.fillStyle = '#000'
      ctx.fillText(i.v, 0, size * 0.05)
    } else {
      ctx.font = `${size * 0.42}px ${WORD_FONT}`
      ctx.strokeStyle = i.colour === '#ffffff' ? '#d9002f' : '#ffffff'
      ctx.lineWidth = size * 0.13
      ctx.strokeText(i.v, 0, 0)
      ctx.fillStyle = i.colour
      ctx.fillText(i.v, 0, 0)
    }
    ctx.restore()
  }
}

const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

/** Friends' devices send items directly, so nothing is trusted until it has been checked. */
export function readItem(raw: unknown): Item | null {
  if (!raw || typeof raw !== 'object') return null
  const i = raw as Item
  const ok = typeof i.id === 'string' && i.id.length > 0 && i.id.length <= 40 && typeof i.by === 'string' && i.by.length <= 32
    && LAYOUT_IDS.includes(i.layout) && ['emoji', 'sticker', 'word', 'pen'].includes(i.kind)
    && typeof i.v === 'string' && i.v.length <= 24 && (i.kind !== 'sticker' || Object.hasOwn(STICKERS, i.v))
    && typeof i.colour === 'string' && /^#[0-9a-f]{6}$/.test(i.colour)
    && num(i.x, -0.5, 1.5) && num(i.y, -0.5, 1.5) && num(i.s, 0.002, 1.2) && num(i.r, -1000, 1000) && Number.isInteger(i.n) && num(i.n, 0, 1e9)
    && (i.kind !== 'pen' || (Array.isArray(i.pts) && i.pts.length >= 2 && i.pts.length % 2 === 0 && i.pts.length <= MAX_POINTS && i.pts.every((p) => num(p, -0.5, 1.5))))
  if (!ok) return null
  const { id, by, layout, kind, v, colour, x, y, s, r, n } = i
  return { id, by, layout, kind, v, colour, x, y, s, r, n, ...(kind === 'pen' && { pts: i.pts }), ...(i.gone === true && { gone: true }) }
}

/** Adds or replaces an item. Everyone ends up with the same result whatever order changes arrive in. */
export function merge(all: Map<string, Item>, i: Item): boolean {
  const old = all.get(i.id)
  if (old && (old.n > i.n || (old.n === i.n && JSON.stringify(old) >= JSON.stringify(i)))) return false
  if (!old && all.size >= MAX_ITEMS * 2) return false
  all.set(i.id, i)
  return true
}
