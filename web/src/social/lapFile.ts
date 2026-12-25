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
import { CAPTION_MAX, CONDITIONS, HANDLE_RE, SESSION_LAPS_MAX, SocialError, VEHICLE_CLASSES, VISIBILITIES, type ClipFigures, type LapFiles, type LapPost, type LapTelemetry, type LapTrace, type SharedLap, type User } from './contracts'
import type { Letter } from '../friends/letter'
import { refreshFeed } from './kept'
import type { LocalApi } from './localApi'
import { astray } from './layouts'
import { atFraction, sectorsOf } from './maths'
import { jpegSize, plainText } from './outside'
import { to } from './routes'
import { fromFile } from './setup'
import { lineOf } from './ui'

const MAGIC = 'PACERLAP', MAJOR = 1, MINOR = 5   // 1: `letter` (WEB-229); 2: the other lap's video (WEB-238); 3: a talk and its sound (WEB-252); 4: `setup` (WEB-283); 5: who sends it, where that is no driver of it, and what was said before (WEB-287)
const HEAD = 16, HASH = 32, BLOCK = 1 << 20
/** A quarter of an hour of video at the clips' own rate; and far more than any lap's text. */
export const FILE_MAX = 512e6
export const MANIFEST_MAX = 1 << 20
const PARTS_MAX = 16, POSTER_MAX = 4e6, POSTER_PX = 2048
/** `-1`: of the first of the letter's `others`. Drawings name laps so, too. */
const TYPE = { poster: 'image/jpeg', clip: 'video/mp4', 'poster-1': 'image/jpeg', 'clip-1': 'video/mp4', talk: 'audio/mp4', 'talk-1': 'audio/mp4', 'talk-2': 'audio/mp4', 'talk-3': 'audio/mp4' } as const
type Part = keyof typeof TYPE

export const refuse = (what: string, lead = "This lap can't be opened"): never => { throw new SocialError('invalid', `${lead}: ${what}.`) }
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
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi
const isMs = (v: number) => Math.round(v * 1000) / 1000 === v
const TRACE_MAX = 1001, TELEMETRY_MAX = 4001
const DAY_S = 86400, FAR_M = 1e5, FAST = 300, HUE_MAX = 2 ** 32
const FIRST_MS = Date.UTC(2020, 0)
/** Text is shown as text wherever it is, so a tag in it does nothing; nobody means one either. */
const TAG = /<[a-z!/?][^>]*>/i

/** `v` as a lap, with nothing in it but what the contract names; or the first thing that is wrong, in a line. */
export function checkLap(v: unknown, lead?: string): SharedLap {
  const bad = (what: string): never => refuse(what, lead)
  const obj = (x: unknown, what: string): Record<string, unknown> => (isObject(x) ? x : bad(`${what} missing`))
  const text = (x: unknown, what: string, min: number, max: number): string => {
    if (typeof x !== 'string') return bad(`${what} missing`)
    if (x.length > 16 * max) return bad(`${what} too long`)   // before it is gone through
    const s = plainText(x)
    if (TAG.test(s)) bad(`${what.replace(/ (is|are)$/, '')} has HTML in it`)
    return s.length < min || s.length > max ? bad(`${what} ${s.length ? 'too long' : 'empty'}`) : s
  }
  const list = (x: unknown, n: number, lo: number, hi: number, what: string): number[] =>
    Array.isArray(x) && x.length === n && x.every((k) => num(k, lo, hi)) ? x as number[] : bad(`${what} out of range`)
  const one = <T extends string>(x: unknown, all: readonly T[], what: string): T => (all.includes(x as T) ? x as T : bad(`${what} unknown`))
  /** The line is about as long as it says. Its corners are looked for at every step of it, so one of 16 000 km took 4 s and 180 MB (WEB-152). */
  const goes = (x: number[], y: number[], lengthM: number) => x.reduce((d, v, i) => (i ? d + Math.hypot(v - x[i - 1]!, y[i]! - y[i - 1]!) : 0), 0) <= 3 * lengthM + 1000
  const rising = (t: number[]) => t.every((k, i) => !i || k >= t[i - 1]!)

  const o = obj(v, 'the lap is'), a = obj(o.author, 'its driver is'), k = obj(o.track, 'its track is')
  const lapTimeS = num(o.lapTimeS, 0.001, DAY_S) && isMs(o.lapTimeS) ? o.lapTimeS : bad('its lap time is out of range')
  const columns = (v: unknown, max: number, what: string): LapTrace => {
    const c = obj(v, `${what} is`), n = Array.isArray(c.t) ? c.t.length : 0, is = `${what} is`
    if (n < 2 || n > max) bad(`${what} has ${n} samples`)
    const t = list(c.t, n, 0, DAY_S, is), speed = list(c.speed, n, 0, FAST, is)
    if (t[0] !== 0 || t[n - 1] !== lapTimeS || !rising(t)) bad(`${what} is not of its lap time`)
    const lengthM = num(c.lengthM, 1, FAR_M) ? c.lengthM : bad(`${what} is out of range`), x = list(c.x, n, -FAR_M, FAR_M, is), y = list(c.y, n, -FAR_M, FAR_M, is)
    if (!goes(x, y, lengthM)) bad(`${what} is longer than its lap`)
    return { lengthM, t, speed, x, y, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed), ...(c.logger === true ? { logger: true as const } : {}) }
  }
  const trace = columns(o.trace, TRACE_MAX, 'its line'), n = trace.t.length
  let telemetry: LapTelemetry | undefined
  if (o.telemetry !== undefined) {
    const f = columns(o.telemetry, TELEMETRY_MAX, 'its telemetry'), m = f.t.length, step = (m - 1) / (n - 1), g = (o.telemetry as Record<string, unknown>).g
    // Two pages print one Δ only if both columns are the one lap.
    const near = (by: number, one: number[], all: number[]) => one.every((p, i) => Math.abs(all[i * step]! - p) <= by)
    if (!Number.isInteger(step) || !near(0.002, trace.t, f.t) || !near(0.02, trace.speed, f.speed) || !near(0.5, trace.x, f.x) || !near(0.5, trace.y, f.y)) bad('its telemetry is of another lap')
    telemetry = f
    if (trace.logger || f.logger) trace.logger = f.logger = true   // one lap, one logger: said of either, it is so of both (WEB-298)
    if (g !== undefined) {
      const c = obj(g, 'its g-meter is')
      telemetry.g = { across: list(c.across, m, -50, 50, 'its g-meter is'), along: list(c.along, m, -50, 50, 'its g-meter is'), source: one(c.source, ['accl', 'gps'], "its g-meter's source is") }
    }
  }
  const line = Array.isArray(k.outline) && k.outline.length > 1 && k.outline.length <= TRACE_MAX ? k.outline as unknown[] : bad("its track's outline is out of range")
  const outline = line.map((p) => list(p, 2, -FAR_M, FAR_M, "its track's outline is") as [number, number]), lengthM = num(k.lengthM, 1, FAR_M) ? k.lengthM : bad("its track's length is out of range")
  if (!goes(outline.map((p) => p[0]), outline.map((p) => p[1]), lengthM)) bad("its track's outline is longer than the track")
  let session: SharedLap['session'], clip: ClipFigures | undefined
  if (o.session !== undefined) {
    const s = obj(o.session, 'its session is'), laps = s.laps, what = "its session's laps are"
    if (!Array.isArray(laps) || laps.length > SESSION_LAPS_MAX) return bad(`${what} out of range`)
    session = { bestN: num(s.bestN, 1, 1e6) ? s.bestN : bad(`${what} out of range`), laps: laps.map((x) => {
      const l = obj(x, what)
      return { n: num(l.n, 1, 1e6) ? l.n : bad(`${what} out of range`), timeS: num(l.timeS, 0.001, DAY_S) ? l.timeS : bad(`${what} out of range`),
        ...(l.sectorsS === undefined ? {} : { sectorsS: list(l.sectorsS, 3, 0, DAY_S, what) }), ...(l.off === true ? { off: true } : {}) }
    }) }
  }
  const with_ = o.setup === undefined ? undefined : fromFile(o.setup), setup = with_ === null ? bad('what it was driven with is out of range') : with_
  if (o.clip !== undefined) {
    const c = obj(o.clip, "its video's figures are"), what = "its video's figures are"
    const is = (x: unknown, lo: number, hi: number): number => (num(x, lo, hi) ? x : bad(`${what} out of range`))
    const durationS = is(c.durationS, 0.01, DAY_S), t = list(c.t, n, 0, durationS + 1, what)
    if (!rising(t)) bad(`${what} out of order`)
    clip = { bytes: is(c.bytes, 1, FILE_MAX), width: is(c.width, 2, 8192), height: is(c.height, 2, 8192), durationS, ...(c.fps === undefined ? {} : { fps: is(c.fps, 1, 480) }), t }
  }
  return {
    author: { handle: typeof a.handle === 'string' && HANDLE_RE.test(a.handle) ? a.handle : bad("its driver's handle is not one"), name: text(a.name, "its driver's name is", 1, 40).replace(/\p{Zs}+/gu, ' '), avatarSeed: num(a.avatarSeed, -HUE_MAX, HUE_MAX) ? a.avatarSeed : bad("its driver's colour is out of range") },
    track: { name: text(k.name, "its track's name is", 1, 60).replace(/\p{Zs}+/gu, ' '), country: text(k.country, "its track's country is", 0, 60), lengthM, outline },
    lapTimeS, sharedAt: num(o.sharedAt, FIRST_MS, 1e13) && Number.isInteger(o.sharedAt) ? o.sharedAt : bad('its date is out of range'),
    vehicleClass: one(o.vehicleClass, VEHICLE_CLASSES, 'its class is'), conditions: one(o.conditions, CONDITIONS, 'its conditions are'), visibility: one(o.visibility, VISIBILITIES, 'who may see it is'),
    caption: text(o.caption, 'its caption is', 0, CAPTION_MAX), sectorsS: sectorsOf(trace), trace, ...(telemetry ? { telemetry } : {}), ...(session ? { session } : {}), ...(setup ? { setup } : {}), ...(o.demo === true ? { demo: true as const } : {}), ...(clip ? { clip } : {}),
  }
}

const PARTS = 8, SPEEDS = 3
/** A lap out of a file is one lap (WEB-235): its line runs on its track, the track's way round, and its speeds are of its times. Else it
 *  would stand at a track it was never driven on, with gaps that look as true as any. */
export function ofItsTrack<T extends { track: Pick<SharedLap['track'], 'lengthM' | 'outline'>; trace: LapTrace }>(l: T, lead?: string): T {
  const way = astray(l.track, l.trace)
  if (way) refuse(way === 'turned' ? 'it goes round its track the other way' : 'it was not driven on the track it names', lead)
  const { t, speed, lengthM } = l.trace, run = [0]
  for (let i = 1; i < t.length; i++) run.push(run[i - 1]! + (t[i]! - t[i - 1]!) * (speed[i]! + speed[i - 1]!) / 2)
  for (let k = 0; k < PARTS; k++) {
    const m = atFraction(run, (k + 1) / PARTS) - atFraction(run, k / PARTS), by = (m * PARTS) / lengthM
    if (!(by > 1 / SPEEDS && by < SPEEDS)) refuse('its speeds are not of its times', lead)
  }
  return l
}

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

// ---- where it belongs ----------------------------------------------------------------------------

/** The same lap has the same id, with its clip or without: a second import finds the first. */
export const idOf = async (l: SharedLap): Promise<string> =>
  `f-${[...(await sha(new TextEncoder().encode(JSON.stringify([l.lapTimeS, l.sharedAt, l.trace.t, l.trace.x, l.trace.y])))).subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')}`

/** `name`, or with the first number that makes it one nobody has. */
export function free(name: string, max: number, sep: string, taken: (n: string) => boolean): string {
  for (let i = 1; ; i++) {
    const end = i > 1 ? `${sep}${i}` : '', n = name.slice(0, max - end.length) + end
    if (!taken(n)) return n
  }
}

/** The driver a file names, as somebody here. Nothing proves who wrote it, so it never touches who is here already: the same
 *  handle and name are the same friend, and anybody else's handle gets a number. Who has no name yet is "A friend", and so is
 *  whoever calls themselves "You": on every page that is the reader. */
export function driverOf(a: SharedLap['author'], friends: readonly User[], others: readonly User[]): User {
  const id = `f:${a.handle}:${a.name}`, nobody = a.handle === 'you', all = [...friends, ...others]
  return friends.find((u) => u.id === id) ?? { id, handle: free(nobody ? 'friend' : a.handle, 20, '_', (h) => all.some((u) => u.handle === h)),
    name: /^you$/i.test(a.name) ? 'A friend' : a.name, avatarSeed: a.avatarSeed, homeTrackId: null, bio: '' }
}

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
