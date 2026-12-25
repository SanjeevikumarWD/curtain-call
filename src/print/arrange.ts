import type { Place } from '../../shared/protocol'

export interface Box { x: number; y: number; w: number; h: number }

/** Split frames: how 1-4 people share one picture. Units are 0-1 of the picture. */
export function arrange(n: number, aspect: number, gap: number): Box[] {
  const gx = gap, gy = gap * aspect
  const half = (1 - gx) / 2, tall = (1 - gy) / 2
  if (n <= 1) return [{ x: 0, y: 0, w: 1, h: 1 }].slice(0, n)
  if (aspect < 0.95 && n < 4) { // tall pictures stack people instead of squeezing them thin
    const top = { x: 0, y: 0, w: 1, h: tall }
    return n === 2 ? [top, { x: 0, y: tall + gy, w: 1, h: tall }]
      : [top, { x: 0, y: tall + gy, w: half, h: tall }, { x: half + gx, y: tall + gy, w: half, h: tall }]
  }
  if (n === 2) return [{ x: 0, y: 0, w: half, h: 1 }, { x: half + gx, y: 0, w: half, h: 1 }]
  if (n === 3) {
    return [
      { x: 0, y: 0, w: half, h: 1 },
      { x: half + gx, y: 0, w: half, h: tall }, { x: half + gx, y: tall + gy, w: half, h: tall },
    ]
  }
  return [0, 1, 2, 3].map((i) => ({ x: (i % 2) * (half + gx), y: (i >> 1) * (tall + gy), w: half, h: tall }))
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** A sensible starting spot in the shared scene, given where someone sits in their camera frame. */
export function autoPlace(
  index: number, count: number, seen: { cx: number; top: number; aspect: number } | null, sceneAspect = 4 / 3,
): Place {
  const slot = count <= 1 ? 0.5 : 0.5 + (index / (count - 1) - 0.5) * [0, 0, 0.42, 0.58, 0.68][Math.min(count, 4)]
  const headroom = [0.14, 0.14, 0.18, index === 1 ? 0.14 : 0.24, index === 1 || index === 2 ? 0.14 : 0.26][Math.min(count, 4)]
  if (!seen) return { x: slot, y: 1, s: 1 }
  const s = clamp((1 - headroom) / (1 - seen.top), 0.6, 1.5)
  const width = (s * seen.aspect) / sceneAspect
  return { x: clamp(slot + (0.5 - seen.cx) * width, -0.3, 1.3), y: 1, s }
}

/** Moves a group chosen for one picture shape into another, keeping everyone in and the same distance apart. */
export function refit(p: Place, from: number, to: number): Place {
  if (Math.abs(from - to) < 0.02) return p
  const k = Math.min(1, Math.max(0.62, to / from))
  return { x: 0.5 + (p.x - 0.5) * k * (from / to), y: p.y, s: p.s * k }
}
