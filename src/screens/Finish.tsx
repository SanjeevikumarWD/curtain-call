import { useEffect, useRef, useState } from 'react'
import type { LayoutId } from '../../shared/protocol'
import { Darkroom, type Scene } from '../film/darkroom'
import { FILMS } from '../film/films'
import { EMOJIS, INKS, STICKERS, WORDS, type Item } from '../print/deco'
import { LAYOUTS } from '../print/layouts'
import { PAPERS, PAPER_IDS, type PaperId } from '../print/papers'
import { LETTERING, exportPrint, makePrint, type LetteringId, type PrintOptions } from '../print/print'
import { session, type Snapshot } from '../session'
import { Icon, type IconName } from '../ui/icons'
import { ArtLayers } from '../ui/Pals'
import { CarefulButton, Choice, FilmPicker, LayoutArt, PaperArt, Slider, SoundButton, Tabs, type Thumbs } from '../ui/parts'
import { sound } from '../ui/sound'
import { Decorate } from './Decorate'

const today = () => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
type Tab = 'stickers' | 'draw' | 'filters' | 'layout' | 'text'
const TABS: { id: Tab; name: string; icon: IconName }[] = [
  { id: 'stickers', name: 'Stickers', icon: 'stickers' }, { id: 'draw', name: 'Draw', icon: 'draw' }, { id: 'filters', name: 'Filters', icon: 'filters' },
  { id: 'layout', name: 'Layout', icon: 'layout' }, { id: 'text', name: 'Caption', icon: 'text' },
]
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u

export function Finish({ s }: { s: Snapshot }) {
  const room = s.room!
  const shots = room.shoot?.shots ?? []
  const host = room.hostId === s.me
  const [o, setO] = useState<PrintOptions>({
    layout: room.settings.layout, film: room.settings.film, intensity: room.settings.intensity, paper: 'white', caption: '', lettering: 'bubble', date: today(),
  })
  const [tab, setTab] = useState<Tab>('stickers')
  const [picked, setPicked] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [friends, setFriends] = useState(true)
  const [pen, setPen] = useState({ colour: '#ff5fa8', size: 0.012 })
  const [ink, setInk] = useState('#d9002f')
  const [own, setOwn] = useState('')
  const [saving, setSaving] = useState<'no' | 'yes' | 'done' | 'failed'>('no')
  const [developed, setDeveloped] = useState(false)
  const darkroom = useRef<Darkroom | null>(null)
  const print = useRef<HTMLCanvasElement>(null)
  const thumbs: Thumbs = useRef({})
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const change = (patch: Partial<PrintOptions>) => setO((old) => ({ ...old, ...patch }))
  const layout = LAYOUTS[o.layout]
  const alone = layout.cells.length === 1
  const waiting = session.waitingFor().map((id) => room.members.find((m) => m.id === id)?.name ?? 'a friend')

  const scenes = () => (alone ? [shots.length === 1 ? 0 : picked] : shots.map((x) => x.index)).map((i) => session.shotScene(i)).filter((x): x is Scene => !!x)

  useEffect(() => {
    sound.motor()
    const t = window.setTimeout(() => setDeveloped(true), 60)
    return () => { clearTimeout(t); darkroom.current?.dispose(); darkroom.current = null }
  }, [])

  // One render at a time, always finishing on the newest settings.
  const latest = useRef(0)
  useEffect(() => {
    const turn = ++latest.current
    queue.current = queue.current.then(async () => {
      if (turn !== latest.current || !print.current) return
      darkroom.current ??= new Darkroom()
      await makePrint(darkroom.current, scenes(), o, 1500 / Math.max(layout.w, layout.h), print.current)
    }).catch((e) => console.error('Preview failed', e))
  }, [o, picked, s.photosVersion])

  const drawThumbs = () => {
    queue.current = queue.current.then(() => {
      const scene = session.shotScene(picked)
      if (!scene) return
      darkroom.current ??= new Darkroom()
      for (const f of FILMS) {
        const c = thumbs.current[f.id]
        c?.getContext('2d')!.drawImage(darkroom.current.render(scene, f, 1, 216, 162), 0, 0)
      }
    }).catch(() => {})
  }
  useEffect(drawThumbs, [picked, s.photosVersion])

  const add = (kind: Item['kind'], v: string, colour = '#ffffff') => {
    sound.stick()
    const n = session.items(o.layout).length
    const id = crypto.randomUUID()
    // New items land a little apart, so a quick run of taps does not make a pile.
    session.stick({
      id, by: s.me, layout: o.layout, kind, v, colour, x: 0.5 + Math.sin(n * 2.4) * 0.26, y: 0.42 + Math.cos(n * 1.7) * 0.3,
      s: kind === 'word' ? 0.24 : 0.14, r: Math.sin(n * 5.1) * 0.25,
    })
    setSelected(id)
  }
  const addOwn = (e: React.FormEvent) => {
    e.preventDefault()
    const v = own.trim()
    if (!v) return
    add(EMOJI.test(v) && [...v].length <= 8 && !/[a-z]/i.test(v) ? 'emoji' : 'word', v, ink)
    setOwn('')
  }
  const mine = (kind?: 'pen') => session.items(o.layout).filter((i) => i.by === s.me && (!kind || i.kind === kind))
  const undo = () => { const last = mine('pen').at(-1); if (last) { sound.pop(); session.stick({ ...last, gone: true }) } }

  const save = async (share: boolean) => {
    setSaving('yes')
    setSelected(null)
    try {
      await queue.current
      const blob = await exportPrint((darkroom.current ??= new Darkroom()), scenes(), o, session.items(o.layout, friends))
      const file = new File([blob], `curtain-call-${o.layout}-${new Date().toISOString().slice(0, 10)}.png`, { type: 'image/png' })
      if (share) await navigator.share({ files: [file] })
      else {
        const url = URL.createObjectURL(file)
        Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
      }
      sound.tada()
      setSaving('done')
      window.setTimeout(() => setSaving((v) => (v === 'done' ? 'no' : v)), 2600)
    } catch (e) { setSaving((e as DOMException).name === 'AbortError' ? 'no' : 'failed') }
  }
  const canShare = !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] })
  const others = room.members.filter((m) => m.id !== s.me && m.connected)

  return (
    <main className="studio finish">
      <header className="top">
        <h1>{tab === 'draw' ? 'Draw on it' : 'Make it yours'}</h1>
        <div className="tools">
          {host && <button className="quiet" onClick={() => session.retake(picked)}>{shots.length > 1 ? `Retake photo ${picked + 1}` : 'Retake'}</button>}
          {host && <CarefulButton ask="This clears the photos for everyone. Has everyone saved theirs?" onConfirm={() => session.again()}>New photos</CarefulButton>}
          <SoundButton />
          <CarefulButton icon="exit" ask="Leave without coming back to these photos?" no="Stay" onConfirm={() => session.leave()}>Leave</CarefulButton>
        </div>
      </header>

      <section className="stage" onPointerDown={(e) => { if (e.target === e.currentTarget) setSelected(null) }}>
        <div className={`print ${developed ? 'developed' : ''}`} style={{ '--w': layout.w, '--h': layout.h } as React.CSSProperties}>
          <Decorate s={s} layout={o.layout} friends={friends} pen={tab === 'draw' ? pen : null} selected={selected} onSelect={setSelected}>
            <canvas ref={print} className="paper" role="img" aria-label={`Your ${layout.name.toLowerCase()}, ${layout.cells.length} photos`} />
            {shots.length > 1 && !alone && layout.cells.map((c, i) => {
              const n = i % shots.length
              return (
                <button key={i} className={`cell ${picked === n ? 'picked' : ''}`} aria-pressed={picked === n} aria-label={i < shots.length ? `Photo ${i + 1}` : `Photo ${n + 1} again`} onClick={() => setPicked(n)}
                  style={{ left: `${(c.x / layout.w) * 100}%`, top: `${(c.y / layout.h) * 100}%`, width: `${(c.w / layout.w) * 100}%`, height: `${(c.h / layout.h) * 100}%`, rotate: `${c.tilt ?? 0}deg` }} />
              )
            })}
          </Decorate>
        </div>
        {waiting.length > 0 && <p className="notice" role="status">Waiting for the sharp photo from {waiting.join(', ')}. A video frame is standing in.</p>}
      </section>

      <aside className="dock">
        <Tabs label="Decorate" tabs={TABS} value={tab} onChange={(t) => { setTab(t); setSelected(null) }} />
        <div className="pane" id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} key={tab}>
          {tab === 'stickers' && (
            <>
              {others.length > 0 && <p className="notice">You and {others.map((m) => m.name).join(', ')} are decorating this together, live.</p>}
              <div className="tray art" role="group" aria-label="Stickers">
                {Object.entries(STICKERS).map(([id, k]) => <button key={id} aria-label={k.name} onClick={() => add('sticker', id)}><svg viewBox="-60 -60 120 120" aria-hidden="true"><ArtLayers art={k.art} rim={6} /></svg></button>)}
              </div>
              <div className="tray words" role="group" aria-label="Words">
                {WORDS.map((w) => <button key={w} className={ink === '#ffffff' ? 'pale' : ''} style={{ color: ink }} onClick={() => add('word', w, ink)}>{w}</button>)}
              </div>
              <Inks label="Word colour" value={ink} onChange={setInk} />
              <form className="own" onSubmit={addOwn}>
                <input aria-label="Your own emoji or words" placeholder="Your own emoji or words" maxLength={24} value={own} onChange={(e) => setOwn(e.target.value)} />
                <button className="quiet strong">Stick it</button>
              </form>
              <div className="tray emoji" role="group" aria-label="Emoji">
                {EMOJIS.map((e) => <button key={e} aria-label={`Emoji ${e}`} onClick={() => add('emoji', e)}>{e}</button>)}
              </div>
              {others.length > 0 && <label className="check"><input type="checkbox" checked={friends} onChange={(e) => setFriends(e.target.checked)} />Show friends' stickers on my print</label>}
            </>
          )}
          {tab === 'draw' && (
            <>
              <Inks label="Pen colour" value={pen.colour} onChange={(colour) => setPen({ ...pen, colour })} />
              <Slider label="Pen size" min={0.004} max={0.04} step={0.001} value={pen.size} onChange={(size) => setPen({ ...pen, size })} />
              <button className="quiet" onClick={undo}><Icon name="undo" size={20} />Undo my last line</button>
              <p className="small">Draw straight on the photos with a finger, pen or mouse.</p>
            </>
          )}
          {tab === 'filters' && (
            <>
              <FilmPicker value={o.film} onChange={(film) => change({ film })} thumbs={thumbs} onGroup={drawThumbs} />
              <Slider label="Strength" min={0} max={1} value={o.intensity} onChange={(intensity) => change({ intensity })} />
            </>
          )}
          {tab === 'layout' && (
            <>
              <Choice label="Paper" look="tile" value={o.paper} onChange={(paper: PaperId) => change({ paper })}
                options={PAPER_IDS.map((id) => ({ id, name: PAPERS[id].name, art: <PaperArt id={id} /> }))} />
              <Choice label="Layout" look="tile" value={o.layout} onChange={(id: LayoutId) => { setSelected(null); change({ layout: id }) }}
                options={Object.values(LAYOUTS).map((l) => ({ id: l.id, name: l.name, art: <LayoutArt id={l.id} /> }))} />
              {shots.length > 1 && alone && (
                <Choice label="Which photo" value={String(picked)} onChange={(i) => setPicked(Number(i))} options={shots.map((x) => ({ id: String(x.index), name: String(x.index + 1) }))} />
              )}
              <p className="small">Each layout keeps its own stickers.</p>
            </>
          )}
          {tab === 'text' && (
            <>
              <label className="field" htmlFor="caption">Write on it
                <input id="caption" className={o.lettering} maxLength={40} value={o.caption} placeholder="Miss you already" onChange={(e) => change({ caption: e.target.value })} />
              </label>
              <Choice label="Lettering" value={o.lettering} onChange={(lettering: LetteringId) => change({ lettering })}
                options={(Object.keys(LETTERING) as LetteringId[]).map((id) => ({ id, name: LETTERING[id].name }))} />
              <label className="check"><input type="checkbox" checked={!!o.date} onChange={(e) => change({ date: e.target.checked ? today() : '' })} />Print the date</label>
            </>
          )}
        </div>
        <div className="save-row">
          <button className="press" disabled={saving === 'yes'} onClick={() => void save(false)}><Icon name="save" />{saving === 'yes' ? 'Printing…' : saving === 'done' ? 'Saved!' : `Save ${layout.name.toLowerCase()}`}</button>
          {canShare && <button className="quiet" disabled={saving === 'yes'} onClick={() => void save(true)}>Share</button>}
          <p className="small" role="status">{saving === 'failed' ? 'That did not save. Close other tabs and try again.' : ''}</p>
        </div>
      </aside>
    </main>
  )
}

const INK_NAMES = ['White', 'Black', 'Red', 'Pink', 'Orange', 'Yellow', 'Green', 'Blue']
function Inks({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <div className="inks" role="group" aria-label={label}>
      {INKS.map((c, i) => <button key={c} style={{ background: c }} aria-label={INK_NAMES[i]} aria-pressed={c === value} onClick={() => onChange(c)} />)}
    </div>
  )
}
