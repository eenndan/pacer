// WEB-180: an MP4 of any length, made in memory that does not grow with it.
//
// mediabunny's ordinary MP4 keeps an object for every frame and every audio packet until the end, then builds the whole index
// from them: 61 MB held and 138 MB at the peak for an hour at 60 fps. Its fragmented one keeps nothing, but many editors
// refuse such a file. So it writes the fragmented one, and this notes four bytes a sample from each fragment's own index
// (`moof`) and writes an ordinary index at the head when the last byte is in:
//
//   ftyp · moov, ours · free · mdat [ everything mediabunny wrote, its small indexes included ]
//
// Players and editors see one plain MP4, its index in front. Where the index outgrows the room kept for it, it goes at the end.
import { Mp4OutputFormat } from 'mediabunny'

export interface Room { v: number; a: number }
/** Where bytes go: the picked file's writable, or the private file. */
export type Put = (data: Uint8Array<ArrayBuffer>, at: number) => unknown

/** Numbers up to 2^32, four bytes each. */
class U32s {
  a = new Uint32Array(1024)
  n = 0
  push(v: number): void {
    if (this.n === this.a.length) { const b = new Uint32Array(this.n * 2); b.set(this.a); this.a = b }
    this.a[this.n++] = v
  }
}
/** A run-length table: [how many, value] pairs, as stts and ctts hold them. */
class Runs extends U32s {
  add(v: number): void {
    if (this.n && this.a[this.n - 1] === v >>> 0) this.a[this.n - 2]!++
    else { this.push(1); this.push(v) }
  }
}
interface Track {
  sizes: U32s; keys: U32s; steps: Runs; shifts: Runs
  /** Per chunk: its place (two halves), and how many samples it has. */
  at: U32s; per: U32s
  first: number; next: number; last: number; shifted: boolean
  /** The end of what is shown, in the track's own units. */
  end: number
}

const text = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0))
const u32 = (...v: number[]): Uint8Array<ArrayBuffer> => { const b = new Uint8Array(v.length * 4), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint32(i * 4, x)); return b }
const table = (t: U32s): Uint8Array => { const b = new Uint8Array(t.n * 4), d = new DataView(b.buffer); for (let i = 0; i < t.n; i++) d.setUint32(i * 4, t.a[i]!); return b }
const G = 2 ** 32

function box(type: string, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 8))
  out.set(u32(out.length)); out.set(text(type), 4)
  let at = 8
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
const view = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength)
/** The boxes in `b` from byte `at` on, whole. */
function* boxes(b: Uint8Array, at = 8): Generator<[string, Uint8Array]> {
  for (const d = view(b); at + 8 <= b.length;) {
    const n = d.getUint32(at)
    if (n < 8) return
    yield [String.fromCharCode(...b.subarray(at + 4, at + 8)), b.subarray(at, at + n)]
    at += n
  }
}
const child = (b: Uint8Array, type: string): Uint8Array | undefined => { for (const [t, c] of boxes(b)) if (t === type) return c }

const FTYP = box('ftyp', text('isom'), u32(512), text('isomiso2mp41'))
const MDAT = 16 // an mdat's header with a 64-bit length

/** `room`: the most packets each track may have, which sizes the space kept at the head. */
export function longMp4(room: Room, put: Put) {
  const head = FTYP.length + Math.ceil(room.v * 12 + room.a * 5) + 65536 + MDAT
  const tracks = new Map<number, Track>()
  let init: Uint8Array | null = null, size = 0

  /** One fragment's index: sizes, steps, key frames and where each track's bytes lie. */
  function onMoof(moof: Uint8Array, start: number): void {
    for (const [type, traf] of boxes(moof)) {
      if (type !== 'traf') continue
      const tf = view(child(traf, 'tfhd')!), run = view(child(traf, 'trun')!), dt = view(child(traf, 'tfdt')!)
      const id = tf.getUint32(12), step0 = tf.getUint32(16), size0 = tf.getUint32(20), flags0 = tf.getUint32(24)
      const from = dt.getUint32(12) * G + dt.getUint32(16)
      let t = tracks.get(id)
      if (!t) tracks.set(id, t = { sizes: new U32s(), keys: new U32s(), steps: new Runs(), shifts: new Runs(), at: new U32s(), per: new U32s(), first: from, next: from, last: -1, shifted: false, end: 0 })
      const has = run.getUint32(8), n = run.getUint32(12), pos = head + start + run.getInt32(16)
      let p = 20, flag1 = -1
      if (has & 4) { flag1 = run.getUint32(p); p += 4 }
      t.at.push(Math.floor(pos / G)); t.at.push(pos % G); t.per.push(n)
      // the step before this fragment is what brings it to its own start
      if (t.last >= 0) t.steps.add(Math.max(0, t.last + from - t.next))
      t.next = from
      for (let i = 0; i < n; i++) {
        let step = step0, bytes = size0, flags = i || flag1 < 0 ? flags0 : flag1, shift = 0
        if (has & 0x100) { step = run.getUint32(p); p += 4 }
        if (has & 0x200) { bytes = run.getUint32(p); p += 4 }
        if (has & 0x400) { flags = run.getUint32(p); p += 4 }
        if (has & 0x800) { shift = run.getInt32(p); p += 4 }
        if (i) t.steps.add(t.last)
        t.last = step
        t.sizes.push(bytes)
        if (!(flags & 0x10000)) t.keys.push(t.sizes.n)
        t.shifts.add(shift)
        if (shift) t.shifted = true
        t.end = Math.max(t.end, t.next + shift + step)
        t.next += step
      }
    }
  }

  /** mediabunny's own index with the tables in it, and the lengths it could not know. */
  function moov(): Uint8Array<ArrayBuffer> {
    const mvhd = child(init!, 'mvhd')!, movie = view(mvhd).getUint32(mvhd[8] ? 28 : 20)
    let longest = 0
    const out: Uint8Array[] = []
    for (const [type, b] of boxes(init!)) {
      if (type === 'mvex') continue
      if (type !== 'trak') { out.push(b.slice()); continue }
      const tkhd = child(b, 'tkhd')!.slice(), mdia = child(b, 'mdia')!, mdhd = child(mdia, 'mdhd')!.slice(), minf = child(mdia, 'minf')!
      const t = tracks.get(view(tkhd).getUint32(tkhd[8] ? 28 : 20)), scale = view(mdhd).getUint32(mdhd[8] ? 28 : 20)
      if (!t) continue // never got a packet
      t.steps.add(t.last)
      // packets before the file's 0 (a copied stream may have them) are there and not shown
      const elst = child(b, 'edts') && child(child(b, 'edts')!, 'elst'), cut = elst && !elst[8] ? Math.max(0, view(elst).getInt32(20)) : 0
      const media = t.end - t.first, shown = Math.round((media - cut) / scale * movie), wait = Math.round(t.first / scale * movie)
      longest = Math.max(longest, wait + shown)
      setLength(mdhd, 24, media)
      setLength(tkhd, 28, wait + shown)
      const parts: Uint8Array[] = [tkhd]
      // it starts later than the file does: an empty stretch first
      if (cut) parts.push(box('edts', box('elst', u32(0, 1, shown, cut, 0x10000))))
      else if (wait) parts.push(box('edts', box('elst', u32(0, 2, wait, 0xffffffff, 0x10000, shown, 0, 0x10000))))
      const stbl = child(minf, 'stbl')!, many = new U32s(), inner: Uint8Array[] = []
      for (let k = 0, was = -1; k < t.per.n; k++) if (t.per.a[k] !== was) { was = t.per.a[k]!; many.push(k + 1); many.push(was); many.push(1) }
      inner.push(child(stbl, 'stsd')!, box('stts', u32(0, t.steps.n / 2), table(t.steps)))
      if (t.shifted) inner.push(box('ctts', u32(0x1000000, t.shifts.n / 2), table(t.shifts)))
      inner.push(
        box('stsc', u32(0, many.n / 3), table(many)),
        box('stsz', u32(0, 0, t.sizes.n), table(t.sizes)),
        box('co64', u32(0, t.per.n), table(t.at)),
      )
      const sound = child(minf, 'smhd')
      if (t.keys.n < t.sizes.n) inner.push(box('stss', u32(0, t.keys.n), table(t.keys)))
      // AAC: each packet leans on the one before it, as mediabunny's own file says
      else if (sound) inner.push(
        box('sgpd', u32(0x1000000), text('roll'), u32(2, 1), new Uint8Array([0xff, 0xff])),
        box('sbgp', u32(0), text('roll'), ...(t.sizes.n > 1 ? [u32(2, 1, 0, t.sizes.n - 1, 1)] : [u32(1, 1, 0)])),
      )
      const kept = [...boxes(minf)].filter(([k]) => k !== 'stbl').map(([, c]) => c)
      parts.push(box('mdia', mdhd, child(mdia, 'hdlr')!, box('minf', ...kept, box('stbl', ...inner))))
      out.push(box('trak', ...parts))
    }
    setLength(out[0]!, 24, longest)
    return box('moov', ...out)
  }

  return {
    format: new Mp4OutputFormat({
      fastStart: 'fragmented', minimumFragmentDuration: 1,
      onMoov: (b) => { init = b.slice() },
      onMoof: (b, at) => onMoof(b, at),
    }),
    write(data: Uint8Array<ArrayBuffer>, at: number): unknown {
      size = Math.max(size, at + data.length)
      return put(data, head + at)
    },
    /** After mediabunny's last byte: the index, and the headers that make the rest one stretch of data. */
    async finish(): Promise<void> {
      const index = moov(), gap = head - MDAT - FTYP.length - index.length, fits = gap >= 8
      if (!fits) await put(index, head + size)
      else await put(index, FTYP.length)
      const free = fits ? FTYP.length + index.length : FTYP.length
      await put(new Uint8Array([...u32(head - MDAT - free), ...text('free')]), free)
      const all = MDAT + size
      await put(new Uint8Array([...u32(1), ...text('mdat'), ...u32(Math.floor(all / G), all % G)]), head - MDAT)
      await put(FTYP, 0)
    },
  }
}

/** A header box's length: 32 bits at `at`, or 64 bits eight bytes on where the box holds its times that wide (version 1). */
function setLength(b: Uint8Array, at: number, v: number): void {
  const d = view(b)
  if (!b[8]) return d.setUint32(at, v)
  d.setUint32(at + 8, Math.floor(v / G)); d.setUint32(at + 12, v % G)
}
