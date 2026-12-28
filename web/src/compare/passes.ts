// Every lap through one corner (WEB-284, WEB-306): a driver's further laps here, and those of drivers quicker than one, laid on the table's own corners by
// the comparison itself, so that a pass has the figures a comparison of the two prints. A few at a time, with room for the page between: a library
// may be full. What the reader may not see is not in `reader().posts`, and is neither shown nor counted.
import { type Reader, lapsOf, reader, visible } from '../community/reader'
import { api } from '../social/api'
import type { LapPost, LapTelemetry, Track } from '../social/contracts'
import { breath } from '../social/localApi'
import { askCompare } from './ask'
import { LAPS_MOST, SAME_MS, type Went, evenly, passIn, sameCorners } from './habit'
import { isLevel, lapLevel, lessAt } from './level'
import type { Slot } from './store'
import { fits, fromPost } from './storeLaps'
import type { CompareAnswer, CornerCard, Part } from './types'
import type { LapIn } from './mostly'

const FEW = 8
/** So many drivers, those nearest ahead. */
export const DRIVERS_MOST = 30

export interface Pass extends Went { post: LapPost; /** What an address calls the lap. */ key: string; /** m/s at the reference's places. */ speed: readonly number[] }
/** `there`: how many there are to look at, those past the most as well. */
export interface Laid { there: number; at(c: CornerCard, part: Part): Pass[]; /** Each lap through every part of the table's (WEB-333), and what an address calls it. */ whole(): (LapIn & { key: string })[] }
export interface Table { slots: readonly Slot[]; answer: CompareAnswer; outline: Track['outline'] }

/** A further lap; `tele`: it was never shared, and is read out of its recording. */
export interface Further { post: LapPost; key?: string; tele?: () => LapTelemetry | null }
const kept = new Map<string, Promise<Laid>>()
/** `head`: the slots every question has in it: the reference first. `own`: the one of them the laps are asked about. */
async function laid(t: Table, first: readonly number[], own: number, posts: readonly Further[], there: number): Promise<Laid> {
  // On the lap the table is laid on, or no corner is cut where it has it (an answer turned for its reader, SRV-104.31).
  const base = t.answer.base ?? 0, head = first.includes(base) ? first : [...first, base], on = head.map((i) => t.slots[i]!), key = [own, base, on.map((x) => x.key), posts.map((p) => p.post.id)].join('|')
  let had = kept.get(key)
  if (!had) {
    had = work(t, head, own, posts, there)
    kept.set(key, had)
    had.catch(() => kept.delete(key))
    if (kept.size > 8) kept.delete(kept.keys().next().value!)
  }
  return had
}
async function work(t: Table, head: readonly number[], own: number, posts: readonly Further[], there: number): Promise<Laid> {
  const on = head.map((i) => t.slots[i]!.tele!), got: { post: LapPost; key: string; a: CompareAnswer; i: number; tele: LapTelemetry }[] = []
  const ask = async (some: { post: LapPost; key: string; tele: LapTelemetry }[]): Promise<void> => {
    await breath()
    const a = await askCompare({ laps: [...on, ...some.map((x) => x.tele)], ref: Math.max(0, head.indexOf(t.answer.base ?? 0)), outline: t.outline })
    // One lap that does not lie on the track's line moves the corners of all that are asked with it: then each by itself.
    if (some.length > 1 && !sameCorners(a, t.answer, head)) { for (const x of some) await ask([x]); return }
    some.forEach((x, k) => got.push({ post: x.post, key: x.key, a, i: on.length + k, tele: x.tele }))
  }
  for (let i = 0; i < posts.length; i += FEW) {
    const some: { post: LapPost; key: string; tele: LapTelemetry }[] = []
    for (const { post, key = post.id, tele: read } of posts.slice(i, i + FEW)) { await breath(); const tele = read ? read() : await api.telemetry(post.id).catch(() => null); if (tele) some.push({ post, key, tele }) }
    if (some.length) await ask(some)
  }
  return { there, whole: () => got.flatMap(({ post, key, a, i, tele }) => { const x = wholeOf(t.answer, a, i, head, post.lapTimeS, tele); return x ? [{ ...x, key }] : [] }), at: (c, part) => got.flatMap(({ post, key, a, i }) => { const p = passIn(a, i, c, part, head, head.indexOf(own)); return p ? [{ ...p, post, key, speed: a.laps[i]!.lap.speed }] : [] }) }
}
/** Lap `i` of answer `a` through every part as the table `on` has them cut, seen by the laps that are in both. */
function wholeOf(on: CompareAnswer, a: CompareAnswer, i: number, head: readonly number[], timeS: number, tele: LapTelemetry | null): LapIn | null {
  if (!a.laps[i]!.real || !on.laps[0]!.real || a.parts.length !== on.parts.length) return null
  return { timeS, unsteady: a.unsteady[i]!, parts: a.parts.map((p, k) => (head.some((slot, j) => Math.abs(p.ms[j]! - on.parts[k]!.ms[slot]!) > SAME_MS) || a.spans[i]!.holes.some(([f, to]) => f < p.to && to > p.from) ? null : { ms: p.ms[i]!, level: p.level[i]!, ...(tele?.drift ? { less: lessAt(a, i, k, tele) } : {}) })) }
}
export const wholeOn = (t: Table, i: number): LapIn | null => wholeOf(t.answer, t.answer, i, [], t.slots[i]!.post.lapTimeS, t.slots[i]!.tele)
/** A lap of the table through one of its corners; null: no GPS there. */
export function passOf(t: Table, i: number, c: CornerCard): Pass | null {
  const part = t.answer.parts[c.part]!, p = passIn(t.answer, i, c, part, [])
  return p && { ...p, post: t.slots[i]!.post, key: t.slots[i]!.key, speed: t.answer.laps[i]!.lap.speed }
}
const headOf = (...of: number[]): number[] => [...new Set([0, ...of])]
const alike = (r: Reader, x: LapPost, demo: boolean): LapPost[] => r.posts.filter((p) => p.track.id === x.track.id && p.vehicleClass === x.vehicleClass && p.conditions === x.conditions && !!p.demo === demo).sort((a, b) => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt)

/** The further laps of the driver of slot `i` at the track, of the same class and conditions: shared, or come in a file. All of them, or an even sample. */
export async function theirLaps(t: Table, i: number, base: number): Promise<Laid> {
  const x = t.slots[i]!, r = import.meta.env.VITE_ONLINE ? await reader(!x.post.track.id ? undefined : { track: x.post.track.id, vehicleClass: x.post.vehicleClass, conditions: x.post.conditions, author: x.post.author.id }) : await reader(), seen = new Set([Math.round(x.post.lapTimeS * 1000)])
  // The same lap shared twice is one pass.
  const all = alike(r, x.post, !!x.post.demo).filter((p) => p.id !== x.key && p.author.id === x.post.author.id && visible(r, { by: p.author.id }, 'page') && !seen.has(Math.round(p.lapTimeS * 1000)) && seen.add(Math.round(p.lapTimeS * 1000)))
  // Of my own lap this browser may have the recording, with the laps nobody was sent (WEB-306).
  const rest = x.post.mine ? (await import('./mine').then((m) => m.cleanLaps(x)).catch(() => [])).filter((l) => !seen.has(Math.round(l.post.lapTimeS * 1000))) : []
  const some = evenly([...all.map((post): Further => ({ post })), ...rest].sort((p, q) => p.post.lapTimeS - q.post.lapTimeS), LAPS_MOST - 1), whole = await lapsOf(some.flatMap((l) => (l.tele ? [] : [l.post.id])), r)
  return laid(t, headOf(base, i), i, some.flatMap((l) => { if (l.tele) return [l]; const post = whole.get(l.post.id); return post && !fits(x, fromPost(post)) ? [{ post }] : [] }), all.length + rest.length + 1)
}
/** Of each driver with a lap quicker than slot `i`'s by more than can be missed, of its class and conditions, the quickest one. */
export async function quickerLaps(t: Table, i: number): Promise<Laid> {
  const x = t.slots[i]!, r = import.meta.env.VITE_ONLINE ? await reader(!x.post.track.id ? undefined : { track: x.post.track.id, vehicleClass: x.post.vehicleClass, conditions: x.post.conditions }) : await reader(), best = new Map<string, LapPost>()
  for (const p of alike(r, x.post, false)) if (p.author.id !== x.post.author.id && !best.has(p.author.id) && visible(r, { by: p.author.id })) best.set(p.author.id, p)
  const ahead = [...best.values()].filter((p) => p.lapTimeS < x.post.lapTimeS).reverse()
  const near: LapPost[] = []
  let there = 0
  for (let k = 0; k < ahead.length; k += DRIVERS_MOST) {
    await breath()
    const ok = [...(await lapsOf(ahead.slice(k, k + DRIVERS_MOST).map((p) => p.id), r)).values()].filter((p) => !isLevel(x.post.lapTimeS - p.lapTimeS, lapLevel(x.post, p)) && !fits(x, fromPost(p)))
    near.push(...ok.slice(0, DRIVERS_MOST - near.length))
    there += ok.length
  }
  return laid(t, headOf(i), i, near.map((post) => ({ post })), there)
}
