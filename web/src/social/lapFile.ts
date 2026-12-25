// A lap as a file (WEB-115), its own chunk: one `.pacerlap` a person saves and sends however they like, and the reading of
// one that somebody sent. web/docs/social/LAPFILE.md has the format, byte by byte.
//
// What comes out of a file is a stranger's word. Its size, its version and its hash are looked at before anything in it is;
// then every field is held to its range and taken over by name (checkLap), so what is kept is only what the contract
// names; no name in a file is ever a path; and a clip has to play before it is kept. The hash finds damage, not
// deceit: anybody can write a file that says anybody's name.
//
// Neither way is a clip in memory: a Blob made of files on disk is a list of places, and it is hashed 1 MiB at a time.

import { api } from './api'
import type { ClipFigures, LapFiles, LapPost, SharedLap } from './contracts'
import type { Letter } from '../friends/letter'
import { refreshFeed } from './kept'
import type { LocalApi } from './localApi'
import { FILE_MAX, checkLap, idOf, ofItsTrack, refuse } from './lapCheck'
import { jpegSize } from './outside'
import { to } from './routes'
import { lineOf } from './ui'

const MAGIC = 'PACERLAP', MAJOR = 1, MINOR = 5   // 1: `letter` (WEB-229); 2: the other lap's video (WEB-238); 3: a talk and its sound (WEB-252); 4: `setup` (WEB-283); 5: who sends it, where that is no driver of it, and what was said before (WEB-287)
const HEAD = 16, HASH = 32, BLOCK = 1 << 20
export const MANIFEST_MAX = 1 << 20
const PARTS_MAX = 16, POSTER_MAX = 4e6, POSTER_PX = 2048
/** `-1`: of the first of the letter's `others`. Drawings name laps so, too. */
const TYPE = { poster: 'image/jpeg', clip: 'video/mp4', 'poster-1': 'image/jpeg', 'clip-1': 'video/mp4', talk: 'audio/mp4', 'talk-1': 'audio/mp4', 'talk-2': 'audio/mp4', 'talk-3': 'audio/mp4' } as const
type Part = keyof typeof TYPE

const sha = (b: BufferSource) => crypto.subtle.digest('SHA-256', b).then((d) => new Uint8Array(d))

// ---- the container --------------------------------------------------------------------------------

/** The hash of the hashes of each 1 MiB, so nobody has to hold it all to check it. */
async function sealOf(b: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const all = new Uint8Array(HASH * Math.ceil(b.size / BLOCK))
  for (let i = 0; i * BLOCK < b.size; i++) all.set(await sha(await b.slice(i * BLOCK, (i + 1) * BLOCK).arrayBuffer()), i * HASH)
  return sha(all)
}

export async function writeLapFile({ lap, letter, clip: film, poster, other, sound, voices = [] }: { lap: SharedLap; letter?: Letter; /** With `letter.analysis.talk.sound`. */ sound?: Blob; /** Of the turns before, by their `voice`. */ voices?: readonly Blob[]; /** With `letter.clip`: of the first of its `others`. */ other?: LapFiles } & LapFiles): Promise<Blob> {
  for (const l of [lap, ...letter?.others ?? []]) ofItsTrack(l, "This lap can't go in a file")   // or its reader would refuse it
  const clip = film && await undated(film), clip1 = other?.clip && await undated(other.clip)
  if (!clip1 !== !letter?.clip) refuse('its other video is missing', "This can't go in a file")
  if (!sound !== !letter?.analysis?.talk?.sound) refuse('the sound of its talk is missing', "This can't go in a file")
  const spoke = (letter?.exchange?.turns ?? []).filter((t) => t.voice)
  if (spoke.length !== voices.length || spoke.some((t) => !voices[t.voice! - 1])) refuse('the sound of a talk is missing', "This can't go in a file")
  const parts = Object.entries({ poster, clip, 'poster-1': clip1 && other?.poster, 'clip-1': clip1, talk: sound, ...Object.fromEntries(voices.map((b, i) => [`talk-${i + 1}`, b])) }).flatMap(([name, b]) => (b ? [{ name: name as Part, b }] : []))
  const text = new TextEncoder().encode(JSON.stringify({ format: 'pacerlap', lap, ...(letter ? { letter } : {}), parts: parts.map(({ name, b }) => ({ name, type: name === 'talk' ? letter!.analysis!.talk!.sound : name.startsWith('talk-') ? b.type : TYPE[name], bytes: b.size })) }))
  if (text.length > MANIFEST_MAX) refuse('there is too much in it. Send fewer laps', "This can't go in a file")
  const head = new DataView(new ArrayBuffer(HEAD))
  for (let i = 0; i < 8; i++) head.setUint8(i, MAGIC.charCodeAt(i))
  head.setUint16(8, MAJOR, true)
  head.setUint16(10, MINOR, true)
  head.setUint32(12, text.length, true)
  const body = new Blob([head, text, ...parts.map((p) => p.b)])
  if (body.size + HASH > FILE_MAX) refuse('its video is too long for a file. Save it without', "This lap can't go in a file")
  return new Blob([body, await sealOf(body)], { type: 'application/x-pacerlap' })
}

/** `lap` and `letter` are as they came: checkLap and checkLetter say whether they are. */
export async function readLapFile(f: Blob): Promise<{ lap: SharedLap; letter?: unknown; other: LapFiles; sound?: Blob; /** By their number, 1 to 3. */ voices: Map<number, Blob> } & LapFiles> {
  const not = () => refuse('it is not a lap file'), short = () => refuse('the file is cut short. Ask for it again'), damaged = () => refuse('the file is damaged. Ask for it again')
  const head = new DataView(await f.slice(0, HEAD).arrayBuffer())
  if (head.byteLength < HEAD || [...MAGIC].some((c, i) => head.getUint8(i) !== c.charCodeAt(0))) not()
  if (head.getUint16(8, true) > MAJOR) refuse('a newer version of Pacer made it. Reload this page and try again')
  if (f.size > FILE_MAX) refuse('the file is too big to be a lap')
  const size = head.getUint32(12, true), end = f.size - HASH
  if (size > MANIFEST_MAX) damaged()
  if (HEAD + size > end) short()
  let m: { lap?: unknown; letter?: unknown; parts?: unknown } | null = null
  try {
    m = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await f.slice(HEAD, HEAD + size).arrayBuffer()))
  } catch { /* below */ }
  if (!isObject(m) || !Array.isArray(m.parts) || m.parts.length > PARTS_MAX) return damaged()
  let at = HEAD + size
  const files: Partial<Record<Part, Blob>> = {}
  for (const p of m.parts as unknown[]) {
    // A part this version does not know is passed over; a name is only ever compared.
    if (!isObject(p) || typeof p.name !== 'string' || !/^[a-z0-9-]{1,32}$/.test(p.name) || !Number.isSafeInteger(p.bytes) || (p.bytes as number) < 0) return damaged()
    const name = p.name, next = at + (p.bytes as number)
    if (next > end) short()
    if (Object.hasOwn(TYPE, name)) {
      const known = name as Part
      if (files[known]) damaged()
      files[known] = f.slice(at, next, TYPE[known])
    }
    at = next
  }
  if (at !== end) damaged()
  const seal = new Uint8Array(await f.slice(end).arrayBuffer()), want = await sealOf(f.slice(0, end))
  if (want.some((v, i) => v !== seal[i])) damaged()
  const of = (clip?: Blob, poster?: Blob): LapFiles => ({ ...(clip ? { clip } : {}), ...(poster ? { poster } : {}) })
  return { lap: m.lap as SharedLap, ...(m.letter === undefined ? {} : { letter: m.letter }), other: of(files['clip-1'], files['poster-1']), ...(files.talk ? { sound: files.talk } : {}), voices: new Map([1, 2, 3].flatMap((n) => { const b = files[`talk-${n}` as Part]; return b ? [[n, b] as const] : [] })), ...of(files.clip, files.poster) }   // for importPost to check
}

// ---- what is in it -------------------------------------------------------------------------------

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
type Moov = { at: number; size: number }
/** Where an MP4's index is, from `at` on; null when it has none, or is no MP4. */
async function moovOf(b: Blob, at = 0, within = false): Promise<Moov | null> {
  for (let n = 0; at + 8 < b.size && n < 64; n++) {
    const h = await b.slice(at, at + 32).arrayBuffer(), v = new DataView(h), type = kindAt(h, 4), long = v.getUint32(0) === 1 && h.byteLength >= 16
    const size = long ? Number(v.getBigUint64(8)) : v.getUint32(0), head = long ? 16 : 8
    if (size < 8 || (n === 0 && type !== 'ftyp')) break
    if (type === 'moov' && !within && size <= 16 * BLOCK && at + size <= b.size) return { at, size }
    if (type === 'mdat' && within) return kindAt(h, head + 4) === 'ftyp' ? moovOf(b, at + head) : null
    at += size
  }
  return null
}
const kindAt = (h: ArrayBuffer, i: number): string => String.fromCharCode(...new Uint8Array(h).subarray(i, i + 4))
/** The kinds of track an MP4 has, by its index. */
async function tracksOf(b: Blob): Promise<string[]> {
  const m = await moovOf(b)
  return m ? [...new TextDecoder('latin1').decode(await b.slice(m.at, m.at + m.size).arrayBuffer()).matchAll(/hdlr[^]{8}([^]{4})/g)].map((x) => x[1]!) : []
}
/** Whether a clip has a sound: said on the sheet (WEB-308). */
export const heard = async (clip: Blob): Promise<boolean> => (await tracksOf(clip)).includes('soun')
/** The clip without the moment it was made (WEB-235), which an MP4 says of itself, of each track and of its media: the sheet promises no more
 *  than the day of sending. As long as it was; 0 is the format's "not said". */
export async function undated(clip: Blob): Promise<Blob> {
  // export/longMp4.ts: the film as it was first written lies whole inside `mdat`, with an index of its own that no player reads.
  for (const m of [await moovOf(clip), await moovOf(clip, 0, true)]) if (m) {
    const b = new Uint8Array(await clip.slice(m.at, m.at + m.size).arrayBuffer()), v = new DataView(b.buffer)
    const go = (from: number, to: number): void => {
      for (let at = from; at + 8 <= to;) {
        const size = v.getUint32(at), kind = kindAt(b.buffer, at + 4)
        if (size < 8 || at + size > to) return
        if (kind === 'trak' || kind === 'mdia') go(at + 8, at + size)
        if ((kind === 'mvhd' || kind === 'tkhd' || kind === 'mdhd') && size >= 28) b.fill(0, at + 12, at + 12 + (b[at + 8] === 1 ? 16 : 8))
        at += size
      }
    }
    go(8, b.length)
    clip = new Blob([clip.slice(0, m.at), b, clip.slice(m.at + m.size)], { type: clip.type })
  }
  return clip
}
/** Picture and sound and nothing else (a camera's own file has its GPS beside them), and its first frame decodes. */
export async function checkClip(clip: Blob, v: ClipFigures): Promise<void> {
  const kinds = await tracksOf(clip), no = () => refuse('its video is not a video this browser can play')
  if (clip.size !== v.bytes || !kinds.includes('vide')) no()
  if (kinds.some((k) => k !== 'vide' && k !== 'soun')) refuse('its video has more in it than picture and sound')
  const el = document.createElement('video'), url = URL.createObjectURL(clip)
  try {
    el.muted = el.playsInline = true
    el.preload = 'auto'
    const plays = await new Promise<boolean>((ok) => {
      el.onloadeddata = () => ok(true)
      el.onerror = () => ok(false)
      setTimeout(() => ok(el.readyState > 0), 10_000)   // a browser that will not load a frame unasked
      el.src = url
    })
    if (!plays || el.videoWidth !== v.width || el.videoHeight !== v.height || Math.abs(el.duration - v.durationS) > 1) no()
  } finally {
    el.removeAttribute('src')
    el.load()
    // Not at once: WebKit is still reading a long file when its first frame shows, hears of the end a moment later, and logs a file that is gone
    // meanwhile as an error (WEB-164). The address holds no bytes.
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}
export async function checkPoster(b: Blob): Promise<void> {
  // 4 MB can say 65 535 points each way, which is 16 GB to draw, on every page that has the lap (WEB-152).
  const px = b.size <= POSTER_MAX ? jpegSize(new Uint8Array(await b.arrayBuffer())) : null
  const i = px?.every((v) => v > 0 && v <= POSTER_PX) ? await createImageBitmap(b).catch(() => null) : null
  if (!i) return refuse("its video's picture is not one")
  i.close()
}

export * from './lapCheck'
export { trackLike } from './sameTrack'

// ---- opening one, saving one -----------------------------------------------------------------------

const sameDriver = (a: SharedLap, b: SharedLap): boolean => a.author.handle === b.author.handle && a.author.name === b.author.name
export type Opened = { hash: string; added: boolean; trackId: string; by: string; /** What of it could not be kept here. */ less?: string }
/** Reads a file and keeps its lap, with what came beside it; where to go then, or the line that says why not. The way leads into the studio
 *  (WEB-229): their lap, and mine beside it. Everything in the file is checked before anything of it is kept. */
export async function openLapFile(f: File): Promise<Opened | { line: string }> {
  try {
    const { lap: given, letter: said, other, sound: voice, voices, ...files } = await readLapFile(f), whole = (v: unknown) => ofItsTrack(checkLap(v)), lap = whole(given)
    const { checkLetter } = await import('../friends/letter'), letter = said === undefined ? undefined : checkLetter(said, lap, whole)
    // The other lap's video is looked at before the first lap is kept: one that is not right is the whole file's fault.
    if (!other.clip !== !letter?.clip) refuse('its other video is missing')
    if (other.clip) await checkClip(other.clip, letter!.clip!)
    if (other.clip && other.poster) await checkPoster(other.poster)
    const talk = letter?.analysis?.talk
    if (!voice !== !talk?.sound) refuse('the sound of its talk is missing')
    const heard = voice && await import('../talk/sound').then((m) => m.clean(voice)).catch((e) => { console.warn(e); return refuse('the sound of its talk is not one') })
    if (heard && talk) talk.sound = heard.type
    const spoke = (letter?.exchange?.turns ?? []).filter((t) => t.voice), sounds = new Map<string, Blob>()
    if (spoke.length !== voices.size || spoke.some((t) => !voices.has(t.voice!))) refuse('the sound of a talk is missing')
    for (const t of spoke) {
      const s = await import('../talk/sound').then((m) => m.clean(voices.get(t.voice!)!)).catch((e) => { console.warn(e); return refuse('the sound of a talk is not one') })
      t.analysis!.talk!.sound = s.type
      sounds.set(t.id, s.bytes)
    }
    const { post, added } = await api.importPost(lap, files), beside: (LapPost | null)[] = [], { known } = await import('./inOut')
    // One of a driver the reader blocked is left out, and the notes about it with it. So is one said to be a third person's (WEB-235): nobody
    // speaks for another, so it is the one that is here already, or none. A file that names its sender beside the laps' drivers says so on the page,
    // and its laps come as they would in files of their own (WEB-287); so does one in which others spoke before.
    const apart = !!letter?.from || !!letter?.exchange?.turns.length
    // Only the sender's own brings its video along: nobody hands over another's (WEB-238). No room for it, and the lap comes without.
    const whole1 = (o: SharedLap, i: number) => (i || !other.clip || letter!.from ? api.importPost(o) : api.importPost({ ...o, clip: letter!.clip! }, other).catch(() => api.importPost(o)))
    for (const [i, o] of (letter?.others ?? []).entries()) beside.push(await (sameDriver(o, lap) || apart ? whole1(o, i).then((r) => r.post) : known(api as LocalApi, o)).catch(() => null))
    if (added) refreshFeed()
    const why = files.clip || other.clip ? await import('./clipStore').then((m) => m.whyNoFiles()) : null
    const at = { added, trackId: post.track.id, by: post.author.id, ...(why ? { less: `Opened without the video: ${why}.` } : {}) }
    if (post.mine && !letter?.from) return { ...at, hash: to.lap(post.id) }
    const { letterOf } = await import('../friends/letters'), { keepLetter, noteSeed, takeTalk } = await import('../friends/talks')
    // The lap again without a word: what was said with it stays.
    const k = (!letter && await letterOf(post.id)) || await keepLetter(await idOf(lap), letter ?? { note: '', others: [] }, [post, ...beside], heard?.bytes)
    await noteSeed([post, ...beside.filter((p, i): p is LapPost => !!p && sameDriver(letter!.others[i]!, lap))], lap.author.avatarSeed)
    if (letter?.from) for (const [i, p] of beside.entries()) if (p && !sameDriver(letter.others[i]!, lap)) await noteSeed([p], letter.others[i]!.author.avatarSeed)
    const so = letter && await takeTalk(k.ref, lap, letter, [post, ...beside], sounds, heard?.bytes).catch((e) => { console.error(e); return null })
    // Somebody spoke before, or speaks of others' laps, or says something at a place of the lap (WEB-345): that is a story, and then it is the
    // reader's turn. A lap with a line of words is raced.
    if (so && (letter?.from || letter?.exchange?.turns.length || k.analysis)) return { ...at, added: added || so.news, hash: to.talk(so.talk) }
    if (letter?.from) {
      const all = [post, ...beside].flatMap((p) => p ?? []), own = all.find((p) => p.mine), rest = all.filter((p) => p !== own)
      return { ...at, hash: to.compare(...[...rest, ...(own ? [own] : [])].map((p) => p.id)) }
    }
    const mine = k.answers ?? [k.analysis?.a, k.analysis?.b].find((id) => beside.some((p) => p?.mine && p.id === id))
    return { ...at, hash: mine ? to.compare(post.id, mine) : to.compare(post.id) }
  } catch (e) {
    // Read off a disk that has gone, say.
    return { line: e instanceof DOMException ? "This lap can't be opened: the file can't be read." : lineOf(e) }
  }
}

/** What the file is called: the track and the time, nothing of the recording. */
export const fileName = (p: LapPost, time: string): string => `${`${p.track.name} ${time}`.replace(/:/g, '.').replace(/[\\/*?"<>|]/g, '').replace(/^\.+/, '') || 'lap'}.pacerlap`
