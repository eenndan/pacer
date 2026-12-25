// A corner's time in one session beside its time in another (WEB-320). What is kept of a corner is a stretch, as shares of the best lap of the recording it
// was picked from; the desktop takes the same shares of today's best lap. But two best laps are never of one length place for place: the edges came to
// lie metres off, and a corner nobody drove otherwise was told as gained or lost by up to 0.4 s (part_check.ts). So the earlier lap is laid on today's by place, as
// Compare does it (align.ts), and today's laps are timed between the earlier edges. Where that can't be done there is no figure, and why.
import { type Ctx, type Item, type Report, samples, type Unplaced, verdict } from '../analysis/focus'
import { interp } from '../analysis/lag'
import type { Diary } from '../analysis/diary'
import type { Session } from '../contracts'
import type { LapTelemetry } from '../social/contracts'
import { telemetryOfLap } from '../social/fromSession'
import { loadCached } from '../store/sessions'
import { matchTo, traceOf } from './align'

/** The two start lines are further apart than this: the line was moved. One line, by two recordings' GPS: up to 6 m in part_check.ts. */
const LINE_M = 10
/** The figure kept with a corner is found again on its recording, or its shares are of another lap. */
const AGAIN_S = 0.005

/** The lap that a session's shares are of. */
const bestOf = (s: Session): LapTelemetry | null => { const l = s.laps.find((x) => x.n === s.corners?.refLapN); return l ? telemetryOfLap(s, l) : null }
type Placed = readonly [enter: number, exit: number]
/** Where stretches of `then` are on the best lap of `now`, as shares of it. All of one recording. */
export function placed(then: Session, now: Session, items: readonly Pick<Item, 'enter' | 'exit' | 'median'>[]): (Placed | Exclude<Unplaced, ''>)[] {
  const a = bestOf(then), b = bestOf(now), again = samples(then, items.map((i) => [i.enter, i.exit]))
  const line = a && traceOf(a), edges = a ? items.flatMap((i) => [i.enter * a.lengthM, i.exit * a.lengthM]) : [], on = line && b && matchTo(line, traceOf(b), edges)
  if (!on || !a || !b) return items.map(() => 'track')
  const [p, q] = on, m = p.length - 1
  // How far on the start is: by what is missing up to the first place and what is over after the last, so that a longer lap is not a moved line.
  const moved = (p[1]! - q[1]! + (q[m]! - q[m - 1]!) - (p[m]! - p[m - 1]!)) / 2
  return items.map((_, i) => {
    if (!(Math.abs((again[i]?.median ?? NaN) - items[i]!.median) < AGAIN_S)) return 'recut'
    if (Math.abs(moved) > LINE_M) return 'line'
    const own = [edges[2 * i]!, edges[2 * i + 1]!]
    return own.every((e) => p.includes(e)) ? ([...interp(own, p, q)].map((d) => d / b.lengthM) as unknown as Placed) : 'corner'
  })
}

/** What became of these corners in session `s`: focus.verdict, each measured between the edges it was picked with. */
export async function judged(s: Session, x: Ctx, items: readonly Item[], records: Record<string, Diary | null | undefined>, today: string, kept = true, load = async (fp: string): Promise<Session | undefined> => (await loadCached(fp))?.session): Promise<Report> {
  const now: Parameters<typeof verdict>[2][number][] = items.map(() => null), lost: Unplaced[] = items.map(() => '')
  // Most lists have no verdict for another reason: then no recording is read for it.
  const asks = verdict(items, x, now, records, today, kept).outcomes.flatMap((o, k) => (o.block === 'few_laps' || o.block === 'layout' ? [k] : []))
  for (const fp of new Set(asks.map((k) => items[k]!.fp))) {
    const own = asks.filter((k) => items[k]!.fp === fp), then = await load(fp), at = then ? placed(then, s, own.map((k) => items[k]!)) : own.map((): Unplaced => 'gone'), on = own.filter((_, i) => typeof at[i] !== 'string')
    own.forEach((k, i) => { if (typeof at[i] === 'string') lost[k] = at[i] as Unplaced })
    samples(s, at.filter((v): v is Placed => typeof v !== 'string')).forEach((v, i) => { now[on[i]!] = v })
  }
  return verdict(items, x, now, records, today, kept, lost)
}
