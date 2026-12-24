// What the card for the next session says of its corners (WEB-282): the two laps they were picked from, and once there is a lap of a later recording, that
// one against mine of then, at those corners and no other (refused: every corner, studio/docs/refused-2026-09.md §38; a word on the whole session, §8).
// All of it by the comparison's own measure (work.ts, types.ts partLevel).
import type { Card, Corner } from '../store/card'
import { atFraction } from '../social/maths'
import { sourcesOf } from '../social/mine'
import { api } from '../social/api'
import { askCompare } from './ask'
import { nameOf } from './names'
import { lossesOf, partSays } from './say'
import type { Slot } from './store'
import { fits, fromPost, librarySlots, outlineFor, slotOf, telemetryFor } from './storeLaps'
import type { CompareAnswer } from './types'
import { partLevel } from './types'

export interface Since { x: Slot; at: number; n: number; /** Seconds, above 0: slower than then; null: not known, and `why`. */ s: number | null; level: number; why: string }
export interface Shown {
  c: Corner; vs: Slot | null; own: Slot | null
  /** The corner as the other lap has it now. */
  n: number; turn: string; from: number; to: number
  /** Seconds that my lap lost there; null: it can't be said, and `says` why. */
  s: number | null; level: number; says: string
  next: Since | null
}
interface Mine { x: Slot; at: number; token: string | null; wet: string | null }
const tokenIn = (key: string): string | null => (key.startsWith('rec:') ? key.slice(4).split('.')[0]! : null)
/** My laps that were driven at a known time, the last recording's first, its quickest first. */
async function driven(trackId: string | undefined): Promise<Mine[]> {
  const { kept, drivenAt } = await import('../social/libraryWork')
  const [lib, posts, recs] = await Promise.all([librarySlots().catch(() => []), trackId ? api.myLaps(trackId).catch(() => []) : [], kept().catch(() => [])]), from = await sourcesOf(posts.map((p) => p.id))
  const rec = (token: string | null) => recs.find((k) => k.token === token)?.rec, all: Mine[] = [
    ...lib.map((x) => { const token = tokenIn(x.key); return { x, at: x.post.createdAt, token, wet: rec(token)?.diary?.conditions ?? null } }),
    ...posts.map((p) => { const token = from.get(p.id) ?? null, r = rec(token); return { x: fromPost(p), at: r ? drivenAt(r) : p.createdAt, token, wet: p.conditions.toLowerCase() } })]
  return all.sort((a, b) => b.at - a.at || a.x.post.lapTimeS - b.x.post.lapTimeS)
}
const cornerOf = (a: CompareAnswer, c: Corner) => a.corners.find((k) => k.left === c.left && c.pair!.apex >= k.enter && c.pair!.apex <= k.exit)
async function pairOf(cs: Corner[], mine: Mine[]): Promise<Shown[]> {
  const { vs: v, own: o } = cs[0]!.pair!, [vs, own] = await Promise.all([slotOf(v), slotOf(o)])
  const bare = (c: Corner, says: string): Shown => ({ c, vs, own, n: c.n, turn: c.left ? 'Left' : 'Right', from: Math.max(0, c.pair!.apex - 0.03), to: Math.min(1, c.pair!.apex + 0.03), s: null, level: 0, says, next: null })
  if (!vs || !own) return cs.map((c) => bare(c, vs ? 'Your lap of then is gone from this browser.' : 'That lap is not shared with you any more.'))
  const token = tokenIn(o) ?? (await sourcesOf([o])).get(o) ?? null, was = mine.find((m) => m.x.key === o) ?? mine.find((m) => token && m.token === token)
  // Chosen before it was driven, on another recording than the corners were picked from.
  const next = mine.find((m) => m.x.key !== o && (!token || m.token !== token) && cs.some((c) => m.at > c.at) && fits(vs, m.x) === null)
  const slots = [vs, own, ...(next ? [next.x] : [])], [laps, outline] = await Promise.all([Promise.all(slots.map(telemetryFor)), outlineFor(slots)])
  const a = await askCompare({ laps, ref: 0, outline }), names = [vs.post.mine ? 'Your other lap' : nameOf(vs.post), 'You'], lost = lossesOf(a, 1), later = next ? lossesOf(a, 2, 1) : null
  const wetThen = was?.wet ?? (own.local ? null : own.post.conditions.toLowerCase()), other = next?.wet && wetThen && next.wet !== wetThen ? `It was ${wetThen} then and ${next.wet} now.` : ''
  return cs.map((c) => {
    const k = cornerOf(a, c)
    if (!k) return bare(c, "This corner isn't found on these laps any more.")
    const p = a.parts[k.part]!, ms = p.ms[1]! - p.ms[0]!, blind = lost.blind.some((r) => r.part === k.part), hidden = later?.blind.some((r) => r.part === k.part)
    return { c, vs, own, n: k.n, turn: `${k.left ? 'Left' : 'Right'} ${Math.round(Math.abs(k.turnDeg))}°`, from: k.enter, to: k.exit, s: blind ? null : ms / 1000, level: partLevel(p, 0, 1) / 1000,
      // The figure stands above it: what is left is what was measured with it.
      says: blind ? 'No GPS here on one of the laps.' : partSays(a, k.part, { names, focus: 1 }).split('. ').slice(1).join('. '),
      next: next && next.at > c.at ? { x: next.x, at: next.at, n: k.n, level: partLevel(p, 1, 2) / 1000, s: hidden || other ? null : (p.ms[2]! - p.ms[1]!) / 1000, why: other || (hidden ? 'No GPS here on one of the laps.' : '') } : null }
  })
}
export async function measured(card: Card): Promise<Shown[]> {
  const pairs = new Map<string, Corner[]>()
  for (const c of card.corners) if (c.pair) { const k = `${c.pair.vs} ${c.pair.own}`; pairs.set(k, [...(pairs.get(k) ?? []), c]) }
  const mine = pairs.size ? await driven(card.trackId) : [], all = (await Promise.all([...pairs.values()].map((cs) => pairOf(cs, mine)))).flat()
  return card.corners.map((c) => all.find((x) => x.c.id === c.id) ?? { c, vs: null, own: null, n: c.n, turn: c.left ? 'Left' : 'Right', from: c.base?.enter ?? 0, to: c.base?.exit ?? 1, s: null, level: 0, says: '', next: null })
    // As they come on the lap, those with a picture first.
    .sort((a, b) => Number(!a.vs) - Number(!b.vs) || a.n - b.n)
}
/** Seconds into the other lap's film at the corner's apex, and in which of its files. */
export function momentOf(x: Shown): { url: string; s: number } | null {
  const v = x.vs?.post.media?.state === 'ready' ? x.vs.post.media.video : null
  if (!v || !x.c.pair) return null
  const s = atFraction(v.t, x.c.pair.apex)
  return v.next && s >= v.next.at ? { url: v.next.url, s: s - v.next.at } : { url: v.url, s }
}
