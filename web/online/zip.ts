// A zip as any phone and computer opens it, whose files are laid in as they are: films do not get smaller (SRV-102). Written and read a piece at a time; no file of it, nor all of it, may be 4 GB.

/** What of ours in it is no film: all the rest, for a program (along.ts). */
export const DATA = 'pacer.json'
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; return c >>> 0 })
async function crcOf(b: Blob): Promise<number> {
  let c = 0xffffffff
  for (const r = b.stream().getReader(); ;) { const { done, value } = await r.read(); if (done) return (c ^ 0xffffffff) >>> 0; for (let i = 0; i < value.length; i++) c = CRC[(c ^ value[i]!) & 255]! ^ (c >>> 8) }
}
const LOCAL = 0x04034b50, ENTRY = 0x02014b50, END = 0x06054b50, UTF8 = 0x800
/** `at`: the moment that each file is said to be of. */
export async function zip(files: readonly { name: string; body: Blob }[], at = new Date()): Promise<Blob> {
  const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1), day = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate(), parts: BlobPart[] = [], list: BlobPart[] = []
  let off = 0, size = 0
  for (const { name, body } of files) {
    const n = new TextEncoder().encode(name), crc = await crcOf(body)
    const head = (sig: number, extra: number): DataView<ArrayBuffer> => {
      const v = new DataView(new ArrayBuffer(extra ? 46 : 30)), o = extra ? 6 : 4
      v.setUint32(0, sig, true); if (extra) v.setUint16(4, 20, true)
      v.setUint16(o, 20, true); v.setUint16(o + 2, UTF8, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, day, true)
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, body.size, true); v.setUint32(o + 18, body.size, true); v.setUint16(o + 22, n.length, true)
      return v
    }
    const e = head(ENTRY, 1)
    e.setUint32(42, off, true)
    parts.push(head(LOCAL, 0), n, body)
    list.push(e, n)
    off += 30 + n.length + body.size
    size += 46 + n.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, END, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, off, true)
  return new Blob([...parts, ...list, end], { type: 'application/zip' })
}
/** The most one file of it may be, whatever it says of itself: a film is 100 MB. A thousandth of that, pressed, else fills all the memory there is (SRV-102). */
const MOST = 512e6
/** No more than it says it is, nor than there may be. */
function upTo(size: number): TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>> {
  let n = 0
  return new TransformStream({ transform(part, to) { if ((n += part.length) > size) to.error(new Error('larger than it says')); else to.enqueue(part) } })
}
/** The files of one that `zip` made, or that a phone made anew of it: also those it pressed. Null: no zip. */
export async function unzip(z: Blob): Promise<Map<string, (most?: number) => Promise<Blob>> | null> {
  const from = Math.max(0, z.size - 65_557), tail = new DataView(await z.slice(from).arrayBuffer())
  let i = tail.byteLength - 22
  while (i >= 0 && tail.getUint32(i, true) !== END) i--
  if (i < 0) return null
  const n = tail.getUint16(i + 10, true), at = tail.getUint32(i + 16, true), list = new DataView(await z.slice(at, at + tail.getUint32(i + 12, true)).arrayBuffer()), out = new Map<string, (most?: number) => Promise<Blob>>()
  for (let k = 0, o = 0; k < n && o + 46 <= list.byteLength && list.getUint32(o, true) === ENTRY; k++) {
    const how = list.getUint16(o + 10, true), size = list.getUint32(o + 20, true), whole = list.getUint32(o + 24, true), l = list.getUint16(o + 28, true), off = list.getUint32(o + 42, true), name = new TextDecoder().decode(new Uint8Array(list.buffer, o + 46, l))
    out.set(name, async (most = MOST) => {
      const h = new DataView(await z.slice(off, off + 30).arrayBuffer()), begin = off + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = z.slice(begin, begin + size)
      return how === 0 ? b : new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(upTo(Math.min(whole, most)))).blob()
    })
    o += 46 + l + list.getUint16(o + 30, true) + list.getUint16(o + 32, true)
  }
  return out
}
