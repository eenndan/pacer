// What Home shows beside laps (WEB-213): every kind of feed/*.feed.ts, asked at once, newest first; and pairs of laps that stand close.
import { isLevel, lapLevel } from '../../compare/level'
import type { FunctionComponent } from 'preact'
import type { FeedQuery, LapPost } from '../../social/contracts'
import { rankLaps, ranked } from '../../social/maths'
import type { Who } from '../../social/who'
import { lapsOf, reader } from '../reader'
import type { CardProps, FeedKind } from '../timeline'
import type { FeedItem } from '../types'

/** What Home gives a card besides its item. `leave`: a page is opened from it. */
export interface Extra { who?: Who | null; leave?: () => void }
type Other = Exclude<FeedItem, { kind: 'lap' }>
const kinds = Object.values(import.meta.glob<FeedKind>('../feed/*.feed.ts', { eager: true, import: 'default' })).filter((k) => k.kind !== 'lap')

/** Of every kind, page after page (WEB-331): each call reads on until all of them are past `until`, or have no more. Null: nothing came. A kind that
 *  fails is left out, the laps are there all the same. */
export function othersOf(q: FeedQuery): (until: number) => Promise<Other[] | null> {
  const at = kinds.map((k) => ({ k, next: null as string | null, last: Infinity }))
  let all: Other[] = []
  return async (until) => {
    const had = all.length, got = await Promise.all(at.map(async (x) => {
      const out: Other[] = []
      while (x.last > until) {
        const p = await x.k.load(q, x.next).catch((e) => { console.error(e); return { items: [], next: null } }), items = p.items as Other[]
        out.push(...items)
        x.next = p.next
        x.last = p.next === null ? -Infinity : items.at(-1)?.at ?? x.last
      }
      return out
    }))
    all = [...all, ...got.flat()].sort((a, b) => b.at - a.at)
    return all.length > had ? all : null
  }
}
const cards = new Map<string, FunctionComponent<CardProps & Extra>>()
export const cardOf = (kind: string) => cards.get(kind)
/** The components of these items, before they are drawn: a list needs its rows' heights at once. */
export const withCards = async (items: readonly Other[]): Promise<void> => {
  await Promise.all([...new Set(items.map((x) => x.kind))].filter((k) => !cards.has(k)).map(async (k) => { cards.set(k, (await kinds.find((x) => x.kind === k)!.card()).default as FunctionComponent<CardProps & Extra>) }))
}

export interface Pair { id: string; a: LapPost; b: LapPost }
/** Neighbours on a board: two drivers' bests of one class in the same conditions, not level and not far apart, the last driven first. */
export async function pairs(n: number, q: FeedQuery = {}): Promise<Pair[]> {
  const r = import.meta.env.VITE_ONLINE ? await reader({ boards: 8, track: q.trackId, vehicleClass: q.vehicleClass, conditions: q.conditions }) : await reader(), boards = new Map<string, LapPost[]>()
  for (const p of r.posts) {
    if (!ranked(p) || r.muted(p.author.id) || (q.trackId && p.track.id !== q.trackId) || (q.vehicleClass && p.vehicleClass !== q.vehicleClass) || (q.conditions && p.conditions !== q.conditions)) continue
    const k = `${p.track.id}|${p.vehicleClass}|${p.conditions}`
    boards.set(k, [...(boards.get(k) ?? []), p])
  }
  const found: { a: LapPost; b: LapPost; at: number }[] = []
  for (const l of boards.values()) {
    const rows = rankLaps(l).map((e) => e.post)
    let best: (typeof found)[0] | null = null
    for (let i = 0; i + 1 < rows.length; i++) {
      const a = rows[i]!, b = rows[i + 1]!, gap = b.lapTimeS - a.lapTimeS
      if (!isLevel(gap, lapLevel(a, b)) && gap < 0.02 * a.lapTimeS && (!best || gap < best.b.lapTimeS - best.a.lapTimeS)) best = { a, b, at: Math.max(a.createdAt, b.createdAt) }
    }
    if (best) found.push(best)
  }
  const some = found.sort((x, y) => y.at - x.at).slice(0, n), laps = await lapsOf(some.flatMap((x) => [x.a.id, x.b.id]), r)
  return some.flatMap(({ a, b }) => { const p = laps.get(a.id), q = laps.get(b.id); return p && q ? [{ id: `pair ${a.id} ${b.id}`, a: p, b: q }] : [] })
}
