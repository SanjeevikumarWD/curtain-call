import { useEffect, useRef, useState } from 'react'
import type { LayoutId } from '../../shared/protocol'
import { MAX_POINTS, drawItems, reach, side, type Item } from '../print/deco'
import { fontsReady } from '../print/print'
import { session, type Snapshot } from '../session'
import { Icon } from '../ui/icons'
import { sound } from '../ui/sound'

export interface Pen { colour: string; size: number }
const limit = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** The see-through sheet over a print where stickers are moved and doodles drawn. */
export function Decorate({ s, layout, friends, pen, selected, onSelect, children }: {
  s: Snapshot; layout: LayoutId; friends: boolean; pen: Pen | null; selected: string | null; onSelect: (id: string | null) => void; children: React.ReactNode
}) {
  const sheet = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 1, h: 1 })
  const items = session.items(layout, friends)
  const current = items.find((i) => i.id === selected) ?? null

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    watch.observe(sheet.current!)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    let live = true
    void fontsReady().then(() => {
      const c = canvas.current
      if (!live || !c) return
      const k = Math.min(2, devicePixelRatio || 1)
      c.width = Math.round(size.w * k); c.height = Math.round(size.h * k)
      drawItems(c.getContext('2d')!, items, c.width, c.height)
    })
    return () => { live = false }
  }, [s.decoVersion, layout, friends, size.w, size.h])

  const at = (e: { clientX: number; clientY: number }) => {
    const r = sheet.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }
  const unit = side(size.w, size.h)
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const act = useRef<{ item: Item; kind: 'move' | 'turn' | 'pinch' | 'draw'; from: { x: number; y: number }; span: number; angle: number } | null>(null)
  const spread = () => {
    const [a, b] = [...fingers.current.values()]
    const dx = (b.x - a.x) * size.w, dy = (b.y - a.y) * size.h
    return { span: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) }
  }
  const hit = (p: { x: number; y: number }) => [...items].reverse().find((i) => {
    if (i.kind === 'pen') return false
    const dx = (p.x - i.x) * size.w, dy = (p.y - i.y) * size.h
    const [hw, hh] = reach(i)
    const pad = 6
    return Math.abs(dx * Math.cos(i.r) + dy * Math.sin(i.r)) < hw * unit + pad && Math.abs(-dx * Math.sin(i.r) + dy * Math.cos(i.r)) < hh * unit + pad
  })

  const down = (e: React.PointerEvent) => {
    const p = at(e)
    fingers.current.set(e.pointerId, p)
    if (pen) {
      if (act.current) return
      act.current = { kind: 'draw', from: p, span: 0, angle: 0, item: { id: crypto.randomUUID(), by: s.me, layout, kind: 'pen', v: '', colour: pen.colour, x: p.x, y: p.y, s: pen.size, r: 0, pts: [p.x, p.y], n: 0 } }
      session.stick(act.current.item)
      sheet.current!.setPointerCapture(e.pointerId)
      return
    }
    const target = (e.target as HTMLElement).closest('[data-do]')?.getAttribute('data-do')
    if (target === 'remove') return
    const item = target ? current : fingers.current.size === 2 ? current : hit(p)
    if (!item) { onSelect(null); return } // the press carries on to the photo underneath
    e.preventDefault()
    sheet.current!.setPointerCapture(e.pointerId)
    onSelect(item.id)
    const dx = (p.x - item.x) * size.w, dy = (p.y - item.y) * size.h
    act.current = fingers.current.size === 2 ? { item, kind: 'pinch', from: p, ...spread() }
      : { item, kind: target === 'turn' ? 'turn' : 'move', from: p, span: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) }
  }
  const move = (e: React.PointerEvent) => {
    if (!fingers.current.has(e.pointerId)) return
    const p = at(e)
    fingers.current.set(e.pointerId, p)
    const a = act.current
    if (!a) return
    if (a.kind === 'draw') {
      const pts = a.item.pts!
      if (pts.length >= MAX_POINTS || Math.hypot((p.x - pts.at(-2)!) * size.w, (p.y - pts.at(-1)!) * size.h) < 3) return
      a.item = { ...a.item, pts: [...pts, +limit(p.x, -0.5, 1.5).toFixed(4), +limit(p.y, -0.5, 1.5).toFixed(4)] }
      session.stick(a.item, false)
      return
    }
    let next: Item = a.item
    if (a.kind === 'move') next = { ...next, x: limit(a.item.x + p.x - a.from.x, 0, 1), y: limit(a.item.y + p.y - a.from.y, 0, 1) }
    else {
      const now = a.kind === 'pinch' ? spread() : { span: Math.hypot((p.x - a.item.x) * size.w, (p.y - a.item.y) * size.h), angle: Math.atan2((p.y - a.item.y) * size.h, (p.x - a.item.x) * size.w) }
      next = { ...next, s: limit(a.item.s * (now.span / Math.max(8, a.span)), 0.03, 0.9), r: a.item.r + now.angle - a.angle }
    }
    session.stick(next, false)
  }
  const up = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId)
    const a = act.current
    if (!a) return
    act.current = null
    const now = a.kind === 'draw' ? a.item : session.items(layout).find((i) => i.id === a.item.id)
    if (now) session.stick(now) // the final position, in case the last few were skipped
  }
  const remove = () => { if (current) { sound.pop(); session.stick({ ...current, gone: true }); onSelect(null) } }
  const key = (e: React.KeyboardEvent) => {
    if (!current) return
    const change = {
      ArrowLeft: { x: current.x - 0.01 }, ArrowRight: { x: current.x + 0.01 }, ArrowUp: { y: current.y - 0.01 }, ArrowDown: { y: current.y + 0.01 },
      '+': { s: current.s * 1.08 }, '=': { s: current.s * 1.08 }, '-': { s: current.s / 1.08 }, '[': { r: current.r - 0.1 }, ']': { r: current.r + 0.1 },
    }[e.key]
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove() }
    else if (change) { e.preventDefault(); const n = { ...current, ...change }; session.stick({ ...n, x: limit(n.x, 0, 1), y: limit(n.y, 0, 1), s: limit(n.s, 0.03, 0.9) }) }
  }

  const [hw, hh] = current ? reach(current) : [0, 0]
  return (
    <div ref={sheet} className={`sheet ${pen ? 'drawing' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {children}
      <canvas ref={canvas} className="deco" aria-hidden="true" />
      {current && !pen && (
        <div className="picked-item" tabIndex={0} role="group" aria-label={`${current.v}. Arrow keys move, plus and minus resize, brackets turn, Delete removes.`} onKeyDown={key}
          style={{ left: `${current.x * 100}%`, top: `${current.y * 100}%`, width: hw * unit * 2 + 12, height: hh * unit * 2 + 12, transform: `translate(-50%, -50%) rotate(${current.r}rad)` }}>
          <button data-do="remove" aria-label="Remove" onClick={remove}><Icon name="bin" size={18} /></button>
          <span data-do="turn" aria-hidden="true"><Icon name="turn" size={18} /></span>
        </div>
      )}
    </div>
  )
}
