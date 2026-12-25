import { FILM_IDS, type FilmId } from '../../shared/protocol'

type RGB = [number, number, number]

export interface Film {
  id: FilmId
  name: string
  note: string
  /** Channel weights for black and white films. Red-leaning, so every skin tone keeps its detail. */
  mono?: RGB
  exposure: number
  balance: RGB
  saturation: number
  /** How strongly neighbouring dye layers contaminate each other. */
  crosstalk: number
  contrast: number
  pivot: number
  black: RGB
  mid: RGB
  white: RGB
  halation: number
  halo: RGB
  flash: number
  vignette: number
  grain: number
  grainSize: number
  group: FilmGroup
  /** Special effect number, see the shader. */
  fx?: number
  /** Red and blue pulled apart, as a share of the width. */
  split?: number
  leak?: number
}
export type FilmGroup = 'Fresh' | 'Film' | 'Mono' | 'Wild'
export const FILM_GROUPS: FilmGroup[] = ['Fresh', 'Film', 'Mono', 'Wild']

const N: RGB = [1, 1, 1]

/** Everyday starting point for the newer films: clean, bright and grain-free. */
const CLEAN = {
  exposure: 0.2, balance: N, saturation: 1.06, crosstalk: 0.02, contrast: 2.6, pivot: 0.47,
  black: [0.02, 0.02, 0.025] as RGB, mid: [0.505, 0.5, 0.5] as RGB, white: [1, 0.995, 0.99] as RGB,
  halation: 0.14, halo: [1, 0.85, 0.8] as RGB, flash: 0, vignette: 0, grain: 0.008, grainSize: 1.2,
}
/** One dark ink on one light paper. */
const duo = (black: RGB, mid: RGB, white: RGB) => ({ ...CLEAN, mono: [0.42, 0.44, 0.14] as RGB, contrast: 3.6, black, mid, white })

const ALL: Film[] = [
  { ...CLEAN, id: 'fresh', group: 'Fresh', name: 'Fresh', note: 'Clean studio light' },
  { ...CLEAN, id: 'cloud', group: 'Fresh', name: 'Cloud Nine', note: 'Dreamy glow, pastel shadows', exposure: 0.26, saturation: 0.9, contrast: 2.0, halation: 1.0, halo: [1, 0.88, 0.96], black: [0.12, 0.09, 0.16], white: [1, 0.985, 1] },
  { ...CLEAN, id: 'peach', group: 'Fresh', name: 'Peachy', note: 'Warm cheeks, soft light', balance: [1.09, 1, 0.92], halation: 0.45, halo: [1, 0.66, 0.5], contrast: 2.3, black: [0.09, 0.04, 0.05], white: [1, 0.975, 0.95] },
  { ...CLEAN, id: 'golden', group: 'Fresh', name: 'Golden Hour', note: 'Low sun, long afternoon', balance: [1.18, 1, 0.74], saturation: 1.15, contrast: 3, halation: 0.6, halo: [1, 0.6, 0.25], leak: 0.22, vignette: 0.12 },
  { ...CLEAN, id: 'matcha', group: 'Fresh', name: 'Matcha', note: 'Cool greens, café calm', balance: [0.95, 1.05, 0.93], saturation: 0.86, contrast: 2.5, black: [0.05, 0.085, 0.06], mid: [0.485, 0.515, 0.475], white: [0.98, 1, 0.94], grain: 0.02 },
  { ...CLEAN, id: 'digicam', group: 'Film', name: "Digicam '03", note: 'Party flash on a tiny camera', exposure: 0.24, balance: [0.97, 1, 1.09], saturation: 1.22, contrast: 4.2, flash: 0.6, split: 0.0016, grain: 0.045, grainSize: 2.2 },
  { ...CLEAN, id: 'disposable', group: 'Film', name: 'Disposable', note: 'Light leaks and summer', exposure: 0.16, balance: [1.09, 1, 0.86], saturation: 1.12, contrast: 3.6, leak: 0.85, flash: 0.3, vignette: 0.24, grain: 0.055, grainSize: 1.6, black: [0.06, 0.04, 0.05] },
  { ...duo([0.62, 0.02, 0.26], [0.97, 0.42, 0.66], [1, 0.93, 0.95]), id: 'bubblegum', group: 'Mono', name: 'Bubblegum', note: 'Pink on pink' },
  { ...duo([0.02, 0.08, 0.5], [0.28, 0.5, 0.95], [0.93, 0.98, 1]), id: 'blue-crush', group: 'Mono', name: 'Blue Crush', note: 'One cobalt ink' },
  { ...duo([0.36, 0.0, 0.08], [0.93, 0.16, 0.18], [1, 0.9, 0.62]), id: 'cherry-pop', group: 'Mono', name: 'Cherry Pop', note: 'Red ink, butter paper' },
  { ...duo([0.93, 0.1, 0.42], [0.97, 0.55, 0.7], [1, 0.97, 0.9]), id: 'riso', group: 'Wild', name: 'Riso', note: 'Pink zine dots', contrast: 3.2, fx: 4 },
  { ...CLEAN, id: 'comic', group: 'Wild', name: 'Comic', note: 'Flat colour and ink dots', saturation: 1.5, contrast: 4.2, fx: 5, grain: 0 },
  { ...CLEAN, id: 'vhs', group: 'Wild', name: 'VHS', note: 'Found on an old tape', saturation: 1.18, contrast: 2.8, fx: 3, split: 0.0055, grain: 0.05, grainSize: 2.6, black: [0.07, 0.06, 0.11], white: [0.95, 0.97, 1] },
  { ...CLEAN, id: 'pixel', group: 'Wild', name: '8-Bit', note: 'Player four has joined', saturation: 1.35, contrast: 3.6, fx: 1, grain: 0 },
  { ...CLEAN, id: 'glitch', group: 'Wild', name: 'Glitch', note: 'Bad signal, great photo', saturation: 1.2, contrast: 3.6, fx: 2, split: 0.011 },
  { ...CLEAN, id: 'holo', group: 'Wild', name: 'Holo', note: 'Foil card rainbow', contrast: 3.1, saturation: 0.8, fx: 6, halation: 0.4 },
  {
    id: 'booth-silver', group: 'Mono', name: 'Booth Silver', note: 'Hard black and white, straight from the machine',
    mono: [0.42, 0.44, 0.14], exposure: -0.12, balance: N, saturation: 1, crosstalk: 0, contrast: 4.5, pivot: 0.47,
    black: [0.035, 0.033, 0.032], mid: [0.5, 0.498, 0.49], white: [0.975, 0.968, 0.945],
    halation: 0.22, halo: [1, 1, 1], flash: 0.4, vignette: 0.28, grain: 0.055, grainSize: 1.5,
  },
  {
    id: 'soft-silver', group: 'Mono', name: 'Soft Silver', note: 'Gentle greys, kind to faces',
    mono: [0.5, 0.38, 0.12], exposure: 0.0, balance: N, saturation: 1, crosstalk: 0, contrast: 3.0, pivot: 0.48,
    black: [0.085, 0.083, 0.082], mid: [0.51, 0.507, 0.5], white: [0.955, 0.95, 0.935],
    halation: 0.38, halo: [1, 1, 1], flash: 0.18, vignette: 0.16, grain: 0.05, grainSize: 1.3,
  },
  {
    id: 'sepia', group: 'Mono', name: 'Chemical Sepia', note: 'A toned print, warm in the shadows',
    mono: [0.42, 0.45, 0.13], exposure: -0.05, balance: N, saturation: 1, crosstalk: 0, contrast: 3.9, pivot: 0.48,
    black: [0.13, 0.075, 0.045], mid: [0.6, 0.465, 0.325], white: [0.97, 0.91, 0.79],
    halation: 0.25, halo: [1, 0.95, 0.85], flash: 0.25, vignette: 0.34, grain: 0.05, grainSize: 1.6,
  },
  {
    id: 'sunday', group: 'Film', name: 'Sunday Colour', note: 'Warm family-album colour',
    exposure: 0.16, balance: [1.07, 1.0, 0.86], saturation: 1.12, crosstalk: 0.06, contrast: 3.7, pivot: 0.48,
    black: [0.045, 0.035, 0.03], mid: [0.51, 0.5, 0.48], white: [0.99, 0.965, 0.9],
    halation: 0.3, halo: [1, 0.55, 0.3], flash: 0.12, vignette: 0.2, grain: 0.045, grainSize: 1.4,
  },
  {
    id: 'portrait', group: 'Fresh', name: 'Portrait', note: 'True skin, soft highlights',
    exposure: 0.18, balance: [1.02, 1.0, 0.965], saturation: 0.94, crosstalk: 0.05, contrast: 2.7, pivot: 0.48,
    black: [0.04, 0.042, 0.045], mid: [0.505, 0.5, 0.495], white: [0.985, 0.975, 0.95],
    halation: 0.22, halo: [1, 0.72, 0.55], flash: 0.08, vignette: 0.1, grain: 0.028, grainSize: 1.2,
  },
  {
    id: 'night-flash', group: 'Film', name: 'Night Flash', note: 'Direct flash, dark corners',
    exposure: 0.1, balance: [0.98, 1.0, 1.04], saturation: 1.08, crosstalk: 0.03, contrast: 5.0, pivot: 0.5,
    black: [0.02, 0.024, 0.034], mid: [0.495, 0.5, 0.505], white: [0.99, 0.99, 0.975],
    halation: 0.42, halo: [1, 0.5, 0.35], flash: 1, vignette: 0.42, grain: 0.06, grainSize: 1.5,
  },
  {
    id: 'instant', group: 'Film', name: 'Instant', note: 'Milky blacks, creamy whites',
    exposure: 0.16, balance: [1.02, 1.0, 0.95], saturation: 0.82, crosstalk: 0.1, contrast: 3.0, pivot: 0.48,
    black: [0.105, 0.115, 0.125], mid: [0.52, 0.505, 0.475], white: [0.96, 0.94, 0.87],
    halation: 0.34, halo: [1, 0.8, 0.6], flash: 0.22, vignette: 0.24, grain: 0.032, grainSize: 2.0,
  },
  {
    id: 'faded', group: 'Film', name: "Faded '74", note: 'Fifty years in a drawer',
    exposure: 0.18, balance: [1.09, 0.98, 0.88], saturation: 0.74, crosstalk: 0.16, contrast: 2.4, pivot: 0.48,
    black: [0.185, 0.115, 0.115], mid: [0.59, 0.485, 0.42], white: [0.965, 0.905, 0.78],
    halation: 0.25, halo: [1, 0.7, 0.5], flash: 0.1, vignette: 0.18, grain: 0.05, grainSize: 1.7,
  },
]

export const FILMS = FILM_IDS.map((id) => ALL.find((f) => f.id === id)!)
export const filmById = (id: FilmId) => FILMS.find((f) => f.id === id)!
