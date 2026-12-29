// Where the studio's laps come from (WEB-212): shared laps, the open recording, my library; whom to put beside a lap; and what this browser
// remembers of the comparisons made.
import { isSample } from '../world/poster'
import { store as app } from '../app/store'
import type { Lap, Session } from '../contracts'
import { boardNear } from '../boards/places'
import { api } from '../social/api'
import { given } from '../social/kept'
import type { LapPost, LapTelemetry, Track } from '../social/contracts'
import { astray, layouts, shapeOf } from '../social/layouts'
import { sourcesOf, tokenOf } from '../social/mine'
import { isLevel, lapLevel } from './level'
import type { Slot } from './store'

const urls = new WeakMap<File, string>()
const byUrl = new Map<string, File>()
/** The file behind the address of a lap of the open recording (WEB-238). */
export const fileAt = (url: string): File | undefined => byUrl.get(url.split('#')[0]!)
export function addressOf(f: File): string { if (!urls.has(f)) { const url = URL.createObjectURL(f); urls.set(f, url); byUrl.set(url, f) } return urls.get(f)! }

/** One's own recordings' laps (ownLaps.ts), which two shared laps beside each other do without. */
const own = () => import('./ownLaps')
/** What friends sent: asked where the board has nobody, or the lap is out of a file. */
const letters = () => import('../friends/letters')
/** The open recording's timed laps: its best as its own page has it, the clean ones, quickest first, then those it leaves out of the best. */
export const openSlots = async (only?: number): Promise<{ slots: Slot[]; trackId: string | null }> => { const { session: s } = app.get(); return s && !s.videoOnly ? (await own()).openSlots(only, s) : { slots: [], trackId: null } }
/** The best lap of each recording kept here. */
export const librarySlots = async (others = false): Promise<Slot[]> => (await own()).librarySlots(others)
/** The recording and the lap behind `open-3` or `rec:<recording>.<lap>`. */
export const sourceOf = async (key: string): Promise<{ s: Session; lap: Lap } | null> => (await own()).sourceOf(key)
/** My quickest lap that can stand beside this one, shared or not; null also where what looks for it does not come: a page waits for no more than this. */
export const myBestBeside = async (x: Slot): Promise<Slot | null> => { const m = await own().catch((e) => void console.error(e)); return m ? m.myBestBeside(x) : null }

/** One lap by its name in the address, without its full telemetry yet. null: it is not here for this reader. */
export async function slotOf(key: string, ask: (id: string) => Promise<LapPost> = (id) => api.post(id)): Promise<Slot | null> {
  try {
    if (key.startsWith('open-')) return (await openSlots(Number(key.slice(5)))).slots[0] ?? null   // any of them: the lists end at the forty quickest
    if (key.startsWith('rec:')) { const m = await own(); return await m.onTrack(await m.libraryLap(key)) }
    return { key, post: await ask(key), tele: null, whole: true }
  } catch { return null }
}
export const fromPost = (post: LapPost): Slot => ({ key: post.id, post, tele: null })
export const telemetryFor = (x: Slot): Promise<LapTelemetry> => (x.tele ? Promise.resolve(x.tele) : api.telemetry(x.key))

/** The lap to put beside this one: my best of its class there, else the record, else the next driver's best. In the address's order: the reference first. */
export async function besides(x: Slot): Promise<[Slot, Slot] | [Slot]> {
  const { post } = x, id = post.track.id
  if (!id) {
    const { slots } = await openSlots(), other = slots.find((o) => o.key !== x.key && fits(x, o) === null)
    return other ? [other, x] : [x]
  }
  // A friend's lap (WEB-229) is for mine, wherever I have it; with none, for another friend's.
  if (post.source) {
    const best = await myBestBeside(x)
    if (best) return [x, best]
    const m = await letters().catch((e) => void console.error(e)), before = m && m.lapBefore(await m.sentLaps(), post.id)   // nor for somebody else's while there is their own one (WEB-288)
    if (before && fits(fromPost(before.lap), x) === null) return [fromPost(before.lap), x]
  }
  const friends = async (): Promise<Slot[]> => { const m = await letters().catch((e) => void console.error(e)); return !m ? [] : m.bestOfEach(await m.friendLaps(id)).filter((p) => p.id !== post.id && p.author.id !== post.author.id).map(fromPost) }
  const [mine, board, all] = await Promise.all([api.myLaps(id).catch(() => []), boardNear(id, { vehicleClass: post.vehicleClass }, { first: 10, timeS: post.lapTimeS }).then((b) => b.rows, () => []), boardNear(id, {}, { first: 2 }).then((b) => b.rows, () => [])])
  if (!post.mine) {
    const own = mine.filter((p) => p.id !== post.id), best = own.find((p) => p.vehicleClass === post.vehicleClass) ?? own[0]
    if (best) return [x, fromPost(best)]
  }
  // A sample lap beside another: the quickest whose comparison has an answer, not always the record; and beside the record itself, who is next with one.
  const others = isSample(post) ? board.filter((e) => e.post.author.id !== post.author.id && isSample(e.post) && e.post.conditions === post.conditions).map((e) => e.post) : [], ahead = others.filter((p) => p.lapTimeS < post.lapTimeS), quicker = (ahead.length ? ahead : others).map((p) => (ahead.length ? [post, p] : [p, post]) as readonly [LapPost, LapPost])
  const shown = quicker.length > 1 ? await import('../community/facts').then((m) => m.clearest(quicker)).catch(() => null) : null
  if (shown) return shown[0] === post ? [fromPost(shown[1]), x] : [x, fromPost(shown[0])]
  const list = board.filter((e) => e.post.author.id !== post.author.id), any = all.filter((e) => e.post.author.id !== post.author.id), next = list.find((e) => e.post.lapTimeS <= post.lapTimeS) ?? list[0] ?? any[0]
  if (!next) {
    const other = (await friends())[0] ?? (post.mine ? await myBestBeside(x) : null)
    return !other ? [x] : other.post.lapTimeS <= post.lapTimeS ? [other, x] : [x, other]
  }
  return next.post.lapTimeS <= post.lapTimeS ? [fromPost(next.post), x] : [x, fromPost(next.post)]
}

/** The recording a lap that was never shared is of. */
const recordingOf = (x: Slot): string | null => { const s = app.get().session; return x.key.startsWith('rec:') ? x.key.slice(4).split('.')[0]! : x.key.startsWith('open-') && s ? tokenOf(s) : null }
/** SRV-40: those of the open recording once more, with the drift of its GPS, which may not have been worked out when they were taken; null: they have what there is. */
export async function settled(slots: Slot[]): Promise<Slot[] | null> {
  const own_ = await sourced(slots)
  if (own_) return own_
  return app.get().session && slots.some((x) => x.key.startsWith('open-') && !x.tele?.drift) ? (await own()).steadied(slots) : null
}
/** SRV-95: my posts with the recording each was made from; null: they have it. */
export async function sourced(slots: readonly Slot[]): Promise<Slot[] | null> {
  const ask = slots.filter((x) => x.post.mine && !x.local && x.from === undefined)
  if (!ask.length) return null
  const from = await sourcesOf(ask.map((x) => x.key))
  return slots.map((x) => (ask.includes(x) ? { ...x, from: from.get(x.key) ?? '' } : x))
}
/** SRV-40: all are laps of one recording, by their names. */
export const ofOne = (slots: readonly Slot[]): boolean => slots.length > 1 && !!recordingOf(slots[0]!) && slots.every((x) => recordingOf(x) === recordingOf(slots[0]!))
/** SRV-95: two posts of mine out of one recording. Of them no more is told than their readers are, who know it only by what goes with a post: where the films have laid the two (ask.ts `asOne`). */
export const postedOne = (slots: readonly Slot[]): boolean => slots.length === 2 && !!slots[0]!.from && slots[0]!.from === slots[1]!.from
/** Two lines walked round together, once for a pair: a page that opens asks three times whether they fit, a slow phone's 25 ms each (SRV-96). A trace is never written to; another line is another object. */
const walked = new WeakMap<object, WeakMap<object, Map<string, ReturnType<typeof layouts>>>>()
function laidOut(a: Slot, b: Slot, one: boolean): ReturnType<typeof layouts> {
  const [p, q] = [a.post.trace, b.post.trace], of = walked.get(p) ?? walked.set(p, new WeakMap()).get(p)!, had = of.get(q) ?? of.set(q, new Map()).get(q)!, key = one ? 'one' : ''
  let is = had.get(key)
  if (is === undefined) had.set(key, (is = one ? layouts(shapeOf(p), shapeOf(q), 'one') : layouts(shapeOf(p), shapeOf(q))))
  return is
}
/** Why a lap cannot be set beside another, in words; null: it can. */
export function fits(ref: Slot, x: Slot): string | null {
  if (ref.key === x.key) return null
  // One recording's laps are of one track and one line: of a real one's 1326 pairs the shapes alone once refused 385. Only a kart that went somewhere else is
  // another matter: across the infield, down the pit lane (SRV-55).
  const of = recordingOf(ref), one = !!of && of === recordingOf(x), named = !!ref.post.track.id && ref.post.track.id === x.post.track.id
  if (one) { const way = laidOut(ref, x, true); return way === 'same' || way === 'line' ? null : way === 'turned' ? BACK : 'The kart took another road in that lap: a cut, or the pits.' }
  const how = laidOut(ref, x, false)
  // Two shared laps of one track are of one track, however the GPS drew them; driven the other way round they are still no comparison. A lap that was never
  // shared, on a track known by its name, is held to the wider rule: its line may have been moved since. Any other has only its shape to go by.
  if (named && how !== 'turned' && (!(ref.local || x.local) || !astray(shapeOf(ref.post.trace), x.post.trace))) return null
  return how === 'same' ? null : how === 'turned' ? BACK : how === 'line' ? 'That lap starts from another timing line.' : 'That lap is on another track or layout.'
}
const BACK = 'That lap goes round the other way.'
export async function outlineFor(slots: readonly Slot[]): Promise<Track['outline']> {
  const id = slots.find((x) => x.post.track.id)?.post.track.id
  return id ? (await given(`track ${id}`, () => api.track(id)).catch(() => null))?.track.outline ?? [] : []
}

// ---- the comparisons made here ---------------------------------------------------------------------------------------------
const KEY = 'pacer.compare.recent', KEPT = 12
export interface Recent { ids: string[]; at: number }
export function recents(): Recent[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? (v as Recent[]).filter((r) => Array.isArray(r?.ids) && r.ids.length > 1 && r.ids.every((i) => typeof i === 'string')) : [] } catch { return [] }
}
export function remember(ids: string[]): void {
  if (ids.length < 2) return
  const same = (r: Recent): boolean => r.ids.length === ids.length && r.ids.every((i) => ids.includes(i))
  try { localStorage.setItem(KEY, JSON.stringify([{ ids, at: Date.now() }, ...recents().filter((r) => !same(r))].slice(0, KEPT))) } catch { /* no storage: nothing is remembered */ }
}
/** A pasted link or an address out of it: the lap's id. */
export function idIn(text: string): string | null {
  const m = /#\/(?:lap|session|watch|learn|compare)\/([^/?\s]+)/.exec(text)
  try { return m ? decodeURIComponent(m[1]!) : /^[\w-]{4,80}$/.test(text.trim()) ? text.trim() : null } catch { return null }
}

/** The other drivers' laps that fit beside this one of mine, whom to look at first in front: a friend who sent a lap is no line of the board, and comes before
 *  anybody on it; then my class; of either the nearest first, whom there is most to learn from. Those not ahead over the lap come last: they may be quicker in a corner. `byS`: ahead by. */
export async function othersBeside(mine: Slot): Promise<{ post: LapPost; byS: number }[]> {
  const { post } = mine, { id } = post.track, by = (l: LapPost): number => { const d = post.lapTimeS - l.lapTimeS; return d > 0 && isLevel(d, lapLevel(l, post)) ? 0 : d }
  if (!id) return []
  const [board, friends] = await Promise.all([boardNear(id, {}, { first: 10, timeS: post.lapTimeS }).then((b) => b.rows, () => []), letters().then((m) => m.friendLaps(id)).catch(() => [])]), rank = (p: LapPost): number => (friends.some((f) => f.id === p.id) ? 0 : 2) + (p.vehicleClass === post.vehicleClass ? 0 : 1)
  return [...friends, ...board.map((e) => e.post)].filter((p) => !p.mine && fits(mine, fromPost(p)) === null).map((p) => ({ post: p, byS: by(p) }))
    .sort((a, b) => Number(b.byS > 0) - Number(a.byS > 0) || rank(a.post) - rank(b.post) || Math.abs(post.lapTimeS - a.post.lapTimeS) - Math.abs(post.lapTimeS - b.post.lapTimeS))
}
/** The first of them that is truly ahead. */
export const aheadOf = async (mine: Slot): Promise<{ post: LapPost; byS: number } | null> => (await othersBeside(mine)).find((x) => x.byS > 0) ?? null
/** A sample driver's lap, or the demo's. */
export const sampleLap = (x: Slot): boolean => isSample(x.post) || !!x.post.demo || (x.key.startsWith('open-') && !!app.get().demo)
