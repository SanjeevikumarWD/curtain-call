/** Small mechanical noises, made on the spot so there is nothing to download. */
let ctx: AudioContext | null = null
let on = localStorage.getItem('booth-sound') !== 'off'

function burst(at: number, length: number, freq: number, q: number, gain: number) {
  const buffer = ctx!.createBuffer(1, Math.ceil(ctx!.sampleRate * length), ctx!.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
  const src = ctx!.createBufferSource()
  src.buffer = buffer
  const filter = Object.assign(ctx!.createBiquadFilter(), { type: 'bandpass' as const })
  filter.frequency.value = freq
  filter.Q.value = q
  const vol = ctx!.createGain()
  vol.gain.value = gain
  src.connect(filter).connect(vol).connect(ctx!.destination)
  src.start(at)
}

function tone(at: number, from: number, to: number, length: number, gain: number) {
  const o = ctx!.createOscillator(), vol = ctx!.createGain()
  o.type = 'triangle'
  o.frequency.setValueAtTime(from, at)
  o.frequency.exponentialRampToValueAtTime(to, at + length)
  vol.gain.setValueAtTime(gain, at)
  vol.gain.exponentialRampToValueAtTime(0.001, at + length)
  o.connect(vol).connect(ctx!.destination)
  o.start(at); o.stop(at + length)
}

const play = (f: (t: number) => void) => { if (on && ctx?.state === 'running') f(ctx.currentTime) }

export const sound = {
  get on() { return on },
  toggle() {
    on = !on
    localStorage.setItem('booth-sound', on ? 'on' : 'off')
    this.unlock()
    return on
  },
  /** Browsers only allow sound after a tap, so call this from one. */
  unlock() { ctx ??= new AudioContext(); void ctx.resume() },
  pop: () => play((t) => tone(t, 520, 880, 0.07, 0.12)),
  stick: () => play((t) => { burst(t, 0.03, 3200, 2, 0.35); tone(t, 300, 620, 0.06, 0.14) }),
  tada: () => play((t) => [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.075, f, f, 0.22, 0.11))),
  tick: () => play((t) => burst(t, 0.05, 1900, 5, 0.7)),
  shutter: () => play((t) => { burst(t, 0.07, 2600, 1.2, 0.9); burst(t + 0.055, 0.12, 900, 1.5, 0.8) }),
  motor: () => play((t) => { for (let i = 0; i < 26; i++) burst(t + i * 0.07, 0.05, 260 + (i % 3) * 40, 3, 0.4) }),
}
