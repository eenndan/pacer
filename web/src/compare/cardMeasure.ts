// What the card for the next session says of its corners (WEB-282): the two laps they were picked from, and once there is a lap of a later recording, that
// one against mine of then, at those corners and no other (refused: every corner, studio/docs/refused-2026-09.md §38; a word on the whole session, §8).
// All of it by the comparison's own measure (work.ts, types.ts partLevel); what was picked in the analysis by the focus list's (analysis/focus.ts, WEB-307).
import { contextOf, dryPrompt, isoDay, sentence, type Outcome } from '../analysis/focus'
import type { Card, Corner } from '../store/card'
import { listSessions, loadCached } from '../store/sessions'
import { atFraction } from '../social/maths'
import { sourcesOf } from '../social/mine'
import { api } from '../social/api'
import { drivenAt, kept } from '../social/libraryWork'
import { to } from '../social/routes'
import { askCompare } from './ask'
import { nameOf } from './names'
import { judged } from './sameEdges'
import { hundredths } from '../app/format'
import { lossAt, lossesOf, partSays } from './say'
import type { Slot } from './store'
import { aheadOf, fits, fromPost, librarySlots, outlineFor, slotOf, telemetryFor } from './storeLaps'
import type { CompareAnswer } from './types'
import { sinceAt } from './cardSay'
import { afterAt, didAt, tryAt } from './toTry'
import { partLevel } from './types'

export interface Since { x: Slot; at: number; n: number; /** The recording it is of. */ token: string | null; /** What it does otherwise there, in words (toTry.ts); '': nothing that can be told. */ did: string; /** Seconds, above 0: slower than then; null: not known, and `why`. */ s: number | null; level: number; why: string;
  /** That lap less the other driver's there, and under what the two are level; null: not known. */ left: number | null; leftLevel: number }
export interface Shown {
  c: Corner; vs: Slot | null; own: Slot | null
  /** The corner as the other lap has it now. */
  n: number; turn: string; from: number; to: number
  /** Seconds that my lap lost there; null: it can't be said, and `says` why. */
  s: number | null; level: number; says: string
  /** What to try there; '': nothing stands out. */
  tip: string
  next: Since | null
}
/** Of a corner measured on a recording of my own: the last later one there. No figure where the two were not alike, and `why`. */
export interface Own { at: number; o: Outcome; why: string }
export interface Dry { ids: string[]; ask: string; does: string }
/** A quicker lap for a corner that nobody's lap was held against yet; `go` finds the place in it that this corner is. */
export interface Rival { name: string; byS: number | null; go: (c: Corner) => Promise<string> }
export interface Measured { shown: Shown[]; own: Map<string, Own>; dry: Dry | null; rival: Map<string, Rival> }
interface Mine { x: Slot; at: number; token: string | null; wet: string | null }
const tokenIn = (key: string): string | null => (key.startsWith('rec:') ? key.slice(4).split('.')[0]! : null)
/** My laps that were driven at a known time, the last recording's first, its quickest first. */
async function driven(trackId: string | undefined): Promise<Mine[]> {
  const [lib, posts, recs] = await Promise.all([librarySlots().catch(() => []), trackId ? api.myLaps(trackId).catch(() => []) : [], kept().catch(() => [])]), from = await sourcesOf(posts.map((p) => p.id))
  const rec = (token: string | null) => recs.find((k) => k.token === token)?.rec, all: Mine[] = [
    ...lib.map((x) => { const token = tokenIn(x.key); return { x, at: x.post.createdAt, token, wet: rec(token)?.diary?.conditions ?? null } }),
    ...posts.map((p) => { const token = from.get(p.id) ?? null, r = rec(token); return { x: fromPost(p), at: r ? drivenAt(r) : p.createdAt, token, wet: p.conditions.toLowerCase() } })]
  return all.filter((m) => !rec(m.token)?.driver).sort((a, b) => b.at - a.at || a.x.post.lapTimeS - b.x.post.lapTimeS)
}
const UNMATCHED = "The two laps don't lie on one another, so no corner of them can be compared."
const cornerOf = (a: CompareAnswer, c: Corner) => a.corners.find((k) => k.left === c.left && c.pair!.apex >= k.enter && c.pair!.apex <= k.exit)
/** By my two laps alone: a corner is there the one of the same part. */
const didOf = (two: CompareAnswer, part: number): string => { const k = two.corners.find((x) => x.part === part); return k ? didAt(two, k, 1, 0) : '' }
async function pairOf(cs: Corner[], mine: Mine[]): Promise<Shown[]> {
  const { vs: v, own: o } = cs[0]!.pair!, [vs, own] = await Promise.all([slotOf(v), slotOf(o)])
  const bare = (c: Corner, says: string): Shown => ({ c, vs, own, n: c.n, turn: c.left ? 'Left' : 'Right', from: Math.max(0, c.pair!.apex - 0.03), to: Math.min(1, c.pair!.apex + 0.03), s: null, level: 0, says, tip: c.tip ?? '', next: null })
  if (!vs || !own) return cs.map((c) => bare(c, !navigator.onLine ? 'No connection: the laps come back with it.' : vs ? 'Your lap of then is gone from this browser.' : 'That lap is not shared with you any more.'))
  const token = tokenIn(o) ?? (await sourcesOf([o])).get(o) ?? null, was = mine.find((m) => m.x.key === o) ?? mine.find((m) => token && m.token === token)
  // On another recording, driven after the one the corners were picked from: two sessions of a day are opened one after the other, long after both
  // (WEB-307). A minute apart they are two cameras of one. Where nothing says when that was: after the corners were picked.
  const since = (c: Corner): number => (was ? was.at + 60_000 : c.at), next = mine.find((m) => m.x.key !== o && (!token || m.token !== token) && cs.some((c) => m.at > since(c)) && fits(vs, m.x) === null)
  const slots = [vs, own, ...(next ? [next.x] : [])], [laps, outline] = await Promise.all([Promise.all(slots.map(telemetryFor)), outlineFor(slots)])
  const a = await askCompare({ laps, ref: 0, outline }), names = [vs.post.mine ? 'Your other lap' : nameOf(vs.post), 'You'], lost = lossesOf(a, 1), two = next && !outline.length ? await askCompare({ laps: laps.slice(1), ref: 0, outline }) : null, later = two ? lossesOf(two, 1) : next ? lossesOf(a, 2, 1) : null, now = next ? lossesOf(a, 2) : null
  const wetThen = was?.wet ?? (own.local ? null : own.post.conditions.toLowerCase()), other = next?.wet && wetThen && next.wet !== wetThen ? `It was ${wetThen} then and ${next.wet} now.` : ''
  return cs.map((c) => {
    const k = cornerOf(a, c)
    if (!k) return bare(c, "This corner isn't found on these laps any more.")
    // By equal distance and not by place, a corner's figure may be of its moved edges alone (WEB-320).
    if (!a.laps[0]!.real || !a.laps[1]!.real) return bare(c, UNMATCHED)
    const p = a.parts[k.part]!, ms = p.ms[1]! - p.ms[0]!, blind = lost.blind.some((r) => r.part === k.part), blindNow = now?.blind.some((r) => r.part === k.part)
    const out = blind ? null : afterAt(a, k, 1, 0)?.tip, at = next ? sinceAt(a, k, two, a.laps[1]!.warp, out ? 1 : 0) : null, hidden = later?.blind.some((r) => r.part === at?.part), lies = !!at && a.laps[2]!.real
    return { c, vs, own, n: k.n, turn: `${k.left ? 'Left' : 'Right'} ${Math.round(Math.abs(k.turnDeg))}°`, from: k.enter, to: k.exit, s: blind || out ? null : ms / 1000, level: partLevel(p, 0, 1) / 1000,
      // The figure stands above it: what is left is what was measured with it.
      says: blind ? 'No GPS here on one of the laps.' : out ? `${hundredths(lossAt(a, k.part + 1, 1))} s is lost on the way out of it.` /* "Level" stood in large type beside what was to be done (SRV-104.46) */ : partSays(a, k.part, { names, focus: 1 }).split('. ').slice(1).join('. '),
      tip: tryAt(a, k, 1, 0) || out || (c.tip ?? ''),
      next: next && next.at > since(c) ? { x: next.x, at: next.at, n: k.n, token: next.token, did: hidden || other || !lies ? '' : two ? didOf(two, at.part - (out ? 1 : 0)) : didAt(a, k, 2, 1), level: at?.level ?? 0, s: hidden || other || !lies ? null : at.s, left: blindNow || !lies ? null : at.left, leftLevel: at?.leftLevel ?? 0, why: other || (hidden ? 'No GPS here on one of the laps.' : lies ? '' : UNMATCHED) } : null }
  })
}
/** By the rules and in the words of the focus list on that recording's own page. */
async function ownSince(card: Card): Promise<Pick<Measured, 'own' | 'dry'>> {
  const cs = card.corners.filter((c) => c.base), own = new Map<string, Own>(), none = { own, dry: null }
  if (!cs.length || card.id.startsWith('demo|')) return none
  const recs = await listSessions(), rec = recs.filter((r) => r.track === card.name && r.cached && !r.driver).sort((a, b) => drivenAt(b) - drivenAt(a))[0], s = rec && cs.some((c) => c.base!.fp !== rec.id) ? (await loadCached(rec.id))?.session : null
  if (!rec || !s) return none
  const items = cs.map((c) => c.base!), r = await judged(s, contextOf(s, rec.id), items, Object.fromEntries(recs.map((x) => [x.id, x.diary])), isoDay(Date.now())!), ask = dryPrompt(r)
  r.outcomes.forEach((o, i) => { if (o.kind !== 'set_here' && o.block !== 'older') own.set(cs[i]!.id, { at: drivenAt(rec), o, why: o.block === 'no_record' ? `Nothing is noted of the conditions for ${o.detail}.` : sentence(o).replace(/^.*? — (?=.)/, '').replace(/^can't say[:.] /, '').replace(/^./, (x) => x.toUpperCase()) }) })
  return { own, dry: ask && own.size ? { ids: r.unrecorded.map(([id]) => id), ask: ask[0], does: ask[1] } : null }
}
async function rivals(card: Card): Promise<Map<string, Rival>> {
  const out = new Map<string, Rival>(), alone = card.corners.filter((c) => c.base && !c.pair)
  if (!alone.length || card.id.startsWith('demo|')) return out
  const [recs, lib] = await Promise.all([kept(), librarySlots()])
  for (const c of alone) {
    const token = recs.find((k) => k.rec.id === c.base!.fp)?.token, own = token && lib.find((x) => tokenIn(x.key) === token)
    if (!own) continue
    const one = await aheadOf(own), other = lib.filter((x) => x !== own && x.post.lapTimeS < own.post.lapTimeS && fits(own, x) === null).sort((a, b) => a.post.lapTimeS - b.post.lapTimeS)[0], vs = one ? fromPost(one.post) : other
    if (!vs) continue
    out.set(c.id, { name: one ? nameOf(one.post) : 'your quicker lap', byS: own.post.lapTimeS - vs.post.lapTimeS, go: async ({ base, left }) => {
      const slots = [vs, own], href = to.compare(vs.key, own.key), [laps, outline] = await Promise.all([Promise.all(slots.map(telemetryFor)), outlineFor(slots)]), a = await askCompare({ laps, ref: 0, outline })
      // Its middle on my lap, there on the other's: a comparison counts its corners by the first lap.
      const mid = (base!.enter + base!.exit) / 2, warp = a.laps[1]!.warp, k = a.corners.find((x) => x.left === left && mid >= atFraction(warp, x.enter) && mid <= atFraction(warp, x.exit))
      return k ? `${href}?p=c${k.n}` : href
    } })
  }
  return out
}
export async function measured(card: Card): Promise<Measured> {
  const [shown, { own, dry }, rival] = await Promise.all([compared(card), ownSince(card).catch((e) => { console.warn('[card]', e); return { own: new Map<string, Own>(), dry: null } }), rivals(card).catch((e) => { console.warn('[card]', e); return new Map<string, Rival>() })])
  return { shown, own, dry, rival }
}
async function compared(card: Card): Promise<Shown[]> {
  const pairs = new Map<string, Corner[]>()
  for (const c of card.corners) if (c.pair) { const k = `${c.pair.vs} ${c.pair.own}`; pairs.set(k, [...(pairs.get(k) ?? []), c]) }
  const mine = pairs.size ? await driven(card.trackId) : [], all = (await Promise.all([...pairs.values()].map((cs) => pairOf(cs, mine)))).flat()
  return card.corners.map((c) => all.find((x) => x.c.id === c.id) ?? { c, vs: null, own: null, n: c.n, turn: c.left ? 'Left' : 'Right', from: c.base?.enter ?? 0, to: c.base?.exit ?? 1, s: null, level: 0, says: '', tip: c.tip ?? '', next: null })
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
