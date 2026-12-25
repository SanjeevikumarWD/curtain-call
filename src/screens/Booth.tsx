import { useEffect, useRef, useState } from 'react'
import { BACKDROP_IDS, MAX_PEOPLE, SHOTS, type BackdropId, type LayoutId, type Settings } from '../../shared/protocol'
import { PROPS } from '../camera/props'
import { filmById } from '../film/films'
import { REACTIONS } from '../print/deco'
import { LAYOUTS } from '../print/layouts'
import { session, type Snapshot } from '../session'
import { Icon, type IconName } from '../ui/icons'
import { PropArt } from '../ui/Pals'
import { CarefulButton, Choice, FilmPicker, LayoutArt, Slider, SoundButton, Tabs, backdropSwatch, type Thumbs } from '../ui/parts'
import { sound } from '../ui/sound'
import { Glass } from './Glass'

const BACKDROPS: Record<BackdropId, string> = {
  bubblegum: 'Bubblegum', sky: 'Cloud', sunset: 'Sunset', checker: 'Checks', hearts: 'Hearts', disco: 'Disco',
  stars: 'Starry', pool: 'Pool', oxblood: 'Red curtain', sea: 'Teal curtain', mustard: 'Gold curtain', canvas: 'Studio grey',
}
const POSES = [
  'Blow a kiss', 'Biggest laugh', 'Point at each other', 'Peace signs', 'Look shocked', 'Half a heart each', 'Chin on hands', 'Best model face',
  'High five the screen', 'Eyes closed, big smile', 'Fake phone call', 'Lean in close', 'Silly face', 'Whisper a secret', 'Flex', 'Look away, look cool',
]
const pose = (shoot: string, index: number) => POSES[([...shoot].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) + index * 5) % POSES.length]

/** Emoji that friends tap float up over everyone's picture. */
function Reactions({ names }: { names: Record<string, string> }) {
  const [flying, setFlying] = useState<{ key: number; emoji: string; x: number; from: string }[]>([])
  const count = useRef(0)
  useEffect(() => {
    session.onReact = (emoji, from) => {
      const key = ++count.current
      setFlying((all) => [...all.slice(-24), { key, emoji, x: 8 + ((key * 37) % 80), from }])
      window.setTimeout(() => setFlying((all) => all.filter((f) => f.key !== key)), 2600)
    }
    return () => { session.onReact = null }
  }, [])
  return <div className="flying" aria-hidden="true">{flying.map((f) => <span key={f.key} style={{ left: `${f.x}%` }}>{f.emoji}<small>{names[f.from]}</small></span>)}</div>
}

function Invite({ code }: { code: string }) {
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const url = `${location.origin}/${code}`
  const share = async () => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Join my photo booth', url })
      else { await navigator.clipboard.writeText(url); setCopied('yes'); window.setTimeout(() => setCopied('no'), 2200) }
    } catch (e) { if ((e as DOMException).name !== 'AbortError') setCopied('failed') }
  }
  return (
    <div className="invite">
      <span className="code" title="Booth code">{code}</span>
      <button className="quiet strong" onClick={() => { sound.pop(); void share() }}><Icon name="link" size={20} />{copied === 'yes' ? 'Link copied' : 'Invite friends'}</button>
      {copied === 'failed' && <p className="small">Copy this link: {url}</p>}
    </div>
  )
}

export function Booth({ s }: { s: Snapshot }) {
  const room = s.room!
  const { settings, members } = room
  const host = room.hostId === s.me
  const me = members.find((m) => m.id === s.me)
  const [micProblem, setMicProblem] = useState(false)
  const [tab, setTab] = useState<Tab>('filters')
  const thumbs: Thumbs = useRef({})
  const shooting = room.phase === 'shooting'
  const others = members.filter((m) => m.id !== room.hostId)
  const notReady = others.filter((m) => m.connected && !m.ready)
  const hostName = members.find((m) => m.id === room.hostId)?.name
  const change = (patch: Partial<Settings>) => session.settings(patch)
  const place = room.places[s.me]
  const total = room.shoot?.shots.length ?? 0

  const names = Object.fromEntries(members.map((m) => [m.id, m.id === s.me ? '' : m.name]))
  const free = MAX_PEOPLE - members.length

  return (
    <main className={`studio booth ${shooting ? 'shooting' : ''}`}>
      <header className="top">
        {free > 0 ? <Invite code={room.code} /> : <span className="code">{room.code}</span>}
        <div className="tools">
          <button className="round" aria-pressed={s.mic} aria-label="Microphone" title={s.mic ? 'Mic on' : 'Mic off'}
            onClick={() => { setMicProblem(false); session.toggleMic().catch(() => setMicProblem(true)) }}><Icon name={s.mic ? 'mic' : 'micOff'} /></button>
          <SoundButton />
          <CarefulButton icon="exit" ask="Leave the booth?" no="Stay" onConfirm={() => session.leave()}>Leave</CarefulButton>
        </div>
      </header>

      <section className="stage">
        <Glass s={s} thumbs={thumbs}>
          <Reactions names={names} />
          <div className="count" role="timer" aria-live="assertive" aria-label="Countdown">
            {shooting && s.bulbs > 0 && <b key={`${s.shotNow}-${s.bulbs}`}>{s.bulbs}</b>}
          </div>
          {shooting && (
            <div className="pose" role="status">
              <span>{s.shotNow === null ? (total > 1 ? 'Get into position' : 'Hold it there') : `Photo ${s.shotNow + 1}${total > 1 ? ` of ${total}` : ''}`}</span>
              {s.shotNow !== null && <strong>{pose(room.shoot!.id, s.shotNow)}</strong>}
            </div>
          )}
        </Glass>
        <ul className="people">
          {members.map((m) => {
            const state = !m.connected ? 'reconnecting' : m.id !== s.me && !s.live[m.id] ? 'connecting' : m.id === room.hostId ? 'host' : m.ready ? 'ready' : 'not ready'
            return <li key={m.id} className={m.ready || m.id === room.hostId ? 'ready' : ''}><i aria-hidden="true" />{m.name}{m.id === s.me ? ' (you)' : ''} <span>{state}</span></li>
          })}
          {free > 0 && <li className="empty">{free} {free === 1 ? 'spot' : 'spots'} left</li>}
        </ul>
        <p className="under-glass" role="status">
          {s.cutout === 'loading' ? 'Setting up your backdrop…'
            : s.cutout === 'failed' ? <>Your cutout did not load, so you appear in a frame. <button className="link" onClick={() => session.retryCutout()}>Try again</button></>
            : s.slow && settings.style === 'scene' ? 'This device is struggling with the shared backdrop. Own frames will run smoother.'
            : micProblem ? "The microphone is blocked. Allow it in your browser's site settings."
            : settings.style === 'scene' ? 'Drag people to squeeze in closer.' : ''}
        </p>
        <div className="shoot">
          {host ? (
            <button className="press big" onClick={() => session.shoot()}><Icon name="camera" size={28} />Take the photos</button>
          ) : (
            <button className="press big" aria-pressed={me?.ready} onClick={() => { sound.pop(); session.ready(!me?.ready) }}>{me?.ready ? 'Ready. Tap to undo' : "I'm ready"}</button>
          )}
          {members.length > 1 && (
            <div className="react" role="group" aria-label="Send a reaction">
              {REACTIONS.map((e) => <button key={e} aria-label={`React ${e}`} onClick={() => { sound.pop(); session.react(e) }}>{e}</button>)}
            </div>
          )}
          <p className="small">{host && notReady.length > 0 ? `Still getting ready: ${notReady.map((m) => m.name).join(', ')}` : !host ? `${hostName} starts the photos.` : ''}</p>
        </div>
      </section>

      <aside className="dock" inert={shooting}>
        <Tabs label="Booth options" tabs={TABS} value={tab} onChange={setTab} />
        <div className="pane" id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} key={tab}>
          {!host && tab !== 'props' && <p className="notice">{hostName} picks this one. You pick your own props.</p>}
          {tab === 'filters' && (
            <>
              <FilmPicker value={settings.film} disabled={!host} onChange={(film) => change({ film })} thumbs={thumbs} />
              <Slider label="Strength" min={0} max={1} value={settings.intensity} disabled={!host} onChange={(intensity) => change({ intensity })} />
              <p className="small">{filmById(settings.film).note}. You can switch filters after the photos too.</p>
            </>
          )}
          {tab === 'props' && (
            <>
              <Choice label="Wear something" look="tile" value={s.prop || 'none'} onChange={(id) => { sound.stick(); void session.wear(id === 'none' ? '' : id) }}
                options={[{ id: 'none', name: 'Just me', art: <PropArt /> }, ...Object.entries(PROPS).map(([id, p]) => ({
                  id, name: p.name, art: <PropArt id={id} />,
                }))]} />
              <p className="small" role="status">{s.propProblem ? 'Props could not load on this device. Try again in a moment.' : 'It follows your face and shows up in your photos.'}</p>
            </>
          )}
          {tab === 'scene' && (
            <>
              <Choice label="Together" value={settings.style} disabled={!host} onChange={(style) => change({ style })}
                options={[{ id: 'split', name: 'Own frames' }, { id: 'scene', name: 'Same booth' }]} />
              {settings.style === 'scene' ? (
                <>
                  <Choice label="Backdrop" look="tile" value={settings.backdrop} disabled={!host} onChange={(backdrop) => change({ backdrop })}
                    options={BACKDROP_IDS.map((id) => ({ id, name: BACKDROPS[id], art: <img src={backdropSwatch(id, [...BACKDROP_IDS])} alt="" /> }))} />
                  {place && (
                    <div className="seat">
                      <Slider label="Your size" min={0.4} max={2.2} value={place.s} onChange={(v) => session.place(s.me, { ...place, s: v })} />
                      <button className="quiet" onClick={() => session.settle(5)}>Re-centre me</button>
                    </div>
                  )}
                </>
              ) : <p className="small">Same booth cuts everyone out and puts you side by side in front of one backdrop.</p>}
            </>
          )}
          {tab === 'layout' && (
            <Choice label="Layout" quiet look="tile" value={settings.layout} disabled={!host} onChange={(layout: LayoutId) => change({ layout })}
              options={Object.values(LAYOUTS).map((l) => ({ id: l.id, name: l.name, art: <><LayoutArt id={l.id} /><small>{SHOTS[l.id]} {SHOTS[l.id] === 1 ? 'photo' : 'photos'}</small></> }))} />
          )}
        </div>
      </aside>
    </main>
  )
}

type Tab = 'filters' | 'props' | 'scene' | 'layout'
const TABS: { id: Tab; name: string; icon: IconName }[] = [
  { id: 'filters', name: 'Filters', icon: 'filters' }, { id: 'props', name: 'Props', icon: 'props' },
  { id: 'scene', name: 'Scene', icon: 'scene' }, { id: 'layout', name: 'Layout', icon: 'layout' },
]
