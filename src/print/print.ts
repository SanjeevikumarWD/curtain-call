import type { FilmId, LayoutId } from '../../shared/protocol'
import type { Darkroom, Scene } from '../film/darkroom'
import { filmById } from '../film/films'
import { toBlob } from '../camera/packed'
import { drawItems, type Item } from './deco'
import { cellPath, DPI, LAYOUTS } from './layouts'
import { PAPERS, paintPaper, type PaperId } from './papers'
import { withDpi } from './png'

export const LETTERING = {
  bubble: { name: 'Bubble', font: '"Bagel Fat One"', size: 0.52 },
  hand: { name: 'Marker', font: '"Reenie Beanie"', size: 0.8 },
  pixel: { name: 'Pixel', font: '"Pixelify Sans Variable"', size: 0.5 },
} as const
export type LetteringId = keyof typeof LETTERING

export interface PrintOptions { layout: LayoutId; film: FilmId; intensity: number; paper: PaperId; caption: string; lettering: LetteringId; date: string }

export const fontsReady = () => Promise.all([
  ...Object.values(LETTERING).map((l) => document.fonts.load(`100px ${l.font}`)), document.fonts.load('600 60px "Figtree Variable"'),
])

/** Draws a finished print. `scale` 1 is the full 600 dpi file; previews use the same code, smaller. */
export async function makePrint(
  darkroom: Darkroom, scenes: Scene[], o: PrintOptions, scale: number, canvas = document.createElement('canvas'), items: Item[] = [],
): Promise<HTMLCanvasElement> {
  await fontsReady()
  const layout = LAYOUTS[o.layout]
  const reel = layout.trim === 'sprockets'
  const { ink, base } = PAPERS[o.paper]
  canvas.width = Math.round(layout.w * scale)
  canvas.height = Math.round(layout.h * scale)
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  paintPaper(ctx, o.paper, layout.w, layout.h)

  if (reel) {
    ctx.fillStyle = '#17090f'
    ctx.fillRect(0, 40, layout.w, 1010)
    ctx.fillStyle = base
    for (let x = 40; x < layout.w; x += 105) for (const y of [82, 952]) { ctx.beginPath(); ctx.roundRect(x, y, 60, 62, 14); ctx.fill() }
  }

  layout.cells.forEach((c, i) => {
    const scene = scenes[i % Math.max(1, scenes.length)]
    if (!scene) return
    const picture = darkroom.render(scene, filmById(o.film), o.intensity, Math.round(c.w * scale), Math.round(c.h * scale), 0.37 + i * 0.09)
    ctx.save()
    ctx.translate(c.x + c.w / 2, c.y + c.h / 2)
    ctx.rotate(((c.tilt ?? 0) * Math.PI) / 180)
    if (c.rim) {
      ctx.save()
      ctx.shadowColor = '#2b071650'; ctx.shadowBlur = 60 * scale; ctx.shadowOffsetY = 22 * scale
      ctx.fillStyle = '#fff'
      ctx.fillRect(-c.w / 2 - c.rim, -c.h / 2 - c.rim, c.w + c.rim * 2, c.h + c.rim * 2.6)
      ctx.restore()
    }
    ctx.save()
    if (c.shape) ctx.clip(cellPath(c))
    ctx.drawImage(picture, -c.w / 2, -c.h / 2, c.w, c.h)
    ctx.restore()
    if (layout.trim === 'tape') {
      ctx.translate(0, -c.h / 2 - 50)
      ctx.rotate(i % 2 ? 0.07 : -0.05)
      ctx.fillStyle = ['#ffd84dcc', '#ff8fc4cc', '#8fd8ffcc', '#c9f24fcc'][i % 4]
      ctx.fillRect(-190, -48, 380, 96)
      ctx.fillStyle = '#ffffff70'
      for (let s = -170; s < 180; s += 48) ctx.fillRect(s, -48, 20, 96)
    }
    ctx.restore()
  })

  const box = layout.caption
  const sideways = box.h > box.w
  const caption = o.caption.trim()
  ctx.save()
  ctx.translate(box.x + box.w / 2, box.y + box.h / 2)
  if (sideways) ctx.rotate(-Math.PI / 2)
  const long = sideways ? box.h : box.w, short = sideways ? box.w : box.h
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  // On patterned paper, words get a halo of the paper's own colour so they stay readable.
  const write = (text: string, y: number, size: number) => {
    if (PAPERS[o.paper].pattern) { ctx.strokeStyle = base; ctx.lineWidth = size * 0.42; ctx.strokeText(text, 0, y) }
    ctx.fillStyle = ink
    ctx.fillText(text, 0, y)
  }
  if (caption) {
    const l = LETTERING[o.lettering]
    let size = Math.min(short * l.size, 330)
    ctx.font = `${size}px ${l.font}`
    size *= Math.min(1, (long * 0.92) / ctx.measureText(caption).width)
    ctx.font = `${size}px ${l.font}`
    write(caption, o.date ? -short * 0.13 : 0, size)
  }
  if (o.date) {
    const size = Math.min(64, short * 0.4)
    ctx.font = `600 ${size}px "Figtree Variable"`
    write(o.date, caption ? short * 0.32 : 0, size)
  }
  ctx.restore()
  drawItems(ctx, items, layout.w, layout.h)
  return canvas
}

export async function exportPrint(darkroom: Darkroom, scenes: Scene[], o: PrintOptions, items: Item[]): Promise<Blob> {
  const canvas = await makePrint(darkroom, scenes, o, 1, undefined, items)
  const blob = await withDpi(await toBlob(canvas, 'image/png'), DPI)
  canvas.width = canvas.height = 0 // give the memory back straight away
  return blob
}
