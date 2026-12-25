import { z } from 'zod'

export const MAX_PEOPLE = 4
export const CODE_LENGTH = 6
/** No 0/O, 1/I/L: codes get read aloud over the phone. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export const FILM_IDS = [
  'fresh', 'portrait', 'cloud', 'peach', 'golden', 'matcha',
  'sunday', 'instant', 'faded', 'night-flash', 'digicam', 'disposable',
  'booth-silver', 'soft-silver', 'sepia', 'bubblegum', 'blue-crush', 'cherry-pop',
  'riso', 'comic', 'vhs', 'pixel', 'glitch', 'holo',
] as const
export const BACKDROP_IDS = ['bubblegum', 'sky', 'sunset', 'checker', 'hearts', 'disco', 'stars', 'pool', 'oxblood', 'sea', 'mustard', 'canvas'] as const
export const LAYOUT_IDS = ['strip', 'four', 'card', 'six', 'story', 'reel', 'scrap', 'single', 'square', 'heart'] as const

/** How many photos each layout asks for. */
export const SHOTS = { strip: 4, four: 4, card: 4, six: 6, story: 3, reel: 4, scrap: 4, single: 1, square: 1, heart: 1 } as const
export const DEFAULTS = { style: 'split', backdrop: 'bubblegum', layout: 'strip', film: 'fresh', intensity: 1 } as const

export const settingsSchema = z.object({
  style: z.enum(['scene', 'split']),
  backdrop: z.enum(BACKDROP_IDS),
  layout: z.enum(LAYOUT_IDS),
  film: z.enum(FILM_IDS),
  intensity: z.number().min(0).max(1),
})
export type Settings = z.infer<typeof settingsSchema>
export type FilmId = Settings['film']
export type BackdropId = Settings['backdrop']
export type LayoutId = Settings['layout']

/** x: centre of the person's frame (0-1 across). y: bottom edge (1 = floor, never above it). s: height relative to the scene. */
export const placeSchema = z.object({
  x: z.number().min(-0.3).max(1.3),
  y: z.number().min(1).max(1.6),
  s: z.number().min(0.4).max(2.2),
})
export type Place = z.infer<typeof placeSchema>

const id = z.string().min(1).max(32)
const name = z.string().trim().min(1).max(24)

export const clientMessage = z.discriminatedUnion('t', [
  z.object({ t: z.literal('create'), name }),
  z.object({ t: z.literal('join'), code: z.string().max(12), name, token: z.string().max(64).optional() }),
  z.object({ t: z.literal('signal'), to: id, epoch: z.number().int(), data: z.unknown() }),
  z.object({ t: z.literal('settings'), patch: settingsSchema.partial() }),
  z.object({ t: z.literal('place'), id, place: placeSchema }),
  z.object({ t: z.literal('ready'), ready: z.boolean() }),
  z.object({ t: z.literal('shoot') }),
  z.object({ t: z.literal('retake'), index: z.number().int().min(0).max(5) }),
  z.object({ t: z.literal('again') }),
  z.object({ t: z.literal('leave') }),
  z.object({ t: z.literal('ping'), c: z.number() }),
])
export type ClientMessage = z.infer<typeof clientMessage>

export interface Member {
  id: string
  name: string
  ready: boolean
  connected: boolean
  /** Bumped on every (re)connect, so stale video links are thrown away. */
  epoch: number
}

export interface Shot {
  index: number
  /** Increases with every retake; the newest take wins. */
  take: number
  /** Server time in ms at which every shutter fires. */
  at: number
  people: string[]
  style: Settings['style']
  backdrop: BackdropId
  /** The shape people were arranged for. Prints in other shapes adjust from it. */
  layout: LayoutId
  places: Record<string, Place>
}

export interface Shoot {
  id: string
  shots: Shot[]
}

export interface RoomState {
  code: string
  hostId: string
  members: Member[]
  settings: Settings
  places: Record<string, Place>
  phase: 'lobby' | 'shooting' | 'finish'
  shoot: Shoot | null
}

export type ErrorCode = 'no-room' | 'full' | 'busy' | 'slow-down' | 'bad-message'

export type ServerMessage =
  | { t: 'joined'; you: string; token: string; room: RoomState; ice: RTCIceServer[] }
  | { t: 'state'; room: RoomState }
  | { t: 'signal'; from: string; epoch: number; data: unknown }
  | { t: 'pong'; c: number; s: number }
  | { t: 'error'; code: ErrorCode }

export const FIRST_SHOT_DELAY = 4200
export const SHOT_INTERVAL = 4600
export const shotCount = (layout: LayoutId) => SHOTS[layout]

export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)
}
