import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Darkroom, frameAspect } from '../film/darkroom'
import { FILMS, filmById } from '../film/films'
import { cellAspect } from '../print/layouts'
import { session, type Snapshot } from '../session'
import type { Thumbs } from '../ui/parts'

/** The booth's window: everyone, live, already on the chosen film. */
export function Glass({ s, thumbs, children }: { s: Snapshot; thumbs: Thumbs; children?: ReactNode }) {
  const holder = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const room = s.room!
  const aspect = cellAspect(room.settings.layout)
  const canDrag = room.settings.style === 'scene' && room.phase === 'lobby'

  useEffect(() => {
    let raf = 0, last = 0, frame = 0, pace = 33, quality = 1, settled = 0
    let darkroom: Darkroom
    try { darkroom = new Darkroom() } catch (e) { setError((e as Error).message); return }
    const el = holder.current!
    el.append(darkroom.canvas)
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw)
      if (t - last < 30) return
      // Slow device: draw the live view with less detail. The saved print is never affected.
      if (last && t - last < 1000) pace = pace * 0.95 + (t - last) * 0.05
      if (pace > 55 && quality > 0.5 && t - settled > 2500) { quality -= 0.2; settled = t; pace = 33 }
      last = t
      const now = session.get().room
      const scene = session.liveScene()
      if (!now || !scene) return
      const ratio = cellAspect(now.settings.layout)
      const w = Math.max(320, Math.min(1050, Math.round(el.clientWidth * Math.min(devicePixelRatio, 1.5) * quality)))
      // Refresh one film preview now and then, before the main picture, so it costs almost nothing.
      if (now.phase === 'lobby' && frame % 6 === 0) {
        const shown = FILMS.filter((f) => thumbs.current[f.id])
        const film = shown[(frame / 6) % Math.max(1, shown.length)]
        if (film) thumbs.current[film.id]!.getContext('2d')!.drawImage(darkroom.render(scene, film, 1, 216, 162), 0, 0)
      }
      darkroom.render(scene, filmById(now.settings.film), now.settings.intensity, w, Math.round(w / ratio), (frame++ % 37) / 37)
    }
    raf = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(raf); darkroom.canvas.remove(); darkroom.dispose() }
  }, [])

  const grab = useRef<{ id: string; x: number; y: number } | null>(null)
  const at = (e: React.PointerEvent) => {
    const r = holder.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }
  const down = (e: React.PointerEvent) => {
    if (!canDrag) return
    const p = at(e)
    // Whoever is closest under the pointer; your own cutout wins a tie.
    const hit = (session.liveScene()?.layers ?? []).map((l) => {
      const place = session.get().room!.places[l.id]
      if (!place || p.y < place.y - place.s) return null
      const reach = (place.s * frameAspect(l)) / aspect / 2
      const d = Math.abs(p.x - place.x) - (l.id === s.me ? 0.05 : 0)
      return d < reach ? { id: l.id, d, place } : null
    }).filter((h) => h !== null).sort((a, b) => a.d - b.d)[0]
    if (!hit) return
    grab.current = { id: hit.id, x: p.x - hit.place.x, y: p.y - hit.place.y }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const nudge = (id: string, change: { x?: number; y?: number; s?: number }) => {
    const p = session.get().room?.places[id]
    if (!p) return
    const next = { ...p, ...change }
    session.place(id, {
      x: Math.min(1.3, Math.max(-0.3, next.x)), y: Math.min(1.6, Math.max(1, next.y)), s: Math.min(2.2, Math.max(0.4, next.s)),
    })
  }
  const move = (e: React.PointerEvent) => {
    if (!grab.current || !canDrag) return
    const p = at(e)
    nudge(grab.current.id, { x: p.x - grab.current.x, y: p.y - grab.current.y })
  }
  const key = (e: React.KeyboardEvent) => {
    const p = room.places[s.me]
    if (!canDrag || !p) return
    const step = { ArrowLeft: { x: p.x - 0.02 }, ArrowRight: { x: p.x + 0.02 }, ArrowUp: { y: p.y - 0.02 }, ArrowDown: { y: p.y + 0.02 }, '+': { s: p.s + 0.04 }, '=': { s: p.s + 0.04 }, '-': { s: p.s - 0.04 } }[e.key]
    if (step) { e.preventDefault(); nudge(s.me, step) }
  }

  return (
    <div className="frame" style={{ '--aspect': aspect } as React.CSSProperties}>
    <div ref={holder} className={`glass ${canDrag ? 'draggable' : ''}`}
      role="img" aria-label={canDrag ? 'Live booth. Arrow keys move you, plus and minus change your size.' : 'Live booth'}
      tabIndex={canDrag ? 0 : -1} onKeyDown={key}
      onPointerDown={down} onPointerMove={move} onPointerUp={() => (grab.current = null)} onPointerCancel={() => (grab.current = null)}>
      {error && <p className="glass-error">{error}</p>}
    </div>
    {children}
    </div>
  )
}
