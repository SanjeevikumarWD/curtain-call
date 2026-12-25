import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import {
  CODE_ALPHABET, CODE_LENGTH, DEFAULTS, FIRST_SHOT_DELAY, MAX_PEOPLE, SHOT_INTERVAL, cleanCode, shotCount,
  type ClientMessage, type ErrorCode, type Member, type RoomState, type ServerMessage, type Shot,
} from '../shared/protocol.ts'

type Send = (message: ServerMessage) => void
interface Seat { member: Member; token: string; send: Send | null; dropTimer?: NodeJS.Timeout }
interface Room { state: RoomState; seats: Map<string, Seat>; phaseTimer?: NodeJS.Timeout }

export interface Connection { room: Room; seat: Seat; send: Send }

const RECONNECT_GRACE = 45_000

export class Rooms {
  private rooms = new Map<string, Room>()
  private now: () => number
  constructor(now: () => number = Date.now) { this.now = now }

  get size() { return this.rooms.size }

  create(name: string, send: Send): Connection {
    let code: string
    do {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
    } while (this.rooms.has(code))
    const room: Room = {
      seats: new Map(),
      state: {
        code, hostId: '', members: [], places: {}, phase: 'lobby', shoot: null,
        settings: { ...DEFAULTS },
      },
    }
    this.rooms.set(code, room)
    return this.seat(room, name, send)
  }

  join(rawCode: string, name: string, token: string | undefined, send: Send): Connection | ErrorCode {
    const room = this.rooms.get(cleanCode(rawCode))
    if (!room) return 'no-room'
    if (token) {
      const seat = [...room.seats.values()].find((s) => s.token === token)
      if (seat) {
        clearTimeout(seat.dropTimer)
        seat.send = send
        seat.member.connected = true
        seat.member.epoch++
        seat.member.name = name
        return { room, seat, send }
      }
    }
    if (room.seats.size >= MAX_PEOPLE) return 'full'
    if (room.state.phase !== 'lobby') return 'busy'
    return this.seat(room, name, send)
  }

  private seat(room: Room, name: string, send: Send): Connection {
    const id = randomUUID().slice(0, 8)
    const seat: Seat = {
      member: { id, name, ready: false, connected: true, epoch: 1 },
      token: randomBytes(24).toString('base64url'),
      send,
    }
    room.seats.set(id, seat)
    if (!room.state.hostId) room.state.hostId = id
    this.sync(room)
    return { room, seat, send }
  }

  private sync(room: Room) {
    room.state.members = [...room.seats.values()].map((s) => s.member)
  }

  broadcast(room: Room) {
    this.sync(room)
    for (const seat of room.seats.values()) seat.send?.({ t: 'state', room: room.state })
  }

  /** The socket closed. Hold the seat for a while in case it was only a bad connection. */
  disconnect(conn: Connection) {
    const { room, seat } = conn
    if (seat.send !== conn.send) return // a newer connection already took this seat
    seat.send = null
    seat.member.connected = false
    seat.member.ready = false
    this.passHost(room)
    seat.dropTimer = setTimeout(() => this.remove(room, seat), RECONNECT_GRACE)
    seat.dropTimer.unref?.()
    this.broadcast(room)
  }

  remove(room: Room, seat: Seat) {
    clearTimeout(seat.dropTimer)
    seat.send = null
    seat.member.connected = false
    room.seats.delete(seat.member.id)
    delete room.state.places[seat.member.id]
    if (room.seats.size === 0) {
      clearTimeout(room.phaseTimer)
      this.rooms.delete(room.state.code)
      return
    }
    this.passHost(room)
    this.broadcast(room)
  }

  private passHost(room: Room) {
    const host = room.seats.get(room.state.hostId)
    if (host?.member.connected) return
    const next = [...room.seats.values()].find((s) => s.member.connected)
    if (next) room.state.hostId = next.member.id
  }

  handle(conn: Connection, msg: ClientMessage) {
    const { room, seat } = conn
    const { state } = room
    const isHost = state.hostId === seat.member.id
    switch (msg.t) {
      case 'signal': {
        const target = room.seats.get(msg.to)
        if (target?.send && target.member.epoch === msg.epoch) {
          target.send({ t: 'signal', from: seat.member.id, epoch: seat.member.epoch, data: msg.data })
        }
        return
      }
      case 'settings':
        if (!isHost || state.phase !== 'lobby') return
        state.settings = { ...state.settings, ...msg.patch }
        break
      case 'place':
        if (state.phase !== 'lobby' || !room.seats.has(msg.id)) return
        state.places[msg.id] = msg.place
        break
      case 'ready':
        seat.member.ready = msg.ready
        break
      case 'shoot':
        if (!isHost || state.phase !== 'lobby') return
        this.schedule(room, Array.from({ length: shotCount(state.settings.layout) }, (_, i) => i), true)
        break
      case 'retake':
        if (!isHost || state.phase !== 'finish' || !state.shoot?.shots.some((s) => s.index === msg.index)) return
        this.schedule(room, [msg.index], false)
        break
      case 'again':
        if (!isHost || state.phase !== 'finish') return
        state.phase = 'lobby'
        state.shoot = null
        for (const s of room.seats.values()) s.member.ready = false
        break
      case 'leave':
        this.remove(room, seat)
        return
      default:
        return
    }
    this.broadcast(room)
  }

  private schedule(room: Room, indexes: number[], fresh: boolean) {
    const { state } = room
    const start = this.now() + FIRST_SHOT_DELAY
    const people = [...room.seats.values()].filter((s) => s.member.connected).map((s) => s.member.id)
    const previous = fresh ? [] : state.shoot!.shots
    const added: Shot[] = indexes.map((index, i) => ({
      index,
      take: (previous.find((s) => s.index === index)?.take ?? 0) + 1,
      at: start + i * SHOT_INTERVAL,
      people,
      style: state.settings.style,
      backdrop: state.settings.backdrop,
      layout: state.settings.layout,
      places: { ...state.places },
    }))
    state.shoot = {
      id: fresh ? randomUUID().slice(0, 8) : state.shoot!.id,
      shots: [...previous.filter((s) => !indexes.includes(s.index)), ...added].sort((a, b) => a.index - b.index),
    }
    state.phase = 'shooting'
    clearTimeout(room.phaseTimer)
    room.phaseTimer = setTimeout(() => {
      state.phase = 'finish'
      this.broadcast(room)
    }, added.at(-1)!.at - this.now() + 1100)
  }
}
