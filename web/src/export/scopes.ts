// WEB-170: what an export can be of — the desktop's Scope row (export_controller._EXPORT_SCOPE_OPTIONS, export_video.build_scope_specs):
// a lap, the best lap, every counted lap as a file each, the whole recording, or the pass being studied — and the overlay's
// two options. DOM-free: scopesRun.ts starts it, ExportScopes.tsx shows it, check.mjs holds it to the desktop (dump_export_scopes.py).
import type { Lap, Session } from '../contracts'
import { deltaAlongLap } from './deltaAlong'
import { label, mediaAt } from '../analysis/pass'
import { stretchOf } from '../analysis/typical'
import type { LapJob, LapSpan } from './protocol'

export type Scope = 'lap' | 'best' | 'laps' | 'session' | 'pass'
/** The rows, their words and order; the pass's comes last and only while one is studied, and is never remembered. */
export const SCOPES: [Exclude<Scope, 'pass'>, string][] = [['lap', 'This lap'], ['best', 'Best lap'], ['laps', 'All laps — one file per lap'], ['session', 'Full session — the whole recording']]
export interface Pass { lapN: number; key: number }
export interface Options { bar: boolean; g: boolean }
/** localStorage: the scope's row, the Δ bar, the g-meter: "0 0 0". */
export const KEPT = 'pacer.export'
export const parseKept = (v: string | null): [number, number, number] => {
  const [s, bar, g] = (v ?? '').split(' ')
  return [/^\d$/.test(s ?? '') && +s! < SCOPES.length ? +s! : 0, bar === '1' ? 1 : 0, g === '1' ? 1 : 0]
}

// What the encoder gives when it is asked for 15 Mbit/s, sound included (measured in Chrome on an M-series Mac, WEB-186): 15.7 of every
// camera-like 1080p film tried, also of a poor one; less only where there is little in the picture, 8.1 of the demo's drawn film.
const BITS = 15.7e6, DRAWN = 8.1e6, THIN = 5e6 // a source below this may hold next to nothing: then the figure is the most it can be
const USUAL = 3 // × real time, until this visit has timed an export: a laptop made 3.4 to 6.8
let timed: number | null = null
let made: { of: Session['raw']; rate: number } | null = null
/** An export of `s` ran at `x` times real time and came to `rate` bytes a second: the next one of this recording will too. */
export const took = (x: number, s?: Session, rate?: number | null): void => { timed = x; if (s && rate) made = { of: s.raw, rate } }

/** export_video.pass_window_for_export, media seconds, and the time printed for it; null where the lap has no timed pass there. */
export function passOf(s: Session, { lapN, key }: Pass): { cut: { from: number; to: number }; pass: NonNullable<LapJob['pass']> } | null {
  const e = stretchOf(s, lapN, key), lap = s.laps.find((l) => l.n === lapN)
  const timeS = key > 0 ? lap?.corners?.[s.corners!.list.findIndex((c) => c.n === key)]?.timeS
    : s.stats?.splits?.rows.some((r) => r.n === lapN) ? s.stats.lapS?.raw?.[lapN]?.[-key - 1] : null
  if (!e || timeS == null || !Number.isFinite(timeS)) return null
  const [entry, exit, a, b] = e.map((t) => mediaAt(s, t)) as [number, number, number, number]
  const from = Math.min(entry, Math.max(0, a)), to = Math.max(exit, Math.min(b, footageS(s)))
  return from <= entry && entry < exit && exit <= to ? { cut: { from, to }, pass: { label: label(key), timeS, entry, exit } } : null
}
/** The recording's length: its last chapter's end. */
export const footageS = (s: Session): number => {
  const { chapterMediaStartS: st, chapterDurationS: d } = s.raw, k = st.length - 1
  return (st[k] ?? 0) + (d[k] ?? 0)
}

function span(s: Session, lap: Lap): LapSpan {
  const { fastestN, fastestS } = s.summary, best = lap.n === fastestN
  const along = !best && fastestN !== null && fastestS !== null ? deltaAlongLap(s, lap.n, fastestN) : null
  return { n: lap.n, timeS: lap.timeS, startMediaT: lap.startMediaT, endMediaT: lap.endMediaT, isBest: best, flagged: !lap.clean,
    ...(along ? { delta: { ...along, gapS: lap.timeS - fastestS! } } : {}) }
}

export type Telemetry = Omit<LapJob, 'type' | 'mode' | 'chapters' | 'out'>
/** What the worker draws of a lap, of a pass of it, or (`what` null) of the whole recording. */
export function telemetryOf(s: Session, what: Lap | Pass | null, o: Options): Telemetry {
  const all = what === null, p = what && 'key' in what ? passOf(s, what) : null
  const lap = all ? null : s.laps.find((l) => l.n === (what && 'key' in what ? what.lapN : what!.n))!
  if (what && 'key' in what && !p) throw new Error(`Lap ${what.lapN} has no timed pass through ${label(what.key)} to export.`)
  const laps = all ? s.laps.filter((l) => l.valid).map((l) => span(s, l)) : undefined
  // the lap's samples plus one either side, and the pass's run-up and run-off where they reach out of the lap
  let i0 = all ? 0 : Math.max(0, lap!.startIdx - 1), i1 = all ? s.mediaT.length : Math.min(s.mediaT.length, lap!.endIdx + 2)
  if (p) {
    while (i0 > 0 && s.mediaT[i0]! > p.cut.from) i0--
    while (i1 < s.mediaT.length && s.mediaT[i1 - 1]! < p.cut.to) i1++
  }
  return {
    lap: lap ? span(s, lap) : { n: 0, timeS: 0, startMediaT: 0, endMediaT: footageS(s), isBest: false },
    ...(all ? { cut: { from: 0, to: footageS(s) }, laps } : p ?? {}),
    mediaT: s.mediaT.slice(i0, i1), x: Float32Array.from(s.x.subarray(i0, i1)), y: Float32Array.from(s.y.subarray(i0, i1)), speed: Float32Array.from(s.speed.subarray(i0, i1)),
    bar: o.bar && !p, ...(o.g && s.g ? { g: { g: s.g, t: s.t, mediaT: s.mediaT, gpsLagS: s.gpsLagS } } : {}),
  }
}

/** The laps a scope makes a file of; none for the pass and the whole recording. */
export const lapsOf = (s: Session, scope: Scope, lap: Lap): Lap[] => scope === 'laps' ? s.laps.filter((l) => l.valid)
  : scope === 'best' ? s.laps.filter((l) => l.n === s.summary.fastestN) : scope === 'lap' ? [lap] : []

const size = (b: number): string => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`)
const long = (s: number): string => (s < 90 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`)

/** What to expect: [what it renders, its size and how long it takes, its bytes]. `source`: the bytes of the recording's files; null: the demo. */
export function expect(s: Session, scope: Scope, lap: Lap, pass: Pass | null, source: number | null = Infinity): [string, string, number] {
  const laps = lapsOf(s, scope, lap), p = scope === 'pass' && pass ? passOf(s, pass) : null
  const seconds = scope === 'session' ? footageS(s) : p ? p.cut.to - p.cut.from : laps.reduce((a, l) => a + l.endMediaT - l.startMediaT, 0)
  const out = laps.filter((l) => !l.clean).length
  const known = made?.of === s.raw, bytes = seconds * (known ? made!.rate : (source === null ? DRAWN : BITS) / 8)
  const about = !known && source !== null && 8 * source < THIN * footageS(s) ? 'at most' : 'about'
  const what = p ? `Lap ${pass!.lapN}'s pass through ${p.pass.label}, from its lead-in to 1 s after the exit, with ${p.pass.label}'s time and no lap clock.`
    : scope === 'session' ? 'The whole recording; the overlay follows the laps.'
      : scope === 'laps' ? `${laps.length} laps, one file each${out ? ` · ⚠ ${out} not counted` : ''}.` : `Lap ${laps[0]!.n}${out ? ' · ⚠ not counted' : ''}.`
  return [what, `${long(seconds)} of video: ${about} ${size(bytes)}, about ${long(seconds / (timed ?? USUAL))} to make.`, bytes]
}

/** WEB-180: said before it starts. `room`: what the browser says it may still store; null: a place picked by hand, whose room no
 *  browser tells a page, so a big file says that much. */
export const roomLine = (bytes: number, room: number | null): string =>
  room === null ? (bytes >= 2e9 ? ' Pick a disk with that much free: the browser cannot see how full it is.' : '')
    : bytes > room ? ` This browser has room for about ${size(Math.max(0, room))} more, so it may not fit: free some, or export fewer laps.` : ''
