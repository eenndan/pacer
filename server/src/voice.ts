// A voice without what a browser, a phone or an editor wrote beside it (SRV-102): with what it was made, when, where, by whom, pictures, words. As films (mp4.ts): nothing moves, what is not
// needed to play it is blank. Kept is a list of names, and all else goes, known or not. Null: it is no single voice in Opus or AAC that can be read whole.
import type { SoundType } from '../../web/src/talk/clock'
import { readSound } from './mp4'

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
      } else if (packet > 1) sound += size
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
const BRANDS = ['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'M4A ', 'dash', 'opus']
async function mp4(b: Uint8Array): Promise<Uint8Array | null> {
  const is = b.length < 16 ? null : await readSound(async (offset, length) => b.slice(offset, offset + length), b.length), to = is ? new DataView(b.buffer, b.byteOffset).getUint32(0) : 0
  if (!is || to < 16) return null
  for (const x of is.blank) { b.fill(0, x.from, x.to); if (x.free) b.set([0x66, 0x72, 0x65, 0x65], x.from - 4) }
  // What it says it can be read as may be a camera's own word.
  b.fill(0, 12, 16)
  for (let i = 8; i + 4 <= to; i += i === 8 ? 8 : 4) if (!BRANDS.some((x) => says(b, i, x))) b.set([0x69, 0x73, 0x6f, 0x6d], i)
  return b
}

/** `b` may be written into. As long as it was, or shorter where something hung behind its end. */
export const cleanVoice = async (b: Uint8Array, type: SoundType): Promise<Uint8Array | null> => (type === 'audio/webm' ? webm(b) : type === 'audio/ogg' ? ogg(b) : mp4(b))
