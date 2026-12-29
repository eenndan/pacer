// SRV-100: a recording that was kept is not read again by itself, so one whose best lap was seven rounds in one had it for good. Its fixes are kept, and are read here by the rules of today: with the start line
// where the driver put it, the names given and the sector lines. In the worker (scan.worker.ts); what it would change is said by `changes` (app/readAgain.ts asks first, and puts nothing on by itself).
import type { Session } from '../contracts'
import type { Core } from '../core/index'
import { lapTime } from '../app/format'
import { analyzeDetailed, type Analysis } from './index'
import { median } from './np'
import { near } from './retime'
import type { TrackSeed } from './track'

type Line = [number, number, number, number]
/** What is asked of a kept Session. */
export type Old = Pick<Session, 'key' | 'name' | 'bytes' | 't' | 'x' | 'y' | 'raw' | 'track' | 'kept' | 'g' | 'thetaB' | 'gpsLagS' | 'sectorLines'>
export interface Newer { session: Session; analysis: Analysis; sectorLines?: Line[] }

/** How far the frame has moved, m: its middle is that of the fixes that are believed, and they are others now. */
const FAR = 0.05
function moved(old: Old, now: Session): (l: readonly number[]) => Line {
  const dx: number[] = [], dy: number[] = []
  for (let i = 0, k = 0, step = Math.max(1, Math.floor(old.t.length / 500)); i < old.t.length; i += step) {
    while (k + 1 < now.t.length && Math.abs(now.t[k + 1]! - old.t[i]!) <= Math.abs(now.t[k]! - old.t[i]!)) k++
    if (Math.abs((now.t[k] ?? NaN) - old.t[i]!) < 0.02) { dx.push(now.x[k]! - old.x[i]!); dy.push(now.y[k]! - old.y[i]!) }
  }
  const mx = dx.length ? median(dx) : 0, my = dy.length ? median(dy) : 0, [x, y] = Math.hypot(mx, my) < FAR && old.t.length === now.t.length ? [0, 0] : [mx, my]
  return (l) => [l[0]! + x, l[1]! + y, l[2]! + x, l[3]! + y]
}

export function newer(old: Old, core: Core, tracks: readonly TrackSeed[]): Newer {
  const read = (home?: { name: string | null; line: Line }) => analyzeDetailed({ ...old.raw, imu: undefined } as never, core, { key: old.key, name: old.name, bytes: old.bytes },
    { gpsLagS: old.gpsLagS ?? 0, kept: { imu: old.kept, g: old.g, thetaB: old.thetaB }, tracks, home })
  const { name, line, fitted, confirmed } = old.track
  let a = read()
  const to = moved(old, a.session), own = to(line), t = a.session.track
  // Where the driver put the line, there it is. A name whose track was taken out since stays, and with it the line it was timed by.
  if (fitted && confirmed !== undefined) { a = a.analysis.recut(own, confirmed); a.session.track.name = name }
  else if (name && !t.name && !t.unlike && !t.unpassed) a = read({ name, line: own })
  else if (name && t.name && near(t.line as Line, own)) t.name = name
  const s = a.session
  if (old.raw.logger) s.raw = old.raw   // with its film
  return { ...a, ...(old.sectorLines ? { sectorLines: old.sectorLines.map(to) } : {}) }
}

/** By less than this a best lap is not read otherwise, s: GPS knows it no better. */
const SAME_S = 0.05
type Laps = Pick<Session, 'laps' | 'summary'>
const bestOf = (s: Laps): number | null => s.laps.find((l) => l.n === s.summary.fastestN)?.timeS ?? null
/** What would change, for the one whose recording it is; '': nothing one would see. */
export function changes(old: Laps, now: Laps): string {
  const was = bestOf(old), is = bestOf(now), n = (s: Laps): number => s.laps.filter((l) => l.valid).length, a = n(old), b = n(now), laps = (k: number): string => `${k} ${k === 1 ? 'lap' : 'laps'}`
  if (was === null) return is === null ? '' : `It has no lap time now. It would have ${laps(b)}, the best ${lapTime(is)}.`
  if (is === null) return `Your best lap, ${lapTime(was)}, would go, and no other would take its place: GPS was too poor to time a lap.`
  const other = Math.abs(was - is) >= SAME_S
  if (!other && a === b) return ''
  return `${other ? `Your best lap, ${lapTime(was)}, would be ${lapTime(is)}` : `Your best lap stays ${lapTime(is)}`}${a === b ? '' : `${other ? ', and' : ', but'} it would have ${laps(b)}, not ${a}`}.`
}
