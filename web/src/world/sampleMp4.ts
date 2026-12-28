// The sample films as MP4, written here: H.264 at one steady rate, no sound. mediabunny writes every kind of file, and the worker that draws the
// films took a copy of its own for this one: 34 KB that a slow line waited for before the first film (SRV-96). What the export makes is mediabunny's still. sampleMp4_check.ts.

/** `n`: how many the encoder had given before it. */
export interface Frame { key: boolean; n: number; data: Uint8Array }
const u32 = (...v: number[]): Uint8Array => { const b = new Uint8Array(v.length * 4), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint32(i * 4, x)); return b }
const u16 = (...v: number[]): Uint8Array => Uint8Array.from(v.flatMap((x) => [x >> 8, x & 255]))
const text = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0))
const none = (n: number): Uint8Array => new Uint8Array(n)
function box(type: string, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 8))
  out.set(u32(out.length)); out.set(text(type), 4)
  let at = 8
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
// By their numbers in ISO 23091-2, those a browser's encoder names; 2 is "not said".
const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 }, TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13, pq: 16, hlg: 18 }, COEFFS: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 }

/** What stands before the pictures: `frames` of them in all, at `fps`; `table`: where each is. */
function moov(c: VideoDecoderConfig, fps: number, frames: number, table: Uint8Array[], after: Uint8Array[] = []): Uint8Array {
  const d = c.description!, avcC = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d), s = c.colorSpace, w = c.codedWidth!, h = c.codedHeight!
  const colr = s ? [box('colr', text('nclx'), u16(PRIMARIES[s.primaries ?? ''] ?? 2, TRANSFER[s.transfer ?? ''] ?? 2, COEFFS[s.matrix ?? ''] ?? 2), Uint8Array.of(s.fullRange ? 128 : 0))] : []
  return box('moov',
    box('mvhd', u32(0, 0, 0, fps, frames, 0x10000), u16(0x100, 0), none(8), MATRIX, none(24), u32(2)),
    box('trak',
      box('tkhd', u32(3, 0, 0, 1, 0, frames), none(16), MATRIX, u32(w * 65536, h * 65536)),
      box('mdia',
        box('mdhd', u32(0, 0, 0, fps, frames), u16(0x55c4, 0)),
        box('hdlr', none(8), text('vide'), none(13)),
        box('minf',
          box('vmhd', u32(1), none(8)),
          box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
          box('stbl', box('stsd', u32(0, 1), box('avc1', none(6), u16(1), none(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), none(32), u16(24, 0xffff), box('avcC', avcC), ...colr)), ...table)))),
    ...after)
}

/** A stretch that plays before the rest is there: this first, then one `piece` after another. */
export const head = (c: VideoDecoderConfig, fps: number): Uint8Array<ArrayBuffer> =>
  join(box('ftyp', text('iso5'), u32(512), text('iso5iso6mp41')), moov(c, fps, 0, [box('stts', none(8)), box('stsc', none(8)), box('stsz', none(12)), box('stco', none(8))], [box('mvex', box('trex', u32(0, 1, 1, 0, 0, 0)))]))
/** `all` stand from the film's frame `from` on, the first of them a key frame. One that is not there leaves the one before it standing for longer. */
export function piece(all: readonly (Frame | null)[], from: number, turn: number): Uint8Array<ArrayBuffer> {
  const { frames, long, late } = kept(all), off = late.some(Boolean), made = (at: number) => box('moof', box('mfhd', u32(0, turn)), box('traf',
    box('tfhd', u32(0x20000, 1)),
    box('tfdt', u32(0, from)),
    box('trun', u32(off ? 0x1000f01 : 0x701, frames.length, at), ...frames.map((f, i) => u32(long[i]!, f.data.length, f.key ? 0x2000000 : 0x1010000, ...(off ? [late[i]!] : []))))))
  return join(made(made(0).length + 8), box('mdat', ...frames.map((f) => f.data)))
}
/** All of it in one ordinary file, its index first. */
export function whole(c: VideoDecoderConfig, fps: number, all: readonly (Frame | null)[]): Uint8Array<ArrayBuffer> {
  const { frames, long, late } = kept(all), runs = (of: number[]) => { const r: number[] = []; for (const n of of) if (r.at(-1) === n) r[r.length - 2]!++; else r.push(1, n); return u32(r.length / 2, ...r) }
  const keys = frames.flatMap((f, i) => (f.key ? [i + 1] : [])), ftyp = box('ftyp', text('isom'), u32(512), text('isomavc1mp41'))
  const made = (from: number) => moov(c, fps, all.length, [box('stts', u32(0), runs(long)), ...(late.some(Boolean) ? [box('ctts', u32(0x1000000), runs(late))] : []), box('stsc', u32(0, 1, 1, frames.length, 1)), box('stsz', u32(0, 0, frames.length, ...frames.map((f) => f.data.length))), box('stco', u32(0, 1, from)), box('stss', u32(0, keys.length, ...keys))])
  return join(ftyp, made(ftyp.length + made(0).length + 8), box('mdat', ...frames.map((f) => f.data)))
}
/** Those that are there as the encoder gave them, from one key frame to the next; a decoder is to have them so. An encoder may look ahead (Firefox's on Windows and Linux): a picture
 *  is then shown so many frames after its turn (`late`), or before it. `long`: for how many frames each turn stands. */
function kept(all: readonly (Frame | null)[]): { frames: Frame[]; long: number[]; late: number[] } {
  const at = all.flatMap((f, i) => (f ? [i] : [])), order: number[] = []
  for (let i = 0; i < at.length;) { let e = i + 1; while (e < at.length && !all[at[e]!]!.key) e++; order.push(...at.slice(i, e).sort((a, b) => all[a]!.n - all[b]!.n)); i = e }
  return { frames: order.map((i) => all[i]!), long: at.map((i, k) => (at[k + 1] ?? all.length) - i), late: order.map((i, k) => i - at[k]!) }
}
function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
