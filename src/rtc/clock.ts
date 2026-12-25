export interface ClockSample { sent: number; received: number; server: number }

export const localNow = () => performance.timeOrigin + performance.now()

/** The quickest round trip has the least room for error, so trust that one. */
export function offsetFrom(samples: ClockSample[]): number {
  if (!samples.length) return 0
  const best = samples.reduce((a, b) => (b.received - b.sent < a.received - a.sent ? b : a))
  return best.server - (best.sent + best.received) / 2
}

export class Clock {
  private samples: ClockSample[] = []
  offset = 0
  add(sent: number, server: number, received = localNow()) {
    this.samples = [...this.samples.slice(-19), { sent, server, received }]
    this.offset = offsetFrom(this.samples)
  }
  reset() { this.samples = [] }
  /** Milliseconds from now until a moment on the server's clock. */
  until(serverTime: number) { return serverTime - this.offset - localNow() }
}
