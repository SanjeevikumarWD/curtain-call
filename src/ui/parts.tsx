import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { BackdropId, FilmId, LayoutId } from '../../shared/protocol'
import { Darkroom } from '../film/darkroom'
import { FILMS, FILM_GROUPS, filmById, type FilmGroup } from '../film/films'
import { cellPath, LAYOUTS } from '../print/layouts'
import { PAPERS, paintPaper, type PaperId } from '../print/papers'
import { Icon, type IconName } from './icons'
import { sound } from './sound'

/** Real cloth: the same shader that hangs behind people in the photos. */
export function Curtain({ kind = 'bubblegum', className = '' }: { kind?: BackdropId; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    try {
      const room = new Darkroom()
      const w = 700, h = Math.min(1600, Math.round((w * canvas.clientHeight) / Math.max(1, canvas.clientWidth)) || w)
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d')!.drawImage(room.cloth(kind, w, h), 0, 0)
      room.dispose()
    } catch { /* the plain colour from the stylesheet stays */ }
  }, [kind])
  return <canvas ref={ref} className={`curtain ${className}`} aria-hidden="true" />
}

/** Small pictures of every backdrop, made once from the real thing. */
let swatches: Partial<Record<BackdropId, string>> | null = null
export function backdropSwatch(id: BackdropId, all: BackdropId[]) {
  if (!swatches) {
    swatches = {}
    try {
      const room = new Darkroom()
      for (const b of all) swatches[b] = room.cloth(b, 200, 140).toDataURL('image/jpeg', 0.85)
      room.dispose()
    } catch { /* names alone still work */ }
  }
  return swatches[id]
}

export function Choice<T extends string>({ label, value, options, onChange, disabled, look = 'plain', quiet }: {
  label: string; value: T; disabled?: boolean; look?: 'plain' | 'tile'; quiet?: boolean
  options: { id: T; name: string; art?: ReactNode; off?: boolean }[]
  onChange: (id: T) => void
}) {
  return (
    <fieldset className={`choice ${look}`} disabled={disabled}>
      <legend className={quiet ? 'hidden' : ''}>{label}</legend>
      <div className="options">
        {options.map((o) => (
          <label key={o.id} className={o.id === value ? 'on' : ''}>
            <input type="radio" name={label} checked={o.id === value} disabled={o.off} onChange={() => onChange(o.id)} />
            {o.art}
            <span>{o.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Slider({ label, value, min, max, step = 0.01, onChange, disabled }: {
  label: string; value: number; min: number; max: number; step?: number; disabled?: boolean; onChange: (v: number) => void
}) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" {...{ min, max, step, value, disabled }} style={{ '--at': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { label: string; value: T; tabs: { id: T; name: string; icon: IconName }[]; onChange: (id: T) => void }) {
  const move = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = tabs[(tabs.findIndex((t) => t.id === value) + step + tabs.length) % tabs.length]
    onChange(next.id)
    document.getElementById(`tab-${next.id}`)?.focus()
  }
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={move}>
      {tabs.map((t) => (
        <button key={t.id} id={`tab-${t.id}`} role="tab" aria-selected={t.id === value} aria-controls="tab-panel" tabIndex={t.id === value ? 0 : -1} onClick={() => { sound.pop(); onChange(t.id) }}>
          <Icon name={t.icon} /><span>{t.name}</span>
        </button>
      ))}
    </div>
  )
}

export function SoundButton() {
  const [on, setOn] = useState(sound.on)
  return <button className="round" aria-pressed={on} aria-label="Sound" title={on ? 'Sound on' : 'Sound off'} onClick={() => setOn(sound.toggle())}><Icon name={on ? 'sound' : 'soundOff'} /></button>
}

/** A button that asks once more before doing something that cannot be undone. */
export function CarefulButton({ children, ask, onConfirm, icon, no = 'Not yet' }: { children: string; ask: string; onConfirm: () => void; icon?: IconName; no?: string }) {
  const [asking, setAsking] = useState(false)
  return (
    <div className="careful-wrap">
      {icon ? <button className="round" aria-label={children} title={children} onClick={() => setAsking(!asking)}><Icon name={icon} /></button>
        : <button className="quiet" onClick={() => setAsking(!asking)}>{children}</button>}
      {asking && (
        <div className="careful" role="group" aria-label={ask} onKeyDown={(e) => e.key === 'Escape' && setAsking(false)}>
          <p>{ask}</p>
          <button className="quiet" autoFocus onClick={() => setAsking(false)}>{no}</button>
          <button className="quiet strong" onClick={() => { setAsking(false); onConfirm() }}>{children}</button>
        </div>
      )}
    </div>
  )
}

export function LayoutArt({ id }: { id: LayoutId }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const l = LAYOUTS[id], k = 104 / Math.max(l.w, l.h)
  useEffect(() => {
    const x = ref.current!.getContext('2d')!
    x.setTransform(k, 0, 0, k, 0, 0)
    x.fillStyle = l.trim === 'sprockets' ? '#17090f' : '#fff'
    x.fillRect(0, 0, l.w, l.h)
    l.cells.forEach((c, i) => {
      x.save()
      x.translate(c.x + c.w / 2, c.y + c.h / 2)
      x.rotate(((c.tilt ?? 0) * Math.PI) / 180)
      x.fillStyle = ['#ff8fc4', '#d9002f', '#ffd426', '#93d2ff', '#d5fb4a', '#ff8a1f'][i]
      x.fill(cellPath(c))
      x.restore()
    })
  }, [])
  return <span className="layout-art"><canvas ref={ref} width={Math.round(l.w * k)} height={Math.round(l.h * k)} aria-hidden="true" /></span>
}

export function PaperArt({ id }: { id: PaperId }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const x = ref.current!.getContext('2d')!
    x.setTransform(0.22, 0, 0, 0.22, 0, 0)
    paintPaper(x, id, 910, 600)
  }, [id])
  return <canvas ref={ref} width={200} height={132} aria-hidden="true" title={PAPERS[id].name} />
}

export type Thumbs = RefObject<Partial<Record<FilmId, HTMLCanvasElement | null>>>

/** Filters shown on your own picture, one family at a time. Whoever owns the darkroom draws into the canvases. */
export function FilmPicker({ value, onChange, disabled, thumbs, onGroup }: {
  value: FilmId; onChange: (id: FilmId) => void; disabled?: boolean; thumbs: Thumbs; onGroup?: () => void
}) {
  const [group, setGroup] = useState<FilmGroup>(filmById(value).group)
  useEffect(() => { onGroup?.() }, [group])
  useEffect(() => setGroup(filmById(value).group), [value])
  return (
    <>
      <div className="pills" role="group" aria-label="Filter families">
        {FILM_GROUPS.map((g) => <button key={g} className="pill" aria-pressed={g === group} onClick={() => setGroup(g)}>{g}</button>)}
      </div>
      <Choice label="Filter" quiet look="tile" value={value} disabled={disabled} onChange={onChange}
        options={FILMS.filter((f) => f.group === group).map((f) => ({
          id: f.id, name: f.name, art: <canvas width={216} height={162} ref={(c) => { thumbs.current[f.id] = c }} aria-hidden="true" />,
        }))} />
    </>
  )
}
