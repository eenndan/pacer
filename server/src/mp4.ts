// What an MP4 says of itself, read by range: its index wherever it stands, first or last, and never the pictures. A file is a stranger's, so every length in it is
// held against the box it is in, and there is an end to how many are looked at.
export interface Mp4 { /** 'vide', 'soun', and whatever else it carries. */ kinds: string[]; codec: string; width: number; height: number; durationS: number; /** Of what its tracks point to. */ bytes: number; /** What has to go before anybody else has it, in its order. */ blank: Blank[] }
/** From here to there nothing but zeros; `free`: and the box these are in is called so, four bytes before. Nothing moves, so the index still points where it did. */
export interface Blank { from: number; to: number; free?: true }
type Read = (offset: number, length: number) => Promise<Uint8Array>
const BOXES = 32, INDEX_MAX = 8 << 20

interface Box { kind: string; from: number; to: number }
const kindAt = (b: Uint8Array, i: number): string => String.fromCharCode(...b.subarray(i, i + 4))
const viewOf = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength)
/** The boxes between two places of the index. */
function boxes(b: Uint8Array, from: number, to: number): Box[] {
  const v = viewOf(b), out: Box[] = []
  for (let at = from; at + 8 <= to && out.length < 256;) {
    const size = v.getUint32(at)
    if (size < 8 || at + size > to) break
    out.push({ kind: kindAt(b, at + 4), from: at + 8, to: at + size })
    at += size
  }
  return out
}
/** `path` down from `at`, the first of each. */
const down = (b: Uint8Array, at: Box, ...path: string[]): Box | undefined => path.reduce<Box | undefined>((x, kind) => x && boxes(b, x.from, x.to).find((y) => y.kind === kind), at)
/** Units a second and how many, of an mvhd or an mdhd. */
function lasts(b: Uint8Array, x: Box | undefined): number {
  if (!x || x.to - x.from < 20) return 0
  const v = viewOf(b), long = b[x.from] === 1
  if (long && x.to - x.from < 32) return 0
  const scale = v.getUint32(x.from + (long ? 20 : 12)), n = long ? Number(v.getBigUint64(x.from + 24)) : v.getUint32(x.from + 16)
  return scale ? n / scale : 0
}

/** What a player needs, by the box it is in. Anything else may say where, when or on what it was filmed (udta, meta, uuid ...), and is blanked whole. */
const PICTURE = ['avcC', 'colr', 'pasp', 'btrt', 'clap', 'fiel']
const NEEDS: Record<string, readonly string[]> = {
  moov: ['mvhd', 'trak'], trak: ['tkhd', 'edts', 'mdia'], edts: ['elst'], mdia: ['mdhd', 'hdlr', 'minf'], minf: ['vmhd', 'smhd', 'dinf', 'stbl'], dinf: ['dref'],
  stbl: ['stsd', 'stts', 'ctts', 'cslg', 'stss', 'stsc', 'stsz', 'stco', 'co64', 'sdtp', 'sgpd', 'sbgp'], avc1: PICTURE, avc3: PICTURE,
  // What a sound is in: how it is packed, and which place each of its lines has.
  mp4a: ['esds', 'btrt', 'chan', 'chnl', 'srat', 'wave'], Opus: ['dOps', 'btrt', 'chnl', 'srat'],
}
/** Where the boxes of an entry of `stsd` begin, behind its fields. A sound's are longer in QuickTime's later versions. */
const fieldsOf = (b: Uint8Array, x: Box): number => (x.kind.startsWith('avc') ? 78 : 28 + ([0, 16, 36][viewOf(b).getUint16(x.from + 8)] ?? 0))
function needless(b: Uint8Array, box: Box, base: number, out: Blank[], fields = 0): void {
  const start = box.from + fields, all = boxes(b, start, box.to), end = all.at(-1)?.to ?? start
  if (end < box.to) out.push({ from: base + end, to: base + box.to })
  for (const x of all) {
    if (!NEEDS[box.kind]!.includes(x.kind)) out.push({ from: base + x.from, to: base + x.to, free: true })
    else if (NEEDS[x.kind]) needless(b, x, base, out)
    // Where its film or sound lies: in itself. Room for an address, or a name, there is all the same.
    else if (x.kind === 'dref') for (const y of boxes(b, x.from + 8, x.to)) { if (y.to > y.from + 4) out.push({ from: base + y.from + 4, to: base + y.to }) }
    // When it was made; the name of what made it.
    else if (x.kind === 'mvhd' || x.kind === 'tkhd' || x.kind === 'mdhd') out.push({ from: base + x.from + 4, to: base + x.from + 4 + (b[x.from] === 1 ? 16 : 8) }, ...(x.kind === 'mdhd' && x.to >= x.from + 24 ? [{ from: base + x.to - 4, to: base + x.to - 2 }] : []))   // and in which language
    else if (x.kind === 'hdlr' && x.to > x.from + 24) out.push({ from: base + x.from + 24, to: base + x.to })
  }
}
/** Where a track's pictures or sounds lie in the file. Null: its tables do not hold. */
function chunks(b: Uint8Array, track: Box): [number, number][] | null {
  const v = viewOf(b), stbl = down(b, track, 'mdia', 'minf', 'stbl'), of = (kind: string) => stbl && boxes(b, stbl.from, stbl.to).find((x) => x.kind === kind), sizes = of('stsz'), runs = of('stsc'), near = of('stco'), at = near ?? of('co64'), wide = near ? 4 : 8
  if (!sizes || !runs || !at || sizes.to - sizes.from < 12 || runs.to - runs.from < 8 || at.to - at.from < 8) return null
  const each = v.getUint32(sizes.from + 4), count = v.getUint32(sizes.from + 8), nRuns = v.getUint32(runs.from + 4), n = v.getUint32(at.from + 4)
  if ((!each && sizes.from + 12 + 4 * count > sizes.to) || runs.from + 8 + 12 * nRuns > runs.to || at.from + 8 + wide * n > at.to || (n && !nRuns)) return null
  const out: [number, number][] = []
  for (let c = 0, run = 0, s = 0; c < n; c++) {
    while (run + 1 < nRuns && v.getUint32(runs.from + 8 + 12 * (run + 1)) <= c + 1) run++
    const from = near ? v.getUint32(at.from + 8 + 4 * c) : Number(v.getBigUint64(at.from + 8 + 8 * c)), per = Math.min(v.getUint32(runs.from + 12 + 12 * run), count - s)
    let size = each * per
    if (!each) for (let k = 0; k < per; k++) size += v.getUint32(sizes.from + 12 + 4 * (s + k))
    s += per
    out.push([from, from + size])
  }
  return out
}

/** Null: it is none that can be read. */
export const readMp4 = (read: Read, size: number): Promise<Mp4 | null> => readAny(read, size, 'vide')
/** One voice and nothing else: a single track, in AAC or Opus, with something in it. */
export async function readSound(read: Read, size: number): Promise<Mp4 | null> { const is = await readAny(read, size, 'soun'); return is && is.kinds.length === 1 && /^(mp4a|Opus)$/.test(is.codec) && is.bytes ? is : null }
async function readAny(read: Read, size: number, of: 'vide' | 'soun'): Promise<Mp4 | null> {
  let index: Uint8Array | null = null, base = 0, at = 0
  const blank: Blank[] = [], films: [number, number][] = []
  for (let n = 0; at + 8 <= size; n++) {
    if (n === BOXES) return null
    const h = await read(at, Math.min(16, size - at)), v = viewOf(h), kind = kindAt(h, 4), is = v.getUint32(0)
    const long = is === 1 && h.length >= 16, len = is === 0 ? size - at : long ? Number(v.getBigUint64(8)) : is
    if (len < (long ? 16 : 8) || at + len > size || (n === 0 && kind !== 'ftyp')) return null
    const inside = at + (long ? 16 : 8)
    if (kind === 'moov') { if (index || len > INDEX_MAX || long) return null; base = inside; index = await read(base, len - 8) }
    else if (kind === 'mdat') films.push([inside, at + len])
    else if (kind === 'ftyp') { if (n || len > 256) return null }
    else blank.push({ from: inside, to: at + len, free: true })
    at += len
  }
  if (at < size) blank.push({ from: at, to: size })
  if (!index) return null
  const b = index, v = viewOf(b), all: Box = { kind: 'moov', from: 0, to: b.length }, tracks = boxes(b, 0, b.length).filter((x) => x.kind === 'trak')
  const kindOf = (t: Box): string => { const h = down(b, t, 'mdia', 'hdlr'); return h && h.to - h.from >= 12 ? kindAt(b, h.from + 8) : '' }
  const film = tracks.find((t) => kindOf(t) === of), said = film && down(b, film, 'mdia', 'minf', 'stbl', 'stsd'), entry = said && boxes(b, said.from + 8, said.to)[0], head = film && down(b, film, 'tkhd')
  if (!film || !entry || entry.to - entry.from < 28 || !head || head.to - head.from < 84) return null
  // Of the film itself, only what the tracks point to: another camera's track, taken out of the index alone, still lies in there.
  const used: [number, number][] = []
  for (const t of tracks) for (const c of chunks(b, t) ?? [[-1, 0] as [number, number]]) { if (!films.some(([from, to]) => c[0] >= from && c[1] <= to)) return null; used.push(c) }
  used.sort((x, y) => x[0] - y[0])
  for (const [from, to] of films) { let end = from; for (const [a, z] of used) { if (a < from || a >= to) continue; if (a > end) blank.push({ from: end, to: a }); end = Math.max(end, z) } if (end < to) blank.push({ from: end, to }) }
  needless(b, all, base, blank)
  // Each way a picture or a sound is packed has a list of its own beside it, and a picture the name of what packed it.
  for (const t of tracks) { const all = down(b, t, 'mdia', 'minf', 'stbl', 'stsd'); for (const x of all ? boxes(b, all.from + 8, all.to) : []) {
    if (!NEEDS[x.kind] || x.to - x.from < 28 || x.to - x.from < fieldsOf(b, x)) continue
    if (x.kind.startsWith('avc')) blank.push({ from: base + x.from + 42, to: base + x.from + 74 })
    needless(b, x, base, blank, fieldsOf(b, x))
  } }
  blank.sort((x, y) => x.from - y.from)
  // A picture that was filmed on its side is turned by the matrix: a, b, .. c, d.
  const m = head.from + (b[head.from] === 1 ? 52 : 40), turned = head.to >= m + 16 && v.getInt32(m) === 0 && v.getInt32(m + 4) !== 0, w = v.getUint16(entry.from + 24), h = v.getUint16(entry.from + 26)
  return { kinds: tracks.map(kindOf), codec: entry.kind, width: turned ? h : w, height: turned ? w : h, durationS: lasts(b, down(b, film, 'mdia', 'mdhd')) || lasts(b, down(b, all, 'mvhd')), bytes: used.reduce((n, [a, z]) => n + z - a, 0), blank }
}
/** The file with those places blank, as it goes by. */
export function blanked(blank: readonly Blank[]): TransformStream<Uint8Array, Uint8Array> {
  const FREE = [0x66, 0x72, 0x65, 0x65]
  let at = 0, first = 0
  return new TransformStream({
    transform(part, out) {
      const b = part.slice(), end = at + b.length
      while (first < blank.length && blank[first]!.to <= at) first++
      for (let i = first; i < blank.length && blank[i]!.from - 4 < end; i++) {
        const x = blank[i]!
        if (x.to > at && x.from < end) b.fill(0, Math.max(0, x.from - at), Math.min(b.length, x.to - at))
        if (x.free) FREE.forEach((v, k) => { const p = x.from - 4 + k - at; if (p >= 0 && p < b.length) b[p] = v })
      }
      at = end
      out.enqueue(b)
    },
  })
}
