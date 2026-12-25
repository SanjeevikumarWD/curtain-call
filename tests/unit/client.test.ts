import { describe, expect, it } from 'vitest'
import { fillHoles } from '../../src/camera/cutout'
import { merge, readItem, type Item } from '../../src/print/deco'
import { arrange, autoPlace, refit } from '../../src/print/arrange'
import { cellAspect, LAYOUTS } from '../../src/print/layouts'
import { withDpi } from '../../src/print/png'
import { offsetFrom } from '../../src/rtc/clock'
import { CHUNK, PhotoReceiver, sendPhoto } from '../../src/rtc/transfer'
import { SHOTS, placeSchema } from '../../shared/protocol'

describe('clock', () => {
  it('trusts the quickest round trip', () => {
    expect(offsetFrom([
      { sent: 0, received: 400, server: 5390 }, { sent: 1000, received: 1020, server: 6010 }, { sent: 2000, received: 2300, server: 7290 },
    ])).toBe(5000)
  })
})

describe('photo transfer', () => {
  const bytes = (n: number, seed: number) => new Uint8Array(n).map((_, i) => (i * 7 + seed) % 256)
  const run = async (photoSize: number, maskSize: number) => {
    const sent: (string | Uint8Array)[] = []
    const channel = { readyState: 'open', bufferedAmount: 0, send: (d: any) => sent.push(d) } as any
    const photo = bytes(photoSize, 1), mask = bytes(maskSize, 9)
    await sendPhoto(channel, { shoot: 's', owner: 'o', index: 2, take: 3, photo: new Blob([photo]), mask: maskSize ? new Blob([mask]) : null })
    const r = new PhotoReceiver()
    r.begin(JSON.parse(sent[0] as string))
    const results = sent.slice(1).map((c) => r.push((c as Uint8Array).slice().buffer as ArrayBuffer))
    return { photo, mask, sent, out: results.at(-1), early: results.slice(0, -1) }
  }
  it.each([[100, 0], [CHUNK, 0], [CHUNK * 3 + 5, 777]])('rebuilds %i + %i bytes exactly', async (a, b) => {
    const { photo, mask, out, early } = await run(a, b)
    expect(early.every((e) => e === null)).toBe(true)
    expect(out).toMatchObject({ shoot: 's', owner: 'o', index: 2, take: 3 })
    expect(new Uint8Array(await out!.photo.arrayBuffer())).toEqual(photo)
    if (b) expect(new Uint8Array(await out!.mask!.arrayBuffer())).toEqual(mask)
    else expect(out!.mask).toBeNull()
  })
  it('refuses absurd sizes', () => {
    const r = new PhotoReceiver()
    r.begin({ k: 'photo', shoot: 's', owner: 'o', index: 0, take: 1, photoSize: 1e12, maskSize: 0 })
    expect(r.push(new ArrayBuffer(10))).toBeNull()
  })
})

describe('layouts', () => {
  it.each(Object.values(LAYOUTS))('$id cells stay on the paper and off the caption', (l) => {
    for (const c of l.cells) {
      expect(c.x >= 0 && c.y >= 0 && c.x + c.w <= l.w && c.y + c.h <= l.h).toBe(true)
      expect(c.x + c.w <= l.caption.x || c.y + c.h <= l.caption.y).toBe(true)
    }
    expect(l.caption.x + l.caption.w <= l.w && l.caption.y + l.caption.h <= l.h).toBe(true)
  })
  it('strip photos can be reused on a card without cropping', () => expect(cellAspect('strip')).toBeCloseTo(cellAspect('card'), 2))
  it.each([1, 2, 3, 4].flatMap((n) => [[n, 4 / 3], [n, 0.75]]))('fits %i people without overlap at %f', (n, aspect) => {
    const t = arrange(n, aspect, 0.01)
    expect(t).toHaveLength(n)
    t.forEach((a, i) => t.slice(i + 1).forEach((b) =>
      expect(a.x + a.w <= b.x + 1e-9 || b.x + b.w <= a.x + 1e-9 || a.y + a.h <= b.y + 1e-9 || b.y + b.h <= a.y + 1e-9).toBe(true)))
  })
  it('always seats people somewhere the server accepts', () => {
    for (let n = 1; n <= 4; n++) for (let i = 0; i < n; i++) for (const cx of [0, 0.5, 1]) for (const top of [0, 0.5, 0.85]) for (const aspect of [0.56, 1.78]) {
      expect(placeSchema.safeParse(autoPlace(i, n, { cx, top, aspect })).success).toBe(true)
    }
  })
})

it('writes 600 dpi into the PNG', async () => {
  const out = new Uint8Array(await (await withDpi(new Blob([new Uint8Array(40)]), 600)).arrayBuffer())
  expect(out.length).toBe(61)
  expect(new TextDecoder().decode(out.slice(37, 41))).toBe('pHYs')
  expect(new DataView(out.buffer).getUint32(41)).toBe(23622)
})

it('every layout has a photo for each frame', () => {
  for (const l of Object.values(LAYOUTS)) expect(l.cells).toHaveLength(SHOTS[l.id])
})

it('keeps a group together when a print has another shape', () => {
  const [a, b] = [0.3, 0.7].map((x) => refit({ x, y: 1, s: 1 }, 4 / 3, 0.75))
  expect(a.s).toBe(b.s)
  expect((b.x - a.x) * 0.75 / a.s).toBeCloseTo(0.4 * 4 / 3, 5) // same gap, measured in people
  expect(refit({ x: 0.3, y: 1, s: 1.2 }, 1.33, 1.33)).toEqual({ x: 0.3, y: 1, s: 1.2 })
})

it('fills holes inside a person but leaves the room alone', () => {
  const m = new Uint8ClampedArray(64)
  for (let y = 2; y < 8; y++) for (let x = 2; x < 6; x++) m[y * 8 + x] = 255
  m[4 * 8 + 3] = 0; m[7 * 8 + 4] = 20 // a hole, and a gap at the floor
  fillHoles(m, 8)
  expect([m[4 * 8 + 3], m[7 * 8 + 4], m[0], m[5 * 8 + 1]]).toEqual([235, 235, 0, 0])
})

describe('shared stickers', () => {
  const item: Item = { id: 'a', by: 'me', layout: 'strip', kind: 'emoji', v: '🔥', colour: '#ffffff', x: 0.5, y: 0.5, s: 0.1, r: 0, n: 1 }
  it('accepts a good one and drops unknown extras', () => expect(readItem({ ...item, evil: 1 })).toEqual(item))
  it.each([
    null, 7, {}, { ...item, x: NaN }, { ...item, s: 50 }, { ...item, layout: 'nope' }, { ...item, colour: 'url(x)' }, { ...item, v: 'x'.repeat(500) },
    { ...item, kind: 'sticker', v: 'constructor' }, { ...item, kind: 'pen' }, { ...item, kind: 'pen', pts: Array(5000).fill(0.5) }, { ...item, kind: 'pen', pts: [0, 'x'] }, { ...item, n: 1.5 },
  ])('refuses bad item %#', (bad) => expect(readItem(bad)).toBeNull())
  it('ends the same whatever order changes arrive in', () => {
    const changes = [item, { ...item, x: 0.2, n: 2 }, { ...item, x: 0.9, n: 2 }, { ...item, gone: true, n: 3 }]
    const end = (order: number[]) => { const all = new Map<string, Item>(); order.forEach((k) => merge(all, changes[k])); return all.get('a') }
    expect(end([3, 0, 2, 1])).toEqual(end([0, 1, 2, 3]))
    expect(end([1, 2])).toEqual(end([2, 1]))
  })
})
