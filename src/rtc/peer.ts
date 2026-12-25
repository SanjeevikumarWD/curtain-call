import { dropVideo, hiddenVideo } from '../camera/camera'
import { PhotoReceiver, sendPhoto, type Photo } from './transfer'

type Signal = { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit | null }

export interface PeerEvents {
  signal(data: Signal): void
  photo(photo: Photo): void
  open(): void
  have(keys: string[]): void
  /** The other side says whether it is sending a packed cutout or a plain camera. */
  change(): void
  /** Reactions and stickers. */
  other(msg: Record<string, unknown>): void
}

/** One direct link to one friend. Media slots are fixed up front, so nothing is ever renegotiated. */
export class Peer {
  readonly id: string
  readonly epoch: number
  private pc: RTCPeerConnection
  private channel: RTCDataChannel
  private polite: boolean
  private queue: RTCIceCandidateInit[] = []
  private receiver = new PhotoReceiver()
  private sending: Promise<unknown> = Promise.resolve()
  private events: PeerEvents
  private videoSender: RTCRtpSender | null = null
  private audioSender: RTCRtpSender | null = null
  private video: MediaStreamTrack | null
  private audio: MediaStreamTrack | null
  private audioEl = new Audio()
  private chain: Promise<unknown> = Promise.resolve()
  private packed: boolean
  videoEl: HTMLVideoElement | null = null
  remotePacked = false
  live = false

  constructor(o: {
    id: string; epoch: number; offers: boolean; ice: RTCIceServer[]; relayOnly: boolean
    video: MediaStreamTrack | null; audio: MediaStreamTrack | null; packed: boolean; events: PeerEvents
  }) {
    this.id = o.id
    this.epoch = o.epoch
    this.polite = !o.offers
    this.events = o.events
    this.video = o.video
    this.audio = o.audio
    this.packed = o.packed
    this.pc = new RTCPeerConnection({ iceServers: o.ice, iceTransportPolicy: o.relayOnly ? 'relay' : 'all' })
    this.channel = this.pc.createDataChannel('booth', { negotiated: true, id: 0 })
    this.channel.binaryType = 'arraybuffer'
    this.channel.onopen = () => { this.tellPacked(); this.events.open() }
    this.channel.onmessage = (e) => this.receive(e.data)
    this.pc.onicecandidate = (e) => this.events.signal({ ice: e.candidate?.toJSON() ?? null })
    this.pc.ontrack = (e) => {
      if (e.track.kind === 'video') {
        dropVideo(this.videoEl)
        this.videoEl = hiddenVideo(new MediaStream([e.track]))
      } else {
        this.audioEl.srcObject = new MediaStream([e.track])
        this.audioEl.autoplay = true
        void this.audioEl.play().catch(() => {})
      }
      this.events.change()
    }
    this.pc.onconnectionstatechange = () => {
      this.live = this.pc.connectionState === 'connected'
      if (this.pc.connectionState === 'failed' && !this.polite) void this.offer(true)
      this.events.change()
    }
    if (o.offers) {
      this.videoSender = this.pc.addTransceiver('video', { direction: 'sendrecv' }).sender
      this.audioSender = this.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender
      void this.attach()
      void this.offer()
    }
  }

  private async attach() {
    await this.videoSender?.replaceTrack(this.video)
    await this.audioSender?.replaceTrack(this.audio)
    await this.limit()
  }

  /** Live video only fills a small window, because sharp photos travel separately. So keep it light. */
  private async limit() {
    const params = this.videoSender?.getParameters()
    if (!params?.encodings?.length) return
    const { width = 0, height = 0 } = this.video?.getSettings() ?? {}
    Object.assign(params.encodings[0], {
      maxBitrate: 1_500_000, maxFramerate: 24,
      scaleResolutionDownBy: this.packed ? 1 : Math.max(1, Math.min(width, height) / 480),
    })
    await this.videoSender!.setParameters(params).catch(() => {})
  }

  private async offer(restart = false) {
    await this.pc.setLocalDescription(await this.pc.createOffer({ iceRestart: restart }))
    this.events.signal({ sdp: this.pc.localDescription! })
  }

  accept(data: unknown) {
    this.chain = this.chain.then(() => this.apply(data as Signal)).catch((e) => console.warn('Signal ignored', e))
  }

  private async apply({ sdp, ice }: Signal) {
    if (sdp) {
      await this.pc.setRemoteDescription(sdp)
      for (const c of this.queue.splice(0)) await this.pc.addIceCandidate(c)
      if (sdp.type === 'offer') {
        for (const t of this.pc.getTransceivers()) {
          t.direction = 'sendrecv'
          if (t.receiver.track.kind === 'video') this.videoSender = t.sender
          else this.audioSender = t.sender
        }
        await this.attach()
        await this.pc.setLocalDescription(await this.pc.createAnswer())
        this.events.signal({ sdp: this.pc.localDescription! })
      }
    } else if (ice) {
      if (this.pc.remoteDescription) await this.pc.addIceCandidate(ice)
      else this.queue.push(ice)
    }
  }

  setVideo(track: MediaStreamTrack | null, packed: boolean) {
    this.video = track
    this.packed = packed
    void this.videoSender?.replaceTrack(track).then(() => { this.tellPacked(); return this.limit() })
  }

  setAudio(track: MediaStreamTrack | null) {
    this.audio = track
    void this.audioSender?.replaceTrack(track)
  }

  private tellPacked() { this.sendJson({ k: 'packed', on: this.packed }) }

  sendJson(value: unknown) {
    // Queued behind photos, because a photo's pieces must arrive in one unbroken run.
    this.sending = this.sending.then(() => { if (this.channel.readyState === 'open') this.channel.send(JSON.stringify(value)) }).catch(() => {})
  }

  sendPhoto(photo: Photo) {
    this.sending = this.sending.then(() => sendPhoto(this.channel, photo)).catch((e) => console.warn('Photo not sent', e))
  }

  private receive(data: string | ArrayBuffer) {
    if (typeof data !== 'string') {
      const photo = this.receiver.push(data)
      if (photo) this.events.photo(photo)
      return
    }
    let msg: Record<string, unknown>
    try { msg = JSON.parse(data) } catch { return }
    if (msg.k === 'photo') this.receiver.begin(msg)
    else if (msg.k === 'packed') { this.remotePacked = msg.on === true; this.events.change() }
    else if (msg.k === 'have' && Array.isArray(msg.keys)) this.events.have(msg.keys.map(String))
    else this.events.other(msg)
  }

  close() {
    this.pc.onconnectionstatechange = null
    this.pc.close()
    dropVideo(this.videoEl)
    this.audioEl.srcObject = null
  }
}
