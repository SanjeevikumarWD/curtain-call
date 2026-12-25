import { hiddenVideo, dropVideo } from './camera'
import { Cutout } from './cutout'
import { Faces } from './faces'
import { wear, type Face } from './props'

/**
 * A packed frame holds colour in the top half and the person mask in the bottom half,
 * so one ordinary video track carries a live cutout. A dark gutter stops the halves
 * bleeding into each other when the video is compressed.
 */
export const PACK = { colour: 0.49, maskTop: 0.51 }
const LONG_SIDE = 640

const FPS = 24

/** The local camera: gives a plain track, a packed track, and sharp mirrored stills. */
export class LocalCamera {
  readonly stream: MediaStream
  readonly video: HTMLVideoElement
  readonly packed = document.createElement('canvas')
  private ctx = this.packed.getContext('2d', { alpha: false })!
  private cutout: Cutout | null = null
  private loading: Promise<Cutout> | null = null
  private timer = 0
  private packedStream: MediaStream | null = null
  /** The camera with a face prop drawn on, for own frames. Not mirrored, like the camera itself. */
  readonly dressed = document.createElement('canvas')
  private dressedCtx = this.dressed.getContext('2d', { alpha: false })!
  private dressedStream: MediaStream | null = null
  private faces: Faces | null = null
  private facesLoading: Promise<Faces> | null = null
  private seen: Face[] = []
  private beat = 0
  private mode: 'raw' | 'dressed' | 'packed' = 'raw'
  prop = ''
  /** Rolling cost of one cutout frame, used to slow down on weak devices. */
  cost = 0
  onSlow: (() => void) | null = null
  private slowFrames = 0
  /** True once at least one cutout frame has been drawn. */
  hasPacked = false

  constructor(stream: MediaStream) {
    this.stream = stream
    this.video = hiddenVideo(stream)
  }

  get rawTrack() { return this.stream.getVideoTracks()[0] }
  get packing() { return this.timer !== 0 }
  get located() { return this.cutout?.locate() ?? null }

  private load() {
    this.loading ??= Cutout.load().then((c) => (this.cutout = c))
    this.loading.catch(() => { this.loading = null })
    return this.loading
  }

  loadFaces() {
    this.facesLoading ??= Faces.load().then((f) => (this.faces = f))
    this.facesLoading.catch(() => { this.facesLoading = null })
    return this.facesLoading
  }

  async startDressing(): Promise<MediaStreamTrack> {
    await this.loadFaces()
    this.mode = 'dressed'
    if (!this.timer) this.tick()
    this.dressedStream ??= this.dressed.captureStream(FPS)
    return this.dressedStream.getVideoTracks()[0]
  }

  /** Starts sending cutouts and returns the packed track. */
  async startPacking(): Promise<MediaStreamTrack> {
    await this.load()
    this.mode = 'packed'
    if (!this.timer) this.tick()
    this.packedStream ??= this.packed.captureStream(FPS)
    return this.packedStream.getVideoTracks()[0]
  }

  stopPacking() {
    clearTimeout(this.timer)
    this.timer = 0
    this.mode = 'raw'
  }

  private tick = () => {
    const started = performance.now()
    if (this.video.videoWidth) {
      if (this.prop && this.faces && this.beat++ % 2 === 0) this.seen = this.faces.follow(this.video, this.video.videoWidth, this.video.videoHeight)
      if (this.mode === 'packed') this.pack()
      else this.dress()
    }
    const spent = performance.now() - started
    this.cost = this.cost ? this.cost * 0.9 + spent * 0.1 : spent
    if (this.cost > 150) { if (++this.slowFrames === 40) this.onSlow?.() } else this.slowFrames = 0
    // Always leave the page time to breathe between frames.
    this.timer = window.setTimeout(this.tick, Math.max(1000 / FPS - spent, spent * 0.5, 4))
  }

  private dress() {
    const { video, dressed, dressedCtx: ctx } = this
    const k = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight))
    const w = Math.round((video.videoWidth * k) / 2) * 2, h = Math.round((video.videoHeight * k) / 2) * 2
    if (dressed.width !== w || dressed.height !== h) { dressed.width = w; dressed.height = h }
    ctx.drawImage(video, 0, 0, w, h)
    wear(ctx, this.prop, this.seen, w, h)
  }

  private pack() {
    const { video, cutout, packed, ctx } = this
    if (!cutout || !video.videoWidth) return
    const k = Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight))
    const w = Math.round((video.videoWidth * k) / 2) * 2
    const h = Math.round((video.videoHeight * k) / PACK.colour / 2) * 2
    if (packed.width !== w || packed.height !== h) { packed.width = w; packed.height = h }
    ctx.setTransform(-1, 0, 0, 1, w, 0)
    ctx.drawImage(video, 0, 0, w, h * PACK.colour)
    const mask = cutout.update(video)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, h * PACK.colour, w, h)
    ctx.drawImage(mask, 0, h * PACK.maskTop, w, h * PACK.colour)
    if (this.prop) for (const [top, plain] of [[0, false], [h * PACK.maskTop, true]] as const) {
      ctx.save()
      ctx.beginPath(); ctx.rect(0, top, w, h * PACK.colour); ctx.clip()
      ctx.translate(0, top)
      wear(ctx, this.prop, this.seen, w, h * PACK.colour, plain)
      ctx.restore()
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    this.hasPacked = true
  }

  /** Full-resolution mirrored photo of this exact moment, plus its mask in shared scenes. */
  async still(withMask: boolean): Promise<{ photo: Blob; mask: Blob | null }> {
    const { video } = this
    const w = video.videoWidth, h = video.videoHeight
    if (!w) throw new Error('Camera has no picture')
    const frame = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const ctx = frame.getContext('2d')!
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, 0, 0)
    const faces = this.prop && this.faces ? this.faces.find(video, w, h) : []
    const worn = faces.length ? faces : this.prop ? this.seen : []
    let mask: Promise<Blob> | null = null
    if (withMask) {
      // Same orientation and smoothing as the live view, so the photo keeps what people saw.
      const plain = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
      plain.getContext('2d', { willReadFrequently: true })!.drawImage(video, 0, 0, 256, 256)
      wear(ctx, this.prop, worn, w, h)
      const cutout = await this.load()
      const canvas = cutout.update(plain)
      const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height })
      const flip = copy.getContext('2d')!
      flip.translate(copy.width, 0)
      flip.scale(-1, 1)
      flip.drawImage(canvas, 0, 0)
      // The mask is square but the photo is not, so draw the prop in the photo's own measurements.
      flip.scale(copy.width / w, copy.height / h)
      wear(flip, this.prop, worn, w, h, true)
      mask = toBlob(copy, 'image/png')
    } else wear(ctx, this.prop, worn, w, h)
    return { photo: await toBlob(frame, 'image/jpeg', 0.93), mask: await mask }
  }

  stop() {
    this.stopPacking()
    this.stream.getTracks().forEach((t) => t.stop())
    this.packedStream?.getTracks().forEach((t) => t.stop())
    this.dressedStream?.getTracks().forEach((t) => t.stop())
    dropVideo(this.video)
    this.cutout?.close()
  }
}

export function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Could not save image'))), type, quality))
}
