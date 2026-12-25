import type { LayoutId } from '../../shared/protocol'
import type { Box } from './arrange'

export type Shape = 'square' | 'soft' | 'arch' | 'heart'
export interface Cell extends Box { shape?: Shape; /** Tilt in degrees. */ tilt?: number; /** White border around a loose photo. */ rim?: number }
export interface Layout {
  id: LayoutId; name: string; size: string
  /** Pixels at 600 dpi. */
  w: number; h: number; cells: Cell[]
  caption: Box
  trim?: 'sprockets' | 'tape'
}

const grid = (cols: number, rows: number, x: number, y: number, w: number, h: number, gap: number, more: Partial<Cell> = {}): Cell[] =>
  Array.from({ length: cols * rows }, (_, i) => ({ x: x + (i % cols) * (w + gap), y: y + Math.floor(i / cols) * (h + gap), w, h, ...more }))

export const LAYOUTS: Record<LayoutId, Layout> = {
  strip: { id: 'strip', name: 'Strip', size: '2 × 6 in', w: 1200, h: 3600, cells: grid(1, 4, 75, 75, 1050, 788, 36), caption: { x: 75, y: 3335, w: 1050, h: 235 } },
  four: { id: 'four', name: 'Four-cut', size: '4 × 6 in', w: 2400, h: 3600, cells: grid(2, 2, 110, 110, 1060, 1420, 60, { shape: 'soft' }), caption: { x: 110, y: 3060, w: 2180, h: 480 } },
  card: { id: 'card', name: 'Card', size: '6 × 4 in', w: 3600, h: 2400, cells: grid(2, 2, 120, 120, 1400, 1050, 60), caption: { x: 3010, y: 120, w: 470, h: 2160 } },
  six: { id: 'six', name: 'Six-pack', size: '4 × 6 in', w: 2400, h: 3600, cells: grid(2, 3, 110, 110, 1060, 1020, 60, { shape: 'soft' }), caption: { x: 110, y: 3310, w: 2180, h: 240 } },
  story: { id: 'story', name: 'Story', size: '9:16 for stories', w: 1800, h: 3200, cells: grid(1, 3, 130, 130, 1540, 880, 50, { shape: 'soft' }), caption: { x: 130, y: 2890, w: 1540, h: 250 } },
  reel: { id: 'reel', name: 'Film roll', size: '7 × 2 in', w: 4200, h: 1200, cells: grid(4, 1, 60, 210, 960, 720, 80), caption: { x: 60, y: 1060, w: 4080, h: 130 }, trim: 'sprockets' },
  scrap: {
    id: 'scrap', name: 'Scrapbook', size: '6 × 4 in', w: 3600, h: 2400, trim: 'tape',
    cells: [
      { x: 230, y: 190, w: 1350, h: 940, tilt: -5, rim: 48 }, { x: 1940, y: 150, w: 1350, h: 940, tilt: 4, rim: 48 },
      { x: 330, y: 1230, w: 1350, h: 940, tilt: 3, rim: 48 }, { x: 1890, y: 1180, w: 1350, h: 940, tilt: -4, rim: 48 },
    ],
    caption: { x: 900, y: 2230, w: 1800, h: 150 },
  },
  single: { id: 'single', name: 'Single', size: '6 × 4 in', w: 3600, h: 2400, cells: [{ x: 120, y: 120, w: 3360, h: 2010 }], caption: { x: 120, y: 2140, w: 3360, h: 240 } },
  square: { id: 'square', name: 'Snap', size: '3.5 × 4.2 in', w: 2100, h: 2520, cells: [{ x: 130, y: 130, w: 1840, h: 1840 }], caption: { x: 130, y: 2000, w: 1840, h: 480 } },
  heart: { id: 'heart', name: 'Love heart', size: '4 × 4.5 in', w: 2400, h: 2700, cells: [{ x: 150, y: 170, w: 2100, h: 1960, shape: 'heart' }], caption: { x: 150, y: 2220, w: 2100, h: 400 } },
}
export const cellAspect = (id: LayoutId) => LAYOUTS[id].cells[0].w / LAYOUTS[id].cells[0].h
export const DPI = 600

/** The outline of one photo, centred on the origin. */
export function cellPath(c: Cell): Path2D {
  const { w, h } = c, p = new Path2D()
  if (c.shape === 'heart') {
    const x = w / 2, t = -h / 2
    p.moveTo(0, h / 2)
    p.bezierCurveTo(-x * 0.35, h * 0.3, -x, h * 0.12, -x, -h * 0.17)
    p.bezierCurveTo(-x, t + h * 0.02, -x * 0.32, t - h * 0.03, 0, t + h * 0.2)
    p.bezierCurveTo(x * 0.32, t - h * 0.03, x, t + h * 0.02, x, -h * 0.17)
    p.bezierCurveTo(x, h * 0.12, x * 0.35, h * 0.3, 0, h / 2)
    p.closePath()
  } else p.roundRect(-w / 2, -h / 2, w, h, c.shape === 'soft' ? 70 : c.shape === 'arch' ? [w / 2, w / 2, 40, 40] : 0)
  return p
}
