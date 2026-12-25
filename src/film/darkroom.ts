import { BACKDROP_IDS, type BackdropId, type Place, type Settings } from '../../shared/protocol'
import type { Film } from './films'
import { arrange, autoPlace, refit } from '../print/arrange'
import { BACKDROP, FILM, GLOW, PERSON, VERT } from './shaders'

export interface Layer {
  id: string
  source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap
  mask?: HTMLCanvasElement | ImageBitmap | null
  packed: boolean
  mirror: boolean
  /** Still images are uploaded once; live ones every frame. */
  still: boolean
}
export interface Scene {
  style: Settings['style']
  backdrop: BackdropId
  places: Record<string, Place>
  layers: Layer[]
  /** Width / height the places were chosen for, when a print uses another shape. */
  aspect?: number
}

type Program = { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }
type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }
type RGB = [number, number, number]

const SHADERS = { person: PERSON, backdrop: BACKDROP, glow: GLOW, film: FILM }

const sizeOf = (s: Layer['source']): [number, number] =>
  s instanceof HTMLVideoElement ? [s.videoWidth, s.videoHeight] : [s.width, s.height]

export function frameAspect(l: Layer) {
  const [w, h] = sizeOf(l.source)
  return l.packed ? w / (h * 0.49) : w / h
}

/** Renders a scene and develops it on film. The live glass and the final print both use this class. */
export class Darkroom {
  readonly canvas = document.createElement('canvas')
  private gl: WebGL2RenderingContext
  private compiled: Partial<Record<keyof typeof SHADERS, Program>> = {}
  private targets: Record<string, Target> = {}
  private textures = new Map<string, WebGLTexture>()
  private stills = new Map<object, WebGLTexture>()
  private gains = new Map<string, { gain: RGB; at: number }>()
  private probe = Object.assign(document.createElement('canvas'), { width: 24, height: 24 })
  private probeCtx = this.probe.getContext('2d', { willReadFrequently: true })!

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('This browser cannot develop film (WebGL 2 is missing)')
    this.gl = gl
    this.setup()
    this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.targets = {}
      this.textures.clear()
      this.stills.clear()
      this.setup()
    })
  }

  private setup() {
    this.gl.bindVertexArray(this.gl.createVertexArray())
    this.compiled = {}
  }

  /** Compiled on first use, because compiling can take most of a second on some machines. */
  private program(name: keyof typeof SHADERS) { return (this.compiled[name] ??= this.compile(SHADERS[name])) }

  private compile(fragment: string): Program {
    const { gl } = this
    const program = gl.createProgram()!
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, code)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader failed')
      }
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    const cache = new Map<string, WebGLUniformLocation | null>()
    return {
      program,
      at: (n) => { if (!cache.has(n)) cache.set(n, gl.getUniformLocation(program, n)); return cache.get(n)! },
    }
  }

  private makeTexture() {
    const { gl } = this
    const tex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    return tex
  }

  private target(name: string, w: number, h: number): Target {
    const { gl } = this
    const old = this.targets[name]
    if (old?.w === w && old.h === h) return old
    if (old) { gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fbo) }
    const tex = this.makeTexture()
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    const fbo = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    return (this.targets[name] = { tex, fbo, w, h })
  }

  private upload(key: string, source: TexImageSource, still: boolean) {
    const { gl } = this
    let tex = still ? this.stills.get(source) : this.textures.get(key)
    if (tex && still) return tex
    if (!tex) {
      tex = this.makeTexture()
      if (still) {
        this.stills.set(source, tex)
        // Keep video memory bounded on phones.
        if (this.stills.size > 24) {
          const [oldest, t] = this.stills.entries().next().value!
          gl.deleteTexture(t)
          this.stills.delete(oldest)
        }
      } else this.textures.set(key, tex)
    }
    // Load on a spare unit, so a new mask never replaces the photo already waiting on unit 0.
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    return tex
  }

  private bind(unit: number, tex: WebGLTexture, p: Program, name: string) {
    const { gl } = this
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform1i(p.at(name), unit)
  }

  private begin(p: Program, target: Target | null, w: number, h: number) {
    const { gl } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null)
    gl.viewport(0, 0, w, h)
    gl.useProgram(p.program)
    gl.uniform1f(p.at('uFlip'), target ? 1 : -1)
    gl.uniform4f(p.at('uRect'), 0, 0, 1, 1)
  }

  private quad() { this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4) }

  /**
   * Reads the light in someone's room, not the person: overall colour cast and how bright the
   * brightest areas are. Matching average brightness instead would wrongly lighten darker skin.
   */
  private readLight(l: Layer): { peak: number; cast: RGB } | null {
    const [w, h] = sizeOf(l.source)
    try {
      this.probeCtx.drawImage(l.source, 0, 0, w, l.packed ? h * 0.49 : h, 0, 0, 24, 24)
      const px = this.probeCtx.getImageData(0, 0, 24, 24).data
      const sum: RGB = [0, 0, 0]
      const lum: number[] = []
      for (let i = 0; i < px.length; i += 4) {
        const c = [0, 1, 2].map((k) => (px[i + k] / 255) ** 2.2)
        c.forEach((v, k) => (sum[k] += v))
        lum.push(c[0] * 0.21 + c[1] * 0.72 + c[2] * 0.07)
      }
      lum.sort((a, b) => a - b)
      const mean = (sum[0] + sum[1] + sum[2]) / 3 || 1e-3
      return { peak: Math.max(0.05, lum[Math.floor(lum.length * 0.95)]), cast: sum.map((v) => v / mean) as RGB }
    } catch { return null }
  }

  private gainFor(l: Layer): RGB {
    const now = performance.now()
    const known = this.gains.get(l.id)
    if (known && !l.still && now - known.at < 600) return known.gain
    const light = this.readLight(l)
    if (!light) return known?.gain ?? [1, 1, 1]
    const level = Math.min(1.7, Math.max(0.7, (0.62 / light.peak) ** 0.5))
    let gain = light.cast.map((c) => level * Math.min(1.25, Math.max(0.8, (1 / Math.max(c, 0.2)) ** 0.4))) as RGB
    if (known && !l.still) gain = gain.map((g, i) => known.gain[i] * 0.8 + g * 0.2) as RGB
    if (!l.still) this.gains.set(l.id, { gain, at: now })
    return gain
  }

  private drawPeople(scene: Scene, target: Target, aspect: number) {
    const { gl } = this
    const p = this.program('person')
    const layers = scene.layers.filter((l) => sizeOf(l.source)[0] > 0)
    this.begin(p, target, target.w, target.h)
    const tiles = arrange(layers.length, aspect, (scene.style === 'split' ? 0.008 : 0))

    layers.forEach((l, i) => {
      const own = frameAspect(l)
      this.bind(0, this.upload(l.id, l.source, l.still), p, 'uTex')
      this.bind(1, l.mask ? this.upload(l.id + ':mask', l.mask, l.still) : this.upload('blank', this.blank, true), p, 'uMask')
      gl.uniform1i(p.at('uPacked'), +l.packed)
      gl.uniform1i(p.at('uMirror'), +l.mirror)
      gl.uniform1f(p.at('uAspect'), own)
      const hasMask = l.packed || !!l.mask
      if (scene.style === 'split' || !hasMask) {
        // Someone whose cutout is not ready yet still shows, in a tile, instead of vanishing.
        const t = tiles[i]
        const tileAspect = (t.w * aspect) / t.h
        const cw = Math.min(1, tileAspect / own), ch = Math.min(1, own / tileAspect)
        gl.uniform1i(p.at('uMode'), 0)
        gl.uniform4f(p.at('uCrop'), (1 - cw) / 2, (1 - ch) * 0.4, cw, ch)
        gl.uniform3f(p.at('uGain'), 1, 1, 1)
        gl.uniform4f(p.at('uRect'), t.x, t.y, t.w, t.h)
        this.quad()
        return
      }
      const place = refit(scene.places[l.id] ?? autoPlace(i, layers.length, null), scene.aspect ?? aspect, aspect)
      const h = place.s, w = (place.s * own) / aspect
      const x = place.x - w / 2, y = place.y - h
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      gl.uniform1i(p.at('uMode'), 2)
      gl.uniform4f(p.at('uRect'), x + 0.02, y + 0.018, w, h)
      this.quad()
      gl.uniform1i(p.at('uMode'), 1)
      gl.uniform3f(p.at('uGain'), ...this.gainFor(l))
      gl.uniform4f(p.at('uRect'), x, y, w, h)
      this.quad()
      gl.disable(gl.BLEND)
    })
  }

  private drawBackdrop(kind: BackdropId, target: Target | null, w: number, h: number) {
    const p = this.program('backdrop')
    this.begin(p, target, w, h)
    this.gl.uniform1i(p.at('uKind'), BACKDROP_IDS.indexOf(kind))
    this.gl.uniform1f(p.at('uAspect'), w / h)
    this.quad()
  }

  /** Just the cloth, for the curtain on the front of the booth. */
  cloth(kind: BackdropId, w: number, h: number) {
    this.canvas.width = w
    this.canvas.height = h
    this.drawBackdrop(kind, null, w, h)
    return this.canvas
  }

  private blank = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })

  render(scene: Scene, film: Film, intensity: number, w: number, h: number, seed = 0.37): HTMLCanvasElement {
    const { gl, canvas } = this
    if (gl.isContextLost()) return canvas
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    const aspect = w / h

    const base = this.target(w <= 216 ? 'thumb' : 'scene', w, h)
    if (scene.style === 'scene') this.drawBackdrop(scene.backdrop, base, w, h)
    else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, base.fbo)
      gl.clearColor(1, 1, 1, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    this.drawPeople(scene, base, aspect)

    // The glow is always worked out at one size, so a preview and a print scatter light equally.
    const glow = this.program('glow')
    const gw = 264, gh = Math.round(264 / aspect)
    let from = base
    for (let i = 0; i < 6; i++) {
      const to = this.target(i % 2 ? 'glowB' : 'glowA', gw, gh)
      const spread = 1 + (i >> 1) * 1.2
      this.begin(glow, to, gw, gh)
      this.bind(0, from.tex, glow, 'uTex')
      gl.uniform1i(glow.at('uPick'), +(i === 0))
      gl.uniform2f(glow.at('uStep'), i % 2 ? 0 : spread / gw, i % 2 ? spread / gh : 0)
      this.quad()
      from = to
    }

    const p = this.program('film')
    this.begin(p, null, w, h)
    this.bind(0, base.tex, p, 'uTex')
    this.bind(1, from.tex, p, 'uGlow')
    const f = (n: string, v: number) => gl.uniform1f(p.at(n), v)
    const v3 = (n: string, v: RGB) => gl.uniform3f(p.at(n), ...v)
    gl.uniform1i(p.at('uMono'), +!!film.mono)
    v3('uMix', film.mono ?? [0, 0, 0]); v3('uBalance', film.balance); v3('uHalo', film.halo)
    v3('uBlack', film.black); v3('uMid', film.mid); v3('uWhite', film.white)
    f('uAspect', aspect); f('uSeed', seed); f('uIntensity', intensity)
    f('uExposure', film.exposure); f('uSaturation', film.saturation); f('uCrosstalk', film.crosstalk)
    f('uContrast', film.contrast); f('uPivot', film.pivot); f('uHalation', film.halation); f('uFlash', film.flash)
    f('uVignette', film.vignette); f('uGrain', film.grain); f('uGrainSize', film.grainSize)
    f('uSplit', film.split ?? 0); f('uLeak', film.leak ?? 0)
    gl.uniform1i(p.at('uFx'), film.fx ?? 0)
    this.quad()
    return canvas
  }

  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext() }
}
