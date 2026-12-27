// A voice without what a browser, a phone or an editor wrote beside it (SRV-102): with what it was made, when, where, by whom, pictures, words. Kept is
// what is needed to play it, by a list of names, and all else goes, known or not: in WebM and Ogg nothing moves and it is blank, as in films (mp4.ts); an MP4 has too many corners and is written anew. Null: it is no single
// voice in Opus or AAC that can be read whole.
import type { SoundType } from '../../web/src/talk/clock'
import { type Box, boxes, chunks, down } from './mp4'

const says = (b: Uint8Array, i: number, s: string): boolean => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0))
/** A `OpusHead`, of so many bytes and no more. */
const isHead = (b: Uint8Array, from: number, to: number): boolean => says(b, from, 'OpusHead') && to - from === (b[from + 18] === 0 ? 19 : 21 + (b[from + 9] ?? 0))

// ---- WebM ------------------------------------------------------------------------------------------------------
/** What is inside each: another list, a number (eight bytes at most), or one of the few below. By its id, as the format's own register has them. */
type Inside = { [id: number]: Inside | 'number' | 'type' | 'codec' | 'head' | 'block' | 'maker' | 'uid' }
const SEEK: Inside = { 0x53ab: 'number', 0x53ac: 'number' }, PLACES: Inside = { 0xf7: 'number', 0xf1: 'number', 0xf0: 'number', 0xb2: 'number', 0x5378: 'number' }
const CLUSTER: Inside = { 0xe7: 'number', 0xa7: 'number', 0xab: 'number', 0xa3: 'block', 0xa0: { 0xa1: 'block', 0x9b: 'number', 0xfb: 'number', 0x75a2: 'number' } }
const SOUND: Inside = { 0xb5: 'number', 0x78b5: 'number', 0x9f: 'number', 0x6264: 'number' }
const TRACK: Inside = { 0xd7: 'number', 0x73c5: 'uid', 0x83: 'number', 0xb9: 'number', 0x88: 'number', 0x9c: 'number', 0x23e383: 'number', 0x86: 'codec', 0x63a2: 'head', 0x56aa: 'number', 0x56bb: 'number', 0xe1: SOUND }
const HEAD = 0x1a45dfa3, SEGMENT = 0x18538067, CLUSTERS = 0x1f43b675, TRACKS = 0x1654ae6b, ENTRY = 0xae, PACKED = 0x6d80
const WEBM: Inside = {
  [HEAD]: { 0x4286: 'number', 0x42f7: 'number', 0x42f2: 'number', 0x42f3: 'number', 0x4282: 'type', 0x4287: 'number', 0x4285: 'number' },
  // Two names of what made it have to be there: they stay, empty.
  [SEGMENT]: { 0x114d9b74: { 0x4dbb: SEEK }, 0x1549a966: { 0x2ad7b1: 'number', 0x4489: 'number', 0x4d80: 'maker', 0x5741: 'maker' }, [TRACKS]: { [ENTRY]: TRACK }, [CLUSTERS]: CLUSTER, 0x1c53bb6b: { 0xbb: { 0xb3: 'number', 0xb7: PLACES } } },
}
/** A number of one to eight bytes that says itself how long it is; `n` null: "until something else begins". */
function vint(b: Uint8Array, i: number, to: number, id = false): { n: number | null; next: number } | null {
  const first = b[i], long = first ? Math.clz32(first) - 23 : 9
  if (i >= to || long > (id ? 4 : 8) || i + long > to) return null
  let n = id ? first! : first! & (0xff >> long), all = (first! & (0xff >> long)) === 0xff >> long
  for (let k = 1; k < long; k++) { n = n * 256 + b[i + k]!; all &&= b[i + k] === 0xff }
  return { n: all && !id ? null : n, next: i + long }
}
/** From here to there an element of nothing. */
function nothing(b: Uint8Array, from: number, to: number): void {
  const n = to - from
  b.fill(0, from, to)
  b[from] = 0xec
  if (n - 2 < 127) b[from + 1] = 0x80 | (n - 2)
  else { b[from + 1] = 1; new DataView(b.buffer, b.byteOffset).setUint32(from + 5, n - 9) }
}
function webm(b: Uint8Array): Uint8Array | null {
  let track: number | null = null, tracks = 0, blocks = 0
  /** False: it cannot be read, or is none of ours. */
  const go = (from: number, to: number, of: Inside, open: boolean, deep: number): number | false => {
    let at = from
    while (at < to) {
      const id = vint(b, at, to, true), size = id && vint(b, id.next, to)
      if (!id || !size) return deep ? false : at   // behind the end of it: cut off
      const is = of[id.n!]
      if (is === undefined && !deep) return at
      // One without a length is over where something begins that cannot be in it.
      if (open && deep === 2 && Object.hasOwn(WEBM[SEGMENT] as Inside, id.n!)) return at
      const endless = size.n === null
      if (endless && id.n !== SEGMENT && id.n !== CLUSTERS) return false
      const start = size.next, stop = endless ? to : start + size.n!
      if (stop > to) return false
      if (id.n === PACKED) return false   // packed or locked in another way
      if (is === undefined) { nothing(b, at, stop); at = stop; continue }
      if (typeof is === 'object') {
        if (id.n === ENTRY) tracks++
        const over = go(start, stop, is, endless, deep + 1)
        if (over === false) return false
        at = endless ? over : stop
        continue
      }
      if (is === 'number' && stop - start > 8) return false
      if (id.n === 0xd7) track = b.subarray(start, stop).reduce((n, x) => n * 256 + x, 0)
      if (id.n === 0x83 && b[stop - 1] !== 2) return false
      if (is === 'type' && !says(b, start, 'webm')) return false
      if (is === 'codec' && !(stop - start >= 6 && says(b, start, 'A_OPUS'))) return false
      if (is === 'head' && !isHead(b, start, stop)) return false
      if (is === 'type') b.fill(0, start + 4, stop)
      if (is === 'codec') b.fill(0, start + 6, stop)
      if (is === 'maker') b.fill(0, start, stop)
      if (is === 'uid') { if (stop === start) return false; b.fill(0, start, stop); b[stop - 1] = 1 }
      if (is === 'block') { const its = vint(b, start, stop); if (track === null || its?.n !== track) nothing(b, at, stop); else blocks++ }
      at = stop
    }
    return at
  }
  const end = go(0, b.length, WEBM, false, 0)
  return end === false || tracks !== 1 || !blocks ? null : end === b.length ? b : b.slice(0, end)
}

// ---- Ogg -------------------------------------------------------------------------------------------------------
const CRC = Uint32Array.from({ length: 256 }, (_, i) => { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; return r >>> 0 })
/** One stream of Opus: its head, what is said of it (left empty), and its sound. Each page has a sum of itself, which is made anew. */
function ogg(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), serial = b.length > 27 ? v.getUint32(14) : 0
  let at = 0, packet = 0, inIt = 0, sound = 0
  for (; at < b.length && says(b, at, 'OggS');) {
    const n = b[at + 26] ?? 0, table = at + 27
    if (table + n > b.length || b[at + 4] !== 0 || v.getUint32(at + 14) !== serial || !!(b[at + 5]! & 2) !== (at === 0)) return null
    let to = table + n
    for (let k = 0; k < n; k++) {
      const from = to, size = b[table + k]!
      to += size
      if (to > b.length) return null
      if (packet === 0 && (inIt || !isHead(b, from, to))) return null
      if (packet === 1) {
        if (!inIt && !(size >= 16 && says(b, from, 'OpusTags'))) return null
        b.fill(0, inIt ? from : from + 8, to)
      } else if (packet > 1) { if (!inIt && (says(b, from, 'OpusHead') || says(b, from, 'OpusTags'))) return null; sound += size }
      inIt += size
      if (size < 255) { packet++; inIt = 0 }
    }
    v.setUint32(at + 14, 1)
    v.setUint32(at + 22, 0)
    let r = 0
    for (let k = at; k < to; k++) r = ((r << 8) ^ CRC[((r >>> 24) ^ b[k]!) & 255]!) >>> 0
    v.setUint32(at + 22, r, true)
    at = to
  }
  return sound ? (at === b.length ? b : b.slice(0, at)) : null
}

// ---- MP4 -------------------------------------------------------------------------------------------------------
const u16 = (n: number): number[] => [(n >>> 8) & 255, n & 255], u32 = (n: number): number[] => [...u16(n >>> 16), ...u16(n)], none = (n: number): number[] => Array<number>(n).fill(0)
type Bytes = readonly number[] | Uint8Array
const box = (kind: string, ...parts: Bytes[]): Uint8Array => { const n = parts.reduce((s, p) => s + p.length, 8), out = new Uint8Array(n); out.set([...u32(n), ...[...kind].map((ch) => ch.charCodeAt(0))]); parts.reduce((i, p) => { out.set(p, i); return i + p.length }, 8); return out }
/** The few bytes that say how AAC is packed, out of an `esds`; and the box with them alone. */
function esds(b: Uint8Array, x: Box): Uint8Array | null {
  let at = x.from + 4
  const into = (tag: number): number => { if (b[at++] !== tag) return -1; let n = 0, k = 0; do n = n * 128 + (b[at]! & 127); while (b[at++]! & 128 && ++k < 4); return at + n <= x.to ? n : -1 }
  if (into(3) < 3 || b[at + 2]! & 0xe0) return null
  at += 3
  if (into(4) < 15 || b[at] !== 0x40) return null
  const rates = b.slice(at + 5, at + 13)
  at += 13
  const n = into(5)
  if (n < 2 || n > 8) return null
  return box('esds', none(4), [3, 23 + n, ...u16(1), 0, 4, 15 + n, 0x40, 0x15, 0, 0, 0], rates, [5, n], b.slice(at, at + n), [6, 1, 2])
}
function mp4(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), all = boxes(b, 0, b.length), moov = all.filter((x) => x.kind === 'moov'), traks = moov.flatMap((x) => boxes(b, x.from, x.to)).filter((x) => x.kind === 'trak'), [track] = traks
  if (all[0]?.kind !== 'ftyp' || moov.length !== 1 || traks.length !== 1 || !track) return null
  const mvhd = down(b, moov[0]!, 'mvhd'), mdhd = down(b, track, 'mdia', 'mdhd'), hdlr = down(b, track, 'mdia', 'hdlr'), stbl = down(b, track, 'mdia', 'minf', 'stbl'), stsd = stbl && down(b, stbl, 'stsd'), stts = stbl && down(b, stbl, 'stts'), stsz = stbl && down(b, stbl, 'stsz'), elst = down(b, track, 'edts', 'elst')
  const long = (x: Box | undefined, n: number): x is Box => !!x && x.to - x.from >= n, scaleOf = (x: Box): number => v.getUint32(x.from + (b[x.from] === 1 ? 20 : 12))
  if (!long(mvhd, 32) || !long(mdhd, 24) || !long(hdlr, 12) || !says(b, hdlr.from + 8, 'soun') || !long(stsd, 8) || !long(stts, 8) || !long(stsz, 12)) return null
  // How it is packed: one way, and one of two.
  const entries = boxes(b, stsd.from + 8, stsd.to), [entry] = entries
  if (entries.length !== 1 || !long(entry, 28)) return null
  const fields = entry.kind === 'mp4a' ? 28 + ([0, 16, 36][v.getUint16(entry.from + 8)] ?? 0) : 28, inside = { ...entry, from: entry.from + fields }, find = (...path: string[]) => (inside.from < entry.to ? down(b, inside, ...path) : undefined)
  let packed: Uint8Array | null = null
  if (entry.kind === 'mp4a') { const x = find('esds') ?? find('wave', 'esds'); packed = x ? esds(b, x) : null }
  if (entry.kind === 'Opus') { const x = find('dOps'), n = long(x, 11) ? (b[x.from + 10] === 0 ? 11 : 13 + b[x.from + 1]!) : 0; packed = x && n && x.to - x.from === n && b[x.from] === 0 ? box('dOps', b.slice(x.from, x.to)) : null }
  // Its pieces, one behind the other.
  const at = chunks(b, track), count = v.getUint32(stsz.from + 8), each = v.getUint32(stsz.from + 4), runs = v.getUint32(stts.from + 4), scale = scaleOf(mdhd), films = all.filter((x) => x.kind === 'mdat')
  if (!packed || !at?.length || !count || !scale || !runs || runs > count || stts.from + 8 + 8 * runs > stts.to || !at.every(([from, to]) => films.some((x) => from >= x.from && to <= x.to))) return null
  const bytes = at.reduce((n, [from, to]) => n + to - from, 0)
  let its = 0, sum = 0, lasts = 0
  for (let i = 0; i < runs; i++) { const n = v.getUint32(stts.from + 8 + 8 * i); sum += n; lasts += n * v.getUint32(stts.from + 12 + 8 * i) }
  for (let i = 0; i < count && !each; i++) its += v.getUint32(stsz.from + 12 + 4 * i)
  if (sum !== count || !bytes || bytes !== (each ? each * count : its) || bytes > b.length || lasts >= 2 ** 32) return null
  // Where it begins: an encoder puts a moment of nothing before.
  let begins = 0, plays = lasts
  if (long(elst, 8)) {
    const wide = b[elst.from] === 1, size = wide ? 20 : 12
    for (let i = 0; i < Math.min(8, v.getUint32(elst.from + 4)) && elst.from + 8 + size * (i + 1) <= elst.to; i++) {
      const x = elst.from + 8 + size * i, from = wide ? Number(v.getBigInt64(x + 8)) : v.getInt32(x + 4)
      if (from < 0) continue
      begins = Math.min(from, lasts)
      const n = Math.round(((wide ? Number(v.getBigUint64(x)) : v.getUint32(x)) * scale) / (scaleOf(mvhd) || scale))
      plays = n ? Math.min(n, lasts - begins) : lasts - begins
      break
    }
  }
  const matrix = [...u32(65536), ...none(12), ...u32(65536), ...none(12), ...u32(1 << 30)], head = box('ftyp', [...'isom'].map((ch) => ch.charCodeAt(0)), none(4), [...'isommp41'].map((ch) => ch.charCodeAt(0)))
  const index = (from: number): Uint8Array => box('moov', box('mvhd', none(12), u32(scale), u32(plays), u32(65536), [1, 0], none(10), matrix, none(24), u32(2)), box('trak',
    box('tkhd', [0, 0, 0, 3], none(8), u32(1), none(4), u32(plays), none(12), [1, 0], none(2), matrix, none(8)), box('edts', box('elst', none(4), u32(1), u32(plays), u32(begins), [0, 1, 0, 0])),
    box('mdia', box('mdhd', none(12), u32(scale), u32(lasts), [0x55, 0xc4, 0, 0]), box('hdlr', none(8), [...'soun'].map((ch) => ch.charCodeAt(0)), none(13)),
      box('minf', box('smhd', none(8)), box('dinf', box('dref', none(4), u32(1), box('url ', [0, 0, 0, 1]))),
        box('stbl', box('stsd', none(4), u32(1), box(entry.kind, none(6), [0, 1], none(8), b.slice(entry.from + 16, entry.from + 20), none(4), b.slice(entry.from + 24, entry.from + 28), packed!)),
          box('stts', none(4), u32(runs), b.subarray(stts.from + 8, stts.from + 8 + 8 * runs)), box('stsc', none(4), u32(1), u32(1), u32(count), u32(1)),
          box('stsz', none(4), u32(each), u32(count), each ? [] : b.subarray(stsz.from + 12, stsz.from + 12 + 4 * count)), box('stco', none(4), u32(1), u32(from)))))))
  return Uint8Array.from([head, index(head.length + index(0).length + 8), box('mdat', ...at.map(([from, to]) => b.subarray(from, to)))].reduce<Uint8Array>((x, y) => { const out = new Uint8Array(x.length + y.length); out.set(x); out.set(y, x.length); return out }, new Uint8Array()))
}

/** `b` may be written into. */
export const cleanVoice = (b: Uint8Array, type: SoundType): Uint8Array | null => (type === 'audio/webm' ? webm(b) : type === 'audio/ogg' ? ogg(b) : mp4(b))
