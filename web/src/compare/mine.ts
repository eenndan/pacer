// A corner of the comparison in my own recording (WEB-253): what my other laps did there, and the corners I am working on (store/focus.ts, whose list
// this is; the analysis app shows it and says after the next session whether they moved). Nothing here is measured anew: the laps go through the same
// comparison as the ones on the table.
import { covered, MAX_ITEMS, todayCorners } from '../analysis/focus'
import type { Lap, Session } from '../contracts'
import { store as app } from '../app/store'
import type { Track } from '../social/contracts'
import { telemetryOfLap } from '../social/fromSession'
import { atFraction } from '../social/maths'
import { lapOf } from '../social/mine'
import { add, look, remove } from '../store/focus'
import { askCompare } from './ask'
import type { Slot } from './store'
import { sourceOf } from './storeLaps'
import { type Aligned, type CornerCard, type Part, partLevel } from './types'

export interface Source { s: Session; lap: Lap }
/** The recording one of my laps is of, where this browser has it; null: it has not. */
export async function sourceFor(x: Slot): Promise<Source | null> {
  if (x.local) return sourceOf(x.key).catch(() => null)
  if (!x.post.mine) return null
  const { session } = app.get(), lap = session && (await lapOf(session, x.post))
  if (session && lap) return { s: session, lap }
  const [{ kept }, { get }, { sourcesOf }] = await Promise.all([import('../social/libraryWork'), import('../store/db'), import('../social/mine')]), token = (await sourcesOf([x.key])).get(x.key)
  const k = token && (await kept().catch(() => [])).find((r) => r.token === token), s = k && (await get<{ session: Session }>('cache', k.rec.id).catch(() => undefined))?.session, own = s && (await lapOf(s, x.post))
  return s && own ? { s, lap: own } : null
}

/** What this recording calls the corner, by where it is on the lap and which way it turns; null: it has none there. */
export function cornerIn(s: Session, on: Aligned, c: CornerCard): number | null {
  const at = atFraction(on.warp, c.apex), all = todayCorners(s) ?? [], k = all.findIndex(([a, b, way]) => way > 0 === c.left && at >= a - 0.01 && at <= b + 0.01)
  return k < 0 ? null : s.corners!.list[k]!.n
}

export type Working = { on: boolean; full: boolean }
/** Whether it is one of my focus corners; null: this recording keeps no such list (no name for its track, or it is not kept here). */
export async function working(s: Session, cid: number): Promise<Working | null> {
  const l = await look(s).catch(() => null)
  return l && { on: covered(l.items, l.ctx.corners).has(cid), full: l.items.length >= MAX_ITEMS }
}
/** Puts it on the list, or takes it off. Returns why not, or ''. */
export async function practise(s: Session, cid: number, on: boolean): Promise<string> {
  if (on) return add(s, cid)
  const l = await look(s), item = l?.items.find((i) => covered([i], l.ctx.corners).has(cid))
  return item ? remove(s, item) : ''
}

export interface Pass { n: number; ms: number }
const MOST = 40, SAME_MS = 5
/** My clean laps of that recording through every corner, by the comparison's own measure: the quickest pass of each, and of how many laps. */
export async function passes({ s, lap }: Source, first: Slot, x: Slot, outline: Track['outline']): Promise<(corner: number, part: Part, own: number) => { best: Pass; of: number; byMs: number; told: boolean } | null> {
  const others = s.laps.filter((l) => l.clean && l.n !== lap.n).sort((a, b) => a.timeS - b.timeS).slice(0, MOST).flatMap((l) => { const tele = telemetryOfLap(s, l); return tele ? [{ n: l.n, tele }] : [] })
  if (!first.tele || !x.tele || others.length < 2) return () => null
  // On the reference of the table, so that its corners are cut where they are cut there.
  const me = first === x ? 0 : 1, a = await askCompare({ laps: [first.tele, ...(me ? [x.tele] : []), ...others.map((o) => o.tele)], ref: 0, outline })
  return (corner, part, own) => {
    const k = a.corners.find((c) => c.n === corner), p = k && a.parts[k.part]
    // The same corner, cut the same way, or it says nothing.
    if (!p || Math.abs(p.ms[me]! - part.ms[own]!) > SAME_MS) return null
    const ok = others.flatMap((o, i) => (a.spans[me + i + 1]!.holes.some(([f, t]) => f < p.to && t > p.from) ? [] : [{ n: o.n, ms: p.ms[me + i + 1]!, i: me + i + 1 }])).sort((q, r) => q.ms - r.ms), best = ok[0]
    return best ? { best: { n: best.n, ms: best.ms }, of: ok.length, byMs: p.ms[me]! - best.ms, told: p.ms[me]! - best.ms >= partLevel(p, me, best.i) } : null
  }
}
