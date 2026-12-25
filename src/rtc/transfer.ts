/** Sends photos over a data channel in small pieces, and rebuilds them on the other side. */
export const CHUNK = 16 * 1024
const MAX_PHOTO = 24 * 1024 * 1024

export interface PhotoHeader {
  k: 'photo'
  shoot: string
  owner: string
  index: number
  take: number
  photoSize: number
  maskSize: number
}
export interface Photo { shoot: string; owner: string; index: number; take: number; photo: Blob; mask: Blob | null }
export const photoKey = (p: { shoot: string; owner: string; index: number; take: number }) =>
  `${p.shoot}/${p.owner}/${p.index}/${p.take}`

type Channel = Pick<RTCDataChannel, 'send' | 'bufferedAmount' | 'readyState'>

export async function sendPhoto(channel: Channel, p: Photo, wait = () => new Promise((r) => setTimeout(r, 15))) {
  const header: PhotoHeader = {
    k: 'photo', shoot: p.shoot, owner: p.owner, index: p.index, take: p.take,
    photoSize: p.photo.size, maskSize: p.mask?.size ?? 0,
  }
  const body = new Uint8Array(await new Blob(p.mask ? [p.photo, p.mask] : [p.photo]).arrayBuffer())
  if (channel.readyState !== 'open') return false
  channel.send(JSON.stringify(header))
  for (let i = 0; i < body.length; i += CHUNK) {
    while (channel.bufferedAmount > 1024 * 1024 && channel.readyState === 'open') await wait()
    if (channel.readyState !== 'open') return false
    channel.send(body.slice(i, i + CHUNK))
  }
  return true
}

export class PhotoReceiver {
  private header: PhotoHeader | null = null
  private parts: Uint8Array<ArrayBuffer>[] = []
  private got = 0

  begin(raw: Record<string, unknown>) {
    const h = raw as unknown as PhotoHeader
    const ok = [h.photoSize, h.maskSize, h.index, h.take].every((n) => Number.isInteger(n) && n >= 0)
      && h.photoSize > 0 && h.photoSize + h.maskSize <= MAX_PHOTO
      && typeof h.shoot === 'string' && typeof h.owner === 'string'
    this.header = ok ? h : null
    this.parts = []
    this.got = 0
  }

  push(data: ArrayBuffer): Photo | null {
    const h = this.header
    if (!h) return null
    this.parts.push(new Uint8Array(data))
    this.got += data.byteLength
    const total = h.photoSize + h.maskSize
    if (this.got < total) return null
    this.header = null
    if (this.got > total) return null
    const all = new Blob(this.parts)
    this.parts = []
    return {
      shoot: h.shoot, owner: h.owner, index: h.index, take: h.take,
      photo: all.slice(0, h.photoSize, 'image/jpeg'),
      mask: h.maskSize ? all.slice(h.photoSize, total, 'image/png') : null,
    }
  }
}
