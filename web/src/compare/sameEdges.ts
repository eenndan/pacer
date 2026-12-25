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
import { unsteady } from './steady'
import { SLOW_MS } from './types'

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

/** Under this many seconds a corner's usual pass is level between two sessions (WEB-322), as compare/types.ts has it for two laps: twice the σ of the change,
 *  measured where the truth is known (part_check.ts), by how unsteady the clock is, 0 to 3. Less than between two laps, as the usual pass is the middle of many;
 *  more than the desktop's 0.07 s, which stays within one session, where GPS drifts alike under both figures. */
const BETWEEN = { corner: [0.08, 0.09, 0.11, 0.2], slow: [0.12, 0.13, 0.16, 0.28] } as const
/** What GPS can tell of a stretch, by the worse of the two sessions: a slow corner by its best lap, the clock by the middle one of its clean laps. */
export interface Class { slow: boolean; clock: number }
export const levelBetween = ({ slow, clock }: Class): number => BETWEEN[slow ? 'slow' : 'corner'][clock]!
export function classes(then: Session, now: Session): (then: Placed, now: Placed) => Class {
  const [a, b] = [then, now].map((s) => {
    const best = bestOf(s)!, n = best.speed.length - 1, clocks = s.laps.flatMap((l) => { const t = l.valid && l.clean ? telemetryOfLap(s, l) : null; return t ? [unsteady(t)] : [] }).sort((p, q) => p - q)
    return { clock: clocks[clocks.length >> 1] ?? 0, slow: ([p, q]: Placed) => Math.min(...best.speed.slice(Math.floor(p * n), Math.ceil(q * n) + 1)) < SLOW_MS }
  }) as [{ clock: number; slow: (p: Placed) => boolean }, { clock: number; slow: (p: Placed) => boolean }]
  return (p, q) => ({ slow: a.slow(p) || b.slow(q), clock: Math.max(a.clock, b.clock) })
}

/** What became of these corners in session `s`: focus.verdict, each measured between the edges it was picked with. */
export async function judged(s: Session, x: Ctx, items: readonly Item[], records: Record<string, Diary | null | undefined>, today: string, kept = true, load = async (fp: string): Promise<Session | undefined> => (await loadCached(fp))?.session): Promise<Report> {
  const now: Parameters<typeof verdict>[2][number][] = items.map(() => null), of: { lost?: Unplaced; levelS?: number }[] = items.map(() => ({}))
  // Most lists have no verdict for another reason: then no recording is read for it.
  const asks = verdict(items, x, now, records, today, kept).outcomes.flatMap((o, k) => (o.block === 'few_laps' || o.block === 'layout' ? [k] : []))
  for (const fp of new Set(asks.map((k) => items[k]!.fp))) {
    const own = asks.filter((k) => items[k]!.fp === fp), then = await load(fp), at = then ? placed(then, s, own.map((k) => items[k]!)) : own.map((): Unplaced => 'gone'), on = own.filter((_, i) => typeof at[i] !== 'string')
    const what = then && on.length ? classes(then, s) : null
    own.forEach((k, i) => { const p = at[i]!; of[k] = typeof p === 'string' ? { lost: p } : { levelS: levelBetween(what!([items[k]!.enter, items[k]!.exit], p)) } })
    samples(s, at.filter((v): v is Placed => typeof v !== 'string')).forEach((v, i) => { now[on[i]!] = v })
  }
  return verdict(items, x, now, records, today, kept, of)
}
