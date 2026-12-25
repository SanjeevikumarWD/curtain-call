import { createHmac } from 'node:crypto'

const STUN: RTCIceServer = { urls: 'stun:stun.cloudflare.com:3478' }
const TTL = 6 * 60 * 60

/**
 * Relay credentials for people whose networks block direct connections.
 * Cloudflare: TURN_KEY_ID + TURN_KEY_API_TOKEN. Own coturn: TURN_URLS + TURN_SECRET.
 */
export async function iceServers(env = process.env): Promise<RTCIceServer[]> {
  if (env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN) {
    try {
      const res = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ttl: TTL }),
          signal: AbortSignal.timeout(4000),
        },
      )
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const body = (await res.json()) as { iceServers: RTCIceServer | RTCIceServer[] }
      return [body.iceServers].flat()
    } catch (err) {
      console.error('TURN credentials failed, falling back to STUN only:', (err as Error).message)
    }
  } else if (env.TURN_URLS && env.TURN_SECRET) {
    const username = `${Math.floor(Date.now() / 1000) + TTL}:booth`
    const credential = createHmac('sha1', env.TURN_SECRET).update(username).digest('base64')
    return [STUN, { urls: env.TURN_URLS.split(',').map((u) => u.trim()), username, credential }]
  }
  return [STUN]
}
