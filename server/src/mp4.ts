// What an MP4 says of itself, read by range: its index wherever it stands, first or last, and never the pictures. A file is a stranger's, so every length in it is
// held against the box it is in, and there is an end to how many are looked at.
export interface Mp4 { /** 'vide', 'soun', and whatever else it carries. */ kinds: string[]; codec: string; width: number; height: number; durationS: number; /** What has to go before anybody else has it, in its order. */ blank: Blank[] }
/** From here to there nothing but zeros; `free`: and the box these are in is called so, four bytes before, or where `name` says. Nothing moves, so the index still points where it did. */
export interface Blank { from: number; to: number; free?: true; name?: number }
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
  moov: ['mvhd', 'trak', 'mvex'], mvex: ['mehd', 'trex'], moof: ['mfhd', 'traf'], traf: ['tfhd', 'tfdt', 'trun', 'sdtp', 'sgpd', 'sbgp'], trak: ['tkhd', 'edts', 'mdia'], edts: ['elst'], mdia: ['mdhd', 'hdlr', 'minf'], minf: ['vmhd', 'smhd', 'dinf', 'stbl'], dinf: ['dref'],
  stbl: ['stsd', 'stts', 'ctts', 'cslg', 'stss', 'stsc', 'stsz', 'stco', 'co64', 'sdtp', 'sgpd', 'sbgp'], avc1: PICTURE, avc3: PICTURE,
  // What a sound is in: how it is packed, and which place each of its lines has.
  mp4a: ['esds', 'btrt', 'chan', 'chnl', 'srat', 'wave'], Opus: ['dOps', 'btrt', 'chnl', 'srat'],
}
/** Of a voice, one or two channels a browser recorded, less will do. */
const VOICE: Readonly<Record<string, readonly string[]>> = { mp4a: ['esds'], Opus: ['dOps'], traf: ['tfhd', 'tfdt', 'trun'], stbl: ['stsd', 'stts', 'stsc', 'stsz', 'stco', 'co64'] }
const needs = (kind: string, voice: boolean): readonly string[] | undefined => (voice ? VOICE[kind] : undefined) ?? NEEDS[kind]
/** Where the boxes of an entry of `stsd` begin, behind its fields. A sound's are longer in QuickTime's later versions. */
const fieldsOf = (b: Uint8Array, x: Box): number => (x.kind.startsWith('avc') ? 78 : 28 + ([0, 16, 36][viewOf(b).getUint16(x.from + 8)] ?? 0))
/** How long what is in a box can be: of a table by how many it says it has. What stands behind that no player reads. Null: not known. */
const LINE: Readonly<Record<string, number>> = { stts: 8, ctts: 8, stsc: 12, stco: 4, co64: 8, stss: 4, trex: 0, mehd: 0, mfhd: 0, smhd: 0, vmhd: 0, tfdt: 0 }
const FIXED: Readonly<Record<string, readonly [number, number]>> = { trex: [24, 24], mehd: [8, 12], mfhd: [8, 8], smhd: [8, 8], vmhd: [12, 12], tfdt: [8, 12], mvhd: [100, 112], tkhd: [84, 96], mdhd: [24, 36] }
function longest(b: Uint8Array, x: Box): number | null {
  const v = viewOf(b), n = x.to - x.from, long = b[x.from] === 1, is = FIXED[x.kind]
  if (is) return is[long ? 1 : 0]
  if (x.kind === 'esds') {
    // One description, and how long it is says itself: seven bits at a time.
    let len = 0, at = x.from + 5
    if (n < 6 || b[x.from + 4] !== 3) return 4
    for (let k = 0; k < 4 && at < x.to; k++) { const y = b[at++]!; len = (len << 7) | (y & 127); if (y < 128) break }
    return at - x.from + len
  }
  if (x.kind === 'dOps') return n < 11 || b[x.from + 10] ? null : 11
  if (n < 8) return null
  if (x.kind === 'stsz') return n < 12 ? null : 12 + (v.getUint32(x.from + 4) ? 0 : 4 * v.getUint32(x.from + 8))
  if (x.kind === 'elst') return 8 + v.getUint32(x.from + 4) * (long ? 20 : 12)
  return LINE[x.kind] ? 8 + LINE[x.kind]! * v.getUint32(x.from + 4) : null
}
const ONCE = ['mvhd', 'tkhd', 'edts', 'elst', 'mdia', 'mdhd', 'hdlr', 'minf', 'vmhd', 'smhd', 'dinf', 'dref', 'stbl', 'stsd', 'stts', 'ctts', 'stsc', 'stsz', 'stco', 'co64', 'stss', 'esds', 'dOps', 'avcC']
function needless(b: Uint8Array, box: Box, base: number, out: Blank[], voice: boolean, fields = 0): void {
  const start = box.from + fields, all = boxes(b, start, box.to), end = all.at(-1)?.to ?? start
  if (end < box.to) out.push({ from: base + end, to: base + box.to })
  for (const x of all) {
    // Of what there is one of, a second is read by nobody, whatever it says.
    if (!needs(box.kind, voice)!.includes(x.kind) || (ONCE.includes(x.kind) && all.find((y) => y.kind === x.kind) !== x)) out.push({ from: base + x.from, to: base + x.to, free: true })
    else if (NEEDS[x.kind]) needless(b, x, base, out, voice)
    // Where the sounds and pictures are: in this file, and no path or address.
    else if (x.kind === 'dref') { let end = x.from + 8; for (const y of boxes(b, end, x.to)) { if (y.to > y.from + 4) out.push({ from: base + y.from + 4, to: base + y.to }); end = y.to } if (end < x.to) out.push({ from: base + end, to: base + x.to }) }
    // When it was made; the name of what made it.
    else if (x.kind === 'mvhd' || x.kind === 'tkhd' || x.kind === 'mdhd') out.push({ from: base + x.from + 4, to: base + x.from + 4 + (b[x.from] === 1 ? 16 : 8) }, ...(x.kind === 'mvhd' ? [{ from: base + x.from + (b[x.from] === 1 ? 38 : 26), to: base + x.from + (b[x.from] === 1 ? 48 : 36) }] : []))
    else if (x.kind === 'hdlr' && x.to > x.from + 12) out.push({ from: base + x.from + 12, to: base + x.to })
    const end = NEEDS[x.kind] || !needs(box.kind, voice)!.includes(x.kind) ? null : voice && x.kind === 'dOps' ? 11 : longest(b, x)
    if (end !== null && x.from + end < x.to) out.push({ from: base + x.from + end, to: base + x.to })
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

/** A recording that was written as it went on: which parts of the file its pieces are, from one `moof` of it. Null: it does not hold. `each`: how large a piece is where nothing nearer says it. */
function pieces(b: Uint8Array, moof: Box, start: number, each: number, track: number): [number, number][] | null {
  const v = viewOf(b), out: [number, number][] = []
  for (const traf of boxes(b, moof.from, moof.to).filter((x) => x.kind === 'traf')) {
    const all = boxes(b, traf.from, traf.to), head = all.find((x) => x.kind === 'tfhd')
    // Of a track that there is not nothing is heard: what it points to would stay.
    if (!head || head.to - head.from < 8 || v.getUint32(head.from + 4) !== track) return null
    const is = v.getUint32(head.from) & 0xffffff, skip = (is & 1 ? 8 : 0) + (is & 2 ? 4 : 0) + (is & 8 ? 4 : 0)
    if (head.from + 8 + skip + (is & 16 ? 4 : 0) > head.to) return null
    const base = is & 1 ? Number(v.getBigUint64(head.from + 8)) : start, size = is & 16 ? v.getUint32(head.from + 8 + skip) : each
    let end = base
    for (const run of all.filter((x) => x.kind === 'trun')) {
      if (run.to - run.from < 8) return null
      const has = v.getUint32(run.from) & 0xffffff, n = v.getUint32(run.from + 4), row = [0x100, 0x200, 0x400, 0x800].filter((x) => has & x).length * 4
      const at = run.from + 8 + (has & 1 ? 4 : 0) + (has & 4 ? 4 : 0)
      if (at > run.to || (row && at + n * row > run.to)) return null
      const from = has & 1 ? base + v.getInt32(run.from + 8) : end
      end = from
      if (has & 0x200) for (let k = 0; k < n; k++) end += v.getUint32(at + k * row + (has & 0x100 ? 4 : 0))
      else end += n * size
      out.push([from, end])
    }
  }
  return out
}

/** How an AAC voice is set up, in bytes: some fifty in every file there is. More would be words. */
const ESDS_MAX = 64
/** What a file of sound calls the way it is written. */
const BRAND = /^(iso[\dm]|mp4[12]|M4[AVB] |avc1|dash|cmf[a-z2]|cmaf|hlsf|qt  |msdh|msix|Opus|opus|MSNV|3g[p2]\w)$/
/** Null: it is none that can be read. `voice`: a sound and nothing else, which a browser writes piece by piece (`moof`). */
export async function readMp4(read: Read, size: number, voice = false): Promise<Mp4 | null> {
  let index: Uint8Array | null = null, base = 0, at = 0
  const blank: Blank[] = [], films: [number, number][] = [], parts: { b: Uint8Array; at: number }[] = []
  for (let n = 0; at + 8 <= size; n++) {
    if (n === (voice ? 20_000 : BOXES)) return null
    const h = await read(at, Math.min(16, size - at)), v = viewOf(h), kind = kindAt(h, 4), is = v.getUint32(0)
    const long = is === 1 && h.length >= 16, len = is === 0 ? size - at : long ? Number(v.getBigUint64(8)) : is
    if (len < (long ? 16 : 8) || at + len > size || (n === 0 && kind !== 'ftyp')) return null
    const inside = at + (long ? 16 : 8)
    if (kind === 'moov') { if (index || len > INDEX_MAX || long) return null; base = inside; index = await read(base, len - 8) }
    else if (kind === 'mdat') films.push([inside, at + len])
    else if (kind === 'ftyp') {
      if (n || len > (voice ? 64 : 256)) return null
      if (voice) { const b = await read(at, len); for (let k = 8; k < len; k += k === 8 ? 8 : 4) if (!BRAND.test(kindAt(b, k))) blank.push({ from: at + k, to: Math.min(at + len, at + k + 4) }) }
    }
    else if (voice && kind === 'moof' && !long && len <= INDEX_MAX) parts.push({ b: await read(at, len), at })
    else blank.push({ from: inside, to: at + len, free: true, name: at + 4 })   // where its length is a long one, that stands between the two
    at += len
  }
  if (at < size) blank.push({ from: at, to: size })
  if (!index) return null
  const b = index, v = viewOf(b), all: Box = { kind: 'moov', from: 0, to: b.length }, tracks = boxes(b, 0, b.length).filter((x) => x.kind === 'trak')
  const kindOf = (t: Box): string => { const h = down(b, t, 'mdia', 'hdlr'); return h && h.to - h.from >= 12 ? kindAt(b, h.from + 8) : '' }
  const film = tracks.find((t) => kindOf(t) === (voice ? 'soun' : 'vide')), said = film && down(b, film, 'mdia', 'minf', 'stbl', 'stsd'), entry = said && boxes(b, said.from + 8, said.to)[0], head = film && down(b, film, 'tkhd')
  if (!film || !entry || entry.to - entry.from < 28 || !head || head.to - head.from < 84) return null
  if (voice && (tracks.length !== 1 || boxes(b, said.from + 8, said.to).length !== 1 || boxes(b, entry.from + fieldsOf(b, entry), entry.to).some((x) => x.kind === 'esds' && x.to - x.from > ESDS_MAX))) return null
  // Of the film itself, only what the tracks point to: another camera's track, taken out of the index alone, still lies in there.
  const used: [number, number][] = []
  // They stand one behind the other as they were read: with thousands of each, every one is looked up and not tried in turn.
  const lies = (c: readonly [number, number]): boolean => { let lo = 0, hi = films.length; while (lo < hi) { const m = (lo + hi) >> 1; if (films[m]![0] <= c[0]) lo = m + 1; else hi = m } return lo > 0 && c[1] <= films[lo - 1]![1] }
  for (const t of tracks) for (const c of chunks(b, t) ?? [[-1, 0] as [number, number]]) { if (!lies(c)) return null; used.push(c) }
  const trex = down(b, all, 'mvex', 'trex'), each = trex && trex.to - trex.from >= 24 ? v.getUint32(trex.from + 16) : 0
  for (const x of parts) {
    const moof: Box = { kind: 'moof', from: 8, to: x.b.length }, has = pieces(x.b, moof, x.at, each, v.getUint32(head.from + (b[head.from] === 1 ? 20 : 12)))
    if (!has?.every(lies)) return null
    for (const c of has) used.push(c)
    needless(x.b, moof, x.at, blank, voice)
  }
  used.sort((x, y) => x[0] - y[0])
  let next = 0
  for (const [from, to] of films) { let end = from; for (; next < used.length && used[next]![0] < to; next++) { const [a, z] = used[next]!; if (a > end) blank.push({ from: end, to: a }); end = Math.max(end, z) } if (end < to) blank.push({ from: end, to }) }
  needless(b, all, base, blank, voice)
  // Each way a picture or a sound is packed has a list of its own beside it, and a picture the name of what packed it.
  for (const t of tracks) { const all = down(b, t, 'mdia', 'minf', 'stbl', 'stsd'); const these = all ? boxes(b, all.from + 8, all.to) : [], end = these.at(-1)?.to ?? all?.to ?? 0
    if (all && end < all.to) blank.push({ from: base + end, to: base + all.to })
    for (const x of these) {
    // One that is not known here (FLAC, plain samples) stays as it is: some browser may play it, and would be silent.
    if (!NEEDS[x.kind] || x.to - x.from < 28 || x.to - x.from < fieldsOf(b, x)) continue
    if (x.kind.startsWith('avc')) blank.push({ from: base + x.from + 42, to: base + x.from + 74 })
    // Whose program packed the sound, and what is reserved there: no player reads it.
    else blank.push({ from: base + x.from, to: base + x.from + 6 }, { from: base + x.from + 10, to: base + x.from + 16 })
    needless(b, x, base, blank, voice, fieldsOf(b, x))
  } }
  blank.sort((x, y) => x.from - y.from)
  // A picture that was filmed on its side is turned by the matrix: a, b, .. c, d.
  const m = head.from + (b[head.from] === 1 ? 52 : 40), turned = head.to >= m + 16 && v.getInt32(m) === 0 && v.getInt32(m + 4) !== 0, w = v.getUint16(entry.from + 24), h = v.getUint16(entry.from + 26)
  return { kinds: tracks.map(kindOf), codec: entry.kind, width: turned ? h : w, height: turned ? w : h, durationS: lasts(b, down(b, film, 'mdia', 'mdhd')) || lasts(b, down(b, all, 'mvhd')), blank }
}
/** The file with those places blank, as it goes by. */
export function blanked(blank: readonly Blank[]): TransformStream<Uint8Array, Uint8Array> {
  const FREE = [0x66, 0x72, 0x65, 0x65]
  let at = 0, first = 0
  return new TransformStream({
    transform(part, out) {
      const b = part.slice(), end = at + b.length
      while (first < blank.length && blank[first]!.to <= at) first++
      for (let i = first; i < blank.length && blank[i]!.from - 12 < end; i++) {
        const x = blank[i]!
        if (x.to > at && x.from < end) b.fill(0, Math.max(0, x.from - at), Math.min(b.length, x.to - at))
        if (x.free) FREE.forEach((v, k) => { const p = (x.name ?? x.from - 4) + k - at; if (p >= 0 && p < b.length) b[p] = v })
      }
      at = end
      out.enqueue(b)
    },
  })
}
