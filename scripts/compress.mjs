// Pre-compresses large files, so the 14 MB cutout engine downloads as about 3 MB.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'
for (const f of readdirSync('dist/assets')) {
  if (!/\.(js|css|wasm)$/.test(f)) continue
  const p = join('dist/assets', f)
  const src = readFileSync(p)
  writeFileSync(`${p}.br`, brotliCompressSync(src, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: src.length } }))
}
