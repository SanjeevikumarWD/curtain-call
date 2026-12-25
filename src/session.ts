import {
  cleanCode, type ClientMessage, type ErrorCode, type LayoutId, type Place, type RoomState, type ServerMessage, type Settings, type Shot,
} from '../shared/protocol'
import { PACK, type LocalCamera } from './camera/packed'
import type { Layer, Scene } from './film/darkroom'
import { autoPlace } from './print/arrange'
import { MAX_ITEMS, REACTIONS, merge, readItem, type Item } from './print/deco'
import { cellAspect } from './print/layouts'
import { Clock, localNow } from './rtc/clock'
import { Peer } from './rtc/peer'
import { photoKey, type Photo } from './rtc/transfer'
import { sound } from './ui/sound'

interface Developed { picture: ImageBitmap | HTMLCanvasElement; mask: ImageBitmap | HTMLCanvasElement | null; stopgap: boolean; blob?: Photo }

export interface Snapshot {
  link: 'idle' | 'connecting' | 'open' | 'lost'
  error: ErrorCode | 'offline' | null
  room: RoomState | null
  me: string
  /** Lit bulbs during the countdown: 3, 2, 1 or 0. */
  bulbs: number
  flash: boolean
  shotNow: number | null
  live: Record<string, boolean>
  photosVersion: number
  mic: boolean
  cutout: 'off' | 'loading' | 'on' | 'failed'
  slow: boolean
  prop: string
  propProblem: boolean
  decoVersion: number
}

const TOKEN_KEY = 'booth-seat'

export class Session {
  private ws: WebSocket | null = null
  private listeners = new Set<() => void>()
  private peers = new Map<string, Peer>()
  private photos = new Map<string, Developed>()
  private scheduled = new Set<string>()
  private timers = new Set<number>()
  private ice: RTCIceServer[] = []
  private retry = 0
  private wanted: { code: string; name: string } | null = null
  private micTrack: MediaStreamTrack | null = null
  private held = new Map<string, { at: number; sent: number; timer: number }>()
  private relayOnly = new URLSearchParams(location.search).has('relay')
  camera: LocalCamera | null = null
  clock = new Clock()
  /** Server-clock time of every shutter this device fired, for checking how close together friends are. */
  shutterLog: { key: string; planned: number; actual: number }[] = []

  snapshot: Snapshot = {
    link: 'idle', error: null, room: null, me: '', bulbs: 0, flash: false, shotNow: null, live: {},
    photosVersion: 0, mic: false, cutout: 'off', slow: false, prop: '', propProblem: false, decoVersion: 0,
  }

  constructor() {
    window.setInterval(() => this.sync(), 8000)
    window.addEventListener('online', () => this.wanted && !this.ws && this.connect())
  }

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  get = () => this.snapshot
  private set(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach((f) => f())
  }

  get isHost() { return this.snapshot.room?.hostId === this.snapshot.me }

  useCamera(camera: LocalCamera) {
    this.camera = camera
    camera.onSlow = () => this.set({ slow: true })
  }

  // --- Joining -------------------------------------------------------------------------------

  enter(code: string | null, name: string) {
    this.wanted = { code: code ? cleanCode(code) : '', name }
    this.connect()
  }

  private connect() {
    if (!this.wanted) return
    this.set({ link: this.snapshot.room ? 'lost' : 'connecting', error: null })
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
    this.ws = ws
    ws.onopen = () => {
      this.clock.reset()
      const { code, name } = this.wanted!
      this.send(code ? { t: 'join', code, name, token: this.savedToken(code) } : { t: 'create', name })
      for (let i = 0; i < 8; i++) window.setTimeout(() => this.sync(), i * 90)
    }
    ws.onmessage = (e) => this.receive(JSON.parse(e.data as string) as ServerMessage)
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.ws = null
      if (!this.wanted) return
      if (!this.snapshot.room && this.retry >= 2) {
        this.retry = 0
        this.wanted = null
        this.set({ link: 'idle', error: 'offline' })
        return
      }
      this.set({ link: this.snapshot.room ? 'lost' : 'connecting' })
      window.setTimeout(() => !this.ws && this.connect(), Math.min(8000, 500 * 2 ** this.retry++))
    }
  }

  private savedToken(code: string) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as { code: string; token: string } | null
      return saved?.code === code ? saved.token : undefined
    } catch { return undefined }
  }

  private send(m: ClientMessage) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)) }
  private sync() { this.send({ t: 'ping', c: localNow() }) }

  private receive(m: ServerMessage) {
    switch (m.t) {
      case 'pong': this.clock.add(m.c, m.s); break
      case 'error':
        if (m.code === 'bad-message') break
        this.wanted = null
        this.closeAll()
        this.set({ link: 'idle', error: m.code, room: null })
        break
      case 'joined':
        this.retry = 0
        this.ice = m.ice
        this.wanted!.code = m.room.code
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ code: m.room.code, token: m.token }))
        history.replaceState(null, '', `/${m.room.code}${location.search}`)
        this.peers.forEach((p) => p.close())
        this.peers.clear()
        this.set({ me: m.you, link: 'open', error: null })
        this.update(m.room)
        break
      case 'state': this.update(m.room); break
      case 'signal': {
        const peer = this.peers.get(m.from)
        if (peer?.epoch === m.epoch) peer.accept(m.data)
      }
    }
  }

  private update(room: RoomState) {
    const before = this.snapshot.room
    // While someone is dragging, their own hand wins over slightly older news from the server.
    for (const [id, h] of this.held) if (before?.places[id] && performance.now() - h.at < 400 && room.members.some((m) => m.id === id)) {
      room = { ...room, places: { ...room.places, [id]: before.places[id] } }
    }
    if (before?.shoot && before.shoot.id !== room.shoot?.id) this.clearPhotos()
    this.set({ room })

    for (const [id, peer] of this.peers) {
      if (!room.members.some((m) => m.id === id && m.epoch === peer.epoch)) { peer.close(); this.peers.delete(id) }
    }
    for (const m of room.members) {
      if (m.id !== this.snapshot.me && m.connected && !this.peers.has(m.id)) this.meet(m.id, m.epoch)
    }
    this.refreshLive()
    void this.matchStyle(room)
    if (before && this.sending === 'packed' && Math.abs(cellAspect(before.settings.layout) - cellAspect(room.settings.layout)) > 0.02) this.settle(5)
    if (room.shoot) for (const shot of room.shoot.shots) this.schedule(room.shoot.id, shot)
  }

  private meet(id: string, epoch: number) {
    const track = this.track ?? this.camera?.rawTrack
    const peer: Peer = new Peer({
      id, epoch, offers: this.snapshot.me < id, ice: this.ice, relayOnly: this.relayOnly,
      video: track ?? null, audio: this.micTrack, packed: this.sending === 'packed',
      events: {
        signal: (data) => this.send({ t: 'signal', to: id, epoch, data }),
        photo: (p) => void this.develop(p),
        open: () => {
          peer.sendJson({ k: 'have', keys: [...this.photos].filter(([, d]) => !d.stopgap).map(([k]) => k) })
          this.tellDeco([...this.deco.values()], [peer])
        },
        other: (m) => this.hear(id, m),
        have: (keys) => this.fillGaps(peer, new Set(keys)),
        change: () => this.refreshLive(),
      },
    })
    this.peers.set(id, peer)
  }

  private refreshLive() {
    this.set({ live: Object.fromEntries([...this.peers].map(([id, p]) => [id, p.live])) })
  }

  // --- Cutouts -------------------------------------------------------------------------------

  private track: MediaStreamTrack | null = null
  private sending: 'raw' | 'dressed' | 'packed' = 'raw'
  private choosing = 0

  /** Picks which picture friends get: the plain camera, the camera with a prop, or a cutout. */
  private async matchStyle(room: RoomState, force = false) {
    const camera = this.camera
    if (!camera) return
    const want = room.settings.style === 'scene' ? 'packed' : this.snapshot.prop ? 'dressed' : 'raw'
    if (this.wantedPicture === want && !force) return
    this.wantedPicture = want
    const turn = ++this.choosing
    if (want === 'packed') this.set({ cutout: 'loading', slow: false })
    let track: MediaStreamTrack
    try {
      if (want === 'raw') { camera.stopPacking(); track = camera.rawTrack } else track = await (want === 'packed' ? camera.startPacking() : camera.startDressing())
    } catch (err) {
      console.warn('This look failed to load', err)
      if (turn === this.choosing) this.set(want === 'packed' ? { cutout: 'failed' } : { prop: '', propProblem: true })
      return
    }
    if (turn !== this.choosing) return
    this.sending = want
    this.track = track
    this.peers.forEach((p) => p.setVideo(track, want === 'packed'))
    this.set({ cutout: want === 'packed' ? 'on' : 'off' })
    if (want === 'packed') this.settle()
  }
  private wantedPicture: 'raw' | 'dressed' | 'packed' = 'raw'

  retryCutout() { if (this.snapshot.room) void this.matchStyle(this.snapshot.room, true) }

  /** Puts something on this person's face, live and in their photos. */
  async wear(prop: string) {
    const { camera } = this
    if (!camera) return
    this.set({ prop, propProblem: false })
    if (prop) {
      try { await camera.loadFaces() } catch (err) {
        console.warn('Face props failed to load', err)
        this.set({ prop: '', propProblem: true })
        return
      }
    }
    camera.prop = this.snapshot.prop
    if (this.snapshot.room) void this.matchStyle(this.snapshot.room)
  }

  // --- Reactions, stickers and doodles ---------------------------------------------------------

  private deco = new Map<string, Item>()
  private sentAt = new Map<string, number>()
  onReact: ((emoji: string, from: string) => void) | null = null

  react(emoji: string) {
    this.onReact?.(emoji, this.snapshot.me)
    this.peers.forEach((p) => p.sendJson({ k: 'react', e: emoji }))
  }

  items(layout: LayoutId, friends = true) {
    return [...this.deco.values()].filter((i) => !i.gone && i.layout === layout && (friends || i.by === this.snapshot.me))
  }

  /** Adds or changes an item here at once, then on every friend's print. */
  stick(item: Omit<Item, 'n'>, settled = true) {
    const old = this.deco.get(item.id)
    if (!old && this.items(item.layout).length >= MAX_ITEMS) return
    const next: Item = { ...item, n: (old?.n ?? 0) + 1 }
    this.deco.set(next.id, next)
    this.set({ decoVersion: this.snapshot.decoVersion + 1 })
    const now = performance.now()
    if (!settled && now - (this.sentAt.get(next.id) ?? 0) < 70) return
    this.sentAt.set(next.id, now)
    this.tellDeco([next])
  }

  private tellDeco(items: Item[], to: Iterable<Peer> = this.peers.values()) {
    const shoot = this.snapshot.room?.shoot?.id
    // A few at a time, so no single message is too big for the channel.
    for (const p of to) for (let i = 0; i < items.length; i += 8) p.sendJson({ k: 'deco', shoot, items: items.slice(i, i + 8) })
  }

  private hear(from: string, m: Record<string, unknown>) {
    if (m.k === 'react' && typeof m.e === 'string' && REACTIONS.includes(m.e)) this.onReact?.(m.e, from)
    if (m.k === 'deco' && Array.isArray(m.items) && m.shoot === this.snapshot.room?.shoot?.id) {
      let changed = false
      for (const raw of m.items.slice(0, 8)) { const i = readItem(raw); if (i && merge(this.deco, i)) changed = true }
      if (changed) this.set({ decoVersion: this.snapshot.decoVersion + 1 })
    }
  }

  /** Finds this person in their own camera and seats them in the shared scene. */
  settle(tries = 0) {
    const { room, me } = this.snapshot
    if (!room || !this.camera || room.settings.style !== 'scene') return
    if (tries < 6) { window.setTimeout(() => this.settle(tries + 1), 160); return }
    const seen = this.camera.located
    const { videoWidth: w, videoHeight: h } = this.camera.video
    const index = room.members.findIndex((m) => m.id === me)
    this.place(me, autoPlace(index, room.members.length, seen && { ...seen, aspect: w / h }, cellAspect(room.settings.layout)))
  }

  // --- What the glass shows ------------------------------------------------------------------

  liveScene(): Scene | null {
    const { room, me } = this.snapshot
    if (!room) return null
    const layers: Layer[] = []
    for (const m of room.members) {
      if (m.id === me) {
        if (!this.camera) continue
        layers.push(this.sending === 'dressed' && this.camera.dressed.width > 300 ? { id: me, source: this.camera.dressed, packed: false, mirror: true, still: false } : this.sending === 'packed' && this.camera.hasPacked
          ? { id: me, source: this.camera.packed, packed: true, mirror: false, still: false }
          : { id: me, source: this.camera.video, packed: false, mirror: true, still: false })
      } else {
        const p = this.peers.get(m.id)
        if (p?.videoEl?.videoWidth) layers.push({ id: m.id, source: p.videoEl, packed: p.remotePacked, mirror: !p.remotePacked, still: false })
      }
    }
    return { style: room.settings.style, backdrop: room.settings.backdrop, places: room.places, layers }
  }

  shotScene(index: number): Scene | null {
    const shoot = this.snapshot.room?.shoot
    const shot = shoot?.shots.find((s) => s.index === index)
    if (!shoot || !shot) return null
    const layers: Layer[] = []
    for (const id of shot.people) {
      const d = this.photos.get(photoKey({ shoot: shoot.id, owner: id, index, take: shot.take }))
      if (d) layers.push({ id, source: d.picture, mask: shot.style === 'scene' ? d.mask : null, packed: false, mirror: false, still: true })
    }
    return { style: shot.style, backdrop: shot.backdrop, places: shot.places, layers, aspect: cellAspect(shot.layout) }
  }

  /** People whose sharp photo has not arrived for some shot. */
  waitingFor(): string[] {
    const shoot = this.snapshot.room?.shoot
    if (!shoot) return []
    const missing = new Set<string>()
    for (const s of shoot.shots) for (const owner of s.people) {
      const d = this.photos.get(photoKey({ shoot: shoot.id, owner, index: s.index, take: s.take }))
      if (!d || d.stopgap) missing.add(owner)
    }
    return [...missing]
  }

  // --- Shooting ------------------------------------------------------------------------------

  private later(ms: number, f: () => void) {
    const t = window.setTimeout(() => { this.timers.delete(t); f() }, Math.max(0, ms))
    this.timers.add(t)
  }

  private schedule(shootId: string, shot: Shot) {
    const key = `${shootId}/${shot.index}/${shot.take}`
    if (this.scheduled.has(key)) return
    this.scheduled.add(key)
    const wait = this.clock.until(shot.at)
    if (wait < 0 || !shot.people.includes(this.snapshot.me)) return
    for (const n of [3, 2, 1]) {
      this.later(wait - n * 1000, () => { this.set({ bulbs: n, shotNow: shot.index }); sound.tick() })
    }
    // The screen goes white early: it lights faces, and cameras need a few frames to react.
    this.later(wait - 260, () => this.set({ flash: true, bulbs: 0 }))
    this.later(wait - 30, () => {
      const fire = () => (this.clock.until(shot.at) > 1 ? window.setTimeout(fire, 1) : void this.fire(shootId, shot))
      fire()
    })
    this.later(wait + 160, () => this.set({ flash: false }))
    this.later(wait + 900, () => { if (this.snapshot.shotNow === shot.index) this.set({ shotNow: null }) })
  }

  private async fire(shootId: string, shot: Shot) {
    const me = this.snapshot.me
    this.shutterLog.push({ key: `${shot.index}/${shot.take}`, planned: shot.at, actual: localNow() + this.clock.offset })
    const mine = this.camera?.still(shot.style === 'scene')
    for (const id of shot.people) if (id !== me) this.keepStopgap(shootId, shot, id)
    sound.shutter()
    try {
      const { photo, mask } = await mine!
      const p: Photo = { shoot: shootId, owner: me, index: shot.index, take: shot.take, photo, mask }
      for (const id of shot.people) this.peers.get(id)?.sendPhoto(p)
      await this.develop(p)
    } catch (err) { console.warn('This photo failed', err) }
  }

  /** Keeps the friend's current video frame, in case their sharp photo never arrives. */
  private keepStopgap(shootId: string, shot: Shot, id: string) {
    const peer = this.peers.get(id)
    const v = peer?.videoEl
    if (!peer || !v?.videoWidth) return
    const w = v.videoWidth, h = Math.round(v.videoHeight * (peer.remotePacked ? PACK.colour : 1))
    const cut = (fromY: number) => {
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
      const ctx = c.getContext('2d')!
      if (!peer.remotePacked) { ctx.translate(w, 0); ctx.scale(-1, 1) }
      ctx.drawImage(v, 0, fromY, w, h, 0, 0, w, h)
      return c
    }
    const key = photoKey({ shoot: shootId, owner: id, index: shot.index, take: shot.take })
    if (this.photos.has(key)) return
    this.photos.set(key, { picture: cut(0), mask: peer.remotePacked ? cut(v.videoHeight * PACK.maskTop) : null, stopgap: true })
    this.set({ photosVersion: this.snapshot.photosVersion + 1 })
  }

  private async develop(p: Photo) {
    const shoot = this.snapshot.room?.shoot
    if (p.shoot !== shoot?.id || !shoot.shots.some((s) => s.people.includes(p.owner))) return
    const key = photoKey(p)
    const known = this.photos.get(key)
    if (known && !known.stopgap) return
    try {
      const [picture, mask] = await Promise.all([createImageBitmap(p.photo), p.mask ? createImageBitmap(p.mask) : null])
      this.photos.set(key, { picture, mask, stopgap: false, blob: p })
      this.set({ photosVersion: this.snapshot.photosVersion + 1 })
    } catch (err) { console.warn('Photo could not be read', err) }
  }

  /** After a dropped link, hand over whatever the other side missed. Only people in the shoot get photos. */
  private fillGaps(peer: Peer, have: Set<string>) {
    const shoot = this.snapshot.room?.shoot
    if (!shoot?.shots.some((s) => s.people.includes(peer.id))) return
    for (const [key, d] of this.photos) if (d.blob && !have.has(key)) peer.sendPhoto(d.blob)
  }

  private clearPhotos() {
    for (const d of this.photos.values()) {
      if (d.picture instanceof ImageBitmap) d.picture.close()
      if (d.mask instanceof ImageBitmap) d.mask.close()
    }
    this.photos.clear()
    this.deco.clear()
    this.sentAt.clear()
    this.set({ photosVersion: this.snapshot.photosVersion + 1 })
  }

  // --- Controls ------------------------------------------------------------------------------

  settings(patch: Partial<Settings>) { this.send({ t: 'settings', patch }) }
  place(id: string, place: Place) {
    const { room } = this.snapshot
    if (!room) return
    this.set({ room: { ...room, places: { ...room.places, [id]: place } } }) // move at once, then tell the others
    const held = this.held.get(id)
    clearTimeout(held?.timer)
    const tell = () => { this.held.set(id, { at: performance.now(), sent: performance.now(), timer: 0 }); this.send({ t: 'place', id, place }) }
    const since = performance.now() - (held?.sent ?? -1000)
    if (since > 60) tell()
    else this.held.set(id, { at: performance.now(), sent: held!.sent, timer: window.setTimeout(tell, 60 - since) })
  }
  ready(ready: boolean) { this.send({ t: 'ready', ready }) }
  shoot() { this.send({ t: 'shoot' }) }
  retake(index: number) { this.send({ t: 'retake', index }) }
  again() { this.send({ t: 'again' }) }

  async toggleMic(): Promise<boolean> {
    if (this.micTrack) {
      this.micTrack.stop()
      this.micTrack = null
    } else {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      this.micTrack = stream.getAudioTracks()[0]
    }
    this.peers.forEach((p) => p.setAudio(this.micTrack))
    this.set({ mic: !!this.micTrack })
    return !!this.micTrack
  }

  private closeAll() {
    this.timers.forEach((t) => clearTimeout(t))
    this.timers.clear()
    this.scheduled.clear()
    this.peers.forEach((p) => p.close())
    this.peers.clear()
    this.micTrack?.stop()
    this.micTrack = null
    this.camera?.stopPacking()
    this.sending = this.wantedPicture = 'raw'
    this.track = null
    this.choosing++
  }

  leave() {
    this.send({ t: 'leave' })
    this.wanted = null
    const ws = this.ws
    this.ws = null
    ws?.close()
    this.closeAll()
    this.clearPhotos()
    sessionStorage.removeItem(TOKEN_KEY)
    history.replaceState(null, '', `/${location.search}`)
    this.set({ link: 'idle', room: null, me: '', bulbs: 0, flash: false, shotNow: null, live: {}, mic: false, cutout: 'off', prop: '' })
  }
}

export const session = new Session()
Object.assign(window, { booth: session })
