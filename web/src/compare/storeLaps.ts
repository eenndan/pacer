// Where the studio's laps come from (WEB-212): shared laps, the open recording, my library; whom to put beside a lap; and what this browser
// remembers of the comparisons made.
import { isSample } from '../world/poster'
import { store as app, type AppState } from '../app/store'
import type { Lap, Session } from '../contracts'
import { boardNear } from '../boards/places'
import { api } from '../social/api'
import { clipTimes } from '../social/clipTimes'
import type { LapMedia, LapPost, LapTelemetry, LapTrace, Track, User } from '../social/contracts'
import { telemetryOfLap, traceOfLap } from '../social/fromSession'
import { astray, layouts, shapeOf } from '../social/layouts'
import { sectorsOf } from '../social/maths'
import { sourcesOf, tokenOf, trackOf } from '../social/mine'
import { trackOfLine } from '../social/sameTrack'
import { bestOfEach, friendLaps, lapBefore, sentLaps } from '../friends/letters'
import { trackAt, type SessionRecord } from '../store/sessions'
import { isLevel, lapLevel } from './level'
import type { Slot } from './store'
const NOBODY: User = { id: 'me', handle: '', name: 'You', avatarSeed: 20, homeTrackId: null, bio: '' }

const urls = new WeakMap<File, string>()
const byUrl = new Map<string, File>()
/** The file behind the address of a lap of the open recording (WEB-238). */
export const fileAt = (url: string): File | undefined => byUrl.get(url.split('#')[0]!)
type Films = Pick<AppState, 'files' | 'video'>
/** The open recording's files. The demo's film comes after its laps, once its player has nothing to do (WEB-300): who is in Compare by then, where no
 *  player waits for it, had the demo's laps without it for good. Four seconds, and the laps go without. */
async function filmsOf(): Promise<Films> {
  const { demo, files, video } = app.get()
  if (!demo || files.length) return { files, video }
  const { film, filmed } = await import('../demo/film'), f = await Promise.race([film(), new Promise<null>((ok) => setTimeout(ok, 4000, null))])
  return f ? filmed(f) : { files, video }
}
/** The open recording's own file as the lap's film (WEB-233): the lap is a stretch of it, or of it and the next one (WEB-242). */
function filmOf(s: Session, lap: Lap, { files, video }: Films): LapMedia | undefined {
  const { chapterMediaStartS: starts, chapterDurationS: durs } = s.raw
  const k = files.findIndex((_, i) => lap.startMediaT >= starts[i]! && lap.startMediaT < starts[i]! + durs[i]!), v = video?.[k], file = files[k]?.file
  if (!file || !v) return undefined
  const over = lap.endMediaT > starts[k]! + durs[k]!, after = files[k + 1]?.file, w = video?.[k + 1]
  if (over && (!after || !w || w.width !== v.width || w.height !== v.height || lap.endMediaT > starts[k + 1]! + durs[k + 1]!)) return undefined
  const at = (f: File): string => { if (!urls.has(f)) { const url = URL.createObjectURL(f); urls.set(f, url); byUrl.set(url, f) } return urls.get(f)! }
  const t = clipTimes(s, lap, starts[k]!)
  return { state: 'ready', posterUrl: null, video: { url: `${at(file)}#t=${t[0]}`, ...(over ? { next: { url: at(after!), at: starts[k + 1]! - starts[k]! } } : {}), bytes: file.size, width: v.width, height: v.height, durationS: durs[k]!, fps: v.fps, keyS: v.keyS, t } }
}

/** A lap that was never shared, in a post's clothes: what every part of the studio reads. */
function dressed(key: string, s: Session, lap: Lap, me: User | null, track: LapPost['track'], at: number, media?: LapMedia): Slot | null {
  const tele = telemetryOfLap(s, lap), trace = traceOfLap(s, lap)
  return tele && trace ? { ...clothed(key, lap, tele, trace, me, track, at, media), ...(lap.clean ? {} : { unclean: true }) } : null
}
function clothed(key: string, lap: Pick<Lap, 'n' | 'timeS'>, tele: LapTelemetry, trace: LapTrace, me: User | null, track: LapPost['track'], at: number, media?: LapMedia): Slot {
  return { key, local: true, tele, post: { id: key, author: me ?? NOBODY, mine: true, track, lapTimeS: Math.round(lap.timeS * 1000) / 1000, createdAt: at, vehicleClass: me?.vehicleClass ?? 'Other', conditions: 'Dry',
    caption: `Lap ${lap.n}`, visibility: 'private', sectorsS: sectorsOf(trace), trace, likeCount: 0, commentCount: 0, likedByMe: false, ...(media ? { media } : {}) } }
}

/** The track here that a lap was driven on, by its line (WEB-229): a recording nobody shared from is then beside a friend's lap of that track. */
async function onTrack(x: Slot | null): Promise<Slot | null> {
  if (!x || x.post.track.id) return x
  const t = trackOfLine(x.post.trace, await api.tracks())
  return t ? { ...x, post: { ...x.post, track: { id: t.id, name: t.name, country: t.country, lengthM: t.lengthM } } } : x
}
const placed = async (all: Slot[]): Promise<Slot[]> => (await Promise.all(all.map(onTrack))).flatMap((x) => x ?? [])

/** The open recording's timed laps: its best as its own page has it, the clean ones, quickest first, then those it leaves out of the best. On a real
 *  recording the quickest of all was one that cut the track (WEB-262). */
export async function openSlots(only?: number): Promise<{ slots: Slot[]; trackId: string | null }> {
  const { session: s } = app.get()
  if (!s || s.videoOnly) return { slots: [], trackId: null }
  const [me, id, films] = await Promise.all([api.me(), trackOf(s), filmsOf()])
  // SRV-59: a lap of it was shared there: that track's name, or the recording was "My track" from the day it was shared.
  const track = { id: id ?? '', name: s.track.name ?? (id ? (await api.tracks()).find((t) => t.id === id)?.name : null) ?? 'My track', country: '', lengthM: 0 }
  const rank = (l: Lap): number => (l.n === s.summary.fastestN ? 0 : l.clean ? 1 : 2)
  const slots = await placed(s.laps.filter((l) => l.valid && (!only || l.n === only)).sort((a, b) => rank(a) - rank(b) || a.timeS - b.timeS).slice(0, 40).flatMap((l) => dressed(`open-${l.n}`, s, l, me, track, Date.now(), filmOf(s, l, films)) ?? []))
  return { trackId: id ?? (slots[0]?.post.track.id || null), slots }
}
/** A kept recording's lap has its film while that recording is the open one. */
const filmIfOpen = (token: string, lap: Pick<Lap, 'n' | 'timeS'>): LapMedia | undefined => {
  const { session: s, ...films } = app.get(), own = s && tokenOf(s) === token ? s.laps.find((l) => l.n === lap.n && Math.abs(l.timeS - lap.timeS) < 1e-6) : null
  return own ? filmOf(s!, own, films) : undefined
}
/** WEB-257: a recording's best lap as it is drawn here, in a record of its own (`~lib:<recording>`, some 40 KB): thirty kept Sessions of a few MB each were
 *  read for thirty laps, on Home too. Made the first time its Session is read for it, as clocks.ts has it: a copy, in no backup, good for `of` alone. */
interface Best { id: string; of: string; lap: Pick<Lap, 'n' | 'timeS'>; tele: LapTelemetry | null; trace: LapTrace | null }
const NOTES = ['~lib:', '~lib;'] as const
/** All that says which laps the Session has, and by the hash in this file's address, which build made something of them. */
const stampOf = (r: SessionRecord): string => JSON.stringify([import.meta.env.DEV ? Math.random() : import.meta.url.split(/[?#]/)[0]!.split('/').pop(), r.savedAt, r.track, r.lapCount, r.fastestN, r.fastestS, r.lapTimes, r.startLine])
/** The best lap of each recording kept here. */
export async function librarySlots(): Promise<Slot[]> {
  const [{ kept, bestOf, drivenAt }, { get, change, inParts, write }, me] = await Promise.all([import('../social/libraryWork'), import('../store/db'), api.me()])
  const out: Slot[] = [], all = await kept().catch(() => []), notes = new Map<string, Best>()
  try { for await (const part of inParts<Best>('social', ...NOTES, 6)) for (const n of part) notes.set(n.id.slice(5), n) } catch { /* no store: there are no recordings either */ }
  const gone = [...notes.keys()].filter((id) => !all.some((k) => k.rec.id === id))
  if (gone.length) void write(gone.map((id) => ({ store: 'social', del: `~lib:${id}` }))).catch(() => {})
  for (const k of all.filter((x) => x.rec.cached && x.rec.fastestN !== null).slice(0, 30)) {
    const { id } = k.rec, of = stampOf(k.rec)
    let best = notes.get(id)
    if (best?.of !== of) {
      const s = (await get<{ id: string; session: Session }>('cache', id).catch(() => undefined))?.session, lap = s && bestOf(s)
      if (!s || !lap) continue
      const made: Best = best = { id: `~lib:${id}`, of, lap: { n: lap.n, timeS: lap.timeS }, tele: telemetryOfLap(s, lap), trace: traceOfLap(s, lap) }
      // Not beside a recording that was taken out, or opened anew, meanwhile.
      void change(['sessions', 'social'], [['sessions', id]], (r?: SessionRecord) => (r && stampOf(r) === of ? [{ store: 'social', put: made }] : [])).catch(() => {})
    }
    const { lap, tele, trace } = best
    if (tele && trace) out.push(clothed(`rec:${k.token}.${lap.n}`, lap, tele, trace, me, { id: '', name: trackAt(k.rec) ?? 'My track', country: '', lengthM: 0 }, drivenAt(k.rec), filmIfOpen(k.token, lap)))
  }
  return placed(out)
}
/** A kept Session, whole. Several laps of one recording are asked for one after another (friends/choose.ts): the last one read is held for a moment. */
let held: { of: string; s: Promise<Session | undefined> } | null = null
function sessionOf(r: SessionRecord): Promise<Session | undefined> {
  const of = JSON.stringify([r.id, stampOf(r), r.sectorLines])
  if (held?.of !== of) {
    const now = held = { of, s: import('../store/db').then(({ get }) => get<{ id: string; session: Session }>('cache', r.id)).then((c) => c?.session) }
    const drop = (): void => { if (held === now) held = null }
    now.s.then(() => setTimeout(drop, 2000), drop)
  }
  return held!.s
}
/** The recording and the lap behind `open-3` or `rec:<recording>.<lap>`. */
export async function sourceOf(key: string): Promise<{ s: Session; lap: Lap } | null> {
  const s = key.startsWith('open-') ? app.get().session : null
  if (s) { const lap = s.laps.find((l) => l.n === Number(key.slice(5))); return lap ? { s, lap } : null }
  const [token, n] = key.slice(4).split('.'), { kept } = await import('../social/libraryWork'), k = (await kept()).find((x) => x.token === token)
  const from = k && (await sessionOf(k.rec)), lap = from?.laps.find((l) => l.n === Number(n))
  return from && lap ? { s: from, lap } : null
}
/** My quickest lap that can stand beside this one, shared or not; of its class where there is one. The same lap shared is the shared one. */
export async function myBestBeside(x: Slot): Promise<Slot | null> {
  const [mine, open, library] = await Promise.all([x.post.track.id ? api.myLaps(x.post.track.id).catch(() => []) : [], openSlots().then((o) => o.slots, () => []), librarySlots().catch(() => [])])
  const all = [...mine.map(fromPost), ...open, ...library].filter((s) => s.key !== x.key && !(x.post.mine && Math.abs(s.post.lapTimeS - x.post.lapTimeS) < 0.0005) && fits(x, s) === null)   // nor this very lap: shared, or the open recording's as the library has it
    .sort((a, b) => Number(!!a.unclean) - Number(!!b.unclean) || a.post.lapTimeS - b.post.lapTimeS)
  return all.find((s) => !s.local && s.post.vehicleClass === x.post.vehicleClass && s.post.lapTimeS - all[0]!.post.lapTimeS < 0.0005) ?? all[0] ?? null
}
async function libraryLap(key: string): Promise<Slot | null> {
  const [token, n] = key.slice(4).split('.'), [{ kept, bestOf, drivenAt }, me] = await Promise.all([import('../social/libraryWork'), api.me()])
  const k = (await kept()).find((x) => x.token === token), s = k && (await sessionOf(k.rec)), lap = s && (s.laps.find((l) => l.n === Number(n) && l.valid) ?? bestOf(s))
  return k && s && lap ? dressed(key, s, lap, me, { id: '', name: trackAt(k.rec) ?? 'My track', country: '', lengthM: 0 }, drivenAt(k.rec), filmIfOpen(k.token, lap)) : null
}

/** One lap by its name in the address, without its full telemetry yet. null: it is not here for this reader. */
export async function slotOf(key: string, ask: (id: string) => Promise<LapPost> = (id) => api.post(id)): Promise<Slot | null> {
  try {
    if (key.startsWith('open-')) return (await openSlots(Number(key.slice(5)))).slots[0] ?? null   // any of them: the lists end at the forty quickest
    if (key.startsWith('rec:')) return await onTrack(await libraryLap(key))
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
    const own = await myBestBeside(x)
    if (own) return [x, own]
    const before = lapBefore(await sentLaps(), post.id)   // nor for somebody else's while there is their own one (WEB-288)
    if (before && fits(fromPost(before.lap), x) === null) return [fromPost(before.lap), x]
  }
  const friends = async (): Promise<Slot[]> => bestOfEach(await friendLaps(id)).filter((p) => p.id !== post.id && p.author.id !== post.author.id).map(fromPost)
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
  const own = await sourced(slots)
  return own ?? steadied(slots)
}
/** SRV-95: my posts with the recording each was made from; null: they have it. */
export async function sourced(slots: readonly Slot[]): Promise<Slot[] | null> {
  const ask = slots.filter((x) => x.post.mine && !x.local && x.from === undefined)
  if (!ask.length) return null
  const from = await sourcesOf(ask.map((x) => x.key))
  return slots.map((x) => (ask.includes(x) ? { ...x, from: from.get(x.key) ?? '' } : x))
}
async function steadied(slots: Slot[]): Promise<Slot[] | null> {
  const s = app.get().session
  if (!s || !slots.some((x) => x.key.startsWith('open-') && !x.tele?.drift)) return null
  const { settle, unsettled } = await import('../app/steadyNow')
  if (unsettled(s)) await settle(s).catch(() => false)
  if (!s.steady || app.get().session !== s) return null
  let more = false
  const out = slots.map((x) => {
    const lap = x.key.startsWith('open-') && !x.tele?.drift && s.laps.find((l) => l.n === Number(x.key.slice(5))), tele = lap && telemetryOfLap(s, lap), trace = lap && traceOfLap(s, lap)
    if (!tele || !tele.drift || !trace) return x
    more = true
    return { ...x, tele, post: { ...x.post, trace } }
  })
  return more ? out : null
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
  return id ? (await api.track(id).catch(() => null))?.track.outline ?? [] : []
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
  const [board, friends] = await Promise.all([boardNear(id, {}, { first: 10, timeS: post.lapTimeS }).then((b) => b.rows, () => []), friendLaps(id).catch(() => [])]), rank = (p: LapPost): number => (friends.some((f) => f.id === p.id) ? 0 : 2) + (p.vehicleClass === post.vehicleClass ? 0 : 1)
  return [...friends, ...board.map((e) => e.post)].filter((p) => !p.mine && fits(mine, fromPost(p)) === null).map((p) => ({ post: p, byS: by(p) }))
    .sort((a, b) => Number(b.byS > 0) - Number(a.byS > 0) || rank(a.post) - rank(b.post) || Math.abs(post.lapTimeS - a.post.lapTimeS) - Math.abs(post.lapTimeS - b.post.lapTimeS))
}
/** The first of them that is truly ahead. */
export const aheadOf = async (mine: Slot): Promise<{ post: LapPost; byS: number } | null> => (await othersBeside(mine)).find((x) => x.byS > 0) ?? null
/** A sample driver's lap, or the demo's. */
export const sampleLap = (x: Slot): boolean => isSample(x.post) || !!x.post.demo || (x.key.startsWith('open-') && !!app.get().demo)
