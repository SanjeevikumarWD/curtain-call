import type { ImageSegmenter } from '@mediapipe/tasks-vision'
import loaderUrl from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import binaryUrl from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'

const SIZE = 256

const queue = new Int32Array(SIZE * SIZE)
const reached = new Uint8Array(SIZE * SIZE)
/** Bright logos and shiny shirts can fool the model. Anything the room cannot reach from outside is still the person. */
export function fillHoles(mask: Uint8ClampedArray, size = SIZE) {
  reached.fill(0)
  let head = 0, tail = 0
  const visit = (i: number) => { if (!reached[i] && mask[i] < 128) { reached[i] = 1; queue[tail++] = i } }
  for (let k = 0; k < size; k++) { visit(k); visit(k * size); visit(k * size + size - 1) } // top and sides, never the floor
  while (head < tail) {
    const i = queue[head++], x = i % size
    if (x > 0) visit(i - 1)
    if (x < size - 1) visit(i + 1)
    if (i >= size) visit(i - size)
    if (i < size * (size - 1)) visit(i + size)
  }
  for (let i = 0; i < size * size; i++) if (!reached[i]) mask[i] = Math.max(mask[i], 235)
}

/** Finds the person in a frame. Runs entirely on this device. */
export class Cutout {
  private segmenter: ImageSegmenter
  private input = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE })
  private inputCtx = this.input.getContext('2d', { willReadFrequently: true })!
  private previous: Float32Array | null = null
  private lastTime = 0
  private solid = new Uint8ClampedArray(SIZE * SIZE)
  /** Grey mask, 256x256, stretched over the whole frame. */
  readonly mask = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE })
  private maskCtx = this.mask.getContext('2d', { willReadFrequently: true })!
  private pixels = this.maskCtx.createImageData(SIZE, SIZE)

  private constructor(segmenter: ImageSegmenter) { this.segmenter = segmenter }

  static async load(): Promise<Cutout> {
    const { ImageSegmenter } = await import('@mediapipe/tasks-vision')
    const files = { wasmLoaderPath: loaderUrl, wasmBinaryPath: binaryUrl }
    // CPU on purpose: just as quick for this small model, no 3-second freeze while shaders
    // compile, and it never queues behind the live glass on the graphics card.
    return new Cutout(await ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/models/selfie_segmenter.tflite', delegate: 'CPU' },
      runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
    }))
  }

  /** Blends a little of the previous frame in, to calm flicker. */
  update(source: CanvasImageSource): HTMLCanvasElement {
    this.inputCtx.drawImage(source, 0, 0, SIZE, SIZE)
    this.lastTime = Math.max(this.lastTime + 1, performance.now())
    this.segmenter.segmentForVideo(this.input, this.lastTime, (result) => {
      const masks = result.confidenceMasks
      if (!masks?.length) return
      // One-class models give the person directly; multi-class ones give the background first.
      const values = masks[0].getAsFloat32Array()
      const invert = masks.length > 1
      const old = this.previous
      const next = new Float32Array(values.length)
      const px = this.pixels.data
      const solid = this.solid
      for (let i = 0; i < values.length; i++) {
        let v = invert ? 1 - values[i] : values[i]
        if (old) v = v * 0.65 + old[i] * 0.35
        next[i] = v
        solid[i] = Math.min(255, Math.max(0, ((v - 0.12) / 0.5) * 255))
      }
      fillHoles(solid)
      for (let i = 0; i < solid.length; i++) {
        px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = solid[i]
        px[i * 4 + 3] = 255
      }
      this.previous = next
      this.maskCtx.putImageData(this.pixels, 0, 0)
    })
    return this.mask
  }

  /** Where the person sits in the frame: head-centre x and top of head, both 0-1. */
  locate(): { cx: number; top: number } | null {
    const m = this.previous
    if (!m) return null
    let top = -1
    for (let y = 0; y < SIZE && top < 0; y++) {
      let n = 0
      for (let x = 0; x < SIZE; x++) if (m[y * SIZE + x] > 0.6) n++
      if (n > SIZE * 0.04) top = y
    }
    if (top < 0 || top > SIZE * 0.85) return null
    let sum = 0, count = 0
    for (let y = top; y < Math.min(SIZE, top + SIZE * 0.25); y++) {
      for (let x = 0; x < SIZE; x++) if (m[y * SIZE + x] > 0.6) { sum += x; count++ }
    }
    return { cx: sum / count / SIZE, top: top / SIZE }
  }

  close() { this.segmenter.close() }
}
