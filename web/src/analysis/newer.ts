// SRV-100: a recording that was kept is not read again by itself, so one whose best lap was seven rounds in one had it for good. Its fixes are kept, and are read here by the rules of today: with the start line
// where it was, the names given and the sector lines. In the worker (scan.worker.ts); what it would change is said by `changes` (app/readAgain.ts asks first, and puts nothing on by itself).
import type { Session } from '../contracts'
import type { Core } from '../core/index'
import { lapTime } from '../app/format'
import { analyzeDetailed, type Analysis } from './index'
import { median } from './np'
import { lapsOf } from './unseen'
import type { TrackSeed } from './track'

type Line = [number, number, number, number]
/** What is asked of a kept Session. */
export type Old = Pick<Session, 'key' | 'name' | 'bytes' | 't' | 'x' | 'y' | 'raw' | 'track' | 'kept' | 'g' | 'thetaB' | 'gpsLagS' | 'sectorLines' | 'out'>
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

export function newer(old: Old, core: Core, now?: number): Newer {
  const read = (tracks: TrackSeed[]) => analyzeDetailed({ ...old.raw, imu: undefined } as never, core, { key: old.key, name: old.name, bytes: old.bytes },
    { gpsLagS: old.gpsLagS ?? 0, kept: { imu: old.kept, g: old.g, thetaB: old.thetaB }, tracks, out: old.out, ...(now ? { now } : {}) })
  const { name, line, fitted, confirmed, unlike, unpassed } = old.track
  let a = read([])
  const to = moved(old, a.session), own = to(line)
  // Where the driver put the line, there it is.
  if (fitted && confirmed !== undefined) { a = a.analysis.recut(own, confirmed); a.session.track.name = name }
  // Of the track that it was of, and by the line that it had: a track saved, changed or taken out since is no reason to read it otherwise. Only where GPS never caught that line it has another (`unpassed`).
  else if (name) a = read([{ name, ...a.analysis.asTrack(own, []), shape: undefined } as never])
  const s = a.session
  if (!s.track.name && !s.track.unpassed) { if (unlike) s.track.unlike = unlike; if (unpassed) s.track.unpassed = unpassed }
  if (old.kept) s.kept = old.kept
  if (old.raw.logger) s.raw = old.raw   // with its film
  return { ...a, ...(old.sectorLines ? { sectorLines: old.sectorLines.map(to) } : {}) }
}

/** By less than this a best lap is not read otherwise, s: GPS knows it no better. */
const SAME_S = 0.05
type Laps = Pick<Session, 'laps' | 'summary' | 'days' | 'holed' | 'wrongClock' | 'corners'>
const bestOf = (s: Laps): number | null => s.laps.find((l) => l.n === s.summary.fastestN)?.timeS ?? null
/** What of it would not stay, and that the rest does. */
export const stays = (now: Pick<Session, 'track'>): string => now.track.unpassed ? `GPS hardly ever caught the start line of ${now.track.unpassed}: laps would begin elsewhere, and none would count for its best times. The rest of what you set and wrote stays`
  : 'What you placed, named and wrote stays'
/** What would change, for the one whose recording it is; '': nothing one would see. */
export function changes(old: Laps, now: Laps): string {
  const was = bestOf(old), is = bestOf(now), n = (s: Laps): number => s.laps.filter((l) => l.valid).length, a = n(old), b = n(now), laps = (k: number): string => `${k} ${k === 1 ? 'lap' : 'laps'}`
  if (was === null) return is === null ? '' : `It has no lap time now. It would have ${laps(b)}, the best ${lapTime(is)}.`
  if (is === null) return `Your best lap, ${lapTime(was)}, would go, and no other would take its place.`
  const other = Math.abs(was - is) >= SAME_S
  // SRV-103: rain, or another road, in the middle of it: the advice was of one day against another.
  const day = now.days && !old.days && a === b ? `Corners and advice would be from ${lapsOf(now.days.of)} alone: the others were driven on another road, or in other weather.` : ''
  if (!other && a === b) return day || (now.holed && !old.holed && now.corners ? 'The corners away from the place where GPS drops out would have their figures and advice.' : now.wrongClock && !old.wrongClock ? 'It would no longer count as driven on the day that its clock says, which cannot be.' : '')
  return `${other ? `Your best lap, ${lapTime(was)}, would be ${lapTime(is)}` : `Your best lap stays ${lapTime(is)}`}${a === b ? '' : `${other ? ', and' : ', but'} it would have ${laps(b)}, not ${a}`}.`
}
