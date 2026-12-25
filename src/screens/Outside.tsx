import { useState, type ReactNode } from 'react'
import { CODE_LENGTH, cleanCode } from '../../shared/protocol'
import { STICKERS } from '../print/deco'
import { ArtLayers, LOOKS, Pal } from '../ui/Pals'
import { Curtain } from '../ui/parts'
import { sound } from '../ui/sound'

const { mia, tunde, priya, sam } = LOOKS
const Stick = ({ id, x, y, k = 1, tilt = 0 }: { id: string; x: number; y: number; k?: number; tilt?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${k})`}><ArtLayers art={STICKERS[id].art} rim={6} /></g>
)

/** A finished strip, drawn with the same props and stickers people get inside. */
function Strip({ name, paper, frames, extra }: { name: string; paper: string; frames: [string, ReactNode][]; extra: ReactNode }) {
  return (
    <div className={`hanging ${name}`}>
      <i className="clip" />
      <svg viewBox="0 0 600 1720" aria-hidden="true">
        <rect width="600" height="1720" rx="14" fill={paper} />
        {frames.map(([bg, people], i) => (
          <svg key={i} x="36" y={36 + i * 396} width="528" height="372" viewBox="-300 -290 600 423">
            <rect x="-300" y="-290" width="600" height="423" fill={bg} />{people}
          </svg>
        ))}
        {extra}
      </svg>
    </div>
  )
}

export function Outside({ invite, onEnter }: { invite: string | null; onEnter: (code: string | null) => void }) {
  const [code, setCode] = useState('')
  const [opening, setOpening] = useState(false)
  const [short, setShort] = useState(false)

  const enter = (c: string | null) => {
    sound.unlock()
    sound.pop()
    setOpening(true)
    window.setTimeout(() => onEnter(c), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 640)
  }

  return (
    <main className={`outside ${opening ? 'closing' : ''}`}>
      <section className="hello">
        <h1>Curtain Call</h1>
        {invite ? (
          <>
            <p className="lead">Your friends are inside. Squeeze in!</p>
            <button className="press big" onClick={() => enter(invite)}>Step inside</button>
            <p>Booth <b>{invite}</b></p>
            <button className="quiet" onClick={() => enter(null)}>Start my own booth</button>
          </>
        ) : (
          <>
            <p className="lead">The photo booth for friends in different places. Pose together, then decorate the strip together.</p>
            <button className="press big" onClick={() => enter(null)}>Start a booth</button>
            <form onSubmit={(e) => { e.preventDefault(); if (code.length === CODE_LENGTH) enter(code); else setShort(true) }}>
              <label htmlFor="code">Got a code from a friend?</label>
              <div className="code-row">
                <input id="code" value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="6 characters"
                  aria-describedby="code-help" onChange={(e) => { setCode(cleanCode(e.target.value)); setShort(false) }} />
                <button className="quiet strong" type="submit">Join</button>
              </div>
              <p id="code-help" className="small" role="status">{short ? 'Codes have 6 letters and numbers.' : ''}</p>
            </form>
          </>
        )}
        <p className="small promise">Free, no account. Photos go straight between you and your friends, and the booth keeps no copies.</p>
      </section>

      <section className="line" aria-hidden="true">
        <Strip name="one" paper="#d9002f" frames={[
          ['#93d2ff', <><Pal look={tunde} mood="laugh" prop="shades" x={-120} y={-10} k={0.86} tilt={-6} /><Pal look={mia} mood="smile" prop="cat" x={118} y={20} k={0.86} tilt={6} /></>],
          ['#ffe678', <><Pal look={mia} mood="tongue" x={-110} y={10} k={0.9} tilt={-10} /><Pal look={tunde} mood="wink" x={125} y={-5} k={0.86} tilt={5} /></>],
          ['#ffb3da', <><Pal look={tunde} mood="wow" prop="headphones" x={-118} y={0} k={0.86} /><Pal look={mia} mood="wow" x={118} y={20} k={0.86} tilt={8} /></>],
          ['#d5fb4a', <><Pal look={mia} mood="kiss" prop="hearts" x={-95} y={10} k={0.92} tilt={8} /><Pal look={tunde} mood="laugh" x={122} y={0} k={0.88} tilt={-5} /></>],
        ]} extra={<><text x="300" y="1682" className="scrawl" fill="#ffd9ec">besties</text><Stick id="cherry" x={540} y={410} k={1.5} tilt={12} /><Stick id="sparkle" x={64} y={1210} k={1.4} /><Stick id="lips" x={90} y={800} k={1.4} tilt={-14} /></>} />
        <Strip name="two" paper="#ffffff" frames={[
          ['#ff8fc4', <><Pal look={priya} mood="wink" prop="flowers" x={0} y={10} /></>],
          ['#d5fb4a', <><Pal look={priya} mood="laugh" x={-115} y={12} k={0.88} tilt={-7} /><Pal look={sam} mood="tongue" prop="bear" x={118} y={8} k={0.86} tilt={6} /></>],
          ['#93d2ff', <><Pal look={sam} mood="smile" prop="stars" x={0} y={5} /></>],
          ['#ffd426', <><Pal look={sam} mood="kiss" x={-116} y={0} k={0.88} tilt={7} /><Pal look={priya} mood="wow" prop="devil" x={114} y={22} k={0.88} tilt={-7} /></>],
        ]} extra={<><text x="300" y="1682" className="scrawl" fill="#d9002f">miss u!!</text><Stick id="bow" x={70} y={52} k={1.6} tilt={-14} /><Stick id="smiley" x={532} y={812} k={1.4} tilt={14} /><Stick id="heart" x={80} y={1220} k={1.4} tilt={-12} /></>} />
        <Strip name="three" paper="#ffe678" frames={[
          ['#ffb3da', <><Pal look={sam} mood="laugh" x={-190} y={20} k={0.66} tilt={-6} /><Pal look={priya} mood="smile" x={4} y={30} k={0.66} /><Pal look={tunde} mood="tongue" prop="party" x={195} y={40} k={0.66} tilt={6} /></>],
          ['#93d2ff', <><Pal look={mia} mood="wink" prop="cowboy" x={0} y={25} k={0.95} /></>],
          ['#ffffff', <><Pal look={tunde} mood="smile" prop="halo" x={-115} y={30} k={0.84} /><Pal look={sam} mood="wink" prop="devil" x={118} y={30} k={0.84} /></>],
          ['#ff8a1f', <><Pal look={mia} mood="laugh" prop="hearts" x={-116} y={10} k={0.88} tilt={5} /><Pal look={priya} mood="laugh" prop="shades" x={116} y={10} k={0.88} tilt={-5} /></>],
        ]} extra={<><text x="300" y="1682" className="scrawl" fill="#a3200c">5,000 km apart</text><Stick id="butterfly" x={540} y={60} k={1.6} tilt={16} /><Stick id="star" x={66} y={820} k={1.4} tilt={-10} /><Stick id="daisy" x={535} y={1215} k={1.5} /></>} />
      </section>
      <div className="drapes" aria-hidden="true"><Curtain /><Curtain /></div>
    </main>
  )
}
