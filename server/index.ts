import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer, type IncomingMessage } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { WebSocketServer } from 'ws'
import { clientMessage, type ServerMessage } from '../shared/protocol.ts'
import { Rooms, type Connection } from './rooms.ts'
import { iceServers } from './turn.ts'

const PORT = Number(process.env.PORT ?? 8787)
const DIST = resolve(import.meta.dirname, '../dist')
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.tflite': 'application/octet-stream', '.json': 'application/json',
}
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(self), microphone=(self)',
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval' blob:", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:", "media-src 'self' blob:", "font-src 'self' data:", "connect-src 'self' blob: data: ws: wss:",
    "worker-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'",
  ].join('; '),
}

const server = createServer(async (req, res) => {
  const path = decodeURIComponentSafe(new URL(req.url ?? '/', 'http://x').pathname)
  if (path === '/health') return void res.writeHead(200).end('ok')
  if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end()

  let file = normalize(join(DIST, path))
  if (file !== DIST && !file.startsWith(DIST + sep)) return void res.writeHead(404).end()
  let info = await stat(file).catch(() => null)
  if (!info?.isFile()) {
    if (extname(path)) return void res.writeHead(404, HEADERS).end('Not found')
    file = join(DIST, 'index.html') // room links such as /ABC234
    info = await stat(file).catch(() => null)
    if (!info) return void res.writeHead(503).end('Run "npm run build" first.')
  }
  const type = TYPES[extname(file)] ?? 'application/octet-stream'
  const small = /\bbr\b/.test(String(req.headers['accept-encoding'])) ? await stat(`${file}.br`).catch(() => null) : null
  if (small) { file += '.br'; info = small }
  res.writeHead(200, {
    ...HEADERS,
    ...(small && { 'Content-Encoding': 'br' }),
    Vary: 'Accept-Encoding',
    'Content-Type': type,
    'Content-Length': info.size,
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  if (req.method === 'HEAD') return void res.end()
  createReadStream(file).on('error', () => res.destroy()).pipe(res)
})

function decodeURIComponentSafe(s: string) {
  try { return decodeURIComponent(s) } catch { return '/' }
}

/** Set TRUST_PROXY=1 behind a host's load balancer, so limits apply per visitor. */
function addressOf(req: IncomingMessage) {
  const forwarded = process.env.TRUST_PROXY && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim()
  return forwarded || req.socket.remoteAddress || '?'
}

// Room codes must not be guessable by brute force.
const attempts = new Map<string, number>()
setInterval(() => attempts.clear(), 60_000).unref()
const ATTEMPTS_PER_MINUTE = Number(process.env.ATTEMPTS_PER_MINUTE ?? 30)

const rooms = new Rooms()
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 })

wss.on('connection', (ws, req) => {
  const address = addressOf(req)
  let conn: Connection | null = null
  let entering = false
  let alive = true
  let budget = 300
  const send = (m: ServerMessage) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)) }

  const refill = setInterval(() => { budget = 300 }, 5000)
  const heartbeat = setInterval(() => {
    if (!alive) return ws.terminate()
    alive = false
    ws.ping()
  }, 15_000)
  ws.on('pong', () => { alive = true })
  ws.on('error', () => ws.terminate())

  ws.on('message', async (raw) => {
    if (--budget < 0) return ws.close(1008, 'Too many messages')
    let msg
    try { msg = clientMessage.parse(JSON.parse(String(raw))) } catch { return send({ t: 'error', code: 'bad-message' }) }

    if (msg.t === 'ping') return send({ t: 'pong', c: msg.c, s: Date.now() })
    if (conn) return rooms.handle(conn, msg)
    if (entering || (msg.t !== 'create' && msg.t !== 'join')) return

    const tries = (attempts.get(address) ?? 0) + 1
    attempts.set(address, tries)
    if (tries > ATTEMPTS_PER_MINUTE) return send({ t: 'error', code: 'slow-down' })

    entering = true
    const ice = await iceServers()
    entering = false
    if (ws.readyState !== ws.OPEN) return
    const result = msg.t === 'create' ? rooms.create(msg.name, send) : rooms.join(msg.code, msg.name, msg.token, send)
    if (typeof result === 'string') return send({ t: 'error', code: result })
    conn = result
    send({ t: 'joined', you: conn.seat.member.id, token: conn.seat.token, room: conn.room.state, ice })
    rooms.broadcast(conn.room)
  })

  ws.on('close', () => {
    clearInterval(refill)
    clearInterval(heartbeat)
    if (conn) rooms.disconnect(conn)
  })
})

server.listen(PORT, () => console.log(`Booth open on http://localhost:${PORT}`))
