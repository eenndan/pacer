// WEB-170: what an export can be of — the desktop's Scope row (export_controller._EXPORT_SCOPE_OPTIONS, export_video.build_scope_specs):
// a lap, the best lap, every counted lap as a file each, the whole recording, or the pass being studied — and the overlay's
// two options. DOM-free: scopesRun.ts starts it, ExportScopes.tsx shows it, check.mjs holds it to the desktop (dump_export_scopes.py).
import type { Lap, Session } from '../contracts'
import { deltaAlongLap, refAlongLap, type RefGap } from './deltaAlong'
import { covers } from '../analysis/beside'
import { costOf, filmFrom, footageS } from './estimate'
import { label, mediaAt } from '../analysis/pass'
import { stretchOf } from '../analysis/typical'
import type { FrameChoice } from './frameShape'
import type { Extras } from './looks'
import type { LapJob, LapSpan } from './protocol'

export type Scope = 'lap' | 'best' | 'laps' | 'session' | 'pass'
/** The rows, their words and order; the pass's comes last and only while one is studied, and is never remembered. */
export const SCOPES: [Exclude<Scope, 'pass'>, string][] = [['lap', 'This lap'], ['best', 'Best lap'], ['laps', 'All laps — one file per lap'], ['session', 'Full session — the whole recording']]
export interface Pass { lapN: number; key: number }
/** `ref` (WEB-192): the reference loaded from another recording, which a lap's Δ is then against, as on the desktop. */
export interface Options { bar: boolean; g: boolean; ref?: RefGap | null
  /** WEB-208: seconds before the start line and after the flag, of a lap; the frame; and what the look is given besides. */
  lead?: number; frame?: FrameChoice; extras?: Extras
  /** The look's things for each film of a batch; the packets as they are, with no look; or the overlay alone, as pictures. */
  extrasOf?: (what: Lap | Pass | null) => Extras; quick?: boolean; png?: boolean
  /** Bits a second asked of the encoder. */
  asked?: number }
/** localStorage: the scope's row, the Δ bar, the g-meter: "0 0 0". */
export const KEPT = 'pacer.export'
export const parseKept = (v: string | null): [number, number, number] => {
  const [s, bar, g] = (v ?? '').split(' ')
  return [/^\d$/.test(s ?? '') && +s! < SCOPES.length ? +s! : 0, bar === '1' ? 1 : 0, g === '1' ? 1 : 0]
}

/** export_video.pass_window_for_export, media seconds, and the time printed for it; null where the lap has no timed pass there. */
export function passOf(s: Session, { lapN, key }: Pass): { cut: { from: number; to: number }; pass: NonNullable<LapJob['pass']> } | null {
  const e = stretchOf(s, lapN, key), lap = s.laps.find((l) => l.n === lapN)
  const timeS = key > 0 ? lap?.corners?.[s.corners!.list.findIndex((c) => c.n === key)]?.timeS
    : s.stats?.splits?.rows.some((r) => r.n === lapN) ? s.stats.lapS?.raw?.[lapN]?.[-key - 1] : null
  if (!covers(s, lap) || !e || timeS == null || !Number.isFinite(timeS)) return null
  const [entry, exit, a, b] = e.map((t) => mediaAt(s, t)) as [number, number, number, number]
  const from = Math.min(entry, Math.max(filmFrom(s), a)), to = Math.max(exit, Math.min(b, footageS(s)))
  return from <= entry && entry < exit && exit <= to ? { cut: { from, to }, pass: { label: label(key), timeS, entry, exit } } : null
}
function span(s: Session, lap: Lap, ref?: RefGap | null): LapSpan {
  const { fastestN, fastestS } = s.summary, best = lap.n === fastestN
  const own = !best && !ref && fastestN !== null && fastestS !== null ? deltaAlongLap(s, lap.n, fastestN) : null
  const delta = own ? { ...own, gapS: lap.timeS - fastestS! } : !best && ref ? refAlongLap(s, lap.n, ref) : null
  return { n: lap.n, timeS: lap.timeS, startMediaT: lap.startMediaT, endMediaT: lap.endMediaT, isBest: best, flagged: !lap.clean,
    ...(delta ? { delta } : {}) }
}

export type Telemetry = Omit<LapJob, 'type' | 'mode' | 'chapters' | 'out'>
/** What the worker draws of a lap, of a pass of it, or (`what` null) of the whole recording. */
export function telemetryOf(s: Session, what: Lap | Pass | null, o: Options): Telemetry {
  const all = what === null, p = what && 'key' in what ? passOf(s, what) : null
  const lap = all ? null : s.laps.find((l) => l.n === (what && 'key' in what ? what.lapN : what!.n))!
  if (what && 'key' in what && !p) throw new Error(`Lap ${what.lapN} has no timed pass through ${label(what.key)} to export.`)
  const laps = all ? s.laps.filter((l) => l.valid).map((l) => span(s, l, o.ref)) : undefined
  // the run-up and the run-off, as much of them as there is (export_video.lap_window_for_export)
  const cut = lap && !p && o.lead ? { from: Math.min(lap.startMediaT, Math.max(filmFrom(s), lap.startMediaT - o.lead)), to: Math.max(lap.endMediaT, Math.min(lap.endMediaT + o.lead, footageS(s))) } : null
  // the lap's samples plus one either side, and the pass's run-up and run-off where they reach out of the lap
  let i0 = all ? 0 : Math.max(0, lap!.startIdx - 1), i1 = all ? s.mediaT.length : Math.min(s.mediaT.length, lap!.endIdx + 2)
  const own = [i0, i1] as const, reach = p?.cut ?? cut
  if (reach) {
    while (i0 > 0 && s.mediaT[i0]! > reach.from) i0--
    while (i1 < s.mediaT.length && s.mediaT[i1 - 1]! < reach.to) i1++
  }
  return {
    lap: lap ? span(s, lap, o.ref) : { n: 0, timeS: 0, startMediaT: filmFrom(s), endMediaT: footageS(s), isBest: false },
    ...(all ? { cut: { from: filmFrom(s), to: footageS(s) }, laps } : p ?? {}),
    ...(cut ? { cut, line: { x: Float32Array.from(s.x.subarray(...own)), y: Float32Array.from(s.y.subarray(...own)) } } : {}),
    ...(o.frame ? { frame: o.frame } : {}), ...(o.extras ? { extras: o.extras } : {}),
    mediaT: s.mediaT.slice(i0, i1), x: Float32Array.from(s.x.subarray(i0, i1)), y: Float32Array.from(s.y.subarray(i0, i1)), speed: Float32Array.from(s.speed.subarray(i0, i1)),
    bar: o.bar && !p, ...(o.ref ? { ref: true } : {}), ...(o.g && s.g ? { g: { g: s.g, t: s.t, mediaT: s.mediaT, gpsLagS: s.gpsLagS } } : {}),
  }
}

/** The laps a scope makes a file of; none for the pass and the whole recording. */
export const lapsOf = (s: Session, scope: Scope, lap: Lap): Lap[] => scope === 'laps' ? s.laps.filter((l) => l.valid && covers(s, l))
  : scope === 'best' ? s.laps.filter((l) => l.n === s.summary.fastestN) : scope === 'lap' ? [lap] : []

/** What to expect: [what it renders, its size and how long it takes, its bytes]. `source`: the bytes of the recording's files; null: the demo. */
export function expect(s: Session, scope: Scope, lap: Lap, pass: Pass | null, source: number | null = Infinity): [string, string, number] {
  const laps = lapsOf(s, scope, lap), p = scope === 'pass' && pass ? passOf(s, pass) : null
  const seconds = scope === 'session' ? footageS(s) - filmFrom(s) : p ? p.cut.to - p.cut.from : laps.reduce((a, l) => a + l.endMediaT - l.startMediaT, 0)
  const out = laps.filter((l) => !l.clean).length
  const what = p ? `Lap ${pass!.lapN}'s pass through ${p.pass.label}, from its lead-in to 1 s after the exit, with ${p.pass.label}'s time and no lap clock.`
    : scope === 'session' ? 'The whole recording; the overlay follows the laps.'
      : scope === 'laps' ? `${laps.length} laps, one file each${out ? ` · ⚠ ${out} not counted` : ''}.` : `Lap ${laps[0]!.n}${out ? ' · ⚠ not counted' : ''}.`
  return [what, ...costOf(s, seconds, source)]
}
