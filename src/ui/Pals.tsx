import { PROPS } from '../camera/props'
import type { Art } from '../print/deco'

export const ArtLayers = ({ art, rim = 0 }: { art: Art; rim?: number }) => (
  <g strokeLinecap="round" strokeLinejoin="round">
    {rim > 0 && art.map(([d, fill, , width = 0], i) => <path key={i} d={d} fill={fill === 'none' ? 'none' : '#fff'} stroke="#fff" strokeWidth={rim * 2 + (fill === 'none' ? width : 0)} />)}
    {art.map(([d, fill, line, width], i) => <path key={i} d={d} fill={fill} stroke={line} strokeWidth={width} />)}
  </g>
)

type Mood = 'smile' | 'laugh' | 'wink' | 'kiss' | 'wow' | 'tongue'
export interface Look { skin: string; shade: string; hair: string; cut: 'bob' | 'curls' | 'long' | 'short'; top: string }
export const LOOKS: Record<'mia' | 'tunde' | 'priya' | 'sam', Look> = {
  mia: { skin: '#ffd7bd', shade: '#f2a98a', hair: '#e2572b', cut: 'bob', top: '#18a5ff' },
  tunde: { skin: '#7a4527', shade: '#54290f', hair: '#1c0f14', cut: 'curls', top: '#ffd426' },
  priya: { skin: '#c98553', shade: '#9f5b2f', hair: '#2b0716', cut: 'long', top: '#d5fb4a' },
  sam: { skin: '#f3c39b', shade: '#cf8e63', hair: '#3f2a5c', cut: 'short', top: '#ff5fa8' },
}

const MOUTH: Record<Mood, [string, string][]> = {
  smile: [['M-42 72C-28 104 28 104 42 72', 'none']],
  wink: [['M-40 74C-24 100 30 104 44 66', 'none']],
  laugh: [['M-46 62H46C44 118-44 118-46 62Z', '#6d0a22'], ['M-22 98C-14 86 14 86 22 98C12 108-12 108-22 98Z', '#ff7d9c']],
  wow: [['M-20 88a20 26 0 1 0 40 0a20 26 0 1 0-40 0Z', '#6d0a22']],
  kiss: [['M-8 72C14 70 14 86 0 86C16 86 14 104-8 100', 'none']],
  tongue: [['M-44 66H44C38 100-38 100-44 66Z', '#6d0a22'], ['M-8 80H30V106C30 126-8 126-8 106Z', '#ff7d9c']],
}
const HAIR: Record<Look['cut'], [back: string, front: string]> = {
  bob: ['M-142 90C-168-60-120-170 0-170C120-170 168-60 142 90C120 108 92 104 80 90H-80C-92 104-120 108-142 90Z', 'M-118-6C-126-110-64-150 0-150C64-150 126-110 118-6C104-48 80-66 58-70H-58C-80-66-104-48-118-6Z'],
  curls: ['M-126-20C-176-60-150-126-110-130C-104-182-40-192-14-172C20-200 84-186 98-146C150-140 172-76 126-20Z', 'M-116-20C-122-90-70-122 0-122C70-122 122-90 116-20C108-52 96-66 80-74C40-90-40-90-80-74C-96-66-108-52-116-20Z'],
  long: ['M-138 230C-178 40-150-168 0-168C150-168 178 40 138 230H70V60H-70V230Z', 'M-118 4C-122-104-60-148 0-148C60-148 122-104 118 4C106-60 60-96 0-128C-60-96-106-60-118 4Z'],
  short: ['M-122-10C-140-120-70-172 6-170C90-168 138-110 122-10Z', 'M-116-14C-116-90-84-104-60-112C-20-88 60-84 96-112C112-92 116-60 116-14C108-40 100-52 90-60C40-46-50-50-92-62C-102-52-110-38-116-14Z'],
}

export function Pal({ look, mood, prop, x = 0, y = 0, k = 1, tilt = 0 }: { look: Look; mood: Mood; prop?: string; x?: number; y?: number; k?: number; tilt?: number }) {
  const [back, front] = HAIR[look.cut]
  const shut = mood === 'laugh' || mood === 'kiss'
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${k})`} strokeLinecap="round" strokeLinejoin="round">
      <path d={back} fill={look.hair} />
      <path d="M-190 420C-190 230-120 190-44 180H44C120 190 190 230 190 420Z" fill={look.top} />
      <path d="M-44 110H44V182C30 212-30 212-44 182Z" fill={look.shade} />
      <path d="M-118 6C-118-88-70-126 0-126C70-126 118-88 118 6C118 98 62 158 0 158C-62 158-118 98-118 6Z" fill={look.skin} />
      <path d={front} fill={look.hair} />
      <circle cx="-74" cy="52" r="22" fill="#ff4f7a" opacity=".38" /><circle cx="74" cy="52" r="22" fill="#ff4f7a" opacity=".38" />
      {[-50, 50].map((e) => shut || (mood === 'wink' && e > 0)
        ? <path key={e} d={`M${e - 20} 6C${e - 10} -14 ${e + 10} -14 ${e + 20} 6`} fill="none" stroke="#2b0716" strokeWidth="9" />
        : <g key={e}><ellipse cx={e} cy="0" rx="13" ry="17" fill="#2b0716" /><circle cx={e + 5} cy="-6" r="5" fill="#fff" /></g>)}
      <path d="M-4 26C4 34 8 38-4 40" fill="none" stroke={look.shade} strokeWidth="7" />
      {MOUTH[mood].map(([d, fill], i) => <path key={i} d={d} fill={fill} stroke={fill === 'none' ? '#2b0716' : 'none'} strokeWidth="9" />)}
      {prop && <ArtLayers art={PROPS[prop].art} />}
    </g>
  )
}

const MODELS = Object.values(LOOKS)
const NAMES = Object.keys(PROPS)
/** A friend modelling the prop, or bare-headed for none. */
export function PropArt({ id }: { id?: string }) {
  const n = id ? NAMES.indexOf(id) + 1 : 0
  return <svg className="prop-art" viewBox="-250 -370 500 500" aria-hidden="true"><Pal look={MODELS[(n * 3) % 4]} mood={(['smile', 'laugh', 'wink', 'tongue'] as const)[n % 4]} prop={id} /></svg>
}
