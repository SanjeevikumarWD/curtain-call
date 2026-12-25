// Packs python/server.py and the built app into booth.py, one file that runs anywhere Python does.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { BACKDROP_IDS, DEFAULTS, FILM_IDS, SHOTS } from '../shared/protocol.ts'

const { version } = JSON.parse(readFileSync('node_modules/@mediapipe/tasks-vision/package.json', 'utf8'))
const cdn = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${version}/wasm/`
const models = 'https://storage.googleapis.com/mediapipe-models/'

const engine = {}
const packed = []
const addEngine = (path, url) => {
  engine[path] = [url, createHash('sha256').update(readFileSync(`dist${path}`)).digest('hex')]
}
for (const f of readdirSync('dist/assets')) {
  const wasm = /^(vision_wasm_internal)-[\w-]+\.(js|wasm)$/.exec(f)
  if (wasm) addEngine(`/assets/${f}`, `${cdn}${wasm[1]}.${wasm[2]}`)
  // Browsers fall back to a system font for the few letters outside the Latin set.
  else if (/\.(js|css)$/.test(f) || /-latin-(wght|\d+)-normal-.*\.woff2$/.test(f)) packed.push(`/assets/${f}`)
}
addEngine('/models/selfie_segmenter.tflite', `${models}image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite`)
addEngine('/models/face_detector.tflite', `${models}face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite`)
packed.push('/index.html', '/icon.svg')

const bodies = packed.map((p) => readFileSync(`dist${p}`))
const index = Buffer.from(JSON.stringify(packed.map((p, i) => [p, bodies[i].length])))
const size = Buffer.alloc(4)
size.writeUInt32BE(index.length)
const app = deflateSync(Buffer.concat([size, index, ...bodies]), { level: 9 }).toString('base64')

const assets = `# The cutout engine: where to download it, and the exact version expected.
ENGINE = ${JSON.stringify(engine, null, 4)}

# The booth's screens, styles and fonts, compressed. Made by scripts/single-file.mjs.
APP = """
${app.match(/.{1,160}/g).join('\n')}
"""`
const shared = JSON.stringify({ films: FILM_IDS, backdrops: BACKDROP_IDS, shots: SHOTS, defaults: DEFAULTS })
const source = readFileSync('python/server.py', 'utf8').replaceAll('\r\n', '\n').replace('#SHARED#', () => shared)
writeFileSync('booth.py', source.replace('#ASSETS#', () => assets))
console.log(`booth.py: ${Math.round(readFileSync('booth.py').length / 1024)} KB, ${packed.length} files inside`)
