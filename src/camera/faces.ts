import type { FaceDetector } from '@mediapipe/tasks-vision'
import loaderUrl from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import binaryUrl from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'
import type { Face } from './props'

const SIZE = 320

/** Finds eyes, so props know where to sit. Runs entirely on this device and recognises nobody. */
export class Faces {
  private detector: FaceDetector
  private input = document.createElement('canvas')
  private ctx = this.input.getContext('2d', { willReadFrequently: true })!
  private steady: Face[] = []
  private missed = 0

  private constructor(d: FaceDetector) { this.detector = d }

  static async load() {
    const { FaceDetector } = await import('@mediapipe/tasks-vision')
    return new Faces(await FaceDetector.createFromOptions({ wasmLoaderPath: loaderUrl, wasmBinaryPath: binaryUrl }, {
      baseOptions: { modelAssetPath: '/models/face_detector.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: 0.5,
    }))
  }

  /** Faces in this exact picture. */
  find(source: CanvasImageSource, w: number, h: number): Face[] {
    const k = SIZE / Math.max(w, h)
    const iw = Math.round(w * k), ih = Math.round(h * k)
    if (this.input.width !== iw || this.input.height !== ih) { this.input.width = iw; this.input.height = ih }
    this.ctx.drawImage(source, 0, 0, iw, ih)
    return this.detector.detect(this.input).detections.slice(0, 4).map(({ keypoints: [p, q] }) => {
      const [l, r] = p.x < q.x ? [p, q] : [q, p]
      const dx = r.x - l.x, dy = ((r.y - l.y) * h) / w
      return { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, d: Math.hypot(dx, dy), a: Math.atan2(dy, dx) }
    })
  }

  /** The same, smoothed between video frames so props do not jitter or blink out. */
  follow(source: CanvasImageSource, w: number, h: number): Face[] {
    const found = this.find(source, w, h)
    if (!found.length) { if (++this.missed > 8) this.steady = []; return this.steady }
    this.missed = 0
    this.steady = found.map((f) => {
      const old = this.steady.find((o) => Math.hypot(o.x - f.x, o.y - f.y) < f.d * 1.5)
      if (!old) return f
      const k = Math.min(1, 0.35 + (Math.hypot(f.x - old.x, f.y - old.y) / f.d) * 1.6)
      return { x: old.x + (f.x - old.x) * k, y: old.y + (f.y - old.y) * k, d: old.d + (f.d - old.d) * 0.4, a: old.a + (f.a - old.a) * 0.5 }
    })
    return this.steady
  }
}
