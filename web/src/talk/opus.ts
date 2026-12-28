// One voice of Opus in WebM or Ogg, read to its packets and written anew with its length and an index (SRV-96). The two kinds a browser records that are no MP4: a library that knows all of
// Matroska and Ogg was 25 KB of the page for this. What comes may be a stranger's file: a step that does not go on within it ends the reading, and what is no single voice is refused.
/** `at`, ms; `n`: how many of the 48,000 samples a second it is long. */
interface Packet { at: number; n: number; data: Uint8Array }
/** `head`: Opus's own setup. `end`: where the sound ends, ms, which may be within the last packet. */
export interface Voice { head: Uint8Array; packets: Packet[]; end: number }

const no = (why: string): never => { throw new Error(why) }
const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength), says = (b: Uint8Array, at: number, s: string) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0))
/** One channel or two; more have a table of their own behind the 19 bytes. */
const headOf = (b: Uint8Array): Uint8Array => (b.length >= 19 && says(b, 0, 'OpusHead') && !b[18] && (b[9] === 1 || b[9] === 2) ? b.slice(0, 19) : no('not one voice'))
const skipOf = (head: Uint8Array) => viewOf(head).getUint16(10, true)
/** The first byte of a packet says how long its frames are and how many (RFC 6716, 3.1). */
function samplesOf(p: Uint8Array): number {
  const c = p[0]! >> 3, one = c < 12 ? [480, 960, 1920, 2880][c & 3]! : c < 16 ? [480, 960][c & 1]! : [120, 240, 480, 960][c & 3]!
  return one * [1, 2, 2, (p[1] ?? 0) & 63][p[0]! & 3]!
}

// ---- WebM: what holds others is gone into, all else is one step, so a part without a length needs nothing of its own.
const SEGMENT = 0x18538067, INFO = 0x1549a966, SCALE = 0x2ad7b1, LENGTH = 0x4489, TRACKS = 0x1654ae6b, TRACK = 0xae, AUDIO = 0xe1, CLUSTER = 0x1f43b675, TIME = 0xe7, BLOCK = 0xa3, GROUP = 0xa0, CUES = 0x1c53bb6b
const HOLDS = [SEGMENT, INFO, TRACKS, TRACK, CLUSTER, GROUP]
function readWebm(b: Uint8Array): Voice {
  const packets: Packet[] = []
  let at = 0, tracks = 0, number = 0, kind = 0, codec = '', head: Uint8Array | null = null, scale = 1e6, time = 0
  /** A number as long as its first byte says; -1 where there is none, or where it says that the length is not known. */
  const vint = (whole: boolean): number => {
    const long = Math.clz32(b[at] ?? 0) - 23
    if (long > (whole ? 4 : 8) || at + long > b.length) return -1
    let n = whole ? b[at]! : b[at]! & (255 >> long), open = n === 255 >> long
    for (let i = 1; i < long; i++) { n = n * 256 + b[at + i]!; open &&= b[at + i] === 255 }
    at += long
    return open && !whole ? -1 : n
  }
  while (at < b.length) {
    const id = vint(true)
    if (id < 0) break
    const size = vint(false), p = b.subarray(at, at + size), uint = () => (size > 8 ? no('not a sound') : p.reduce((n, x) => n * 256 + x, 0))
    if (id === TRACK) tracks++
    if (HOLDS.includes(id)) continue
    // The last piece of a recording that was broken off is left out.
    if (size < 0 || p.length < size) break
    if (id === SCALE) scale = uint()
    else if (id === 0xd7) number = uint()
    else if (id === 0x83) kind = uint()
    else if (id === 0x86) codec = String.fromCharCode(...p.subarray(0, 20)).replace(/\0+$/, '')
    else if (id === 0x63a2) head = headOf(p)
    else if (id === 0x6d80) no('not one voice')   // packed, or locked
    else if (id === TIME) time = uint()
    else if ((id === BLOCK || id === 0xa1) && size > 4) {
      // Several packets in one block no browser writes.
      if (p[0] !== (0x80 | number) || p[3]! & 6) no('not one voice')
      const data = p.slice(4), when = ((time + viewOf(p).getInt16(1)) * scale) / 1e6
      if (when >= (packets.at(-1)?.at ?? 0)) packets.push({ at: when, n: samplesOf(data), data })   // none goes back
    }
    at += size
  }
  if (tracks !== 1 || kind !== 2 || codec !== 'A_OPUS' || !head) return no('not one voice')
  const last = packets.at(-1)
  return { head, packets, end: last ? last.at + last.n / 48 : 0 }
}
const joined = (all: readonly (Uint8Array | readonly number[])[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0))
  all.reduce((n, p) => { out.set(p, n); return n + p.length }, 0)
  return out
}
/** `long` bytes, the greatest first. */
const num = (n: number, long = 4): number[] => Array.from({ length: long }, (_, i) => Math.floor(n / 256 ** (long - 1 - i)) % 256)
const real = (n: number): Uint8Array => { const b = new Uint8Array(8); viewOf(b).setFloat64(0, n); return b }
const text = (s: string): number[] => [...s].map((c) => c.charCodeAt(0))
/** Each length in four bytes, so that a part is as long whatever its numbers are. */
const part = (id: number, ...of: (Uint8Array | readonly number[])[]): Uint8Array => { const n = of.reduce((s, p) => s + p.length, 0); return joined([num(id, id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1), num(0x10000000 + n), ...of]) }
function writeWebm({ head, packets, end }: Voice): Uint8Array<ArrayBuffer> {
  const clusters: { at: number; bytes: Uint8Array }[] = []
  for (let i = 0; i < packets.length;) {
    const from = Math.round(packets[i]!.at), blocks: Uint8Array[] = []
    for (; i < packets.length && packets[i]!.at < from + 1000; i++) blocks.push(part(BLOCK, [0x81, ...num(65536 + Math.round(packets[i]!.at) - from, 2), 0x80], packets[i]!.data))
    clusters.push({ at: from, bytes: part(CLUSTER, part(TIME, num(from)), ...blocks) })
  }
  const front = [
    part(INFO, part(SCALE, num(1e6)), part(LENGTH, real(end)), part(0x4d80, text('Pacer')), part(0x5741, text('Pacer'))),
    part(TRACKS, part(TRACK, part(0xd7, [1]), part(0x73c5, [1]), part(0x83, [2]), part(0x9c, [0]), part(0x86, text('A_OPUS')), part(0x63a2, head), part(0x56aa, num(Math.round((skipOf(head) * 1e9) / 48000))), part(0x56bb, num(8e7)), part(AUDIO, part(0xb5, real(48000)), part(0x9f, [head[9]!])))),
  ]
  const cues = (begin: number) => { let to = begin; return part(CUES, ...clusters.map((c) => { const cue = part(0xbb, part(0xb3, num(c.at)), part(0xb7, part(0xf7, [1]), part(0xf1, num(to)))); to += c.bytes.length; return cue })) }
  const before = front.reduce((n, p) => n + p.length, 0)
  return joined([part(0x1a45dfa3, part(0x4286, [1]), part(0x42f7, [1]), part(0x42f2, [4]), part(0x42f3, [8]), part(0x4282, text('webm')), part(0x4287, [4]), part(0x4285, [2])), part(SEGMENT, ...front, cues(before + cues(0).length), ...clusters.map((c) => c.bytes))])
}

// ---- Ogg
const CRC = Uint32Array.from({ length: 256 }, (_, i) => { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; return r })
const sumOf = (p: Uint8Array): number => p.reduce((r, x) => (r << 8) ^ CRC[((r >>> 24) ^ x) & 255]!, 0) >>> 0
function readOgg(b: Uint8Array): Voice {
  const v = viewOf(b), pieces: Uint8Array[] = []
  let whose = -1, open: Uint8Array[] = [], last = 0
  for (let at = 0; at + 27 <= b.length;) {
    if (!says(b, at, 'OggS')) no('not a sound')
    const from = at + 27 + b[at + 26]!, sizes = b.subarray(at + 27, from), end = from + sizes.reduce((x, y) => x + y, 0), of = v.getUint32(at + 14)
    if (end > b.length) break
    // Another beginning: a second sound, beside this one or behind it.
    if (b[at + 5]! & 2 && whose >= 0 || (whose >= 0 && of !== whose)) no('not one voice')
    whose = of
    let p = from
    for (const s of sizes) {
      open.push(b.subarray(p, (p += s)))
      if (s < 255) { pieces.push(joined(open)); open = [] }
    }
    // -1: no piece ends on this page.
    const granule = Number(v.getBigInt64(at + 6, true))
    if (granule > 0) last = granule
    at = end
  }
  const head = headOf(pieces[0] ?? new Uint8Array()), skip = skipOf(head)
  if (!says(pieces[1] ?? new Uint8Array(), 0, 'OpusTags')) no('not one voice')
  let n = -skip
  const packets = pieces.slice(2).filter((d) => d.length).map((data) => { const p = { at: n / 48, n: samplesOf(data), data }; n += p.n; return p })
  return { head, packets, end: Math.min(n, last > 0 ? last - skip : n) / 48 }
}
function writeOgg({ head, packets, end }: Voice): Uint8Array<ArrayBuffer> {
  const pages: Uint8Array[] = [], skip = skipOf(head)
  const page = (kind: number, granule: number, of: readonly Uint8Array[]) => {
    const sizes = of.flatMap((d) => [...Array<number>(Math.floor(d.length / 255)).fill(255), d.length % 255])
    if (sizes.length > 255) no('not a sound')
    const p = joined([text('OggS'), [0, kind], Array(20).fill(0), [sizes.length], sizes, ...of]), v = viewOf(p)
    v.setBigInt64(6, BigInt(Math.round(granule)), true)
    v.setUint32(14, 1, true)
    v.setUint32(18, pages.length, true)
    v.setUint32(22, sumOf(p), true)
    pages.push(p)
  }
  page(2, 0, [head])
  page(0, 0, [joined([text('OpusTags'), [5, 0, 0, 0], text('Pacer'), [0, 0, 0, 0]])])
  let n = 0
  for (let i = 0; i < packets.length;) {
    const of: Uint8Array[] = []
    // A second to a page: a player goes to a place by its pages.
    for (let from = n, bytes = 0; i < packets.length && n < from + 48000 && (!of.length || bytes + packets[i]!.data.length < 50_000); i++) { of.push(packets[i]!.data); bytes += packets[i]!.data.length; n += packets[i]!.n }
    page(i < packets.length ? 0 : 4, i < packets.length ? n : Math.min(n, end * 48 + skip), of)
  }
  return joined(pages)
}

export const readVoice = (b: Uint8Array): Voice => (says(b, 0, 'OggS') ? readOgg(b) : readWebm(b))
export const writeVoice = (v: Voice, type: 'audio/webm' | 'audio/ogg'): Uint8Array<ArrayBuffer> => (type === 'audio/ogg' ? writeOgg(v) : writeWebm(v))
