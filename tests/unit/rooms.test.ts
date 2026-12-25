import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clientMessage, FIRST_SHOT_DELAY, SHOT_INTERVAL } from '../../shared/protocol'
import { Rooms, type Connection } from '../../server/rooms'
import { iceServers } from '../../server/turn'

const quiet = () => () => {}
const ok = (c: Connection | string) => { if (typeof c === 'string') throw new Error(c); return c }

describe('rooms', () => {
  let rooms: Rooms, host: Connection, code: string
  beforeEach(() => { vi.useFakeTimers(); rooms = new Rooms(); host = rooms.create('Mia', quiet()); code = host.room.state.code })
  afterEach(() => { vi.useRealTimers() })
  const join = (name = 'Friend', token?: string) => rooms.join(code, name, token, quiet())

  it('holds four people and refuses a fifth', () => {
    join(); join(); join()
    expect(join()).toBe('full')
  })
  it('accepts codes typed with spaces and lower case', () => {
    expect(typeof rooms.join(` ${code.slice(0, 3)} ${code.slice(3)} `.toLowerCase(), 'A', undefined, quiet())).toBe('object')
  })
  it('refuses unknown codes', () => expect(rooms.join('AAAAAA', 'A', undefined, quiet())).toBe('no-room'))

  it('hands the controls over when the host drops', () => {
    const friend = ok(join())
    rooms.disconnect(host)
    expect(host.room.state.hostId).toBe(friend.seat.member.id)
  })
  it('gives a dropped person the same seat back, with a new epoch', () => {
    const friend = ok(join())
    rooms.disconnect(friend)
    const back = ok(join('Friend', friend.seat.token))
    expect(back.seat.member).toMatchObject({ id: friend.seat.member.id, epoch: 2, connected: true })
    vi.advanceTimersByTime(60_000)
    expect(host.room.seats.size).toBe(2)
  })
  it('ignores the old socket closing after the seat was taken back', () => {
    const friend = ok(join())
    ok(join('Friend', friend.seat.token))
    rooms.disconnect(friend)
    expect(friend.seat.member.connected).toBe(true)
  })
  it('closes empty rooms after the grace period', () => {
    rooms.disconnect(host)
    expect(rooms.size).toBe(1)
    vi.advanceTimersByTime(46_000)
    expect(rooms.size).toBe(0)
  })
  it('only lets the host change settings or shoot', () => {
    const friend = ok(join())
    rooms.handle(friend, { t: 'settings', patch: { film: 'sepia' } })
    rooms.handle(friend, { t: 'shoot' })
    expect(host.room.state).toMatchObject({ phase: 'lobby', settings: { film: 'fresh' } })
  })
  it('schedules four evenly spaced shots, locks the booth, then finishes', () => {
    const now = Date.now()
    rooms.handle(host, { t: 'shoot' })
    const { state } = host.room
    expect(state.shoot!.shots.map((s) => s.at - now)).toEqual([0, 1, 2, 3].map((i) => FIRST_SHOT_DELAY + i * SHOT_INTERVAL))
    expect(join()).toBe('busy')
    vi.advanceTimersByTime(FIRST_SHOT_DELAY + 3 * SHOT_INTERVAL + 1200)
    expect(state.phase).toBe('finish')
    rooms.handle(host, { t: 'retake', index: 2 })
    expect(state.shoot!.shots.map((s) => s.take)).toEqual([1, 1, 2, 1])
  })
  it('drops signals meant for an earlier connection', () => {
    const got: unknown[] = []
    const friend = ok(rooms.join(code, 'F', undefined, (m) => got.push(m)))
    rooms.handle(host, { t: 'signal', to: friend.seat.member.id, epoch: 9, data: 1 })
    expect(got).toEqual([])
    rooms.handle(host, { t: 'signal', to: friend.seat.member.id, epoch: 1, data: 1 })
    expect(got).toHaveLength(1)
  })
})

describe('messages', () => {
  it.each([
    { t: 'shoot-everyone' }, { t: 'create', name: '   ' }, { t: 'create', name: 'x'.repeat(25) },
    { t: 'place', id: 'a', place: { x: 99, y: 1, s: 1 } }, { t: 'settings', patch: { film: 'nope' } }, { t: 'retake', index: 6 }, null,
  ])('refuses %j', (m) => expect(clientMessage.safeParse(m).success).toBe(false))
})

describe('relay credentials', () => {
  it('uses STUN only when nothing is set up', async () => expect(await iceServers({})).toHaveLength(1))
  it('signs short-lived credentials for coturn', async () => {
    const [, turn] = await iceServers({ TURN_URLS: 'turn:a, turns:b', TURN_SECRET: 's' })
    expect(turn.urls).toEqual(['turn:a', 'turns:b'])
    expect(turn.username).toMatch(/^\d+:booth$/)
    expect(turn.credential).toBeTruthy()
  })
})
