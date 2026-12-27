// Whether what somebody hands over is a lap, field by field, and where it belongs (WEB-115): the rules of `lapFile.ts` that need no page, so that a
// server holds a lap to the very same ones (SRV-3). Pure, no DOM.

import { CAPTION_MAX, CONDITIONS, DRIVER_NAME_MAX, HANDLE_RE, SESSION_LAPS_MAX, SocialError, VEHICLE_CLASSES, VISIBILITIES, type ClipFigures, type LapTelemetry, type LapTrace, type SharedLap, type User } from './contracts'
import { isDrift, isOpen } from './checks'
import { astray } from './layouts'
import { atFraction, sectorsOf } from './maths'
import { plainText } from './outside'
import { fromFile } from './setup'

/** A quarter of an hour of video at the clips' own rate; and far more than any lap's text. */
export const FILE_MAX = 512e6

export const refuse = (what: string, lead = "This lap can't be opened"): never => { throw new SocialError('invalid', `${lead}: ${what}.`) }
const sha = (b: BufferSource) => crypto.subtle.digest('SHA-256', b).then((d) => new Uint8Array(d))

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
    return { lengthM, t, speed, x, y, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed), ...(c.logger === true ? { logger: true as const } : {}), ...(c.openMs === undefined ? {} : { openMs: isOpen(c.openMs) ? c.openMs : bad(`${what} is out of range`) }), ...(c.drift === undefined ? {} : { drift: isDrift(c.drift) ? c.drift : bad(`${what} is out of range`) }) }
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
    const openMs = Math.max(trace.openMs ?? 0, f.openMs ?? 0)   // and one time, known as far as it is
    if (openMs) trace.openMs = f.openMs = openMs
    const drift = trace.drift ?? f.drift   // and one drift
    if (drift) trace.drift = f.drift = drift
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
    author: { handle: typeof a.handle === 'string' && HANDLE_RE.test(a.handle) ? a.handle : bad("its driver's handle is not one"), name: text(a.name, "its driver's name is", 1, DRIVER_NAME_MAX).replace(/\p{Zs}+/gu, ' '), avatarSeed: num(a.avatarSeed, -HUE_MAX, HUE_MAX) ? a.avatarSeed : bad("its driver's colour is out of range") },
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
