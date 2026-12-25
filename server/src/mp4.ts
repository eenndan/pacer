// What an MP4 says of itself, read by range: its index wherever it stands, first or last, and never the pictures. A file is a stranger's, so every length in it is
// held against the box it is in, and there is an end to how many are looked at.
export interface Mp4 { /** 'vide', 'soun', and whatever else it carries. */ kinds: string[]; codec: string; width: number; height: number; durationS: number }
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

/** Null: it is none that can be read. */
export async function readMp4(read: Read, size: number): Promise<Mp4 | null> {
  let index: Uint8Array | null = null
  for (let at = 0, n = 0; at + 8 <= size && n < BOXES && !index; n++) {
    const h = await read(at, Math.min(16, size - at)), v = viewOf(h), kind = kindAt(h, 4), is = v.getUint32(0)
    const long = is === 1 && h.length >= 16, len = is === 0 ? size - at : long ? Number(v.getBigUint64(8)) : is
    if (len < (long ? 16 : 8) || at + len > size || (n === 0 && kind !== 'ftyp')) return null
    if (kind === 'moov') { if (len > INDEX_MAX || long) return null; index = await read(at + 8, len - 8) }
    at += len
  }
  if (!index) return null
  const b = index, v = viewOf(b), all: Box = { kind: 'moov', from: 0, to: b.length }, tracks = boxes(b, 0, b.length).filter((x) => x.kind === 'trak')
  const kindOf = (t: Box): string => { const h = down(b, t, 'mdia', 'hdlr'); return h && h.to - h.from >= 12 ? kindAt(b, h.from + 8) : '' }
  const film = tracks.find((t) => kindOf(t) === 'vide'), said = film && down(b, film, 'mdia', 'minf', 'stbl', 'stsd'), entry = said && boxes(b, said.from + 8, said.to)[0], head = film && down(b, film, 'tkhd')
  if (!film || !entry || entry.to - entry.from < 28 || !head || head.to - head.from < 84) return null
  // A picture that was filmed on its side is turned by the matrix: a, b, .. c, d.
  const m = head.from + (b[head.from] === 1 ? 52 : 40), turned = head.to >= m + 16 && v.getInt32(m) === 0 && v.getInt32(m + 4) !== 0, w = v.getUint16(entry.from + 24), h = v.getUint16(entry.from + 26)
  return { kinds: tracks.map(kindOf), codec: entry.kind, width: turned ? h : w, height: turned ? w : h, durationS: lasts(b, down(b, film, 'mdia', 'mdhd')) || lasts(b, down(b, all, 'mvhd')) }
}
