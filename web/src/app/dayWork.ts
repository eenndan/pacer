// The recordings of a driver's day out of this browser's store, for the page of it (pages/MyDayPage.tsx). SRV-103.
import { isoDay } from '../analysis/focus'
import type { Session } from '../contracts'
import { tokenOf } from '../social/mine'
import { change, type Write } from '../store/db'
import { listSessions, loadCached, type SessionRecord, trackAt } from '../store/sessions'
import { type Day, dayOf, type DaySays, type Run, saysOfDay } from './day'
import { type One, runsOf } from './dayRuns'
import { U } from './format'
import { firstOf } from './lead'
import { BREAK_MS } from './runs'
import { clockOf } from './SinceRun'
import { rowsOf } from './WhereBody'

export type Rec = SessionRecord & { wall: number }
export interface DayPage { date: string; track: string | null; runs: Run[]; recs: Rec[]; day: Day; says: DaySays; /** Left out by the reader. */ out: Rec[]; /** A part of it is missing. */ part: boolean[]; /** Of the same day, driven by others. */ others: Rec[]; /** Of another track or layout, driven while one of these was, or kept without its laps: from a backup, or an older build's. */ other: number; /** The best lap all are measured on, for a map: SVG's `d`, its box, and where the corners are. */ map: { d: string; box: string; r: number; at: Map<number, [number, number]> } | null }
function mapOf(s: Session): DayPage['map'] {
  const l = s.laps.find((x) => x.n === s.corners?.refLapN)
  if (!l) return null
  const step = Math.max(1, Math.round((l.endIdx - l.startIdx) / 160)), xy: [number, number][] = []
  for (let i = l.startIdx; i <= l.endIdx; i += step) xy.push([s.x[i]!, -s.y[i]!])
  const [xs, ys] = [xy.map((p) => p[0]), xy.map((p) => p[1])], [x, y] = [Math.min(...xs), Math.min(...ys)], [w, h] = [Math.max(...xs) - x, Math.max(...ys) - y], r = Math.max(w, h) / 22
  return { d: `M${xy.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, box: [x - 2 * r, y - 2 * r, w + 4 * r, h + 4 * r].map((v) => v.toFixed(1)).join(' '), r, at: new Map(s.corners!.list.map((c) => [c.n, [c.x, -c.y]])) }
}
/** Whether two of them were filmed at once, by two karts, or one is the next file of the other. */
const during = (a: One, b: One, [x, y]: [number, number]): boolean => { const end = (o: One, from: number): number => from + 1000 * (o.s.raw.mediaT?.[o.s.raw.mediaT.length - 1] ?? 0); return x < end(b, y) + BREAK_MS && y < end(a, x) + BREAK_MS }

/** `token`: a recording of that day (social/mine.ts tokenOf); `not`: those the reader left out. null: it is not here, or without a clock. */
export async function dayAt(token: string, not: readonly string[], live: () => boolean): Promise<DayPage | null> {
  const all = await listSessions(), asked = all.find((r) => tokenOf(r) === token), date = asked?.wall ? isoDay(asked.wall) : null
  if (!date) return null
  // Of several drivers one's own day is meant, also from another's run.
  const those = all.filter((r): r is Rec => !!r.wall && r.fastestS !== null && isoDay(r.wall) === date).sort((a, b) => a.wall - b.wall), one = asked!.driver ? those.find((r) => !r.driver && !not.includes(tokenOf(r))) ?? asked! : asked!, here = those.filter((r) => r.driver === one.driver), out = here.filter((r) => not.includes(tokenOf(r))), of: { r: Rec; o: One }[] = []
  for (const r of here) {
    if (out.includes(r)) continue
    const s = r.cached ? (await loadCached(r.id))?.session : undefined
    if (!live()) return null
    if (s && s.summary.fastestS !== null) { const { lead, none } = firstOf(s, rowsOf(s), U.mph); of.push({ r, o: { s, at: clockOf(r.wall), diary: r.diary ?? null, lead, ...(none ? { none } : {}) } }) }
  }
  if (!of.length) return null
  // The one that was asked for, and of each two karts at once the first. It may have been left out itself: then the nearest that is of a track as long.
  const long = (await loadCached(one.id))?.session.corners?.refDistM ?? 0, near = of.filter((x) => Math.abs((x.o.s.corners?.refDistM ?? 0) / long - 1) < 0.05).sort((a, b) => Math.abs(a.r.wall - one.wall!) - Math.abs(b.r.wall - one.wall!))
  if (!live()) return null
  const mine = of.find((x) => x.r.id === one.id) ?? near[0] ?? of.at(-1)!, alone = [mine]
  for (const x of of) if (!alone.some((y) => y === x || during(x.o, y.o, [x.r.wall, y.r.wall]))) alone.push(x)
  alone.sort((a, b) => a.r.wall - b.r.wall)
  const { runs, numbers, kept, base } = await runsOf(alone.map((x) => x.o), alone.indexOf(mine), U.mph, () => new Promise((ok) => setTimeout(ok))), recs = kept.map((k) => alone[k]!.r), day = dayOf(runs, numbers)
  return { date, track: recs.map(trackAt).find((t) => t) ?? null, runs, recs, day, says: saysOfDay(day, runs), out, other: here.length - out.length - recs.length, map: mapOf(alone[base]!.o.s), part: recs.map((r) => !!of.find((x) => x.r === r)!.o.s.raw.absentChapters?.length), others: those.filter((r) => r.driver && r.driver !== one.driver) }
}

/** SRV-100: these were driven by `name`; '': by oneself. What they had for a best goes, or comes back. */
export async function droveBy(recs: readonly Rec[], name: string): Promise<void> {
  const ids = new Set(recs.map((r) => r.id))
  await change(['sessions'], [['sessions', null]], (all: SessionRecord[]) => all.filter((r) => ids.has(r.id)).map((r): Write => ({ store: 'sessions', put: { ...r, driver: name || undefined } as SessionRecord })))
  const { leavePb, updatePb } = await import('../store/pbs')
  for (const r of recs) { const s = r.track && (await loadCached(r.id))?.session; if (s) await (name ? leavePb(s, r.track!, r.id, r.date) : updatePb(s, r.id, r.date)) }
  dispatchEvent(new Event('pacer-kept'))
}
