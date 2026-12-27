// A voice, without what else a file can carry (SRV-98): who made it and with what, when, a title, a picture, a place. As films (mp4.ts): only what a player needs stays, and nothing moves, so that
// what points into the file still does. Of each of the three kinds a browser records. A file is a stranger's, so every length in it is held against what it is in.
import type { Ctx, Sent } from './ctx'
import { blanked, readMp4 } from './mp4'
import { sql } from './sql'

const viewOf = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength), says = (b: Uint8Array, at: number, s: string): boolean => [...s].every((ch, k) => b[at + k] === ch.charCodeAt(0))

// ---- WebM
/** What stays, by its number: a number or a piece of sound, or what holds others. Whatever is not named here becomes room (`Void`). */
const HEAD = 0x1a45dfa3, SEGMENT = 0x18538067, INFO = 0x1549a966, TRACKS = 0x1654ae6b, CLUSTER = 0x1f43b675, CUES = 0x1c53bb6b, SEEKS = 0x114d9b74, TRACK = 0xae, AUDIO = 0xe1, GROUP = 0xa0
const KEEPS: Readonly<Record<number, readonly number[]>> = {
  [HEAD]: [0x4286, 0x42f7, 0x42f2, 0x42f3, 0x4282, 0x4287, 0x4285], [SEGMENT]: [SEEKS, INFO, TRACKS, CLUSTER, CUES], [SEEKS]: [0x4dbb], 0x4dbb: [0x53ab, 0x53ac], [INFO]: [0x2ad7b1, 0x4489, 0x4d80, 0x5741],
  [TRACKS]: [TRACK], [TRACK]: [0xd7, 0x73c5, 0x83, 0xb9, 0x88, 0x55aa, 0x9c, 0x23e383, 0x55ee, 0x86, 0x63a2, 0x56aa, 0x56bb, AUDIO], [AUDIO]: [0xb5, 0x78b5, 0x9f, 0x6264],
  [CLUSTER]: [0xe7, 0xa3, GROUP, 0xa7, 0xab], [GROUP]: [0xa1, 0x9b, 0xfb, 0x75a2], [CUES]: [0xbb], 0xbb: [0xb3, 0xb7], 0xb7: [0xf7, 0xf1, 0xf0, 0xb2, 0x5378],
}
const KIND = 0x4282, CODEC = 0x86, SETUP = 0x63a2, NUMBER = 0xd7, TYPE = 0x83, WITH = [0x4d80, 0x5741], SOUND = [0xa3, 0xa1], LEVEL = [INFO, TRACKS, CLUSTER, CUES, SEEKS, 0x1254c367, 0x1941a469, 0x1043a770]
/** A number as long as its first byte says; with `whole` the mark of its length stays in it. Null: there is none. */
function vint(b: Uint8Array, at: number, end: number, most: number, whole: boolean): { n: number; next: number; open: boolean } | null {
  const first = b[at]!, long = Math.clz32(first) - 23
  if (at >= end || long > most || at + long > end) return null
  let n = whole ? first : first & (0xff >> long), open = n === (0xff >> long)
  for (let k = 1; k < long; k++) { n = n * 256 + b[at + k]!; open &&= b[at + k] === 0xff }
  return { n, next: at + long, open }
}
/** From here to there room, in the file's own way of saying so. */
function room(b: Uint8Array, from: number, to: number): void {
  b.fill(0, from, to)
  // One byte alone can say nothing, and is passed over.
  if (to - from < 2) return
  b[from] = 0xec
  const n = to - from - 2
  if (n < 127) { b[from + 1] = 0x80 | n; return }
  b[from + 1] = 1; viewOf(b).setUint32(from + 5, to - from - 9)
}
interface Told { once: Set<number>; setup: boolean; kind: string; codec: string; tracks: number; track: number; type: number; blocks: number }
function webmPart(b: Uint8Array, from: number, to: number, of: number, open: boolean, t: Told): number {
  let at = from
  while (at < to) {
    const id = vint(b, at, to, 4, true), size = id && vint(b, id.next, to, 8, false)
    // A part without a length ends where the next of its like begins.
    if (open && of === CLUSTER && id && LEVEL.includes(id.n)) return at
    if (!id || !size) break
    const endless = size.open && (id.n === SEGMENT || id.n === CLUSTER), end = endless ? to : size.next + size.n
    if (end > to || (size.open && !endless)) break
    const inside = size.next, long = end - inside
    if (!KEEPS[of]!.includes(id.n)) room(b, at, end)
    else if (KEEPS[id.n]) { if (id.n === TRACK) t.tracks++; at = webmPart(b, inside, end, id.n, endless, t); if (!endless) at = end; continue }
    else if (SOUND.includes(id.n)) { if (long > 4 && b[inside] === (0x80 | t.track)) t.blocks++; else room(b, at, end) }
    // Each of these once: of two a player takes one, and the other would say what it likes.
    else if (id.n === KIND || id.n === CODEC || id.n === SETUP) {
      if (t.once.has(id.n) || long > 300) room(b, at, end)
      else {
        t.once.add(id.n)
        const most = id.n === SETUP ? opusHead(b, inside, end) : 0, word = id.n === SETUP ? '' : /^[\w]*/.exec(String.fromCharCode(...b.subarray(inside, end)))![0]
        if (id.n === KIND) t.kind = word; else if (id.n === CODEC) t.codec = word; else if (!most) return to
        b.fill(0, inside + (id.n === SETUP ? most : word.length), end)
        if (id.n === SETUP) t.setup = true
      }
    }
    else if (WITH.includes(id.n)) b.fill(0, inside, end)
    else if (long > 8) room(b, at, end)
    else if (id.n === NUMBER) t.track = b[end - 1]!
    else if (id.n === TYPE) t.type = b[end - 1]!
    at = end
  }
  // What cannot be read to its end was broken off: it is no sound, and goes.
  if (at < to) room(b, at, to)
  return to
}
/** How long the setup of an Opus sound is, of one channel or two: with more, it has a list of its own behind it. 0: it is none. */
const opusHead = (b: Uint8Array, at: number, end: number): number => (end - at < 19 || !says(b, at, 'OpusHead') || b[at + 18] || !b[at + 9] || b[at + 9]! > 2 ? 0 : 19)
function webm(b: Uint8Array): Uint8Array | null {
  const t: Told = { once: new Set(), setup: false, kind: '', codec: '', tracks: 0, track: 0, type: 0, blocks: 0 }, h = vint(b, 0, b.length, 4, true), size = h && vint(b, h.next, b.length, 8, false)
  if (!h || h.n !== HEAD || !size || size.open || size.next + size.n > Math.min(b.length, 200)) return null
  webmPart(b, size.next, size.next + size.n, HEAD, false, t)
  const at = size.next + size.n, s = vint(b, at, b.length, 4, true), all = s && vint(b, s.next, b.length, 8, false)
  if (!/^(webm|matroska)$/.test(t.kind) || !s || s.n !== SEGMENT || !all) return null
  const end = all.open ? b.length : Math.min(b.length, all.next + all.n)
  webmPart(b, all.next, end, SEGMENT, all.open, t)
  return t.tracks === 1 && t.type === 2 && t.track > 0 && t.track < 127 && t.codec === 'A_OPUS' && t.setup && t.blocks ? b.subarray(0, end) : null
}

// ---- Ogg
const CRC = Uint32Array.from({ length: 256 }, (_, i) => { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; return r >>> 0 })
const sum = (p: Uint8Array): number => { let r = 0; for (const x of p) r = (r << 8) ^ CRC[((r >>> 24) ^ x) & 255]!; return r >>> 0 }
/** The pages of the one sound in it, and nothing between them. Its second piece says who and with what: that is emptied, and stays as long. */
function ogg(b: Uint8Array): Uint8Array | null {
  const v = viewOf(b), out: Uint8Array[] = []
  let whose = -1, piece = 0, told = 0, sounds = 0
  for (let at = 0; at + 27 <= b.length;) {
    if (!says(b, at, 'OggS')) return null
    const n = b[at + 26]!, from = at + 27 + n, sizes = b.subarray(at + 27, from), end = from + sizes.reduce((x, y) => x + y, 0)
    // Broken off within a page: it is no sound.
    if (from > b.length || end > b.length) break
    const of = v.getUint32(at + 14), page = b.subarray(at, end)
    if (whose < 0) { if (end === from || opusHead(b, from, end) !== end - from || n !== 1) return null; whose = of }
    if (of === whose) {
      let p = from, changed = false
      for (const s of sizes) {
        if (piece === 1) {
          // "OpusTags", and then: made by nobody (0), no words (0), room.
          for (let k = p; k < p + s; k++, told++) { if (told < 8) { if (b[k] !== 'OpusTags'.charCodeAt(told)) return null } else b[k] = 0 }
          changed = true
        } else if (piece > 1) {
          // Begun anew with the same number: another sound with words of its own.
          if (says(b, p, 'OpusHead') || says(b, p, 'OpusTags')) return null
          sounds += s
        }
        p += s
        if (s < 255) piece++
      }
      if (changed) { v.setUint32(at + 22, 0); v.setUint32(at + 22, sum(page), true) }
      out.push(page)
    }
    at = end
  }
  if (told < 16 || !sounds) return null
  const all = new Uint8Array(out.reduce((n, p) => n + p.length, 0))
  out.reduce((n, p) => { all.set(p, n); return n + p.length }, 0)
  return all
}

/** The same sound without them. Null: it is none that a browser records. What it is given may be changed. */
export async function cleanSound(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array | null> {
  if (b.length < 16) return null
  if (says(b, 0, 'OggS')) return ogg(b)
  if (!says(b, 4, 'ftyp')) return webm(b)
  const is = await readMp4(async (at, n) => b.subarray(at, at + n), b.length, true)
  if (!is || is.kinds.join() !== 'soun' || !/^(mp4a|Opus)$/.test(is.codec)) return null
  return new Uint8Array(await new Response(new Response(b).body!.pipeThrough(blanked(is.blank))).arrayBuffer())
}
/** A voice that was sent ahead, clean in the store before anything points to it. False: it is none. `s` is not longer than a voice may be. */
export async function voiceOf(c: Ctx, s: Sent): Promise<boolean> {
  const o = await c.env.MEDIA.get(s.key), was = o && new Uint8Array(await o.arrayBuffer()), is = was && await cleanSound(was.slice())
  if (!is) return false
  if (is.length === s.size && is.every((x, i) => x === was[i])) return true
  await c.env.MEDIA.put(s.key, is)
  if (is.length !== s.size) await c.run(sql`UPDATE blobs SET size = ${is.length} WHERE key = ${s.key}`)
  return true
}
