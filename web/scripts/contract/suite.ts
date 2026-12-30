// What an implementation of `SocialApi` must do (WEB-110), each case through the interface alone. What a list or a
// record should be is worked out here from the laps themselves, never with the app's own arithmetic (maths.ts): a
// defect there would otherwise be its own witness. web/docs/social/BACKEND.md says the same in words.

import { keptOf } from '../../src/compare/level'
import {
  ABOUT_MAX, CAPTION_MAX, CHALLENGE_MAX_MS, CHALLENGE_MIN_MS, CLUB_NAME_MAX, COMMENTERS, COMMENT_MAX, CONDITIONS, CORNERS_MAX, HANDLE_RE, KART_MAX, MENTIONS_MAX, REPORT_REASONS, RIVALS_MAX, SAVES_TOLD, SESSION_LAPS_MAX, SocialError, TITLE_MAX, UNDO_S, VEHICLE_CLASSES, VISIBILITIES, type ActivityItem, type ChallengeDraft, type FeedQuery, type Honour, type LapPost, type LapTelemetry,
  type LapSetup, type LapTrace, type MediaUpdate, type Page, type Privacy, type ReportReason, type SessionLaps, type SharedLap, type ShareDraft, type SocialApi, type SocialErrorCode, type User, type VehicleClass, type Visibility,
} from '../../src/social/contracts'
import { isLater } from '../../src/social/sampleEpoch'
import { FILM, film, still } from './film'
import { friends } from './friends'
import { twoClients } from './twoClients'
import type { Target } from './targets'

/** Every method there is: one added to the interface fails the type check here, and then the run until a case calls it. */
export const METHODS: Record<keyof SocialApi, true> = {
  feed: true, search: true, activity: true, unread: true, seen: true, records: true, recordBook: true, tracks: true, trackPages: true, track: true, trackLaps: true, leaderboard: true,
  user: true, userLaps: true, userFront: true, follow: true, post: true, telemetry: true, like: true, comments: true, comment: true, save: true, saved: true, lesson: true, tryCorner: true, lessons: true, share: true, setMedia: true, myLaps: true,
  setVisibility: true, weighed: true, unweigh: true, remove: true, removeAll: true, mute: true, block: true, hidden: true, report: true, reports: true, unreport: true, privacy: true, setPrivacy: true, renameTrack: true, exportPost: true, importPost: true, regulars: true, lapClocks: true, explore: true, versus: true, progress: true, rival: true, rivals: true, goals: true, setGoal: true, dropGoal: true, learnFrom: true, standing: true, clubs: true, club: true, makeClub: true, joinClub: true, challenges: true, challenge: true, makeChallenge: true, dropChallenge: true, editClub: true, closeClub: true, editChallenge: true, closeChallenge: true, hideGroup: true, hiddenGroups: true, challengesOf: true, editPost: true, editComment: true, deleteComment: true, restoreComment: true, likeComment: true, mentionable: true, me: true, updateMe: true, signIn: true, signOut: true,
}

const DAY = 864e5

// ---- the tools ----------------------------------------------------------------------------------------------------

export function ok(cond: unknown, what: string): asserts cond { if (!cond) throw new Error(what) }
/** As JSON says it: keys in any order, an absent one and an undefined one alike. */
const flat = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? 'undefined'
export const same = (got: unknown, want: unknown, what: string): void => { const a = flat(got), b = flat(want); if (a === b) return; let i = 0; while (a[i] === b[i]) i++; i = Math.max(0, i - 80); ok(false, `${what}: ${i ? '…' : ''}${a.slice(i, i + 200)}, not ${b.slice(i, i + 200)}`) }
export const ids = (l: readonly { id: string }[]): string[] => l.map((x) => x.id)
const ms = (s: number): number => Math.round(s * 1000)
const sorted = (l: readonly string[]): string[] => [...l].sort()

export async function refused(p: Promise<unknown>, code: SocialErrorCode | SocialErrorCode[], what: string): Promise<void> {
  const e = await p.then(() => null, (x: unknown) => x ?? 'nothing')
  ok(e, `${what}: not refused`)
  ok(e instanceof SocialError, `${what}: refused with ${String(e)}, not a SocialError`)
  ok([code].flat().includes(e.code), `${what}: refused as '${e.code}', not '${String(code)}'`)
  ok(e.message && !e.message.includes('\n'), `${what}: no line to show`)
}

type Pages<T> = (cursor: string | null) => Promise<Page<T>>
/** The pages from `cursor` to the end: none empty but the only one, none twice, an end. */
async function rest<T extends { id: string }>(get: Pages<T>, cursor: string | null, what: string): Promise<T[]> {
  const out: T[] = [], asked = new Set<string>()
  for (let c = cursor; ;) {
    const p = await get(c)
    ok(p.items.length || !c, `${what}: an empty page after a cursor`)
    out.push(...p.items)
    if (p.next === null) break
    ok(p.next && !asked.has(p.next), `${what}: the same cursor twice, or an empty one`)
    asked.add((c = p.next))
  }
  const seen = ids(out)
  ok(new Set(seen).size === seen.length, `${what}: a row twice: ${seen.join(' ')}`)
  return out
}
const every = <T extends { id: string }>(get: Pages<T>, what: string): Promise<T[]> => rest(get, null, what)
export const lapsOf = (api: SocialApi, q?: FeedQuery): Promise<LapPost[]> => every((c) => api.feed(c, q), `feed ${JSON.stringify(q ?? {})}`)
const newest = (l: readonly { id: string; createdAt: number }[], what: string): void => l.forEach((p, i) => ok(!i || p.createdAt <= l[i - 1]!.createdAt, `${what}: ${p.id} is newer than the one before it`))

/** A lap to share: `like`'s own telemetry, driven in `timeS`. */
export async function draftOf(api: SocialApi, like: LapPost, timeS: number, more: Partial<ShareDraft> = {}): Promise<ShareDraft & { telemetry: LapTelemetry }> {
  const full = await api.telemetry(like.id), k = timeS / like.lapTimeS, r = (v: number, p: number) => Math.round(v * p) / p
  const last = full.t.length - 1, t = full.t.map((v, i) => (i === last ? timeS : r(v * k, 1000))), speed = full.speed.map((v) => r(v / k, 100))
  const telemetry: LapTelemetry = { ...full, t, speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }
  const step = last / (like.trace.t.length - 1), pick = (v: number[]) => v.filter((_, i) => i % step === 0), s = pick(speed)
  const trace: LapTrace = { lengthM: full.lengthM, t: pick(t), speed: s, x: pick(full.x), y: pick(full.y), minSpeed: Math.min(...s), maxSpeed: Math.max(...s) }
  return { track: { id: like.track.id }, lapTimeS: timeS, trace, telemetry, vehicleClass: like.vehicleClass, conditions: like.conditions, caption: 'a lap', visibility: 'public', ...more }
}
export const sharing = async (api: SocialApi, like: LapPost, timeS: number, more: Partial<ShareDraft> = {}): Promise<LapPost> => api.share(await draftOf(api, like, timeS, more))
export const secs = (v: number): number => Math.round(v * 1000) / 1000
const mine = async (api: SocialApi): Promise<LapPost[]> => { const me = await api.me(); return me ? every((c) => api.userLaps(me.handle, c), 'my laps') : [] }

/** Only what everyone may see is ranked, and no copy out of a file (WEB-111). */
const open = (laps: readonly LapPost[]): LapPost[] => laps.filter((p) => p.visibility === 'public' && !p.source)
/** The laps of every ranked answer at `like`'s track, in its class, and of Explore (WEB-111, WEB-112). */
async function rankedAt(api: SocialApi, { track: { id }, vehicleClass, conditions }: LapPost, a: string, b: string): Promise<Record<string, string[]>> {
  const x = await api.explore()
  return { records: ids(await api.records()), 'the record book': (await api.recordBook(id)).flatMap((t) => t.classes.flatMap((c) => c.history.map((h) => h.lap.id))), leaderboard: ids((await api.leaderboard(id)).map((r) => r.post)),
    'a filtered leaderboard': ids((await api.leaderboard(id, { vehicleClass, conditions, since: 1 })).map((r) => r.post)), lapClocks: ids(await api.lapClocks(id, vehicleClass)), versus: (await api.versus(a, b)).tracks.flatMap((t) => [t.a.id, t.b.id]),
    'explore(): records': x.records.map((r) => r.lap.id), 'explore(): near': ids(x.near), 'explore(): studied': x.studied.map((s) => s.post.id) }
}
/** Whose rule it is by which a lap is somebody's best (targets.ts `bestBySight`): said once a case, before it runs. */
let bySight = false
export const bestIs = (v: boolean): void => { bySight = v }
/** The laps a best is told among, of those a reader was given: a copy out of a file is nobody's best. */
const counted = (laps: readonly LapPost[]): LapPost[] => (bySight ? laps.filter((p) => !p.source && !p.demo) : open(laps))
/** The class records and the honours, from the laps alone. */
function told(laps: readonly LapPost[]): { honour: Map<string, Honour>; steps: Map<string, { id: string; byS: number | null; until: number | null }[]> } {
  const honour = new Map<string, Honour>(), steps = new Map<string, { id: string; byS: number | null; until: number | null }[]>()
  const order = counted(laps).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
  order.forEach((p, i) => {
    const there = (q: LapPost) => q.track.id === p.track.id && q.vehicleClass === p.vehicleClass
    const told_ = order.slice(0, i).filter(there), later = order.slice(i + 1).filter(there), before = open(told_), after = open(later), own = told_.filter((q) => q.author.id === p.author.id)
    const quickest = (l: LapPost[]) => Math.min(...l.map((q) => q.lapTimeS)), key = `${p.track.id}|${p.vehicleClass}`
    if (open([p]).length && before.every((q) => q.lapTimeS > p.lapTimeS)) {
      const byS = before.length ? secs(quickest(before) - p.lapTimeS) : null, next = after.find((q) => q.lapTimeS < p.lapTimeS)
      honour.set(p.id, { kind: 'record', byS, stands: !next })
      steps.set(key, [{ id: p.id, byS, until: next?.createdAt ?? null }, ...(steps.get(key) ?? [])])
    } else if (own.length && own.every((q) => q.lapTimeS > p.lapTimeS)) {
      honour.set(p.id, { kind: 'best', byS: secs(quickest(own) - p.lapTimeS), stands: !later.some((q) => q.author.id === p.author.id && q.lapTimeS < p.lapTimeS) })
    }
  })
  return { honour, steps }
}
/** Each driver's best of `laps`, quickest first, as [rank, gap in ms, lap]. */
function ranked(laps: readonly LapPost[]): [number, number, string][] {
  const best = open(laps).sort((a, b) => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt).filter((p, i, all) => all.findIndex((q) => q.author.id === p.author.id) === i)
  return best.map((p) => [1 + best.filter((q) => q.lapTimeS < p.lapTimeS).length, ms(p.lapTimeS) - ms(best[0]!.lapTimeS), p.id])
}

/** Every derived figure there is, held to the laps of the feed. */
/** `friends`: whether the driver a file names has a page of their own. */
export async function agree(api: SocialApi, when: string, friends = true): Promise<LapPost[]> {
  const laps = await lapsOf(api), { honour, steps } = told(laps), at = (t: string) => laps.filter((p) => p.track.id === t)
  for (const p of laps) {
    same(p.honour, honour.get(p.id), `${when}: the honour of ${p.id}`)
    // Behind the public record; a lap that ranks nowhere is told so only while it is behind it (WEB-111).
    const rivals = open(at(p.track.id)).filter((q) => q.vehicleClass === p.vehicleClass), off = rivals.length ? ms(p.lapTimeS) - Math.min(...rivals.map((q) => ms(q.lapTimeS))) : null
    same(p.toRecordS === undefined ? null : ms(p.toRecordS), off !== null && (off > 0 || open([p]).length) ? off : null, `${when}: how far ${p.id} is behind its record, ms`)
    same(!!p.alone, off === 0 && open([p]).length > 0 && rivals.every((q) => q.author.id === p.author.id), `${when}: whether ${p.id} is a record over nobody`)
  }
  const pages = await api.trackPages(), tracks = await api.tracks()
  same(pages.map((p) => p.track), tracks, `${when}: trackPages has other tracks than tracks()`)
  same(tracks.map((t) => t.name), tracks.map((t) => t.name).sort((a, b) => a.localeCompare(b)), `${when}: tracks not by name`)
  ok(new Set(ids(tracks)).size === tracks.length, `${when}: a track twice`)
  for (const p of pages) {
    const here = at(p.track.id), table = ranked(here), one = await api.track(p.track.id)
    same(one, p, `${when}: track(${p.track.id})`)
    same([p.laps, p.drivers, p.record?.id ?? null, p.classes], [here.length, new Set(here.map((q) => q.author.id)).size, table[0]?.[2] ?? null, VEHICLE_CLASSES.filter((c) => here.some((q) => q.vehicleClass === c))], `${when}: the counts of ${p.track.id}`)
    same(ids(await every((c) => api.trackLaps(p.track.id, c), 'trackLaps')), ids(here), `${when}: trackLaps(${p.track.id})`)
    for (const c of [undefined, ...VEHICLE_CLASSES]) {
      const rows = await api.leaderboard(p.track.id, c && { vehicleClass: c })
      same(rows.map((r) => [r.rank, ms(r.gapS), r.post.id]), ranked(here.filter((q) => !c || q.vehicleClass === c)), `${when}: leaderboard(${p.track.id}, ${c})`)
    }
  }
  same(ids(await api.records()), pages.flatMap((p) => p.record?.id ?? []), `${when}: records()`)
  const book = await api.recordBook()
  same(book.map((b) => b.track.id), pages.filter((p) => p.record).map((p) => p.track.id), `${when}: the record book's tracks`)
  for (const b of book) {
    same(b.classes.map((c) => c.vehicleClass), VEHICLE_CLASSES.filter((c) => open(at(b.track.id)).some((p) => p.vehicleClass === c)), `${when}: the record book's classes at ${b.track.id}`)
    for (const c of b.classes) {
      const table = ranked(at(b.track.id).filter((p) => p.vehicleClass === c.vehicleClass)), what = `${when}: the ${c.vehicleClass} record at ${b.track.id}`
      same(c.history.map((h) => ({ id: h.lap.id, byS: h.byS, until: h.until })), steps.get(`${b.track.id}|${c.vehicleClass}`), what)
      same([c.lap, c.marginS === null ? null : ms(c.marginS), c.second?.id], [c.history[0]!.lap, table[1]?.[1] ?? null, laps.find((p) => p.id === table[1]?.[2])?.author.id], `${what}, its holder and margin`)
      for (const h of c.history) { const p = laps.find((q) => q.id === h.lap.id)!; same(h.lap, { id: p.id, author: p.author, lapTimeS: p.lapTimeS, createdAt: p.createdAt }, `${what}, a step`) }
    }
  }
  for (const u of new Map(laps.filter((p) => friends || !p.source).map((p) => [p.author.id, p.author])).values()) {
    const own = laps.filter((p) => p.author.id === u.id), prof = await api.user(u.handle)
    same(prof.user, u, `${when}: user(${u.handle})`)
    same(prof.stats, { laps: own.length, tracks: new Set(own.map((p) => p.track.id)).size, records: own.filter((p) => honour.get(p.id)?.kind === 'record' && honour.get(p.id)!.stands).length }, `${when}: the counts of ${u.handle}`)
    same(ids(await every((c) => api.userLaps(u.handle, c), 'userLaps')), ids(own), `${when}: userLaps(${u.handle})`)
    const front = await api.userFront(u.handle), films = own.filter((p) => p.media?.state === 'ready'), where = (l: LapPost[]) => [...new Map(l.map((p) => [p.track.id, { id: p.track.id, name: p.track.name }])).values()]
    // The least part of a lap's time behind the record; a lap with no place beside it comes after all that have one. Of equals the newer.
    const off = (p: LapPost) => (p.toRecordS ?? 1000) / p.lapTimeS, finest = (l: LapPost[]) => l.reduce<LapPost | null>((a, p) => (!a || off(p) < off(a) ? p : a), null)?.id ?? null
    same([front.best?.id ?? null, front.cover?.id ?? null, front.tracks, front.filmed], [finest(own), finest(films) ?? finest(own), where(own), where(films)], `${when}: userFront(${u.handle})`)
    for (const [only, has] of [[{ trackId: own[0]!.track.id }, own.filter((p) => p.track.id === own[0]!.track.id)], [{ video: true }, films]] as const) same(ids(await every((c) => api.userLaps(u.handle, c, 3, only), 'userLaps')), ids(has), `${when}: userLaps(${u.handle}, ${JSON.stringify(only)})`)
  }
  return laps
}

/** Nothing but JSON, and nothing that says where or on what a lap was filmed. */
function plain(v: unknown, at: string): void {
  if (v === null || v === undefined || typeof v === 'string' || typeof v === 'boolean') return
  if (typeof v === 'number') return ok(Number.isFinite(v), `${at} is ${v}`)
  ok(typeof v === 'object' && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype), `${at} is not plain JSON`)
  for (const [k, x] of Object.entries(v)) {
    ok(Array.isArray(v) || !/^(lat|lon|lng|long|latitude|longitude|gps|file.*|path|recorded.*|camera|serial)$/i.test(k), `${at} has a '${k}'`)
    plain(x, `${at}.${k}`)
  }
}

function lapHolds(p: LapPost): void {
  const { t, speed, x, y, lengthM, minSpeed, maxSpeed } = p.trace, n = t.length, what = `lap ${p.id}`
  ok(n >= 2 && [speed, x, y].every((c) => c.length === n), `${what}: columns of different lengths`)
  ok(t[0] === 0 && ms(t[n - 1]!) === ms(p.lapTimeS) && t.every((v, i) => !i || v >= t[i - 1]!), `${what}: its clock is not the lap's`)
  ok(ms(p.lapTimeS) / 1000 === p.lapTimeS, `${what}: ${p.lapTimeS} is not to the millisecond`)
  ok(p.sectorsS.length === 3 && p.sectorsS.reduce((a, s) => a + ms(s), 0) === ms(p.lapTimeS), `${what}: its thirds do not sum to it`)
  ok(Math.abs(Math.min(...speed) - minSpeed) < 1e-9 && Math.abs(Math.max(...speed) - maxSpeed) < 1e-9 && lengthM > 0, `${what}: its slowest, quickest or length`)
  for (const c of [x, y]) ok(Math.abs(Math.min(...c) + Math.max(...c)) < 0.5, `${what}: not about its own middle`)
  ok(VEHICLE_CLASSES.includes(p.vehicleClass) && CONDITIONS.includes(p.conditions) && VISIBILITIES.includes(p.visibility) && p.caption.length <= CAPTION_MAX && HANDLE_RE.test(p.author.byFile ? p.author.handle.slice(1) : p.author.handle) && (!p.author.byFile || p.source === 'file'), `${what}: a field out of its range`)
  if (p.session) {
    const { laps, bestN } = p.session, best = laps.find((l) => l.n === bestN)
    ok(laps.length > 1 && laps.length <= SESSION_LAPS_MAX && laps.every((l, i) => Number.isInteger(l.n) && l.n > (laps[i - 1]?.n ?? 0)), `${what}: its session's laps are not numbered as driven`)
    ok(best && ms(best.timeS) === ms(p.lapTimeS), `${what}: it is not lap ${bestN} of its session`)
    for (const l of laps) ok(ms(l.timeS) / 1000 === l.timeS && (!l.sectorsS || (l.sectorsS.length === 3 && l.sectorsS.reduce((a, s) => a + ms(s), 0) === ms(l.timeS))), `${what}: lap ${l.n} of its session, or its thirds`)
  }
  if (p.media) ok(p.media.state === 'failed' ? p.media.line && !p.media.video : p.media.state === 'ready' || !p.media.video, `${what}: ${JSON.stringify(p.media)}`)
}

/** Two readers other than me, who do not follow me, as the target signs them in. */
export async function twoOthers(target: Target, laps: LapPost[], me: User): Promise<[{ api: SocialApi; user: User }, { api: SocialApi; user: User }]> {
  const users = [...new Map(laps.filter((p) => p.author.id !== me.id).map((p) => [p.author.id, p.author])).values()].slice(0, 2)
  const [a, b] = users.map((user) => ({ user, api: target.as!(user.handle) }))
  for (const x of [a!, b!]) await x.api.follow(me.handle, false)
  return [a!, b!]
}

/** The suite's own film as the video of a lap of mine: a server looks into it. */
const ready = async (target: Target, p: LapPost): Promise<Extract<MediaUpdate, { state: 'ready' }>> => ({ state: 'ready', video: await target.clip(p.id, film()), bytes: film().length, ...FILM, t: p.trace.t.map((v) => (v / p.lapTimeS) * FILM.durationS) })

/** Shares `n` laps of mine at one track, none quicker than what is there. */
async function shareMany(api: SocialApi, n: number, more: Partial<ShareDraft> = {}): Promise<LapPost[]> {
  const like = (await api.feed()).items[0]!, out: LapPost[] = []
  for (let i = 0; i < n; i++) out.push(await sharing(api, like, secs(like.lapTimeS + 20 + i / 10), more))
  return out
}

// ---- the cases ----------------------------------------------------------------------------------------------------

type Run = (api: SocialApi, target: Target) => Promise<string>
const suite: Record<string, Run> = {
  async 'a lap'(api) {
    const laps = await lapsOf(api)
    ok(laps.length > 20, `only ${laps.length} laps to test with`)
    for (const p of laps) {
      plain(p, p.id)
      lapHolds(p)
      // A lap with a video is left alone: opening it may start one being made.
      if (!p.media) same(await api.post(p.id), p, `post(${p.id}) against the feed's`)
      const f = await api.telemetry(p.id), n = f.t.length, step = (n - 1) / (p.trace.t.length - 1)
      plain(f, `telemetry(${p.id})`)
      ok(Number.isInteger(step) && [f.speed, f.x, f.y, f.g?.across ?? f.t, f.g?.along ?? f.t].every((c) => c.length === n), `telemetry(${p.id}): its columns`)
      // The place to 0.2 m: each is about the middle of its own samples.
      for (const [k, by] of [['t', 1e-9], ['speed', 1e-9], ['x', 0.2], ['y', 0.2]] as const) ok(p.trace[k].every((v, i) => Math.abs(f[k][i * step]! - v) < by), `telemetry(${p.id}): not the trace's own ${k}`)
    }
    for (const [what, v] of Object.entries({ recordBook: await api.recordBook(), trackPages: await api.trackPages(), search: await api.search(''), activity: await api.activity(), me: await api.me(), comments: await api.comments(laps[0]!.id) })) plain(v, what)
    await refused(api.post('no-such-lap'), 'not-found', 'post() of no lap')
    await refused(api.telemetry('no-such-lap'), 'not-found', 'telemetry() of no lap')
    return `${laps.length} laps: plain JSON, no place or file, thirds and clock the lap's, post() and telemetry() the same lap`
  },

  async feed(api) {
    const all = await lapsOf(api), first = await api.feed()
    newest(all, 'the feed')
    ok(first.next && first.items.length < all.length, 'the feed is one page: nothing to page through')
    same(ids((await api.feed(null, { scope: 'everyone', sort: 'newest' })).items), ids(first.items), 'the feed as it is unless said')
    const best = new Map<string, number>(), cls = (p: LapPost) => `${p.track.id}|${p.vehicleClass}`
    for (const p of all) best.set(cls(p), Math.min(best.get(cls(p)) ?? Infinity, p.lapTimeS))
    const p0 = all.find((p) => p.media?.state === 'ready') ?? all[0]!, since = all[Math.floor(all.length / 2)]!.createdAt
    const asks: [FeedQuery, (p: LapPost) => boolean][] = [
      [{ trackId: p0.track.id }, (p) => p.track.id === p0.track.id], [{ vehicleClass: p0.vehicleClass }, (p) => p.vehicleClass === p0.vehicleClass],
      ...CONDITIONS.map((c): [FeedQuery, (p: LapPost) => boolean] => [{ conditions: c }, (p) => p.conditions === c]),
      [{ video: true }, (p) => p.media?.state === 'ready'], [{ video: false }, () => true], [{ since }, (p) => p.createdAt >= since], [{ trackId: 'no-such-track' }, () => false],
      [{ trackId: p0.track.id, vehicleClass: p0.vehicleClass, conditions: p0.conditions, video: true, since: p0.createdAt },
        (p) => p.track.id === p0.track.id && p.vehicleClass === p0.vehicleClass && p.conditions === p0.conditions && p.media?.state === 'ready' && p.createdAt >= p0.createdAt],
    ]
    for (const [q, fits] of asks) {
      const want = all.filter(fits)
      same(ids(await lapsOf(api, q)), ids(want), `feed(${JSON.stringify(q)})`)
      const pace = await lapsOf(api, { ...q, sort: 'pace' })
      same(sorted(ids(pace)), sorted(ids(want)), `feed(${JSON.stringify(q)}) by pace, its laps`)
      pace.forEach((p, i) => {
        // Of every lap there is, not of those the query leaves.
        ok(Math.abs(p.offRecord! - (p.lapTimeS / best.get(cls(p))! - 1)) < 2e-6, `${p.id} is ${p.offRecord} off its record`)
        const b = pace[i - 1]
        ok(!b || b.offRecord! < p.offRecord! || (b.offRecord === p.offRecord && b.createdAt >= p.createdAt), `by pace: ${p.id} is out of its order`)
      })
    }
    ok(all.every((p) => p.offRecord === undefined), 'offRecord in a feed that is not by pace')
    return `${all.length} laps newest first; ${asks.length} questions, by time and by pace, as counted here`
  },

  async 'pages under change'(api) {
    const own = await shareMany(api, 12), me = (await api.me())!, like = own[0]!
    const lists: [string, Pages<LapPost>][] = [['feed', (c) => api.feed(c)], ['trackLaps', (c) => api.trackLaps(like.track.id, c)], ['userLaps', (c) => api.userLaps(me.handle, c)],
      ['feed by pace', (c) => api.feed(c, { sort: 'pace', trackId: like.track.id })]]
    for (const [what, get] of lists) {
      const before = await every(get, what), p1 = await get(null)
      ok(p1.next, `${what}: one page`)
      const added = await sharing(api, like, secs(like.lapTimeS + 5))
      const after = [...p1.items, ...(await rest(get, p1.next, what))]
      same(ids(after).filter((i) => i !== added.id), ids(before), `${what}: a lap shared between two pages`)
      ok(new Set(ids(after)).size === after.length, `${what}: a lap twice after one was shared`)
    }
    // The row a cursor was cut at goes away.
    const get: Pages<LapPost> = (c) => api.userLaps(me.handle, c), before = await every(get, 'userLaps'), p1 = await get(null), last = p1.items.at(-1)!
    await api.remove(last.id)
    same([...ids(p1.items), ...ids(await rest(get, p1.next, 'userLaps'))], ids(before), 'userLaps: the last row of a page deleted before the next is asked for')

    for (const p of own.filter((p) => p.id !== last.id)) await api.save(p.id)
    const shelf: Pages<LapPost> = (c) => api.saved(c), kept = await every(shelf, 'saved'), s1 = await shelf(null)
    ok(s1.next, 'saved: one page')
    const other = (await lapsOf(api)).find((p) => p.author.id !== me.id)!
    await api.save(other.id)
    same([...ids(s1.items), ...ids(await rest(shelf, s1.next, 'saved'))], ids(kept), 'saved: a lap saved between two pages')
    await api.save(s1.items.at(-1)!.id, false)
    same([...ids(s1.items), ...ids(await rest(shelf, s1.next, 'saved'))], ids(kept), 'saved: the last row of a page taken off before the next is asked for')
    return `${lists.length + 1} lists with a lap added between two pages, two with the row at the cursor gone: none twice, none missing`
  },

  async like(api, target) {
    const p = (await lapsOf(api))[0]!, n = p.likeCount
    ok(!p.likedByMe, 'liked before it was')
    same(await api.like(p.id), { likedByMe: true, likeCount: n + 1 }, 'like()')
    same(await api.like(p.id, true), { likedByMe: true, likeCount: n + 1 }, 'like() again')
    await Promise.all([api.like(p.id), api.like(p.id), target.open().like(p.id)])
    const everywhere = async (on: boolean, count: number, when: string) => {
      const seen = [await api.post(p.id), (await lapsOf(api)).find((q) => q.id === p.id)!, (await every((c) => api.trackLaps(p.track.id, c), 'trackLaps')).find((q) => q.id === p.id)!, await target.open().post(p.id)]
      for (const q of seen) same([q.likedByMe, q.likeCount], [on, count], when)
    }
    await everywhere(true, n + 1, 'liked, in every list')
    same(await api.like(p.id, false), { likedByMe: false, likeCount: n }, 'like(false)')
    same(await api.like(p.id, false), { likedByMe: false, likeCount: n }, 'like(false) again')
    await everywhere(false, n, 'the like taken back, in every list')
    await refused(api.like('no-such-lap'), 'not-found', 'like() of no lap')
    return 'a state, not a toggle: said twice, three times at once and taken back twice, the count is one up or none, the same in every list'
  },

  async follow(api) {
    const me = (await api.me())!, laps = await lapsOf(api), [a, b] = [...new Map(laps.filter((p) => p.author.id !== me.id).map((p) => [p.author.id, p.author])).values()]
    const following = () => lapsOf(api, { scope: 'following' }), was = await api.user(a!.handle)
    ok(!was.following && !was.isMe && !(await following()).length, 'followed before it was')
    await sharing(api, laps[0]!, secs(laps[0]!.lapTimeS + 9))
    const now = await api.follow(a!.handle)
    same(now, { ...was, following: true, followers: was.followers + 1 }, 'follow()')
    same(await api.follow(a!.handle, true), now, 'follow() again')
    same(await api.user(a!.handle), now, 'user() after follow()')
    same((await api.search(a!.handle)).drivers.find((d) => d.user.id === a!.id), now, 'search() after follow()')
    same(ids(await following()), ids(laps.filter((p) => p.author.id === a!.id)), 'the laps of whom I follow')
    await api.follow(b!.handle)
    same(ids(await following()), ids(laps.filter((p) => [a!.id, b!.id].includes(p.author.id))), 'the laps of the two I follow, without mine')
    const pace = (l: LapPost[]) => l.map((p) => [p.id, p.offRecord])
    same(pace(await lapsOf(api, { scope: 'following', sort: 'pace' })), pace((await lapsOf(api, { sort: 'pace' })).filter((p) => [a!.id, b!.id].includes(p.author.id))), 'by pace among whom I follow: the record is everyone\'s')
    same(await api.follow(a!.handle, false), was, 'follow(false)')
    same(await api.follow(a!.handle, false), was, 'follow(false) again')
    same(ids(await following()), ids(laps.filter((p) => p.author.id === b!.id)), 'after one is no longer followed')
    await refused(api.follow(me.handle), 'invalid', 'following myself')
    await refused(api.follow('no_such_driver'), 'not-found', 'following nobody')
    return 'a state, not a toggle; the count one up and back; Following has their laps and none of mine'
  },

  // WEB-112. A leaderboard under its filters, a track's drivers and clocks, one track's records, two drivers, Explore.
  async 'tracks and rivals'(api, target) {
    const me = (await api.me())!, day = 864e5, first = await lapsOf(api)
    // A lap of mine at two tracks, slower than what is there; one of them in a class nobody else there has.
    const own = await sharing(api, first[0]!, secs(first[0]!.lapTimeS + 9)), far = first.find((p) => p.track.id !== own.track.id)!
    await sharing(api, far, secs(far.lapTimeS + 9), { vehicleClass: 'Other', conditions: 'Wet' })
    const laps = await lapsOf(api), tracks = await api.tracks(), oldest = [...laps].reverse()
    let tables = 0, clocks = 0
    for (const { id } of tracks) {
      const here = laps.filter((p) => p.track.id === id)
      for (const vehicleClass of [undefined, here[0]!.vehicleClass]) for (const conditions of [undefined, ...CONDITIONS]) for (const since of [undefined, here[Math.floor(here.length / 2)]!.createdAt]) {
        const want = here.filter((p) => (!vehicleClass || p.vehicleClass === vehicleClass) && (!conditions || p.conditions === conditions) && (!since || p.createdAt >= since))
        same((await api.leaderboard(id, { vehicleClass, conditions, since })).map((r) => [r.rank, ms(r.gapS), r.post.id]), ranked(want), `leaderboard(${id}, ${vehicleClass}, ${conditions}, ${since})`)
        tables++
      }
      const count = (u: string) => here.filter((p) => p.author.id === u).length, table = ranked(here).map(([, , k]) => here.find((p) => p.id === k)!)
      same((await api.regulars(id)).map((r) => [r.user.id, r.laps, r.bestS]), table.map((p) => [p.author.id, count(p.author.id), p.lapTimeS] as const).sort((a, b) => b[1] - a[1]), `regulars(${id})`)
      for (const c of new Set(here.map((p) => p.vehicleClass))) {
        const got = await api.lapClocks(id, c)
        same(got.map(({ t: _, ...l }) => l), oldest.filter((p) => p.track.id === id && p.vehicleClass === c).map((p) => ({ id: p.id, author: p.author, lapTimeS: p.lapTimeS, createdAt: p.createdAt })), `lapClocks(${id}, ${c}): every lap of the class, oldest first`)
        for (const l of got) { same(l.t, (await api.telemetry(l.id)).t, `the clock of ${l.id} against its telemetry`); clocks++ }
      }
      same(await api.recordBook(id), (await api.recordBook()).filter((b) => b.track.id === id), `recordBook(${id})`)
    }
    same([await api.regulars('no-such-track'), await api.lapClocks('no-such-track', 'Senior'), await api.recordBook('no-such-track'), await api.leaderboard('no-such-track')], [[], [], [], []], 'a track that is not there')

    const people = [...new Map(laps.map((p) => [p.author.id, p.author])).values()]
    let pairs = 0
    for (const a of [me, people.find((u) => u.id !== me.id)!]) for (const b of people.filter((u) => u.id !== a.id)) {
      const v = await api.versus(a.handle, b.handle), what = `versus(${a.handle}, ${b.handle})`
      same([v.a, v.b], [await api.user(a.handle), await api.user(b.handle)], `${what}: the two`)
      const best = (u: string, t: string, c?: VehicleClass) => ranked(laps.filter((p) => p.author.id === u && p.track.id === t && (!c || p.vehicleClass === c)))[0]?.[2]
      const want = tracks.flatMap(({ id }) => {
        const in1 = VEHICLE_CLASSES.flatMap((c) => { const x = best(a.id, id, c), y = best(b.id, id, c); return x && y ? [[id, c, x, y]] : [] }), x = best(a.id, id), y = best(b.id, id)
        return in1.length ? in1 : x && y ? [[id, null, x, y]] : []
      })
      same(v.tracks.map((t) => [t.track.id, t.vehicleClass, t.a.id, t.b.id]), want, what)
      const back = await api.versus(b.handle, a.handle)
      same(back.tracks.map((t) => [t.b.id, t.a.id]), v.tracks.map((t) => [t.a.id, t.b.id]), `${what}, the other way round`)
      pairs++
    }
    await refused(api.versus(me.handle, me.handle), 'invalid', 'a driver and themselves')
    await refused(api.versus(me.handle, 'no_such_driver'), 'not-found', 'versus() nobody')

    const x = await api.explore(), book = (await api.recordBook()).flatMap((b) => b.classes.map((c) => ({ track: b.track, vehicleClass: c.vehicleClass, lap: c.lap, byS: c.history[0]!.byS }))), held = new Set(book.map((r) => r.lap.id))
    plain(x, 'explore()')
    const short = (n: number, all: number) => ok(n > 0 || !all, 'a list of explore() is empty for no reason')
    short(x.records.length, book.length)
    same(x.records.map((r) => r.lap.createdAt), book.map((r) => r.lap.createdAt).sort((a, b) => b - a).slice(0, x.records.length), 'explore(): the last records set')
    for (const r of x.records) same(r, book.find((q) => q.lap.id === r.lap.id), 'explore(): a record')
    const pace = open(await lapsOf(api, { sort: 'pace' })), before = (p: LapPost, q: LapPost) => p.lapTimeS - q.lapTimeS || p.createdAt - q.createdAt || (p.id < q.id ? -1 : 1), who = (p: LapPost) => `${p.track.id}|${p.vehicleClass}|${p.author.id}`
    const off = (p: LapPost) => p.lapTimeS / book.find((r) => r.track.id === p.track.id && r.vehicleClass === p.vehicleClass)!.lap.lapTimeS
    same(x.near.map((p) => [p.id, p.offRecord]), pace.filter((p) => !held.has(p.id) && !pace.some((q) => who(q) === who(p) && before(q, p) < 0)).sort((p, q) => off(p) - off(q) || q.createdAt - p.createdAt || (p.id < q.id ? 1 : -1)).slice(0, x.near.length).map((p) => [p.id, p.offRecord]), 'explore(): nearest a record')
    ok(x.studied.every((s, i) => s.saves >= SAVES_TOLD && (!i || s.saves <= x.studied[i - 1]!.saves)), 'explore(): the most saved, and none told under the least there may be')
    const saidAt = new Map(await Promise.all(laps.map(async (p) => [p.id, (await api.comments(p.id)).map((c) => c.createdAt)] as const))), lately = (at: number) => at >= Date.now() - 30 * day
    same(x.tracks.map((t) => [t.page, t.recent]), tracks.map(({ id }) => { const here = laps.filter((p) => p.track.id === id); return [id, here.filter((p) => lately(p.createdAt)).length + here.flatMap((p) => saidAt.get(p.id)!).filter(lately).length] as const })
      .sort((a, b) => b[1] - a[1] || laps.filter((p) => p.track.id === b[0]).length - laps.filter((p) => p.track.id === a[0]).length).slice(0, x.tracks.length).map(([id, n]) => [id, n] as const).map(([id, n]) => [x.tracks.find((t) => t.page.track.id === id)?.page, n]), 'explore(): the busiest tracks')
    for (const t of x.tracks) same(t.page, await api.track(t.page.track.id), 'explore(): a track')
    for (const { profile, recent } of x.drivers) same([profile, recent], [await api.user(profile.user.handle), laps.filter((p) => p.author.id === profile.user.id && lately(p.createdAt)).length], 'explore(): a driver')
    ok(x.drivers.length && x.drivers.every((d, i) => !d.profile.isMe && !d.profile.following && (!i || d.profile.stats.records <= x.drivers[i - 1]!.profile.stats.records)), 'explore(): drivers to follow')
    const [d] = x.drivers, s = x.studied[0]
    await api.follow(d!.profile.user.handle)
    ok(!(await target.open().explore()).drivers.some((q) => q.profile.user.id === d!.profile.user.id), 'explore() offers a driver I follow')
    if (s) { await api.save(s.post.id); same((await api.explore()).studied[0], { post: { ...s.post, savedByMe: true }, saves: s.saves + 1 }, 'explore(): a lap I saved too') }
    await api.save(own.id)
    ok(!(await api.explore()).studied.some((q) => q.post.id === own.id), 'explore() tells of a lap that one driver saved')
    return `${tables} tables under class, conditions and time; ${clocks} clocks the telemetry's; ${pairs} pairs of drivers, both ways round; Explore as counted here`
  },

  async save(api, target) {
    const laps = (await lapsOf(api)), [a, b, c] = laps, shelf = async () => ids(await every((k) => api.saved(k), 'saved'))
    same(await shelf(), [], 'the shelf at first')
    const apart = () => new Promise((r) => setTimeout(r, 5))   // saved in turn, not in one millisecond
    for (const p of [a!, b!, c!]) { same(await api.save(p.id), { savedByMe: true }, 'save()'); await apart() }
    same(await shelf(), [c!.id, b!.id, a!.id], 'the last saved first')
    await api.save(a!.id)
    same(await shelf(), [c!.id, b!.id, a!.id], 'a lap saved again while it is on the shelf (a retried request)')
    for (const p of [await api.post(a!.id), (await lapsOf(api)).find((p) => p.id === a!.id)!, (await target.open().saved()).items.at(-1)!]) same([p.savedByMe, p.likeCount, p.commentCount], [true, a!.likeCount, a!.commentCount], 'a saved lap in a list')
    same([await api.save(b!.id, false), await api.save(b!.id, false)], [{ savedByMe: false }, { savedByMe: false }], 'save(false) twice')
    same([await shelf(), !!(await api.post(b!.id)).savedByMe], [[c!.id, a!.id], false], 'after one is taken off')
    await api.save(b!.id)
    same(await shelf(), [b!.id, c!.id, a!.id], 'taken off and put back: the last again')
    const own = await sharing(api, a!, secs(a!.lapTimeS + 9))
    await api.save(own.id)
    await api.remove(own.id)
    same(await shelf(), [b!.id, c!.id, a!.id], 'a lap saved and then deleted')
    await refused(api.save('no-such-lap'), 'not-found', 'save() of no lap')
    return 'the last saved first; said twice nothing moves; a deleted lap leaves it; no count changes'
  },

  async comments(api) {
    const laps = await lapsOf(api), pinned: number[] = []
    for (const p of laps) {
      const said = await api.comments(p.id)
      same(said.length, p.commentCount, `the comments of ${p.id} against its count`)
      said.forEach((c, i) => {
        ok(c.postId === p.id && c.text && c.text.length <= COMMENT_MAX && (!i || c.createdAt >= said[i - 1]!.createdAt), `comment ${c.id} of ${p.id}: another lap's, empty or out of order`)
        if (c.atM !== undefined) { ok(c.atM >= 0 && c.atM <= p.trace.lengthM, `comment ${c.id} is off its lap`); pinned.push(c.atM) }
      })
    }
    const p = laps.find((q) => q.commentCount)!, len = p.trace.lengthM, was = await api.comments(p.id), me = (await api.me())!
    const whole = await api.comment(p.id, '  how late do you brake?\n')
    same([whole.text, whole.author, whole.postId, 'atM' in whole && whole.atM !== undefined], ['how late do you brake?', me, p.id, false], 'comment()')
    const here = [await api.comment(p.id, 'here', 123.456), await api.comment(p.id, 'the line', 0), await api.comment(p.id, 'the flag', len), await api.comment(p.id, 'x'.repeat(COMMENT_MAX))]
    same(here.map((c) => c.atM), [123.5, 0, len, undefined], 'the places of the comments')
    const wrong: [string, number | undefined][] = [['', undefined], ['  \n', undefined], ['x'.repeat(COMMENT_MAX + 1), undefined], ['off', -0.1], ['off', len + 0.1]]
    for (const [text, atM] of wrong) await refused(api.comment(p.id, text, atM), 'invalid', `comment(${JSON.stringify(text.slice(0, 5))}, ${atM})`)
    await refused(api.comment('no-such-lap', 'hello'), 'not-found', 'comment() on no lap')
    const now = await api.comments(p.id)
    same(sorted(ids(now)), sorted([...ids(was), whole.id, ...ids(here)]), 'the comments after five more')
    for (const c of [whole, ...here]) same(now.find((x) => x.id === c.id), c, 'a comment as its author was answered')
    ok(now.every((c, i) => !i || c.createdAt >= now[i - 1]!.createdAt), 'not oldest first')
    for (const q of [await api.post(p.id), (await lapsOf(api)).find((x) => x.id === p.id)!]) same(q.commentCount, was.length + 5, 'the count after five more')
    return `${laps.length} laps' counts are their comments; ${pinned.length} pinned on their laps; a place kept to 0.1 m, refused off the lap; ${wrong.length} refused and none kept`
  },

  async records(api) {
    const laps = await agree(api, 'at first')
    // A class with two drivers or more at a track, whose record I take, equal, and give back.
    const book = await api.recordBook(), t = book.find((b) => b.classes.some((c) => c.second && c.marginS! > 0.02))!, c = t.classes.find((x) => x.second && x.marginS! > 0.02)!
    const held = laps.find((p) => p.id === c.lap.id)!, share = (timeS: number, more: Partial<ShareDraft> = {}) => sharing(api, held, secs(timeS), more)
    const slow = await share(held.lapTimeS + 3), better = await share(held.lapTimeS + 1), even = await share(held.lapTimeS)
    same([slow.honour, better.honour, even.honour], [undefined, { kind: 'best', byS: 2, stands: true }, { kind: 'best', byS: 1, stands: true }], 'a first lap of mine, a quicker one, and the record\'s own time')
    await agree(api, 'with a lap as quick as the record')
    const table = await api.leaderboard(held.track.id, { vehicleClass: held.vehicleClass })
    same(table.slice(0, 2).map((r) => [r.rank, r.gapS, r.post.id]), [[1, 0, held.id], [1, 0, even.id]], 'two equal laps, the earlier first')
    ok(!table[2] || table[2].rank === 3, 'the rank after a shared one is not skipped')
    const took = await share(held.lapTimeS - 0.25)
    same(took.honour, { kind: 'record', byS: 0.25, stands: true }, 'the record taken')
    same((await api.post(better.id)).honour?.stands, false, 'my best before it still stands')
    await agree(api, 'with the record mine')
    const again = await share(held.lapTimeS - 0.35)
    await agree(api, 'with it beaten by me')
    await api.remove(again.id)
    await api.remove(took.id)
    same((await api.track(held.track.id)).record?.id, ranked(laps.filter((p) => p.track.id === held.track.id))[0]![2], 'the record given back')
    await agree(api, 'with the record given back')
    const none = VEHICLE_CLASSES.find((v) => !laps.some((p) => p.track.id === held.track.id && p.vehicleClass === v))!
    same((await share(held.lapTimeS + 9, { vehicleClass: none })).honour, { kind: 'record', byS: null, stands: true }, 'the first lap of a class')
    const own = await api.myLaps(held.track.id)
    same(own.map((p) => p.lapTimeS), own.map((p) => p.lapTimeS).sort((a, b) => a - b), 'myLaps, quickest first')
    same(sorted(ids(own)), sorted(ids((await mine(api)).filter((p) => p.track.id === held.track.id))), 'myLaps against userLaps')
    await agree(api, 'at the end')
    return 'records, history, margins, honours, leaderboards, profiles and track counts are those of the laps, through six laps shared and two deleted'
  },

  async visibility(api, target) {
    const like = (await lapsOf(api))[0]!, before = await agree(api, 'before'), byWho: Partial<Record<Visibility, LapPost>> = {}
    for (const visibility of VISIBILITIES) {
      // Each quicker than anything there: only the one for everyone may take the record.
      const p = byWho[visibility] = await sharing(api, like, secs(like.lapTimeS / 2 - VISIBILITIES.indexOf(visibility)), { visibility })
      for (const q of [p, await api.post(p.id), (await api.feed()).items.find((x) => x.id === p.id), (await target.open().myLaps(like.track.id)).find((x) => x.id === p.id)]) same(q?.visibility, visibility, `a lap for ${visibility}, to its author`)
      // It takes no record. Of one's own it is the quickest all the same, and on a server its driver is told so: one's page called a slower lap the best (SRV-102.9). `agree` holds who else is told what.
      same(p.honour?.kind, visibility === 'public' ? 'record' : target.bestBySight ? 'best' : undefined, `what a lap for ${visibility} is congratulated on`)
    }
    same((await agree(api, 'with one of each')).length, before.length + VISIBILITIES.length, 'laps, to their author')
    same((await api.track(like.track.id)).record?.id, byWho.public!.id, 'the record, with two quicker laps that not everyone sees')
    const own = byWho.private!, pace = await lapsOf(api, { sort: 'pace' })
    ok(pace.find((p) => p.id === own.id)!.offRecord! < 0, 'a lap only I see, quicker than the record, is not said to be')
    // Changed afterwards: at once, for a second client too, and what is ranked with it.
    const now = await api.setVisibility(byWho.public!.id, 'private')
    same([now.visibility, now.honour, now.createdAt], ['private', undefined, byWho.public!.createdAt], 'setVisibility()')
    same([(await target.open().post(now.id)).visibility, (await api.track(like.track.id)).record?.id], ['private', ranked(before.filter((p) => p.track.id === like.track.id))[0]![2]], 'the record given back')
    await agree(api, 'with none for everyone')
    same((await api.setVisibility(own.id, 'public')).honour?.kind, 'record', 'a lap opened to everyone')
    await api.setVisibility(own.id, 'public')
    await agree(api, 'with one opened')
    await refused(api.setVisibility(own.id, 'all' as Visibility), 'invalid', 'a reader there is not')
    await refused(api.setVisibility(like.id, 'private'), 'forbidden', 'another\'s lap')
    await refused(api.setVisibility('no-such-lap', 'private'), 'not-found', 'no lap')
    return 'kept, shown to its author, changed afterwards; only public laps are ranked, as every list and count says'
  },

  // WEB-292. The sample drivers answer while one reads and writes: whatever comes in between, nothing is in a list twice, and every count is its list's.
  async 'answers as they come'(api, target) {
    if (!target.later) return 'SKIP: time cannot pass'
    target.still?.()
    const like = (await lapsOf(api))[0]!, own = await sharing(api, like, 50), said: string[] = []
    let most = 0
    for (let i = 0; i < 24; i++) {
      if (i % 2 === 0) said.push(...ids(await Promise.all([0, 1].map((k) => api.comment(own.id, `number ${i}.${k}`, undefined, `answers-${i}-${k}-key`)))))
      const seen: string[] = []
      for (let cursor: string | null | undefined; cursor !== null;) { const p = await api.activity(cursor); seen.push(...ids(p.items)); cursor = p.next; target.later(1500) }   // time goes on between two pages of it
      // One look is one moment: an answer that falls due between its questions is in the second list and not in the first, and the look is made again (SRV-77).
      let list = await api.comments(own.id), post, second, after = list
      do { list = after; post = await api.post(own.id); second = await target.open().comments(own.id); after = await api.comments(own.id) } while (after.length !== list.length)
      for (const [what, l] of Object.entries({ 'my activity': seen, 'the comments': ids(list), 'the comments, to a second client': ids(second) })) same(l.length, new Set(l).size, `${what} at look ${i}: something twice`)
      same([post.commentCount, ids(second), said.filter((id) => !list.some((c) => c.id === id))], [list.length, ids(list), []], `the comments at look ${i}`)
      most = Math.max(most, list.length)
      target.later(9000)
    }
    return `24 looks, ${said.length} comments of mine and ${most - said.length} answers: none twice`
  },

  // WEB-111. The same content, read by its author, by a follower and by anybody else.
  async 'another reader'(api, target) {
    if (!target.as) return 'SKIP: the target cannot sign in as another'
    target.still?.()   // it counts what was said: no sample driver is to answer in the middle of it
    const me = (await api.me())!, laps = await lapsOf(api), like = laps[0]!, [a, b] = await twoOthers(target, laps, me)
    const share = (visibility: Visibility, name: string) => sharing(api, like, secs(like.lapTimeS / 2), { visibility, track: { name }, video: true })
    const samples = (await api.telemetry(like.id)).t.length, all = await share('public', 'For All'), fans = await share('followers', 'For Followers'), mineOnly = await share('private', 'For Me')
    await api.updateMe({ handle: me.handle, name: me.name, homeTrackId: mineOnly.track.id })
    for (const p of [all, fans, mineOnly]) await api.comment(p.id, `said of ${p.track.name}`)
    /** Everywhere a lap, its track or what was said of it could show. */
    const everywhere = async (r: SocialApi): Promise<Record<string, string[]>> => ({ feed: ids(await lapsOf(r)), pace: ids(await lapsOf(r, { sort: 'pace' })), profile: ids(await every((c) => r.userLaps(me.handle, c), 'userLaps')), saved: ids(await every((c) => r.saved(c), 'saved')),
      records: ids(await r.records()), book: (await r.recordBook()).flatMap((t) => t.classes.flatMap((c) => c.history.map((h) => h.lap.id))),
      ...Object.fromEntries(await Promise.all([all, fans, mineOnly].map(async (p) => [`track ${p.track.id}`, [...ids(await every((c) => r.trackLaps(p.track.id, c), 'trackLaps')), ...ids((await r.leaderboard(p.track.id)).map((x) => x.post))]]))),
      explore: await r.explore().then((x) => [...x.records.flatMap((v) => [v.lap.id, v.track.id]), ...[...x.near, ...x.studied.map((v) => v.post)].flatMap((p) => [p.id, p.track.id]), ...x.tracks.map((t) => t.page.track.id)]),
      clocks: (await Promise.all([all, fans, mineOnly].map((p) => r.lapClocks(p.track.id, p.vehicleClass)))).flatMap(ids), regulars: (await Promise.all([all, fans, mineOnly].map(async (p) => ((await r.regulars(p.track.id)).length ? [p.track.id] : [])))).flat(), versus: (await r.versus(me.handle, like.author.handle)).tracks.map((t) => t.track.id),
      tracks: [...ids(await r.tracks()), ...(await r.trackPages()).map((t) => t.track.id), ...(await r.search('For')).tracks.map((t) => t.track.id)] })
    const shut = async (r: SocialApi, p: LapPost, who: string) => {
      for (const [where, l] of Object.entries(await everywhere(r))) ok(!l.includes(p.id) && !l.includes(p.track.id), `${where} shows ${who} a lap for ${p.visibility}`)
      for (const [what, f] of Object.entries({ post: () => r.post(p.id), telemetry: () => r.telemetry(p.id), comments: () => r.comments(p.id), lesson: () => r.lesson(p.id), track: () => r.track(p.track.id) })) await refused(f(), 'not-found', `${what}() of a lap for ${p.visibility}, by ${who}`)
      const code = await r.me() ? 'not-found' : 'signed-out'
      for (const [what, f] of Object.entries({ like: () => r.like(p.id), save: () => r.save(p.id), tryCorner: () => r.tryCorner(p.id, 1, 9), comment: () => r.comment(p.id, 'x'), report: () => r.report('lap', p.id, 'Spam'), 'share there': async () => r.share(await draftOf(r, like, 40, { track: { id: p.track.id } })),
        remove: () => r.remove(p.id), setVisibility: () => r.setVisibility(p.id, 'public') })) await refused(f(), code, `${what}() of a lap for ${p.visibility}, by ${who}`)
      if (code === 'not-found') await refused(r.setMedia(p.id, { state: 'failed', line: 'x' }), code, `setMedia() of a lap for ${p.visibility}, by ${who}`)
      await agree(r, `to ${who}`)
    }
    const open_ = async (r: SocialApi, p: LapPost, who: string) => {
      const seen = await everywhere(r)
      for (const where of ['feed', 'pace', 'profile', `track ${p.track.id}`]) ok(seen[where]!.includes(p.id), `${where} hides a lap for ${p.visibility} from ${who}`)
      same([(await r.post(p.id)).author.id, (await r.post(p.id)).likedByMe, (await r.telemetry(p.id)).t.length - samples, (await r.comments(p.id)).map((c) => c.text), (await r.track(p.track.id)).mine ?? false], [me.id, false, 0, [`said of ${p.track.name}`], false], `a lap for ${p.visibility}, to ${who}`)
      for (const [what, f] of Object.entries({ remove: () => r.remove(p.id), setVisibility: () => r.setVisibility(p.id, 'private'), setMedia: () => r.setMedia(p.id, { state: 'failed', line: 'x' }), renameTrack: () => r.renameTrack(p.track.id, 'Theirs') })) await refused(f(), 'forbidden', `${what}() by ${who}`)
    }
    same((await a.api.me())?.id, a.user.id, 'who the other reader is')
    await open_(a.api, all, 'a stranger')
    await shut(a.api, fans, 'a stranger')
    await shut(a.api, mineOnly, 'a stranger')
    same([(await a.api.user(me.handle)).stats.laps, (await a.api.user(me.handle)).homeTrack, (await a.api.search(me.handle)).drivers.map((d) => d.user.id)], [1, null, [me.id]], 'my page, to a stranger: one lap, and no home track they may not know')
    // The quickest there by far, and private: it takes no place and no record, for me neither. Head to head it is my best to me, where a best goes by sight, and to nobody else (SRV-102.9).
    const sly = await sharing(api, like, secs(like.lapTimeS / 3), { visibility: 'private' }), unranked = async (r: SocialApi, who: string) => {
      for (const [where, l] of Object.entries(await rankedAt(r, sly, me.handle, like.author.handle))) { const mine_ = where === 'versus' && !!target.bestBySight && r === api; ok(l.includes(sly.id) === mine_, `${where} ${mine_ ? 'has not' : 'has'} a lap that is not public, to ${who}`) }
      ok(!(await r.regulars(sly.track.id)).some((g) => g.user.id === me.id), `regulars() counts a lap that is not public, to ${who}`)
    }
    await unranked(api, 'its author')
    await unranked(a.api, 'a stranger')
    same([sly.toRecordS, (await api.post(sly.id)).toRecordS], [undefined, undefined], 'behind the record: a lap that is quicker, and not public')
    const slow = await sharing(api, like, secs(like.lapTimeS + 9))
    for (const r of [api, a.api]) same((await r.regulars(sly.track.id)).filter((g) => g.user.id === me.id).map((g) => [g.laps, g.bestS]), [[1, slow.lapTimeS]], 'regulars(), with a public lap and a private one')
    await api.remove(slow.id)
    await refused(a.api.exportPost(sly.id), 'not-found', "a private lap as a file, by a stranger")
    await refused(a.api.exportPost(all.id), 'forbidden', "another's public lap as a file")
    // One who follows, and then does not.
    same((await b.api.follow(me.handle)).following, true, 'following me')
    await open_(b.api, fans, 'a follower')
    await shut(b.api, mineOnly, 'a follower')
    ok(!(await b.api.records()).some((p) => p.id === fans.id) && !(await b.api.leaderboard(fans.track.id)).length, 'a lap for followers is ranked')
    same(ids(await lapsOf(b.api, { scope: 'following' })), [fans.id, all.id], 'my laps in a follower\'s Following')
    same((await b.api.save(fans.id)).savedByMe, true, 'saved by a follower')
    same([(await b.api.like(all.id)).likeCount, (await api.post(all.id)).likeCount, (await api.post(all.id)).likedByMe], [1, 1, false], 'a follower\'s like, to them and to me')
    const said = await b.api.comment(all.id, 'from a follower')
    same([(await api.comments(all.id)).at(-1)?.id, said.author.id, (await api.activity()).items.filter((i) => i.lap?.id === all.id).map((i) => i.kind).sort(), (await api.user(me.handle)).followers >= 1], [said.id, b.user.id, ['comment', 'like'], true], 'what they did, to me')
    await api.setVisibility(sly.id, 'followers')
    ok(ids(await every((c) => b.api.trackLaps(sly.track.id, c), 'trackLaps')).includes(sly.id), 'a lap for followers, on its track\'s page')
    await unranked(b.api, 'a follower')
    await api.setVisibility(sly.id, 'public')
    for (const [where, l] of Object.entries(await rankedAt(a.api, sly, me.handle, like.author.handle))) if (!/near|studied/.test(where)) ok(l.includes(sly.id), `${where} lacks a lap that is public now`)
    await api.remove(sly.id)
    await b.api.follow(me.handle, false)
    await shut(b.api, fans, 'one who follows no more')
    await b.api.follow(me.handle)
    same(ids(await every((c) => b.api.saved(c), 'saved')), [fans.id], 'saved, and seen again')
    await api.setVisibility(fans.id, 'private')
    await shut(b.api, { ...fans, visibility: 'private' }, 'a follower, after it was closed')
    await api.setVisibility(mineOnly.id, 'public')
    await open_(a.api, { ...mineOnly, visibility: 'public' }, 'a stranger, after it was opened')
    // Their own laps, the other way round.
    const theirs = await sharing(a.api, like, secs(like.lapTimeS + 2), { visibility: 'private' })
    same([theirs.author.id, (await a.api.myLaps(like.track.id)).some((p) => p.id === theirs.id)], [a.user.id, true], 'a lap of another reader\'s')
    await refused(api.post(theirs.id), 'not-found', 'another\'s private lap, by me')
    await agree(api, 'to me, with it')
    // Signed out I am nobody's follower, nor myself.
    await api.setVisibility(all.id, 'followers')
    await api.signOut()
    await shut(api, { ...all, visibility: 'followers' }, 'somebody signed out')
    await shut(api, { ...fans, visibility: 'private' }, 'somebody signed out')
    await api.signIn({ handle: 'back_again', name: 'Back' })
    same((await api.post(all.id)).visibility, 'followers', 'signed in again, my own')
    return 'a stranger has the public lap alone; a follower those for followers too, until they stop; nobody else a private one, by any list, count, search or address, nor its track; signed out one is a stranger'
  },

  /** A driver's progress is their laps, grouped (WEB-119). */
  async progress(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id)!, u = like.author
    const want = (l: LapPost[]) => {
      const by = new Map<string, LapPost[]>()
      for (const p of l) by.set(`${p.track.id}|${p.vehicleClass}`, [p, ...(by.get(`${p.track.id}|${p.vehicleClass}`) ?? [])])
      return [...by.values()].map((g) => [g[0]!.track, g[0]!.vehicleClass, g.map((p) => ({ id: p.id, lapTimeS: p.lapTimeS, createdAt: p.createdAt, conditions: p.conditions, timed: p.session?.laps.length ?? 1, ...keptOf(p) }))])
    }
    const holds = async (r: SocialApi, handle: string, what: string) => { const l = await every((c) => r.userLaps(handle, c), 'userLaps'); same((await r.progress(handle)).map((t) => [t.track, t.vehicleClass, t.laps]), want(l), what); return l.length }
    let n = 0
    for (const a of new Map(laps.map((p) => [p.author.id, p.author])).values()) n += await holds(api, a.handle, `progress of @${a.handle}`)
    same(await api.progress(me.handle), [], 'progress with nothing shared')
    const bestS = secs(like.lapTimeS + 3)
    await sharing(api, like, secs(like.lapTimeS + 5))
    await sharing(api, like, bestS, { visibility: 'private', session: { bestN: 2, laps: [{ n: 1, timeS: secs(bestS + 1) }, { n: 2, timeS: bestS }] } })
    await sharing(api, like, secs(like.lapTimeS + 4), { vehicleClass: 'Other', conditions: 'Wet' })
    same(await holds(api, me.handle, 'my progress'), 3, 'my laps')
    same((await api.progress(me.handle)).map((t) => [t.vehicleClass, t.laps.map((l) => l.timed)]), [['Other', [1]], [like.vehicleClass, [1, 2]]], 'the last track first, the first lap first')
    await refused(api.progress('nobody_here'), 'not-found', 'progress of nobody')
    const there = target.as?.(u.handle)
    if (there) {
      same(await holds(there, me.handle, 'my progress, to another'), 2, 'my laps, to another')
      await api.block(u.handle)
      same(await api.progress(u.handle), [], 'progress of somebody I blocked')
      await refused(there.progress(me.handle), 'not-found', 'my progress, to somebody I blocked')
    }
    return `${n} laps of others and 3 of mine, by track and class; private ones are mine alone`
  },

  async goals(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id && p.visibility === 'public')!, { track: { id: trackId }, vehicleClass } = like
    const there = open(laps).filter((p) => p.track.id === trackId && p.vehicleClass === vehicleClass && p.author.id !== me.id), record = there.reduce((b, p) => (p.lapTimeS < b.lapTimeS ? p : b))
    const at = secs(Math.max(...there.map((p) => p.lapTimeS)) + 5), typed = (timeS: number, more = {}) => api.setGoal({ trackId, vehicleClass, timeS, ...more }), ref = (p: LapPost) => ({ id: p.id, author: p.author, lapTimeS: p.lapTimeS, createdAt: p.createdAt })
    same([await api.goals(), (await api.post(record.id)).goal], [[], undefined], 'no goals')
    const g = await api.setGoal({ postId: record.id })
    same([g.track, g.vehicleClass, g.targetS, g.lap, g.best, g.against, g.reached], [record.track, vehicleClass, record.lapTimeS, ref(record), null, ref(record), undefined], 'a goal to beat a lap')
    same([(await api.setGoal({ postId: record.id })).setAt, (await api.goals()).length, (await api.post(record.id)).goal], [g.setAt, 1, g.id], 'the same goal again')
    const slow = await sharing(api, like, secs(at + 3)), t = await typed(at), above = there.filter((p) => ms(p.lapTimeS) < ms(at)).sort((a, b) => b.lapTimeS - a.lapTimeS)[0]!
    same([t.targetS, t.lap, t.best, t.against?.lapTimeS, t.reached], [at, undefined, ref(slow), above.lapTimeS, undefined], 'a goal of a time')
    same(ids(await api.goals()), [t.id, g.id], 'the last set first')
    same([(await typed(at + 0.00004)).id, (await api.goals()).length], [t.id, 2], 'the same time, but for less than a millisecond')
    for (const [what, f, code] of [['a time already beaten', () => typed(at + 4), 'invalid'], ['no time', () => typed(0), 'invalid'], ['a time that is none', () => typed(NaN), 'invalid'], ['a class there is not', () => typed(40, { vehicleClass: 'Rocket' }), 'invalid'],
      ['a track there is not', () => typed(40, { trackId: 'nowhere' }), 'not-found'], ['a lap there is not', () => api.setGoal({ postId: 'nothing' }), 'not-found'], ['my own lap, beaten', async () => { const p = await sharing(api, like, secs(at + 9)); return api.setGoal({ postId: p.id }) }, 'invalid']] as [string, () => Promise<unknown>, SocialErrorCode][]) await refused(f(), code, what)
    const one = async (id: string) => (await api.goals()).find((x) => x.id === id)!, news = async () => (await every((c) => api.activity(c), 'activity')).filter((i) => i.kind === 'goal')
    // Level is not beaten, nor is it in another class.
    await sharing(api, like, at)
    await sharing(api, like, secs(at - 1), { vehicleClass: VEHICLE_CLASSES.find((c) => c !== vehicleClass)! })
    same([(await one(t.id)).reached, await news()], [undefined, []], 'a lap as quick as the goal, and one in another class')
    const before = await api.unread(), did = await sharing(api, like, secs(at - 0.001), { visibility: 'private' }), again = await sharing(api, like, secs(at - 0.5))
    const done = await one(t.id)
    same([done.reached, done.best, done.against], [ref(did), ref(again), null], 'a goal reached, by a lap only I see')
    same(ids(await api.goals()), [g.id, t.id], 'the open ones first')
    same(((l) => l.map((i) => [i.who, i.at, i.lap, i.targetS]))(await news()), [[me, did.createdAt, { id: did.id, trackName: did.track.name, vehicleClass, lapTimeS: did.lapTimeS }, at]], 'the activity of a goal reached')
    same(await api.unread(), before + 1, 'unread, with a goal reached')
    await api.remove(did.id)
    same((await one(t.id)).reached, ref(again), 'a goal reached, its lap deleted')
    if (target.as) {
      const other = target.as(record.author.handle)
      same([await other.goals(), (await other.post(record.id)).goal, (await every((c) => other.activity(c), 'activity')).some((i) => i.kind === 'goal')], [[], undefined, false], 'my goals, to another')
      const theirs = await sharing(other, like, secs(record.lapTimeS - 1)), x = await api.setGoal({ postId: theirs.id })
      await other.remove(theirs.id)
      same([(await one(x.id)).targetS, (await one(x.id)).lap], [theirs.lapTimeS, undefined], 'a goal whose lap was deleted')
      await api.dropGoal(x.id)
    }
    if (there.some((p) => ms(p.lapTimeS) > ms(record.lapTimeS))) {
      const next = await typed(secs(record.lapTimeS + 0.001))
      same(next.against?.id, record.id, 'the lap to look at')
      await api.mute(record.author.handle)
      ok((await one(next.id)).against?.author.id !== record.author.id, 'a goal offers a lap of somebody muted')
      await api.mute(record.author.handle, false)
      await api.dropGoal(next.id)
    }
    await api.block(record.author.handle)
    same([(await one(g.id)).lap, (await one(g.id)).against, (await one(g.id)).targetS], [undefined, null, record.lapTimeS], 'a goal to beat a lap of somebody blocked')
    await api.block(record.author.handle, false)
    same((await target.open().goals()).map((x) => x.id), [g.id, t.id], 'the goals, reloaded')
    for (let i = 0; i < 2; i++) await api.dropGoal(t.id)
    same([ids(await api.goals()), await news(), (await api.post(record.id)).goal], [[g.id], [], g.id], 'a goal dropped')
    return 'by lap and by time, level, reached, deleted, muted, blocked; told to nobody'
  },

  async 'whose lap to learn from'(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id && p.visibility === 'public')!, { track: { id: trackId }, vehicleClass } = like
    same(await api.learnFrom(), null, 'nothing shared, and somebody to learn from')
    same(await api.learnFrom(like.id), null, 'no lap of mine there, and somebody to learn from')
    await refused(api.learnFrom('nothing'), 'not-found', 'a lap there is not')
    await refused(api.standing(like.id), 'forbidden', 'where another\'s lap stands')
    await refused(api.standing('nothing'), 'not-found', 'where a lap there is not stands')
    const there = open(laps).filter((p) => p.track.id === trackId && p.vehicleClass === vehicleClass && p.author.id !== me.id), slowest = Math.max(...there.map((p) => p.lapTimeS)), ref = (p: LapPost) => ({ id: p.id, author: p.author, lapTimeS: p.lapTimeS, createdAt: p.createdAt })
    const own = await sharing(api, like, secs(slowest + 0.2)), got = (await api.learnFrom())!
    const each = [...new Set(there.map((p) => p.author.id))].map((id) => there.filter((p) => p.author.id === id).sort((a, b) => b.lapTimeS - a.lapTimeS)[0]!).sort((a, b) => b.lapTimeS - a.lapTimeS)
    same([got.track, got.vehicleClass, got.mine, got.laps[0]!.post.lapTimeS], [own.track, vehicleClass, ref(own), each[0]!.lapTimeS], 'the nearest quicker lap')
    same(got.laps.length, Math.min(3, 1 + each.slice(1).filter((p) => own.lapTimeS - p.lapTimeS <= 0.02 * own.lapTimeS).length), 'how many are offered')
    got.laps.forEach((t, i) => ok(each.some((p) => p.id === t.post.id) && ms(t.byS) === ms(own.lapTimeS) - ms(t.post.lapTimeS) && t.byS > 0 && (!i || t.byS >= got.laps[i - 1]!.byS), `teacher ${i}: ${JSON.stringify([t.post.id, t.byS])}`))
    same(await api.learnFrom(got.laps[0]!.post.id).then((x) => x!.laps.some((t) => t.post.id === got.laps[0]!.post.id)), false, 'the lap one is on is offered')
    // Where it stands: the drivers, not their laps, and mine of before.
    const st = await api.standing(own.id), record = there.reduce((b, p) => (p.lapTimeS < b.lapTimeS ? p : b))
    same([st.rank, st.drivers, st.best, st.record, st.goals], [each.length + 1, each.length + 1, null, ref(record), []], 'the last place')
    const goal = await api.setGoal({ trackId, vehicleClass, timeS: secs(slowest + 0.1) }), quick = secs(record.lapTimeS - 1)
    const hid = await sharing(api, like, quick, { visibility: 'private' }), h = await api.standing(hid.id)
    same([h.rank, h.drivers, h.best, h.record?.id, ids(h.goals)], [null, each.length + 1, ref(own), record.id, [goal.id]], 'a lap for me alone')
    same([(await api.learnFrom())!.laps, (await api.learnFrom(own.id))!.mine.id], [[], hid.id], 'quicker than everyone, and somebody to learn from')
    same((await api.standing(own.id)).best, null, 'a lap shared later is a best before')
    const first = await sharing(api, like, quick), f = await api.standing(first.id)
    same([f.rank, f.best, f.record?.id, f.goals], [1, ref(hid), first.id, []], 'the first place, level with my own')
    if (!target.as) return 'the nearest quicker lap of each driver, the place, the best before, the record, the goals; SKIP videos, notes, mutes and blocks'

    const who = [...new Map(laps.filter((p) => p.author.id !== me.id).map((p) => [p.author.id, p.author])).values()].slice(0, 5).map((u) => ({ u, api: target.as!(u.handle) })), [a, b, c, d, e] = who
    const mine_ = await sharing(api, like, 50, { track: { name: 'Teacher Ring' } }), at = { track: { id: mine_.track.id } }, offered = async (id?: string) => (await api.learnFrom(id))!.laps.map((t) => [t.post.id, ms(t.byS), t.notes])
    same(await offered(), [], 'alone at a track')
    const far = await sharing(e!.api, like, 47, at)
    same(await offered(), [[far.id, 3000, 0]], 'the nearest, however far')
    await sharing(a!.api, like, 49.5, at)
    const near = await sharing(a!.api, like, 49.9, at), next = await sharing(b!.api, like, 49.8, at), third = await sharing(c!.api, like, 49.7, at), last = await sharing(d!.api, like, 49, at)
    for (const [t, more] of [[50, {}], [49.95, { visibility: 'followers' }], [49.95, { visibility: 'private' }], [49.95, { vehicleClass: VEHICLE_CLASSES.find((x) => x !== vehicleClass)! }]] as [number, Partial<ShareDraft>][]) await sharing(e!.api, like, t, { ...at, ...more })
    same(await offered(), [[near.id, 100, 0], [next.id, 200, 0], [third.id, 300, 0]], 'the three nearest')
    await d!.api.comment(last.id, 'Turn in late here.', 9)
    await d!.api.comment(last.id, 'Of the whole lap.')
    await a!.api.comment(third.id, 'Not my lap.', 9)
    same(await offered(mine_.id), [[near.id, 100, 0], [next.id, 200, 0], [last.id, 1000, 1]], 'its own driver\'s notes first')
    same((await offered(near.id)).map(([id]) => id), [next.id, third.id, last.id], 'on the nearest lap itself')
    await api.mute(a!.u.handle)
    same((await offered()).map(([id]) => id), [next.id, third.id, last.id], 'a driver I muted')
    await api.mute(a!.u.handle, false)
    await api.block(b!.u.handle)
    same([(await offered()).map(([id]) => id), (await api.standing(mine_.id)).rank], [[near.id, third.id, last.id], 5], 'a driver I blocked')
    await api.block(b!.u.handle, false)
    await refused(a!.api.standing(mine_.id), 'forbidden', 'where my lap stands, to another')
    return 'the nearest quicker lap of each driver, those with their own notes first, three at most; never one muted, blocked, hidden or of another class; the place, the best before, the record, the goals'
  },

  async rivals(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id)!, others = [...new Map(laps.filter((p) => p.author.id !== me.id).map((p) => [p.author.id, p.author])).values()], u = like.author, was = await api.user(u.handle)
    same(await api.rivals(), [], 'no rivals')
    for (let i = 0; i < 2; i++) same(await api.rival(u.handle), { ...was, rival: true }, 'rival()')
    const own = await sharing(api, like, secs(like.lapTimeS + 30)), v = await api.rivals()
    same(v, [await api.versus(me.handle, u.handle)], 'rivals()')
    ok(v[0]!.tracks.some((t) => t.a.id === own.id), 'no track in common, with one driven')
    same((await target.open().rivals()).length, 1, 'the rivals, reloaded')
    await refused(api.rival(me.handle), 'invalid', 'oneself as a rival')
    await refused(api.rival('nobody_here'), 'not-found', 'nobody as a rival')
    const more = others.filter((o) => o.id !== u.id).slice(0, RIVALS_MAX)
    for (const o of more.slice(0, RIVALS_MAX - 1)) await api.rival(o.handle)
    if (more.length === RIVALS_MAX) await refused(api.rival(more[RIVALS_MAX - 1]!.handle), 'invalid', 'one rival too many')
    same(ids((await api.rivals()).map((x) => x.b.user)), ids([u, ...more.slice(0, RIVALS_MAX - 1)]), 'the rivals, in the order pinned')
    for (const o of more.slice(0, RIVALS_MAX - 1)) await api.rival(o.handle, false)
    same((await api.rival(u.handle, false)).rival, undefined, 'rival(false)')
    if (target.as) {
      const there = target.as(u.handle), quick = secs(Math.min(...laps.filter((p) => p.track.id === like.track.id).map((p) => p.lapTimeS)) + 0)
      const news = async (r = api) => (await every((c) => r.activity(c), 'activity')).filter((i) => i.kind === 'rival')
      // A place of ours alone: I lead, and lose it.
      const mine_ = await sharing(api, like, secs(quick + 20), { track: { name: 'Rival Ring' }, visibility: 'public' }), at = { track: { id: mine_.track.id } }
      await sharing(api, like, secs(quick + 9), { ...at, vehicleClass: 'Other' })
      const third = target.as(others.find((o) => o.id !== u.id)!.handle)
      await sharing(third, like, secs(quick + 10), at)        // the record is no longer mine to lose
      await sharing(there, like, secs(quick + 21), at)
      await api.rival(u.handle)
      same([await news(), (await there.user(me.handle)).rival, await there.rivals()], [[], undefined, []], 'behind, and what the rival knows of it')
      await sharing(there, like, secs(quick + 20), at)        // level
      await api.follow(u.handle)
      const fans = await sharing(there, like, secs(quick + 15), { ...at, visibility: 'followers' })
      same((await api.post(fans.id)).id, fans.id, 'the lap for followers, seen')
      same(await news(), [], 'a rival level, and one quicker for followers alone')
      const by = await sharing(there, like, secs(quick + 19), at)
      await sharing(there, like, secs(quick + 18), at)        // ahead already
      const told_ = await news()
      same(told_.map((i) => [i.who.id, i.at, i.lap, i.by]), [[u.id, by.createdAt, { id: mine_.id, trackName: 'Rival Ring', vehicleClass: like.vehicleClass, lapTimeS: mine_.lapTimeS }, { id: by.id, lapTimeS: by.lapTimeS }]], 'a rival ahead')
      same(await news(there), [], 'the activity of the rival')
      await api.mute(u.handle)
      same([await news(), (await api.rivals()).length], [[], 1], 'a rival muted')
      await api.mute(u.handle, false)
      await there.rival(me.handle)
      await api.block(u.handle)
      same([await api.rivals(), await news(), (await api.user(u.handle)).rival], [[], [], undefined], 'a rival blocked')
      await refused(api.rival(u.handle), 'forbidden', 'somebody blocked as a rival')
      await api.block(u.handle, false)
      same([await api.rivals(), await there.rivals()], [[], []], 'the pins, after a block and its end')
      // The record lost to a rival is told once.
      await api.rival(u.handle)
      const top = await sharing(api, like, secs(quick + 5), at), took = await sharing(there, like, secs(quick + 4), at)
      same((await every((c) => api.activity(c), 'activity')).filter((i) => i.by?.id === took.id).map((i) => [i.kind, i.lap?.id]), [['beaten', top.id]], 'a record lost to a rival')
    }
    return `pinned, at most ${RIVALS_MAX}, ahead told once, muted, blocked; the rival knows nothing`
  },

  /** Who is in is what was said; the laps, the leaderboards and the counts of a club are those of its people (WEB-126). */
  async clubs(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id)!, home = like.track
    const holds = async (r: SocialApi, id: string, what: string) => {
      const c = await r.club(id), who = new Set(ids(c.people)), all = (await lapsOf(r)).filter((p) => who.has(p.author.id)), { people, boards, ...rest } = c
      same(rest, (await r.clubs()).find((x) => x.id === id), `${what}: club() against clubs()`)
      same([c.members, c.member], [people.length, who.has((await r.me())?.id ?? '')], `${what}: how many are in it`)
      same(sorted(ids(await lapsOf(r, { clubId: id }))), sorted(ids(all)), `${what}: its laps`)
      newest(await lapsOf(r, { clubId: id }), `${what}: its laps`)
      const at = [...new Map(open(all).map((p) => [p.track.id, p.track])).values()].sort((a, b) => a.name.localeCompare(b.name))
      same(boards, at.map((track) => ({ track, classes: VEHICLE_CLASSES.filter((v) => open(all).some((p) => p.track.id === track.id && p.vehicleClass === v)) })), `${what}: its boards`)
      for (const b of boards) for (const vehicleClass of b.classes) {
        same((await r.leaderboard(b.track.id, { vehicleClass, clubId: id })).map((x) => [x.rank, ms(x.gapS), x.post.id]), ranked(all.filter((p) => p.track.id === b.track.id && p.vehicleClass === vehicleClass)), `${what}: its ${vehicleClass} leaderboard at ${b.track.id}`)
      }
      return c
    }
    const were = await api.clubs()
    for (const c of were) await holds(api, c.id, c.name)
    const draft = { name: '  Kerb   Club ', about: ' Hello ', homeTrackId: home.id, key: 'club-key-1' }, made = await Promise.all([api.makeClub(draft), api.makeClub(draft)]), { id } = made[0]!
    same(made[0], { id, name: 'Kerb Club', about: 'Hello', homeTrack: { id: home.id, name: home.name }, members: 1, member: true, mine: true }, 'makeClub()')
    await refused(api.makeClub({ name: '\u200b' }), 'invalid', 'a club with a name nobody sees')
    same([made[1]!.id, (await api.makeClub(draft)).id, (await api.clubs()).length, (await api.clubs())[0]!.id], [id, id, were.length + 1, id], 'the same request again, and mine first')
    same((await target.open().club(id)).people, [me], 'the club, reloaded')
    for (const [what, d, code] of [['its name again', { name: 'KERB club' }, 'taken'], ['no name', { name: ' ' }, 'invalid'], ['a long name', { name: 'x'.repeat(CLUB_NAME_MAX + 1) }, 'invalid'], ['a long text', { name: 'Other', about: 'x'.repeat(ABOUT_MAX + 1) }, 'invalid'], ['a home there is not', { name: 'Other', homeTrackId: 'nowhere' }, 'not-found']] as const) await refused(api.makeClub(d), code, what)
    for (const [what, f] of [['club()', () => api.club('none')], ['joinClub()', () => api.joinClub('none')], ['feed()', () => api.feed(null, { clubId: 'none' })], ['leaderboard()', () => api.leaderboard(home.id, { clubId: 'none' })], ['challenges()', () => api.challenges('none')]] as const) await refused(f(), 'not-found', `${what} of no club`)
    await sharing(api, like, secs(like.lapTimeS + 30))
    await sharing(api, like, secs(like.lapTimeS + 1), { visibility: 'private' })
    await holds(api, id, 'mine')
    if (target.as) {
      const u = like.author, there = target.as(u.handle), third = target.as(laps.find((p) => ![me.id, u.id].includes(p.author.id))!.author.handle)
      same((await there.club(id)).member, false, 'the club, to another')
      for (let i = 0; i < 2; i++) same([(await there.joinClub(id))!.members, (await there.joinClub(id))!.member], [2, true], 'joinClub()')
      same(ids((await holds(api, id, 'two of us')).people), [me.id, u.id], 'who joined first is first')
      await holds(there, id, 'two of us, to the other')
      await holds(third, id, 'two of us, to a third')
      const theirs = await sharing(there, like, secs(like.lapTimeS + 2), { visibility: 'followers' })
      ok(!ids(await lapsOf(third, { clubId: id })).includes(theirs.id) && !ids(await lapsOf(api, { clubId: id })).includes(theirs.id), 'a lap for followers, in the club')
      await api.mute(u.handle)
      ok(!(await lapsOf(api, { clubId: id })).some((p) => p.author.id === u.id) && (await api.leaderboard(home.id, { clubId: id })).some((r) => r.post.author.id === u.id) && (await api.club(id)).members === 2, 'a member muted: out of the feed, and of nothing else')
      await api.mute(u.handle, false)
      await api.block(u.handle)
      same([(await holds(api, id, 'one blocked')).members, (await holds(there, id, 'by one blocked')).members, (await third.club(id)).members], [1, 1, 2], 'a member blocked, to each, and to a third')
      await api.block(u.handle, false)
      same((await there.joinClub(id, false))!.members, 1, 'one left')
    }
    same([await api.joinClub(id, false), (await api.clubs()).length], [null, were.length], 'the last one left')
    await refused(api.club(id), 'not-found', 'a club nobody is in')
    ok((await api.makeClub({ name: 'Kerb Club' })).id !== id, 'the name, after the club is gone')
    await api.signOut()
    same((await api.clubs()).map((c) => c.member).includes(true), false, 'the clubs, signed out')
    await refused(api.joinClub(id), 'signed-out', 'joining, signed out')
    await refused(api.makeClub({ name: 'Nobody' }), 'signed-out', 'making a club, signed out')
    return `${were.length} there and one of mine: people, laps, boards as counted here; joined, left, muted, blocked, closed with the last`
  },

  /** What counts, held to the laps: the class, the condition, the window's edges, whoever may see them, one lap a driver (WEB-126). */
  async challenges(api, target) {
    if (!target.as || !target.later) return 'SKIP: nobody else can act, or no time can pass'
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id)!, [a, b] = await twoOthers(target, laps, me), T = 60, HOUR = 3600e3
    // A track of its own: whoever answers a record on the sample's does it elsewhere.
    const { track } = await sharing(api, like, secs(T - 9), { track: { name: 'Challenge Ring' }, conditions: 'Dry' }), at = { track: { id: track.id }, conditions: 'Dry' as const }, cls = like.vehicleClass, other = VEHICLE_CLASSES.find((c) => c !== cls)!
    const draft = { title: ' Winter  Cup ', trackId: track.id, vehicleClass: cls, conditions: 'Dry' as const }
    const lists = async (r: SocialApi, what: string) => {
      const l = await r.challenges(), now = Date.now(), order = ['running', 'upcoming', 'finished']
      for (const [i, c] of l.entries()) {
        const { standings, ...rest } = await r.challenge(c.id), p = l[i - 1], k = c.state
        same(rest, c, `${what}: challenge() against challenges()`)
        same([k, c.drivers, c.leader?.id, c.me?.postId], [now < c.startsAt ? 'upcoming' : now < c.endsAt ? 'running' : 'finished', standings.length, standings[0]?.post.id, standings.find((x) => x.post.author.id === me.id && r === api)?.post.id ?? (r === api ? undefined : c.me?.postId)], `${what}: ${c.title}`)
        ok(!p || order.indexOf(p.state) < order.indexOf(k) || (p.state === k && (k === 'running' ? p.endsAt <= c.endsAt : k === 'upcoming' ? p.startsAt <= c.startsAt : p.endsAt >= c.endsAt)), `${what}: ${c.title} is out of its order`)
        // The sample's too: counted here from the laps, but for who is in the club.
        const club = c.club && ids((await r.club(c.club.id)).people)
        same(standings.map((x) => [x.rank, ms(x.gapS), x.post.id]), ranked((await lapsOf(r)).filter((q) => q.track.id === c.track.id && q.vehicleClass === c.vehicleClass && (!c.conditions || q.conditions === c.conditions) && q.createdAt >= c.startsAt && q.createdAt < c.endsAt && (!club || club.includes(q.author.id)))), `${what}: the standings of ${c.title}`)
      }
      return l
    }
    await lists(api, 'as it is')
    const now = Date.now()
    for (const [what, d, code] of [['no title', { title: ' ' }, 'invalid'], ['a long title', { title: 'x'.repeat(TITLE_MAX + 1) }, 'invalid'], ['no such track', { trackId: 'nowhere' }, 'not-found'], ['no such class', { vehicleClass: 'Rocket' }, 'invalid'], ['no such condition', { conditions: 'Snow' }, 'invalid'], ['a start in the past', { startsAt: now - HOUR }, 'invalid'], ['a start in two years', { startsAt: now + 2 * CHALLENGE_MAX_MS, endsAt: now + 2 * CHALLENGE_MAX_MS + DAY }, 'invalid'],
      ['an end before the start', { startsAt: now + 2 * DAY }, 'invalid'], ['minutes', { endsAt: now + CHALLENGE_MIN_MS / 2 }, 'invalid'], ['years', { endsAt: now + 2 * CHALLENGE_MAX_MS }, 'invalid'], ['an end that is none', { endsAt: NaN }, 'invalid'], ['no such club', { clubId: 'none' }, 'not-found']] as [string, object, SocialErrorCode][]) await refused(api.makeChallenge({ ...draft, endsAt: now + DAY, ...d } as ChallengeDraft), code, what)
    // `early` is shared before the start.
    const early = await sharing(a.api, like, secs(T - 5), at)
    const x = await api.makeChallenge({ ...draft, startsAt: Date.now() + HOUR, endsAt: Date.now() + 3 * DAY, key: 'challenge-1' }), y = await api.makeChallenge({ ...draft, endsAt: Date.now() + DAY, key: 'challenge-2' })
    same([x.title, x.state, x.mine, x.standings, x.leader, x.me, x.club], ['Winter Cup', 'upcoming', true, [], null, undefined, undefined], 'makeChallenge()')
    same([(await api.makeChallenge({ ...draft, startsAt: x.startsAt, endsAt: x.endsAt, key: 'challenge-1' })).id, (await a.api.challenge(x.id)).mine], [x.id, undefined], 'the same request again; whose it is, to another')
    const rows = async (r = api, id = x.id) => (await r.challenge(id)).standings.map((s) => [s.rank, ms(s.gapS), s.post.id])
    const soon = await sharing(b.api, like, secs(T - 4), at)
    same([await rows(), await rows(api, y.id), await api.challengesOf(soon.id)], [[], [[1, 0, soon.id]], [{ challenge: { id: y.id, title: 'Winter Cup', state: 'running', endsAt: y.endsAt }, rank: 1, of: 1 }]], 'before the start of one, after that of the other')
    same(await api.challengesOf(early.id), [], 'a lap shared before the start')
    target.later(HOUR + 1000)
    const mine_ = await sharing(api, like, T, at), slow = await sharing(api, like, T + 2, at), level = await sharing(a.api, like, T, at), third = await sharing(b.api, like, T + 1, at)
    const wrong = [await sharing(b.api, like, T - 1, { ...at, vehicleClass: other }), await sharing(b.api, like, T - 1, { ...at, conditions: 'Wet' }), await sharing(b.api, like, T - 1, { ...at, visibility: 'private' }), await sharing(b.api, like, T - 1, { ...at, visibility: 'followers' })]
    const all = [[1, 0, mine_.id], [1, 0, level.id], [3, 1000, third.id]]
    for (const r of [api, a.api, b.api]) same(await rows(r), all, 'level, and the rank after')
    for (const p of wrong) same(await b.api.challengesOf(p.id), [], 'a lap of another class, condition or audience')
    same([(await api.challengesOf(slow.id)).map((c) => [c.challenge.id, c.rank, c.of]), (await api.challengesOf(level.id)).map((c) => c.rank)], [[[y.id, null, 3], [x.id, null, 3]], [2, 1]], 'a slower lap of the same driver')
    await lists(api, 'running')
    // Gone at once: deleted, hidden, edited, blocked. And back.
    await api.setVisibility(mine_.id, 'followers')
    same([await rows(), await rows(a.api)], [[[1, 0, level.id], [2, 1000, third.id], [3, 2000, slow.id]], [[1, 0, level.id], [2, 1000, third.id], [3, 2000, slow.id]]], 'a lap hidden')
    await api.setVisibility(mine_.id, 'public')
    await a.api.editPost(level.id, { vehicleClass: other })
    same(await rows(), [[1, 0, mine_.id], [2, 1000, third.id]], 'a lap edited to another class')
    await a.api.editPost(level.id, { vehicleClass: cls })
    await b.api.editPost(third.id, { conditions: 'Damp' })
    same(await rows(), all.slice(0, 2), 'a lap edited to another condition')
    await b.api.editPost(third.id, { conditions: 'Dry' })
    await api.mute(a.user.handle)
    same(await rows(), all, 'a driver muted')
    await api.mute(a.user.handle, false)
    await api.block(a.user.handle)
    same([await rows(), await rows(a.api).catch((e: SocialError) => e.code), await rows(b.api)], [[all[0], [2, 1000, third.id]], 'not-found', all], 'a driver blocked: out of mine, my challenge out of theirs, a third sees both')
    await api.block(a.user.handle, false)
    // A copy out of a file.
    const { lap: given, ...files } = await b.api.exportPost(third.id), copy = await api.importPost({ ...given, lapTimeS: given.lapTimeS, caption: 'another', author: { ...given.author, handle: 'from_a_file' }, sharedAt: Date.now() - 1 }, files)
    same([await rows(), await api.challengesOf(copy.post.id)], [all, []], 'a lap out of a file')
    // The end: a lap at its last moment, and one after it.
    await refused(api.dropChallenge(x.id), 'forbidden', 'taking back a challenge others are in')
    await refused(a.api.dropChallenge(x.id), 'forbidden', 'taking back another\'s challenge')
    const hidden = await sharing(a.api, like, T - 3, { ...at, visibility: 'private' }), late = await sharing(b.api, like, T - 3, { ...at, vehicleClass: other })
    target.later(x.endsAt - Date.now() - 1500)
    same((await api.challenge(x.id)).state, 'running', 'just before the end')
    const last = await sharing(b.api, like, T - 1, at)
    ok(last.createdAt < x.endsAt, 'the machine was too slow for the last moment')
    target.later(x.endsAt - Date.now())
    const over = await sharing(a.api, like, T - 2, at), end = [[1, 0, last.id], [2, 1000, mine_.id], [2, 1000, level.id]]
    ok(over.createdAt >= x.endsAt, 'the end has not come')
    same([(await api.challenge(x.id)).state, await rows(), await a.api.challengesOf(over.id)], ['finished', end, []], 'after the end')
    // Nothing comes in after it, and what goes, goes.
    await a.api.setVisibility(hidden.id, 'public')
    await b.api.editPost(late.id, { vehicleClass: cls })
    same(await rows(), end, 'a lap opened, and one put into the class, after the end')
    await b.api.editPost(last.id, { caption: 'only words' })
    same(await rows(), end, 'a caption changed after the end')
    await b.api.editPost(last.id, { vehicleClass: other })
    same(await rows(), [[1, 0, mine_.id], [1, 0, level.id], [3, 1000, third.id]], 'a lap edited after the end')
    await b.api.editPost(last.id, { vehicleClass: cls })
    same(await rows(), end, 'and edited back')
    await b.api.remove(last.id)
    same(await rows(), all, 'a lap deleted after the end')
    await refused(api.dropChallenge(x.id), 'forbidden', 'taking back a challenge that ended')
    // The laps that came too late are not told from the others by what a lap says of itself.
    await a.api.remove(hidden.id)
    await b.api.remove(late.id)
    await lists(api, 'finished')
    // One of my own that nobody is in.
    const z = await api.makeChallenge({ ...draft, endsAt: Date.now() + DAY })
    await sharing(api, like, T, at)
    await api.dropChallenge(z.id)
    await refused(api.challenge(z.id), 'not-found', 'a challenge taken back')
    await refused(api.dropChallenge(z.id), 'not-found', 'taking it back twice')
    await api.signOut()
    same((await api.challenge(x.id)).me, undefined, 'my place, signed out')
    await refused(api.makeChallenge({ ...draft, endsAt: Date.now() + DAY }), 'signed-out', 'making one, signed out')
    return 'class, condition, both edges by the share, level times, hidden, edited, deleted, blocked, out of a file; nothing comes in after the end'
  },

  /** Whoever made a club or a challenge changes and closes it, and nobody else (WEB-173). */
  async 'who made it'(api, target) {
    if (!target.as || !target.later) return 'SKIP: nobody else can act, or no time can pass'
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id)!, [a, b] = await twoOthers(target, laps, me), T = 60, HOUR = 3600e3
    const { track } = await sharing(api, like, secs(T - 9), { track: { name: 'Owners Ring' } }), at = { track: { id: track.id }, conditions: 'Dry' as const }, cls = like.vehicleClass, other = VEHICLE_CLASSES.find((c) => c !== cls)!
    const sampleClub = (await api.clubs()).find((c) => !c.mine)!
    // A club: what it says, and its end.
    const { id } = await api.makeClub({ name: 'Mine', about: 'Old', homeTrackId: track.id })
    await a.api.joinClub(id)
    same([(await a.api.club(id)).mine, (await b.api.club(id)).mine, (await api.club(id)).mine], [undefined, undefined, true], 'whose club it is, to each')
    same(await api.editClub(id, { about: ' New ' }), { id, name: 'Mine', about: 'New', homeTrack: { id: track.id, name: track.name }, members: 2, member: true, mine: true }, 'editClub(), one of the three')
    same([(await api.editClub(id, { name: 'MINE', homeTrackId: null })).name, (await target.open().club(id)).homeTrack], ['MINE', null], 'its own name in other letters, and no home, reloaded')
    for (const [what, d, code] of [["another club's name", { name: sampleClub.name.toUpperCase() }, 'taken'], ['no name', { name: ' ' }, 'invalid'], ['a long text', { about: 'x'.repeat(ABOUT_MAX + 1) }, 'invalid'], ['a home there is not', { homeTrackId: 'nowhere' }, 'not-found']] as const) await refused(api.editClub(id, d), code, `a club edited: ${what}`)
    for (const [what, f, code] of [['editClub() by a member', () => a.api.editClub(id, { name: 'Theirs' }), 'forbidden'], ['closeClub() by a member', () => a.api.closeClub(id), 'forbidden'], ['editClub() of the sample', () => api.editClub(sampleClub.id, { name: 'X' }), 'forbidden'], ['closeClub() of the sample', () => api.closeClub(sampleClub.id), 'forbidden'], ['editClub() of none', () => api.editClub('none', {}), 'not-found'], ['closeClub() of none', () => api.closeClub('none'), 'not-found']] as const) await refused(f(), code, what)
    same([(await api.club(id)).name, (await api.club(id)).members], ['MINE', 2], 'after what was refused')
    await api.joinClub(id, false)
    same([(await api.club(id)).member, (await api.club(id)).mine, (await api.editClub(id, { about: 'From outside' })).about], [false, true, 'From outside'], 'left, and still mine')
    await api.joinClub(id)
    // A challenge that nobody is in: all of it. One's own lap is nobody.
    const until = Date.now() + 2 * DAY, x = await api.makeChallenge({ title: 'Cup', trackId: track.id, vehicleClass: cls, conditions: 'Dry', clubId: id, endsAt: until })
    await sharing(api, like, T, at)
    const wide = await api.editChallenge(x.id, { conditions: null, vehicleClass: other, endsAt: until + DAY })
    same([wide.title, wide.conditions, wide.vehicleClass, wide.startsAt, wide.endsAt, wide.standings, wide.club?.id, wide.mine], ['Cup', undefined, other, x.startsAt, until + DAY, [], id, true], 'editChallenge()')
    same([(await api.editChallenge(x.id, { conditions: 'Dry', vehicleClass: cls, endsAt: until })).drivers, (await target.open().challenge(x.id)).endsAt], [1, until], 'and back, reloaded')
    for (const [what, d, code] of [['no title', { title: ' ' }, 'invalid'], ['a track there is not', { trackId: 'nowhere' }, 'not-found'], ['a class there is not', { vehicleClass: 'Rocket' }, 'invalid'], ['a start before now', { startsAt: Date.now() - HOUR }, 'invalid'], ['an end before now', { endsAt: Date.now() - 1 }, 'invalid'], ['years', { endsAt: until + 2 * CHALLENGE_MAX_MS }, 'invalid']] as [string, object, SocialErrorCode][]) await refused(api.editChallenge(x.id, d), code, `a challenge edited: ${what}`)
    for (const f of [() => a.api.editChallenge(x.id, { title: 'Theirs' }), () => a.api.closeChallenge(x.id)]) await refused(f(), 'forbidden', 'another\'s challenge')
    for (const f of [() => api.editChallenge('none', {}), () => api.closeChallenge('none')]) await refused(f(), 'not-found', 'a challenge there is not')
    const soon = await api.makeChallenge({ title: 'Later', trackId: track.id, vehicleClass: cls, startsAt: Date.now() + HOUR, endsAt: until })
    await refused(api.closeChallenge(soon.id), 'forbidden', 'closing one that has not started')
    ok((await api.editChallenge(soon.id, { startsAt: Date.now() })).state === 'running', 'one that was to start later, started now')
    // Somebody else is in it: its name, and its end. The result stays, with the last lap before it.
    const theirs = await sharing(a.api, like, T - 1, at)
    for (const d of [{ trackId: like.track.id }, { vehicleClass: other }, { conditions: null }, { endsAt: until + DAY }]) await refused(api.editChallenge(x.id, d), 'forbidden', 'what others drove for')
    same((await api.editChallenge(x.id, { title: 'Winter Cup', endsAt: until })).title, 'Winter Cup', 'its name, with the end it has')
    const shut = await api.closeChallenge(x.id)
    ok(shut.state === 'finished' && shut.endsAt <= Date.now() + 5 && shut.endsAt > theirs.createdAt, 'closed at another time')
    same([shut.standings.map((s) => s.post.id)[0], shut.drivers, (await api.closeChallenge(x.id)).endsAt], [theirs.id, 2, shut.endsAt], 'its result, and closed twice')
    target.later(1000)
    await sharing(b.api, like, T - 5, at)
    same((await b.api.challenge(x.id)).drivers, 2, 'a lap after it was closed')
    const news = (await every((c) => a.api.activity(c), 'activity')).filter((i) => i.challenge?.id === x.id).map((i) => i.kind)
    ok(news.includes('ended') && !news.includes('ending'), `told of one that was closed: ${news.join()}`)
    for (const f of [() => api.editChallenge(x.id, { title: 'X' }), () => api.dropChallenge(x.id)]) await refused(f(), 'forbidden', 'one that has ended')
    // Closed for everyone, its challenges with it, the laps as they were.
    const n = (await lapsOf(b.api)).length
    await api.closeClub(id)
    for (const r of [api, a.api, b.api]) { await refused(r.club(id), 'not-found', 'a club closed'); await refused(r.challenge(x.id), 'not-found', 'its challenge') }
    same([(await lapsOf(b.api)).length, (await a.api.clubs()).some((c) => c.id === id)], [n, false], 'the laps, and the lists')
    ok((await api.makeClub({ name: 'mine' })).members === 1, 'its name, free again')
    return 'a club and a challenge edited, by nobody else; only the name once others are in; ended early with its result; a club closed with its challenges'
  },

  /** Out of the reader's lists and news, and there all the same (WEB-173). */
  async 'groups hidden'(api, target) {
    const all = await api.challenges(), club = (await api.clubs()).find((c) => !c.mine && all.some((x) => x.club?.id === c.id))!, own = await api.challenges(club.id), one = all.find((c) => c.club?.id !== club.id && c.leader)!
    ok(own.length && one, 'the sample has no challenge of a club, or none beside it')
    const lap = one.leader!, news = async () => (await every((c) => api.activity(c), 'activity')).filter((i) => i.challenge).map((i) => i.challenge!.id)
    same(await api.hiddenGroups(), { clubs: [], challenges: [] }, 'hidden at first')
    for (let i = 0; i < 2; i++) await api.hideGroup('challenge', one.id)
    await api.hideGroup('club', club.id)
    const there = target.open()
    for (const r of [api, there]) {
      same(ids(await r.challenges()), ids(all).filter((x) => x !== one.id && !ids(own).includes(x)), 'the challenges, one and a club\'s hidden')
      ok(!ids(await r.clubs()).includes(club.id), 'a hidden club is in the list')
      same(await r.hiddenGroups(), { clubs: [{ id: club.id, name: club.name }], challenges: [{ id: one.id, title: one.title }] }, 'hiddenGroups()')
      same([(await r.club(club.id)).hidden, (await r.challenge(one.id)).hidden, ids(await r.challenges(club.id)), (await r.challengesOf(lap.id)).some((c) => c.challenge.id === one.id)], [true, true, ids(own), false], 'their pages, and a lap in it')
    }
    ok(!(await news()).some((x) => x === one.id || ids(own).includes(x)), 'news of what is hidden')
    ok((await api.joinClub(club.id))?.hidden, 'a hidden club joined')
    await api.joinClub(club.id, false)
    await refused(api.makeClub({ name: club.name }), 'taken', 'the name of a hidden club')
    if (target.as) {
      const other = target.as(lap.author.handle)
      ok((await other.clubs()).some((c) => c.id === club.id && !c.hidden) && ids(await other.challenges()).includes(one.id), 'hidden from me, and from another')
    }
    const mine = await api.makeClub({ name: 'My own' }), cup = await api.makeChallenge({ title: 'My cup', trackId: one.track.id, vehicleClass: one.vehicleClass, endsAt: Date.now() + DAY })
    for (const [kind, id] of [['club', mine.id], ['challenge', cup.id]] as const) await refused(api.hideGroup(kind, id), 'invalid', `my own ${kind}`)
    for (const kind of ['club', 'challenge'] as const) { await refused(api.hideGroup(kind, 'none'), 'not-found', `a ${kind} there is not`); await api.hideGroup(kind, 'none', false) }
    for (let i = 0; i < 2; i++) { await api.hideGroup('challenge', one.id, false); await api.hideGroup('club', club.id, false) }
    same([await api.hiddenGroups(), ids(await api.challenges()).filter((x) => x !== cup.id), (await api.club(club.id)).hidden], [{ clubs: [], challenges: [] }, ids(all), undefined], 'shown again')
    // Reported: the club, with who made it where that is known.
    const r = await api.report('club', club.id, 'Spam'), s = await api.report('challenge', one.id, 'Not a real lap')
    same([r.kind, r.about, r.lap, s.kind, s.about], ['club', { id: club.id, name: club.name }, undefined, 'challenge', { id: one.id, name: one.title }], 'what report() answers')
    same((await target.open().reports()).length, 2, 'the reports')
    await api.unreport(r.id)
    same(ids(await api.reports()), [s.id], 'one taken back')
    await refused(api.report('club', mine.id, 'Spam'), 'invalid', 'my own club')
    await refused(api.report('challenge', cup.id, 'Spam'), 'invalid', 'my own challenge')
    for (const kind of ['club', 'challenge'] as const) await refused(api.report(kind, 'none', 'Spam'), 'not-found', `a ${kind} there is not`)
    if (target.as) same((await target.as(lap.author.handle).report('club', mine.id, 'Spam')).who?.id, (await api.me())!.id, 'who made it')
    return 'a club with its challenges, and one challenge: off the lists and the news, there at their address, shown again; reported and taken back'
  },

  /** Of a club's challenge, who was in the club; and what of a challenge is told (WEB-126). */
  async 'challenge news'(api, target) {
    if (!target.as || !target.later) return 'SKIP: nobody else can act, or no time can pass'
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id)!, [a, b] = await twoOthers(target, laps, me), T = 60
    const { track } = await sharing(api, like, T - 9, { track: { name: 'News Ring' } }), at = { track: { id: track.id } }
    const club = await api.makeClub({ name: 'News Club' }), draft = { trackId: track.id, vehicleClass: like.vehicleClass }
    await refused(a.api.makeChallenge({ ...draft, title: 'Not mine', clubId: club.id, endsAt: Date.now() + DAY }), 'forbidden', 'a challenge for a club one is not in')
    const c = await api.makeChallenge({ ...draft, title: 'Of the club', clubId: club.id, endsAt: Date.now() + 3 * DAY }), one = await api.makeChallenge({ ...draft, title: 'Of everyone', endsAt: Date.now() + 5 * DAY }), short = await api.makeChallenge({ ...draft, title: 'Short', endsAt: Date.now() + DAY / 2 })
    same([c.club, (await a.api.challenge(c.id)).club?.member, ids(await api.challenges(club.id))], [{ id: club.id, name: 'News Club', member: true }, false, [c.id]], 'a challenge of a club')
    const news = async (r = api) => (await every((n) => r.activity(n), 'activity')).filter((i) => i.challenge).map((i) => [i.kind, i.challenge!.title, i.kind === 'passed' ? i.by!.id : i.rank]), rows = async (r = api) => ids((await r.challenge(c.id)).standings.map((s) => s.post))
    const mine_ = await sharing(api, like, T, at), behind = await sharing(a.api, like, T + 1, at), level = await sharing(a.api, like, T, at)
    same([await rows(), await news()], [[mine_.id], []], 'laps of who is not in the club; behind, and level')
    await a.api.joinClub(club.id)
    await b.api.joinClub(club.id)
    same(await rows(), [mine_.id, level.id], 'whoever joins, with the lap they had')
    const was = await api.unread(), by = await sharing(a.api, like, T - 1, at)
    await sharing(a.api, like, T - 2, at)      // ahead already
    const passed = [['passed', 'Of everyone', by.id], ['passed', 'Of the club', by.id], ['passed', 'Short', by.id]]
    const said = async () => [...await news()].sort((p, q) => (String(p) < String(q) ? -1 : 1))
    same(await said(), passed, 'passed, once')
    // It took a record of mine there? No: the first lap there is quicker. So these three are all there is.
    same(await api.unread(), was + 3, 'unread')
    const item = (await api.activity()).items.find((i) => i.kind === 'passed')!
    same([item.who, item.at, item.lap?.id, item.by], [a.user, by.createdAt, mine_.id, { id: by.id, lapTimeS: by.lapTimeS }], 'who passed, and what')
    same((await news(a.api)).length, 0, 'to who passed me')
    await api.mute(a.user.handle)
    same(await news(), [], 'passed by somebody muted')
    await api.mute(a.user.handle, false)
    await a.api.joinClub(club.id, false)
    same([await rows(), (await news()).length], [[mine_.id], 2], 'one who left while it ran')
    await a.api.joinClub(club.id)
    target.later(2 * DAY - 60e3)
    same((await said()).filter((i) => i[0] !== 'passed'), [['ended', 'Short', 2]], 'an hour of a day and more to go; one shorter than a day, over')
    target.later(120e3)
    same((await said()).filter((i) => i[0] !== 'passed'), [['ended', 'Short', 2], ['ending', 'Of the club', 2]], 'its last day began')
    const late = await sharing(b.api, like, T + 5, at)
    target.later(DAY)
    same((await said()).filter((i) => i[0] !== 'passed'), [['ended', 'Of the club', 2], ['ended', 'Short', 2], ['ending', 'Of the club', 2]], 'ended')
    const ended = (await api.activity()).items.find((i) => i.kind === 'ended')!
    same([ended.at, ended.who, ended.lap?.id, ended.of], [c.endsAt, me, mine_.id, 3], 'the end, told')
    same((await news(b.api)).filter((i) => i[1] === 'Of the club'), [['ended', 'Of the club', 3]], 'to one who came in on the last day')
    // Whoever leaves or joins after the end changes nothing of it.
    const end = await rows()
    ok(end.includes(late.id), 'the last to come in is not in it')
    await a.api.joinClub(club.id, false)
    same(await rows(), end, 'one who left after the end')
    await api.remove(mine_.id)
    same(await news(), [], 'my lap deleted')
    for (const r of [b.api, api]) await r.joinClub(club.id, false)
    await refused(api.challenge(c.id), 'not-found', 'the challenge of a club that is gone')
    same((await api.challenge(one.id)).title, 'Of everyone', 'the one for everyone stays')
    void [short, behind]
    return 'the club at the end decides who is in; passed once and not by who is muted, the last day, the end; gone with my lap'
  },

  async 'mute and block'(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id && p.commentCount)!, u = like.author, was = await api.user(u.handle)
    const without = (l: LapPost[]) => ids(l.filter((p) => p.author.id !== u.id)), about = async () => [ids(await every((c) => api.trackLaps(like.track.id, c), 'trackLaps')), ids(await every((c) => api.userLaps(u.handle, c), 'userLaps')), await api.recordBook()]
    const elsewhere = await about(), wide = await api.explore()
    await api.follow(u.handle)
    for (let i = 0; i < 2; i++) same(await api.mute(u.handle), { ...was, following: true, followers: was.followers + 1, muted: true }, 'mute()')
    same([ids(await lapsOf(api)), ids(await lapsOf(api, { scope: 'following' })), sorted(ids(await lapsOf(api, { sort: 'pace', trackId: like.track.id })))], [without(laps), [], sorted(without(laps.filter((p) => p.track.id === like.track.id)))], 'the feed with one muted')
    same(await about(), elsewhere, 'the track\'s laps, theirs and the records, with them muted')
    same(await api.hidden(), { muted: [u], blocked: [] }, 'hidden() with one muted')
    const seen = await api.explore()
    ok(![...ids([...seen.near, ...seen.studied.map((x) => x.post)].map((p) => p.author)), ...ids(seen.drivers.map((d) => d.profile.user))].includes(u.id), 'explore() offers somebody muted')
    same(seen.records, wide.records, 'the records of explore(), with one muted')
    same([await api.mute(u.handle, false), await api.mute(u.handle, false)].map((p) => p.muted), [undefined, undefined], 'mute(false)')
    same(ids(await lapsOf(api)), ids(laps), 'the feed with nobody muted')

    const own = await sharing(api, like, secs(like.lapTimeS + 9)), there = target.as?.(u.handle)
    if (there) {
      await there.follow(me.handle)
      await there.like(own.id)
      await there.comment(own.id, 'before the block')
      same((await api.activity()).items.filter((i) => i.who.id === u.id && i.kind !== 'follow').length, 2, 'what they did, before')
    }
    const theirs = laps.filter((p) => p.author.id === u.id), said = (await api.comments(theirs[0]!.id)).length
    await api.comment(theirs[0]!.id, 'mine')
    for (let i = 0; i < 2; i++) {
      const p = await api.block(u.handle)
      same([p.blocked, p.following, p.stats], [true, false, { laps: 0, tracks: 0, records: 0 }], 'block()')
    }
    const now = await agree(api, 'with one blocked')
    same(ids(now.filter((p) => p.id !== own.id)), without(laps), 'the laps, with one blocked')
    for (const p of now) ok((await api.comments(p.id)).every((c) => c.author.id !== u.id), `${p.id} has a comment by somebody blocked`)
    ok(!(await api.search('')).drivers.some((d) => d.user.id === u.id) && !(await every((c) => api.activity(c), 'activity')).some((i) => i.who.id === u.id), 'somebody blocked, in the search or the activity')
    same([(await api.user(u.handle)).blocked, (await api.userLaps(u.handle)).items, await api.userFront(u.handle), await api.hidden()], [true, [], { best: null, cover: null, tracks: [], filmed: [] }, { muted: [], blocked: [u] }], 'the page of somebody blocked')
    for (const p of theirs.slice(0, 2)) for (const f of [api.post, api.telemetry, api.comments]) await refused(f(p.id), 'not-found', 'a lap of somebody blocked')
    await refused(api.follow(u.handle), 'forbidden', 'following somebody blocked')
    for (const [where, l] of Object.entries(await rankedAt(api, like, me.handle, u.handle))) ok(!theirs.some((p) => l.includes(p.id)), `${where} has a lap of somebody blocked`)
    ok(!(await api.regulars(like.track.id)).some((r) => r.user.id === u.id) && !(await api.explore()).drivers.some((d) => d.profile.user.id === u.id), 'somebody blocked, who drives there or to follow')
    same((await api.versus(me.handle, u.handle)).tracks, [], 'head to head with somebody blocked')
    if (there) {
      await refused(there.user(me.handle), 'not-found', 'my page, to somebody I blocked')
      await refused(there.post(own.id), 'not-found', 'my lap, to somebody I blocked')
      await refused(there.versus(u.handle, me.handle), 'not-found', 'head to head with me, by somebody I blocked')
      ok(!(await there.lapClocks(own.track.id, own.vehicleClass)).some((l) => l.id === own.id) && !(await there.regulars(own.track.id)).some((r) => r.user.id === me.id) && !(await there.explore()).drivers.some((d) => d.profile.user.id === me.id), 'I am at a track or in Explore for somebody I blocked')
      await refused(there.follow(me.handle), 'not-found', 'being followed by somebody I blocked')
      ok(!(await agree(there, 'to somebody blocked')).some((p) => p.author.id === me.id) && !(await there.search('')).drivers.some((d) => d.user.id === me.id), 'I am there for somebody I blocked')
      same((await there.comments(theirs[0]!.id)).length, said, 'what I said of their lap')
      // To a third: nothing of theirs on my lap.
      const third = target.as!(laps.find((p) => ![me.id, u.id].includes(p.author.id))!.author.handle)
      same([(await third.post(own.id)).likeCount, (await third.comments(own.id)).length], [0, 0], 'what somebody I blocked did about my lap, to a third')
    }
    for (let i = 0; i < 2; i++) same(await api.block(u.handle, false), { ...was, stats: was.stats }, 'block(false): nobody follows')
    same([ids((await lapsOf(api)).filter((p) => p.id !== own.id)), (await api.hidden()).blocked, (await there?.user(me.handle))?.following ?? false], [ids(laps), [], false], 'with nobody blocked')
    await agree(api, 'with nobody blocked')
    for (const f of [api.mute, api.block]) {
      await refused(f(me.handle), 'invalid', 'oneself')
      await refused(f('no_such_driver'), 'not-found', 'nobody')
    }
    return `muted: off my feed and only there; blocked: gone from every list, record, count and comment, both ways${there ? '' : ' (SKIP theirs: the target cannot sign in as another)'}; each said twice, undone twice`
  },

  async reports(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), p = laps.find((q) => q.author.id !== me.id && q.commentCount)!, c = (await api.comments(p.id)).find((x) => x.author.id !== me.id)!, before = flat(await api.post(p.id).then(({ media: _, ...q }) => q))
    same([await api.reports(), REPORT_REASONS.length > 2], [[], true], 'the reports at first')
    const lap = { id: p.id, trackName: p.track.name, lapTimeS: p.lapTimeS }, t0 = Date.now(), apart = () => new Promise((r) => setTimeout(r, 5))
    const made = []
    for (const [kind, id] of [['driver', p.author.handle], ['lap', p.id], ['comment', c.id]] as const) { made.push(await api.report(kind, id, 'Spam')); await apart() }
    same(made.map(({ kind, reason, who, lap, text }) => ({ kind, reason, who, lap, ...(kind === 'comment' ? { text } : {}) })), [{ kind: 'driver', reason: 'Spam', who: p.author }, { kind: 'lap', reason: 'Spam', who: p.author, lap }, { kind: 'comment', reason: 'Spam', who: c.author, lap, text: c.text }], 'what report() answers')
    ok(made.every((r) => r.at >= t0 && r.at <= Date.now()), 'reported at another time')
    same(await target.open().reports(), [...made].reverse(), 'the reports, the last first')
    const again = await api.report('lap', p.id, 'Not a real lap')
    same((await api.reports()).map((r) => [r.id, r.reason]), [[again.id, 'Not a real lap'], [made[2]!.id, 'Spam'], [made[0]!.id, 'Spam']], 'the same thing reported again')
    same([again.id, flat(await api.post(p.id).then(({ media: _, ...q }) => q))], [made[1]!.id, before], 'a lap, reported')
    const noted = await api.report('lap', p.id, 'Not a real lap', '  Cuts the last corner \u202e')
    same([noted.note, (await api.reports())[0]!.note], ['Cuts the last corner', 'Cuts the last corner'], 'why, in a few words')
    await refused(api.report('lap', p.id, 'Not a real lap', 'x'.repeat(121)), 'invalid', 'a page of it')
    await api.report('lap', p.id, 'Not a real lap')
    same((await api.reports())[0]!.note, undefined, 'said again without a word why')
    const other = target.as?.(laps.find((q) => ![me.id, p.author.id].includes(q.author.id))!.author.handle)
    if (other) same(await other.reports(), [], 'my reports, to another reader')
    for (let i = 0; i < 2; i++) await api.unreport(again.id)
    same(ids(await api.reports()), [made[2]!.id, made[0]!.id], 'one taken back, twice')
    const own = await sharing(api, laps[0]!, 50)
    await refused(api.report('lap', own.id, 'Spam'), 'invalid', 'my own lap')
    await refused(api.report('driver', me.handle, 'Spam'), 'invalid', 'myself')
    await refused(api.report('lap', p.id, 'Because' as ReportReason), 'invalid', 'a reason there is not')
    for (const kind of ['driver', 'lap', 'comment'] as const) await refused(api.report(kind, 'no_such_thing', 'Spam'), 'not-found', `a ${kind} there is not`)
    if (other) {
      // It outlives what it is about.
      await other.report('lap', own.id, 'Something else')
      await api.remove(own.id)
      // A server says that they reported it and nothing more of it: else to report something would be a way to keep it (SRV-102).
      same((await other.reports()).map((r) => [r.id, r.reason]), [[`lap:${own.id}`, 'Something else']], 'a report of a lap deleted since')
    }
    return `a driver, a lap and a comment, the last first; the same again changes the reason; taken back; the lap as it was; seen by nobody else${other ? '' : ' (SKIP: the target cannot sign in as another)'}`
  },

  async privacy(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps[0]!
    // Who may compare and write is not every implementation's to say.
    const two = ({ visibility, comments }: Privacy) => ({ visibility, comments })
    same(two(await api.privacy()), { visibility: 'public', comments: 'everyone' }, 'privacy() at first')
    same(two(await api.setPrivacy({ visibility: 'followers' })), { visibility: 'followers', comments: 'everyone' }, 'setPrivacy(), one of the two')
    const own = await sharing(api, like, secs(like.lapTimeS + 5)), [a, b] = target.as ? await twoOthers(target, laps, me) : []
    if (a) await a.api.comment(own.id, 'while everyone could')
    if (b) await b.api.follow(me.handle)
    for (const comments of COMMENTERS) {
      same(two(await api.setPrivacy({ comments })), { visibility: 'followers', comments }, `setPrivacy(${comments})`)
      same(two(await target.open().privacy()), { visibility: 'followers', comments }, 'after a reload')
      const mine = await api.comment(own.id, `mine, for ${comments}`), first = a && (await api.comments(own.id))[0]!
      same([mine.text, (await api.post(own.id)).commentsFor, first?.text], [`mine, for ${comments}`, undefined, a && 'while everyone could'], 'my own comment, and what was said before')
      for (const [r, may] of [[a, comments === 'everyone'], [b, comments !== 'nobody']] as const) if (r) {
        const n = (await api.comments(own.id)).length
        same([(await r.api.post(own.id)).commentsFor, (await lapsOf(r.api)).find((p) => p.id === own.id)?.commentsFor], may ? [undefined, undefined] : [comments, comments], `who may comment, to ${r.user.handle}`)
        if (may) await r.api.comment(own.id, 'may I')
        else await refused(r.api.comment(own.id, 'may I'), 'forbidden', `a comment by ${r.user.handle}, for ${comments}`)
        same((await api.comments(own.id)).length, n + (may ? 1 : 0), 'the comments then')
      }
    }
    for (const x of [{ comments: 'friends' }, { visibility: 'all' }]) await refused(api.setPrivacy(x as Partial<Privacy>), 'invalid', JSON.stringify(x))
    same(two(await api.privacy()), { visibility: 'followers', comments: 'nobody' }, 'after the refusals')
    return `kept, one at a time; ${a ? 'everyone, followers and nobody may comment as it says, the author always' : 'SKIP who may comment: the target cannot sign in as another'}; what was said before stays`
  },

  async 'everything deleted'(api, target) {
    same(await api.removeAll(), { laps: 0, comments: 0 }, 'removeAll() of nothing')
    const me = (await api.me())!, laps = await lapsOf(api), like = laps[0]!, before = await agree(api, 'before'), tracks = ids(await api.tracks()), counts = (await api.post(like.id)).commentCount
    const filmed_ = await sharing(api, like, 41, { video: true, track: { name: 'All Mine' } }), both = await sharing(api, like, 42, { track: { name: 'Ours' } }), hid = await sharing(api, like, 43, { visibility: 'private' })
    await api.setMedia(filmed_.id, await ready(target, filmed_))
    const other = target.as && (await twoOthers(target, laps, me))[0], theirs = other && await sharing(other.api, like, 50, { track: { id: both.track.id } })
    if (other) { await other.api.like(filmed_.id); await other.api.comment(filmed_.id, 'nice') }
    for (const p of [filmed_, like]) await api.comment(p.id, 'mine')
    await api.like(like.id)
    await api.save(like.id)
    await api.save(hid.id)
    for (const q of [hid, like]) await api.tryCorner(q.id, 2, 9)
    await api.follow(like.author.handle)
    same(await api.removeAll(), { laps: 3, comments: 2 }, 'removeAll()')
    for (const a of [api, target.open()]) {
      same([sorted(ids(await lapsOf(a))), sorted(ids(await a.tracks()))], [sorted([...ids(before), ...(theirs ? [theirs.id] : [])]), sorted([...tracks, ...(theirs ? [both.track.id] : [])])], 'the laps and tracks then')
      same([(await a.post(like.id)).commentCount, (await a.post(like.id)).likedByMe, ids(await every((c) => a.saved(c), 'saved')), (await a.user(like.author.handle)).following, await a.me()], [counts, true, [like.id], true, me], 'what stays')
      same((await a.lessons()).items.map((l) => [l.post.id, l.tried]), [[like.id, [2]]], 'the laps being learned from')
    }
    await agree(api, 'after')
    for (const p of [filmed_, both, hid]) { await refused(api.post(p.id), 'not-found', 'a lap deleted with the rest'); same(await target.filesOf?.(p.id) ?? [], [], 'its files') }
    same(await api.removeAll(), { laps: 0, comments: 0 }, 'removeAll() again')
    return `three laps, their files${target.filesOf ? '' : ' (SKIP: the target cannot list them)'}, two comments and my tracks; ${theirs ? 'a track somebody else drove stays' : 'SKIP a track shared with another'}; likes, shelf, follows and profile stay`
  },

  // WEB-111. An answer that was lost, asked for again.
  async 'a retry'(api, target) {
    const like = (await lapsOf(api))[0]!, n = (await lapsOf(api)).length, key = crypto.randomUUID(), draft = await draftOf(api, like, 40, { key, track: { name: 'Twice' } }), tracks = (await api.tracks()).length
    const all = await Promise.all([api.share(draft), api.share(draft), target.open().share(draft)]), later = await target.open().share(draft)
    same([new Set(ids([...all, later])).size, (await lapsOf(api)).length, (await api.tracks()).length], [1, n + 1, tracks + 1], 'laps and tracks after four requests with one key, three of them at once')
    same(later, await api.post(later.id), 'what the last was answered')
    plain(later, 'the lap')
    ok(!flat(later).includes(key), 'the key is told')
    const second = await api.share({ ...draft, key: crypto.randomUUID() }), bare = await sharing(api, like, 40)
    ok(new Set([later.id, second.id, bare.id]).size === 3, 'another key, or none, is another lap')
    const k = crypto.randomUUID(), say = (a: SocialApi, text = 'once') => a.comment(later.id, text, 5, k), said = [...await Promise.all([say(api), say(api), say(target.open())]), await say(api)]
    same([new Set(ids(said)).size, (await api.comments(later.id)).length, (await api.post(later.id)).commentCount], [1, 1, 1], 'comments after four requests with one key')
    same(said[3], (await api.comments(later.id))[0], 'what the last was answered')
    await api.comment(later.id, 'once', 5)
    same((await api.comments(later.id)).length, 2, 'the same words without a key')
    for (const bad of ['', 'short', 'a key: no', 'x'.repeat(65)]) {
      await refused(api.share({ ...draft, key: bad }), 'invalid', `share() with the key '${bad}'`)
      await refused(api.comment(later.id, 'x', undefined, bad), 'invalid', `comment() with the key '${bad}'`)
    }
    if (target.as) {
      const other = target.as(like.author.handle)
      ok((await other.share(draft)).id !== later.id && (await other.comment(later.id, 'theirs', undefined, k)).author.id === like.author.id, 'another\'s request with the same key is taken for mine')
    }
    await api.remove(later.id)
    await refused(api.share(draft), 'not-found', 'the request again, its lap deleted since')
    await refused(api.post(later.id), 'not-found', 'the lap deleted')
    return 'four requests with one key, three at once, from two clients: one lap, one track, one comment; a deleted lap does not come back' + (target.as ? '' : ' (SKIP another\'s same key: the target cannot sign in as another)')
  },

  async remove(api, target) {
    const p = await sharing(api, (await lapsOf(api))[0]!, 12, { video: true, track: { name: 'Nowhere Lane' } }), keep = await shareMany(api, 1), counted = await agree(api, 'before')
    await api.setMedia(p.id, { state: 'preparing', poster: new Blob([still()], { type: 'image/jpeg' }) })
    await api.setMedia(p.id, await ready(target, p))
    await api.like(p.id)
    await api.save(p.id)
    await api.tryCorner(p.id, 1, 9)
    await api.comment(p.id, 'mine')
    if (target.filesOf) ok((await target.filesOf(p.id)).length, 'the clip is not where the target looks for it')
    await api.remove(p.id)
    const lists: Record<string, string[]> = { feed: ids(await lapsOf(api)), pace: ids(await lapsOf(api, { sort: 'pace' })), video: ids(await lapsOf(api, { video: true })), track: ids(await every((c) => api.trackLaps(p.track.id, c), 'trackLaps')),
      mine: ids(await mine(api)), myLaps: ids(await api.myLaps(p.track.id)), saved: ids(await every((c) => api.saved(c), 'saved')), lessons: (await api.lessons()).items.map((l) => l.post.id), records: ids(await api.records()), leaderboard: ids((await api.leaderboard(p.track.id)).map((r) => r.post)),
      book: (await api.recordBook()).flatMap((b) => b.classes.flatMap((c) => c.history.map((h) => h.lap.id))), activity: (await every((c) => api.activity(c), 'activity')).flatMap((i) => [i.lap?.id ?? '', i.by?.id ?? '']) }
    for (const [what, l] of Object.entries(lists)) ok(!l.includes(p.id), `a deleted lap is still in ${what}`)
    same((await agree(api, 'after')).length, counted.length - 1, 'laps after one is deleted')
    for (const [what, f] of Object.entries({ post: () => api.post(p.id), telemetry: () => api.telemetry(p.id), like: () => api.like(p.id), save: () => api.save(p.id), lesson: () => api.lesson(p.id), tryCorner: () => api.tryCorner(p.id, 1, 9), comment: () => api.comment(p.id, 'late'), setMedia: () => api.setMedia(p.id, { state: 'failed', line: 'late' }), remove: () => api.remove(p.id) })) await refused(f(), 'not-found', `${what}() of a deleted lap`)
    same(await api.comments(p.id).catch((e: SocialError) => (e.code === 'not-found' ? [] : [e.code])), [], 'the comments of a deleted lap')
    same(await target.filesOf?.(p.id) ?? [], [], 'files of a deleted lap')
    if (p.media?.posterUrl) ok(!(await fetch(p.media.posterUrl).catch(() => null))?.ok, 'its poster is still served')
    const other = (await lapsOf(api)).find((q) => q.author.id !== p.author.id)!
    await refused(api.remove(other.id), 'forbidden', 'deleting another\'s lap')
    await refused(api.remove('no-such-lap'), 'not-found', 'deleting no lap')
    ok((await api.post(keep[0]!.id)) && (await lapsOf(api)).some((q) => q.id === other.id), 'more was deleted than the lap')
    // Its page is still making the clip: what that hands over afterwards does not bring the lap back.
    for (let i = 0; i < 5; i++) {
      const q = await sharing(api, other, secs(other.lapTimeS + 7), { video: true })
      const poster = api.setMedia(q.id, { state: 'preparing', poster: new Blob([new Uint8Array(2e6)]) }).catch((e: unknown) => e)
      await new Promise((r) => setTimeout(r, i))
      await api.remove(q.id)
      const e = await poster
      ok(!(e instanceof Error) || e instanceof SocialError, `setMedia() of a lap being deleted: ${String(e)}`)
      await refused(api.post(q.id), 'not-found', 'a lap deleted while its poster was on its way')
      same(await target.filesOf?.(q.id) ?? [], [], 'files of a lap deleted while its poster was on its way')
    }
    return `gone from ${Object.keys(lists).length} lists, its comments, telemetry and files too${target.filesOf ? '' : ' (SKIP files: the target cannot list them)'}; another's is refused; a late poster does not bring it back`
  },

  async media(api, target) {
    const laps = await lapsOf(api), like = laps[0]!, silent = await sharing(api, like, secs(like.lapTimeS + 9))
    same(silent.media, undefined, 'the media of a lap shared without a video')
    const p = await sharing(api, like, secs(like.lapTimeS + 8), { video: true }), filmed = async () => ids(await lapsOf(api, { video: true })).includes(p.id)
    same(p.media, { state: 'preparing', posterUrl: null, video: null }, 'the media of a lap shared with one to come')
    ok(!(await filmed()), 'a video in the making counts as one')
    const jpg = still(), mp4 = film(), bytes = async (url: string, head?: string) => { const r = await fetch(url, head ? { headers: { Range: head } } : {}); return [r.status, ...new Uint8Array(await r.arrayBuffer())] }
    for (let i = 0; i < 2; i++) {   // harmless to repeat
      const q = await api.setMedia(p.id, { state: 'preparing', poster: new Blob([jpg], { type: 'image/jpeg' }) })
      ok(q.media?.state === 'preparing' && !q.media.video && q.media.posterUrl, `after its poster: ${JSON.stringify(q.media)}`)
      same(await bytes(q.media.posterUrl), [200, ...jpg], 'the poster')
    }
    const { video: _v, state: _s, ...figures } = await ready(target, p), video = await target.clip(p.id, mp4)
    for (let i = 0; i < 2; i++) {
      const { media, ...others } = await api.setMedia(p.id, { state: 'ready', video, ...figures })
      ok(media?.state === 'ready' && media.video && media.posterUrl, `when ready: ${JSON.stringify(media).slice(0, 200)}`)
      const { url, ...got } = media.video
      same(got, figures, 'the clip\'s figures')
      same(await bytes(url), [200, ...mp4], 'the clip')
      same(await bytes(url, 'bytes=100-149'), [206, ...mp4.slice(100, 150)], 'fifty bytes of the clip')
      same((await api.post(p.id)).media?.video?.url, url, 'its address, asked for again')
      const { media: _, ...was } = p
      same(others, was, 'the lap, after its clip')
    }
    ok(await filmed(), 'its video is not found by the filter')
    same((await target.open().post(p.id)).media?.video?.bytes, mp4.length, 'the clip after a reload')
    // WEB-111. What is handed over is what is kept, whatever was there before; and figures that are not the file's change nothing.
    const other = mp4.map((b, i) => (i === mp4.length - 1 ? b ^ 1 : b)), figs = { ...figures, bytes: other.length }, now = (await api.setMedia(p.id, { state: 'ready', video: new Blob([other], { type: 'video/mp4' }), ...figs })).media
    same(await bytes(now!.video!.url), [200, ...other], 'a clip handed over that was in no place before')
    const bad: [string, Partial<Extract<MediaUpdate, { state: 'ready' }>>][] = [['of another size than it says', { bytes: 7 }], ['with nothing in it', { video: new Blob([]), bytes: 0 }], ['with no length', { durationS: 0 }], ['with no width', { width: NaN }],
      ['tied to the lap by too few times', { t: figures.t.slice(1) }], ['whose clock goes back', { t: [...figures.t].reverse() }]]
    for (const [what, x] of bad) await refused(api.setMedia(p.id, { state: 'ready', video: new Blob([other]), ...figs, ...x }), 'invalid', `a clip ${what}`)
    const left = (await target.open().post(p.id)).media
    same([left?.state, left?.video?.bytes, await bytes(left!.video!.url)], ['ready', other.length, [200, ...other]], 'the clip after the refusals')
    const failed = (await api.setMedia(p.id, { state: 'failed', line: 'No room.' })).media
    same([failed?.state, failed?.line, failed?.video, !!failed?.posterUrl, await filmed()], ['failed', 'No room.', null, true, false], 'when it failed')
    same((await api.setMedia(p.id, { state: 'preparing' })).media?.state, 'preparing', 'tried again')
    await refused(api.setMedia('no-such-lap', { state: 'failed', line: 'x' }), 'not-found', 'setMedia() of no lap')
    await refused(api.setMedia(like.id, { state: 'failed', line: 'x' }), ['forbidden', 'not-found'], 'setMedia() of another\'s lap')
    // One that a list says is there, opened.
    const theirs = laps.find((q) => q.media?.state === 'ready')
    let seen = theirs && (await api.post(theirs.id)).media
    for (const until = performance.now() + 60_000; seen?.state === 'preparing' && performance.now() < until;) { await new Promise((r) => setTimeout(r, 200)); seen = (await api.post(theirs!.id)).media }
    if (seen) ok(seen.state === 'ready' ? seen.video?.url && seen.video.t.length === theirs!.trace.t.length : seen.state === 'failed' && seen.line, `a listed video, opened: ${JSON.stringify(seen).slice(0, 200)}`)
    return `preparing, with a poster, ready and failed, each said twice; the clip's bytes whole and by range, wherever they came from; ${bad.length} whose figures are wrong refused; the filter follows; another's, opened, is ${seen?.state ?? 'not there'}`
  },

  // WEB-283. What a lap was driven with: as typed, or not at all; the weight for whom its driver chose, and in a file only when asked for.
  async 'what it was driven with'(api, target) {
    const like = (await lapsOf(api))[0]!, all = { kartType: 'Two-stroke', tyres: { n: 3, of: 'sessions' }, weightKg: 162.5 } as const, { weightKg: _, ...rest } = all
    const bare = await sharing(api, like, 50), own = await sharing(api, like, 51, { setup: { ...all } })
    same([bare.setup, 'setup' in bare, own.setup], [undefined, false, { ...all, weightFor: 'private' }], 'nothing said; a weight nobody was chosen for')
    same((await sharing(api, like, 52, { setup: {} })).setup, undefined, 'an empty setup')
    same((await target.open().post(own.id)).setup, own.setup, 'to a second client')
    ok(!own.editedAt, 'edited, at its share')

    // Hostile values: refused at a share and at an edit, nothing kept.
    const n = (await lapsOf(api)).length, bad: [string, unknown][] = [['null', null], ['a list', []], ['words', 'heavy'], ['a kart there is not', { kartType: 'Rocket' }], ['a kart named as a method', { kartType: 'toString' }], ['a kart that is a list', { kartType: ['Gearbox'] }],
      ['a weight in words', { weightKg: '162' }], ['no number for a weight', { weightKg: NaN }], ['a weight without end', { weightKg: Infinity }], ['a weight under nothing', { weightKg: -5 }], ['a weight of nothing', { weightKg: 0 }], ['the weight of a ship', { weightKg: 1e9 }],
      ['half a session', { tyres: { n: 1.5, of: 'sessions' } }], ['tyres under new', { tyres: { n: -1, of: 'laps' } }], ['tyres in hours', { tyres: { n: 1, of: 'hours' } }], ['tyres of a million laps', { tyres: { n: 1e6, of: 'laps' } }], ['tyres with a name', { tyres: { n: 1, of: 'laps', name: '<b>' } }], ['tyres in words', { tyres: 'old' }],
      ['a reader there is not', { weightKg: 160, weightFor: 'all' }], ['a height', { heightCm: 180 }], ['a time put right', { correctedS: 40 }]]
    for (const [what, setup] of bad) {
      await refused(api.share(await draftOf(api, like, 49, { setup: setup as LapSetup })), 'invalid', `a lap with ${what}`)
      // Over JSON a number that is none is null, which in an edit takes the weight away.
      if (!/^no number|without end/.test(what)) await refused(api.editPost(own.id, { caption: 'slipped in', setup: setup as LapSetup }), 'invalid', `an edit with ${what}`)
    }
    same([(await lapsOf(api)).length, await api.post(own.id)], [n, own], 'after the refusals')

    // Who sees the weight: its driver, and whom they chose; the rest of it whoever sees the lap.
    const other = target.as?.(like.author.handle), me = (await api.me())!
    if (other) {
      const seen = async () => [(await other.post(own.id)).setup, (await lapsOf(other)).find((p) => p.id === own.id)?.setup, (await other.leaderboard(own.track.id, { vehicleClass: own.vehicleClass })).find((r) => r.post.id === own.id)?.post.setup]
      await other.follow(me.handle, false)
      const hides = (l: (LapSetup | undefined)[], what: string) => { for (const s of l) if (s) same(s, rest, what) }
      hides(await seen(), 'my weight, to another'); same((await seen())[0], rest, 'the rest of it, to another')
      await other.follow(me.handle)
      hides(await seen(), 'my weight, mine alone, to a follower')
      const wide = await api.editPost(own.id, { setup: { weightFor: 'followers' } })
      same([wide.setup, wide.editedAt, (await seen())[0]], [{ ...all, weightFor: 'followers' }, undefined, all], 'for followers, to one')
      await other.follow(me.handle, false)
      hides(await seen(), 'for followers, to somebody who is none')
      await api.editPost(own.id, { setup: { weightFor: 'public' } })
      same((await seen())[0], all, 'for everyone')
      await api.signOut()
      same((await api.post(own.id)).setup, all, 'signed out, what everyone sees')
      await api.signIn({ handle: 'weighed', name: 'Weighed' })
      await api.editPost(own.id, { setup: { weightFor: 'private' } })
      await api.signOut()
      same((await api.post(own.id)).setup, rest, 'signed out, a weight of mine alone')
      await api.signIn({ handle: 'weighed', name: 'Weighed' })
    }

    // In a file: never the weight unless asked for, and never whom it is shown to.
    const plain_ = (await api.exportPost(own.id)).lap, heavy = (await api.exportPost(own.id, true)).lap
    same([plain_.setup, heavy.setup, /weight/i.test(flat(plain_))], [rest, all, false], 'in a file')
    // Taken away again, a part at a time.
    const light = await api.editPost(own.id, { setup: { weightKg: null } })
    same([light.setup, light.editedAt, (await api.exportPost(own.id, true)).lap.setup], [rest, undefined, rest], 'the weight taken away, told to nobody')
    ok((await api.editPost(own.id, { setup: { tyres: { n: 0, of: 'laps' } } })).editedAt, 'other tyres are an edit')
    same((await api.editPost(own.id, { setup: { tyres: null, kartType: null } })).setup, undefined, 'all of it taken away')

    // Off every lap at once (WEB-292), whoever sees it and wherever it shows; nothing else goes, and no lap is marked for it.
    const heavies = [await sharing(api, like, 53, { setup: { ...all, weightFor: 'public' } }), await sharing(api, like, 54, { setup: { weightKg: 170 }, visibility: 'private' }), await sharing(api, like, 55, { setup: { ...rest } })]
    const theirs = other ? await other.weighed() : 0
    same(await api.weighed(), 2, 'how many laps have it')
    const told_ = (await api.importPost({ ...heavy, author: { ...heavy.author, handle: 'friend', name: 'A Friend' }, setup: { ...all }, trace: { ...heavy.trace, t: heavy.trace.t.map((v, i) => (i === 99 ? v + 0.001 : v)) }, telemetry: undefined })).post
    same([await api.unweigh(), await api.weighed(), await api.unweigh()], [2, 0, 0], 'taken off, and once more')
    same(await Promise.all(heavies.map(async (p) => { const q = await target.open().post(p.id); return [q.setup, q.editedAt] })), [[rest, undefined], [undefined, undefined], [rest, undefined]], 'my laps without it')
    if (other) same([(await other.post(heavies[0]!.id)).setup, await other.weighed()], [rest, theirs], 'to another who saw it, and theirs')
    same((await api.exportPost(heavies[0]!.id, true)).lap.setup, rest, 'in a file that asks for it')
    same((await api.post(told_.id)).setup, all, "a friend's weight, in their file")

    // A file of a friend: kept as it says; what only a newer Pacer knows is passed over, and what is no setup is refused with the lap.
    await api.removeAll()
    const from = (k: number, setup: unknown) => ({ ...heavy, author: { ...heavy.author, handle: 'friend', name: 'A Friend' }, setup, trace: { ...heavy.trace, t: heavy.trace.t.map((v, i) => (i === k ? v + 0.001 : v)) }, telemetry: undefined }) as SharedLap
    same((await api.importPost(from(1, { ...all, weightFor: 'public', heightCm: 180 }))).post.setup, all, 'from a file')
    same((await api.importPost(from(2, { kartType: 'Hydrogen', tyres: { n: 2, of: 'hours' }, weightKg: 150 }))).post.setup, { weightKg: 150 }, 'from a newer Pacer')
    same((await api.importPost(from(3, undefined))).post.setup, undefined, 'from an older one')
    let k = 4
    for (const [what, setup] of [['null', null], ['a list', []], ['a weight in words', { weightKg: '1' }], ['a weight of a ship', { weightKg: 1e9 }], ['a kart that is an object', { kartType: {} }], ['a kart of a million letters', { kartType: 'x'.repeat(1e6) }], ['half a lap', { tyres: { n: 0.5, of: 'laps' } }], ['tyres of nothing', { tyres: {} }]] as [string, unknown][]) await refused(api.importPost(from(k++, setup)), 'invalid', `a file with ${what}`)
    return `${bad.length} hostile setups refused twice and 8 in files; the weight ${other ? 'to whom it is for and nobody else' : 'SKIP by another: the target cannot sign in as another'}; in a file only when asked for; taken away again`
  },

  // WEB-117. The words and tags of a lap after its share; never what was driven.
  async 'a lap edited'(api, target) {
    const laps = await agree(api, 'before'), rec = (await api.recordBook()).flatMap((t) => t.classes)[0]!, like = laps.find((p) => p.id === rec.lap.id)!
    const to = VEHICLE_CLASSES.find((c) => c !== like.vehicleClass)!, wet = CONDITIONS.find((c) => c !== like.conditions)!
    // The quickest there in any class, so each class it is in is its record.
    const own = await sharing(api, like, secs(like.lapTimeS / 2), { caption: 'as shared' }), said = await api.comment(own.id, 'before')
    await api.like(own.id)
    await api.save(own.id)
    const was = await api.post(own.id), tele = await api.telemetry(own.id), listed = async (c: VehicleClass) => [(await api.leaderboard(own.track.id, { vehicleClass: c })).some((r) => r.post.id === own.id), (await api.recordBook(own.track.id))[0]!.classes.find((x) => x.vehicleClass === c)?.lap.id === own.id, (await lapsOf(api, { vehicleClass: c, trackId: own.track.id })).some((p) => p.id === own.id), (await api.lapClocks(own.track.id, c)).some((l) => l.id === own.id)]
    same([was.editedAt, await listed(was.vehicleClass), await listed(to)], [undefined, [true, true, true, true], [false, false, false, false]], 'before the edit')
    for (const same_ of [{}, { caption: ' as shared ', vehicleClass: was.vehicleClass, conditions: was.conditions }]) same(await api.editPost(own.id, same_), was, 'an edit that changes nothing')
    const t0 = Date.now(), now = await api.editPost(own.id, { caption: `  ${'e'.repeat(CAPTION_MAX + 5)}`, vehicleClass: to, conditions: wet })
    same([now.caption, now.vehicleClass, now.conditions], ['e'.repeat(CAPTION_MAX), to, wet], 'editPost()')
    ok(now.editedAt! >= t0 && now.editedAt! <= Date.now(), `edited at ${now.editedAt}`)
    const rest_ = ({ caption: _, vehicleClass: __, conditions: ___, editedAt: ____, honour: _____, toRecordS: ______, alone: _______, ...p }: LapPost) => p
    same(rest_(now), rest_(was), 'what was not edited')
    same(await api.telemetry(own.id), tele, 'its telemetry')
    same([await listed(was.vehicleClass), await listed(to), now.honour?.kind], [[false, false, false, false], [true, true, true, true], 'record'], 'its class, in the leaderboard, the record book, the feed and the clocks')
    const all = await agree(api, 'edited')
    for (const p of [all.find((x) => x.id === own.id), (await target.open().post(own.id)), (await api.saved()).items[0]]) same(p, now, 'the edited lap, where else it is')
    ok((await lapsOf(api, { conditions: wet })).some((p) => p.id === own.id) && !(await lapsOf(api, { conditions: was.conditions })).some((p) => p.id === own.id), 'the filter by conditions')
    same((await api.comments(own.id)).map((c) => c.id), [said.id], 'its comments')
    same((await api.editPost(own.id, { caption: '' })).caption, '', 'a caption taken away')
    const kept = await api.post(own.id), bad: [string, object][] = [['a time', { lapTimeS: 1 }], ['a trace', { trace: own.trace }], ['thirds', { sectorsS: own.sectorsS }], ['a session', { session: null }], ['a track', { track: { id: 'x' } }], ['a date', { createdAt: 1 }], ['a class there is not', { vehicleClass: 'Rocket' }], ['weather there is not', { conditions: 'Snow' }]]
    for (const [what, d] of bad) await refused(api.editPost(own.id, { caption: 'slipped in', ...d }), 'invalid', `an edit with ${what}`)
    same(await api.post(own.id), kept, 'after the refusals')
    await refused(api.editPost(like.id, { caption: 'mine now' }), 'forbidden', "another's lap")
    await refused(api.editPost('no-such-lap', { caption: 'x' }), 'not-found', 'no lap')
    const other = target.as?.(like.author.handle)
    if (other) {
      same((await other.post(own.id)).editedAt, kept.editedAt, 'that it was edited, to another')
      await refused(other.editPost(own.id, { caption: 'x' }), 'forbidden', 'my lap, by another')
      await api.setVisibility(own.id, 'private')
      await refused(other.editPost(own.id, { caption: 'x' }), 'not-found', 'my private lap, by another')
      await api.editPost(own.id, { vehicleClass: was.vehicleClass })
      ok(!(await other.recordBook(own.track.id))[0]!.classes.some((c) => c.lap.id === own.id), 'a private lap is ranked once it is edited')
    }
    // Progress, goals and rivals (WEB-119) are counted from the laps, so they follow the class too.
    const c0 = (await api.post(own.id)).vehicleClass, c1 = VEHICLE_CLASSES.find((c) => c !== c0)!, me = (await api.me())!, g = await api.setGoal({ trackId: own.track.id, vehicleClass: c1, timeS: secs(own.lapTimeS + 1) })
    const mine = await api.setGoal({ postId: own.id })
    await api.rival(like.author.handle)
    const told = async () => {
      const goals = await api.goals(), one = (id: string) => goals.find((x) => x.id === id)!, p = (await api.progress(me.handle)).filter((t) => t.track.id === own.track.id && t.laps.some((l) => l.id === own.id))
      const v = (await api.rivals())[0]!
      same(v, await api.versus(me.handle, like.author.handle), 'a rival, and the head-to-head')
      return [one(g.id).reached?.id, one(mine.id).lap?.id, one(mine.id).best?.id === own.id, (await api.post(own.id)).goal, p.map((t) => t.vehicleClass), v.tracks.filter((t) => t.a.id === own.id).map((t) => t.vehicleClass), (await every((c) => api.activity(c), 'activity')).filter((i) => i.kind === 'goal').map((i) => i.lap!.id)]
    }
    const faced = (c: VehicleClass) => (all.some((p) => p.author.id === like.author.id && p.track.id === own.track.id && p.vehicleClass === c && p.visibility === 'public') ? [c] : [null])
    await api.setVisibility(own.id, 'public')
    same(await told(), [undefined, own.id, true, mine.id, [c0], faced(c0), []], 'goals, progress and rivals before the class is changed')
    await api.editPost(own.id, { vehicleClass: c1 })
    const after = await told()
    same(after, [undefined, undefined, false, undefined, [c1], faced(c1), []], 'goals, progress and rivals with another class')
    const late = await sharing(api, like, secs(own.lapTimeS + 0.5), { vehicleClass: c0 })
    same((await api.goals()).find((x) => x.id === g.id)!.reached, undefined, 'a goal, with a lap of another class')
    await api.editPost(late.id, { vehicleClass: c1 })
    same([(await api.goals()).find((x) => x.id === g.id)!.reached?.id, (await every((c) => api.activity(c), 'activity')).filter((i) => i.kind === 'goal').map((i) => i.lap!.id)], [late.id, [late.id]], 'a goal reached by an edit')
    await api.editPost(late.id, { vehicleClass: c0 })
    same((await api.goals()).find((x) => x.id === g.id)!.reached, undefined, 'the edit taken back')
    return `caption, class and conditions; every rank, record and filter with them at once; a time, a trace and ${bad.length - 2} more refused; ${other ? "another's refused" : 'SKIP by another: the target cannot sign in as another'}`
  },

  // WEB-117. Answers, one's own words changed, one comment deleted and brought back, a comment liked.
  async 'a thread'(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id && p.commentCount)!, n = like.commentCount, len = like.trace.lengthM
    const top = await api.comment(like.id, 'the top'), a = await api.comment(like.id, 'an answer', undefined, undefined, top.id), b = await api.comment(like.id, 'to the answer', undefined, undefined, a.id), first = (await api.comments(like.id))[0]!
    same([top.replyTo, a.replyTo, b.replyTo, (await api.comment(like.id, 'to theirs', undefined, undefined, first.id)).replyTo], [undefined, top.id, top.id, first.id], 'what the answers answer: one level')
    const elsewhere = laps.find((p) => p.id !== like.id && p.author.id !== me.id)!
    await refused(api.comment(like.id, 'x', undefined, undefined, 'no-such-comment'), 'not-found', 'an answer to nothing')
    await refused(api.comment(elsewhere.id, 'x', undefined, undefined, top.id), 'invalid', 'an answer on another lap')
    await refused(api.comment(like.id, 'x', 5, undefined, top.id), 'invalid', 'an answer with a place')
    // One's own words.
    const at = await api.comment(like.id, 'here', len / 2), t0 = Date.now(), now = await api.editComment(at.id, '  not here  ')
    ok(now.editedAt! >= t0 && now.editedAt! <= Date.now(), `edited at ${now.editedAt}`)
    same({ ...now, editedAt: undefined }, { ...at, text: 'not here' }, 'editComment()')
    same((await target.open().comments(like.id)).find((c) => c.id === at.id), now, 'an edited comment, read again')
    same((await api.editComment(top.id, ' the top ')).editedAt, undefined, 'the same words again')
    for (const t of ['', '  ', 'x'.repeat(COMMENT_MAX + 1)]) await refused(api.editComment(at.id, t), 'invalid', `editing to ${t.length} characters`)
    await refused(api.editComment(first.id, 'x'), 'forbidden', "another's comment, edited")
    await refused(api.deleteComment(first.id), 'forbidden', "another's comment on another's lap, deleted")
    for (const f of [() => api.editComment('nope', 'x'), () => api.deleteComment('nope'), () => api.restoreComment('nope'), () => api.likeComment('nope'), () => api.restoreComment(first.id)]) await refused(f(), 'not-found', "no comment, or another's")
    same(await api.restoreComment(top.id), (await api.comments(like.id)).find((c) => c.id === top.id), 'one that stands, brought back')   // the undo asked again (SRV-87)
    // Liked: a state.
    same([await api.likeComment(first.id), await api.likeComment(first.id)], Array(2).fill({ likedByMe: true, likeCount: (first.likeCount ?? 0) + 1 }), 'likeComment()')
    same((await api.comments(like.id))[0], { ...first, likedByMe: true, likeCount: (first.likeCount ?? 0) + 1 }, 'a liked comment')
    await api.likeComment(first.id, false)
    same((await api.comments(like.id))[0], first, 'a like taken back')
    await api.likeComment(top.id)
    // Deleted with its answers, for everyone, and back as it was.
    const before = await api.comments(like.id), gone = [top.id, a.id, b.id], left = before.filter((c) => !gone.includes(c.id))
    same(before.length, n + 5, 'the comments')
    await api.deleteComment(top.id)
    for (const r of [api, target.open(), ...(target.as ? [target.as(like.author.handle)] : [])]) same([ids(await r.comments(like.id)), (await r.post(like.id)).commentCount, (await lapsOf(r)).find((p) => p.id === like.id)!.commentCount], [ids(left), left.length, left.length], 'a comment deleted, with its answers')
    for (const f of [() => api.deleteComment(top.id), () => api.editComment(a.id, 'x'), () => api.likeComment(a.id), () => api.comment(like.id, 'x', undefined, undefined, top.id), () => api.report('comment', first.id === top.id ? 'nope' : top.id, 'Spam')]) await refused(f(), 'not-found', 'something done to a deleted comment')
    if (target.as) await refused(target.as(like.author.handle).restoreComment(top.id), 'not-found', "another's delete, taken back")
    same(await api.restoreComment(top.id), before.find((c) => c.id === top.id), 'restoreComment()')
    same(await api.comments(like.id), before, 'the comments after an undo')
    // For good: after a minute nobody has the words any more.
    await api.deleteComment(top.id)
    let late = 'SKIP the minute after: the target cannot let time pass'
    if (target.later) {
      target.later(1000 * (UNDO_S + 1))
      await refused(api.restoreComment(top.id), 'not-found', 'an undo too late')
      same(ids(await api.comments(like.id)).filter((id) => !id.startsWith('~a.')), ids(left), 'the comments a minute later')   // a sample driver has answered by then (WEB-219)
      late = 'not after a minute'
      if (target.holds) {
        for (let i = 0; i < 40 && (await target.holds('to the answer')); i++) await new Promise((r) => setTimeout(r, 50))
        same([await target.holds('the top'), await target.holds('an answer'), await target.holds('not here')], [false, false, true], 'the words in storage, a minute later')
      }
    }
    if (!target.as) return `one level; edited and deleted only by who may; undone within ${UNDO_S} s, ${late} (SKIP others: the target cannot sign in as another)`
    // On my own lap: their comment is mine to delete, and not mine to change.
    const own = await sharing(api, like, secs(like.lapTimeS + 9)), [x, y] = await twoOthers(target, laps, me)
    const theirs = await x.api.comment(own.id, 'theirs'), under = await y.api.comment(own.id, 'under it', undefined, undefined, theirs.id)
    await x.api.likeComment(under.id)
    await refused(api.editComment(theirs.id, 'I said this'), 'forbidden', "another's comment on my lap, edited")
    await refused(y.api.deleteComment(theirs.id), 'forbidden', "another's comment on another's lap, deleted")
    await api.deleteComment(theirs.id)
    same([ids(await x.api.comments(own.id)), (await y.api.post(own.id)).commentCount], [[], 0], 'what I deleted on my lap, to others')
    await refused(x.api.restoreComment(theirs.id), 'not-found', 'my delete, taken back by its writer')
    await api.restoreComment(theirs.id)
    same((await api.comments(own.id)).map((c) => [c.id, c.likeCount]), [[theirs.id, undefined], [under.id, 1]], 'brought back')
    // Between the two of them: the answer goes with what it answers, for whoever does not see that.
    const third = laps.find((p) => ![me.id, x.user.id, y.user.id].includes(p.author.id))!.author, z = target.as(third.handle)
    await z.block(x.user.handle)
    same([ids(await z.comments(own.id)), (await z.post(own.id)).commentCount], [[], 0], 'an answer to somebody I blocked')
    same((await y.api.comments(own.id)).length, 2, 'the same, to others')
    await z.block(x.user.handle, false)
    // Closed to new words, it is closed to changed ones; a delete stays possible.
    await api.setPrivacy({ comments: 'nobody' })
    await refused(y.api.editComment(under.id, 'slipped in'), 'forbidden', 'a comment changed where nobody may comment')
    await refused(y.api.comment(own.id, 'x', undefined, undefined, theirs.id), 'forbidden', 'an answer where nobody may comment')
    await y.api.deleteComment(under.id)
    same(ids(await api.comments(own.id)), [theirs.id], 'deleted by its writer, on a closed lap')
    // And a lap that is closed takes all of it along.
    await api.setVisibility(own.id, 'private')
    for (const f of [() => x.api.editComment(theirs.id, 'x'), () => x.api.deleteComment(theirs.id), () => x.api.likeComment(theirs.id), () => y.api.restoreComment(under.id)]) await refused(f(), 'not-found', 'a comment on a lap they may not see')
    await agree(api, 'after')
    return `one level; edited by its writer alone, deleted by its writer or the lap's author, with its answers; undone within ${UNDO_S} s by who did it, ${late}; a hidden comment hides its answers`
  },

  // WEB-132. What was deleted comes back where it was, or is not brought back at all: a refused undo changes nothing.
  async 'an undo too late'(api, target) {
    if (!target.as) return 'SKIP: the target cannot sign in as another'
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id)!, [x, y] = await twoOthers(target, laps, me)
    const theirs = await sharing(x.api, like, secs(like.lapTimeS + 9)), there = async () => ids(await x.api.comments(theirs.id))
    // The lap was closed meanwhile.
    const mine = await api.comment(theirs.id, 'taken back')
    await api.deleteComment(mine.id)
    await x.api.setVisibility(theirs.id, 'private')
    await refused(api.restoreComment(mine.id), 'not-found', 'an undo on a lap they may not see')
    same(await there(), [], 'the lap, to its author, after an undo that was refused')
    await x.api.setVisibility(theirs.id, 'public')
    same(await there(), [], 'the lap, opened again')
    same((await api.restoreComment(mine.id)).id, mine.id, 'an undo, the lap open again')
    // What it answers was deleted meanwhile, by somebody else.
    const top = await y.api.comment(theirs.id, 'the top'), under = await api.comment(theirs.id, 'under it', undefined, undefined, top.id)
    await api.deleteComment(under.id)
    await y.api.deleteComment(top.id)
    await refused(api.restoreComment(under.id), 'not-found', 'an answer brought back to nothing')
    await y.api.restoreComment(top.id)
    same(await there(), [mine.id, top.id], 'after an undo that was refused, and one that was not')
    // Its lap's author blocked its writer meanwhile.
    await api.deleteComment(mine.id)
    await x.api.block(me.handle)
    await refused(api.restoreComment(mine.id), 'not-found', 'an undo on a lap of somebody who blocked me')
    await x.api.block(me.handle, false)
    same(await there(), [top.id], 'the lap, the block taken back')
    return 'refused when its lap was closed, its writer blocked or what it answers deleted meanwhile, and nothing changed by that'
  },

  // WEB-132. An answer to what an invented driver said goes for good with it (WEB-117: its words leave the store too).
  async 'words under a deleted sample comment'(api, target) {
    if (!target.othersReact || !target.later || !target.holds) return 'SKIP: the target has no other people, cannot let time pass or cannot show what it holds'
    const like = (await lapsOf(api))[0]!, own = [await sharing(api, like, secs(like.lapTimeS + 5)), ...(await shareMany(api, 6))]
    await target.othersReact()
    for (const p of own) {
      const c = (await api.comments(p.id))[0]
      if (!c) continue
      await api.comment(p.id, 'words under theirs', undefined, undefined, c.id)
      await api.deleteComment(c.id)
      target.later(1000 * (UNDO_S + 1))
      for (let i = 0; i < 40 && (await target.holds('words under theirs')); i++) { await api.comments(p.id); await new Promise((r) => setTimeout(r, 50)) }
      ok(!(await target.holds('words under theirs')), 'the answer is in storage a minute after what it answered was deleted')
      ok(!(await api.comments(p.id)).some((x) => x.id === c.id), 'the deleted comment came back')
      return 'gone from storage, and what was deleted stays so'
    }
    throw new Error('nobody commented on any of the laps')
  },

  // WEB-132. A lap a sample driver answers mine with goes when mine does, and what was done about it goes from the store too.
  async 'a lap answered and deleted'(api, target) {
    if (!target.answersGo) return 'SKIP: nobody here is made up: another driver\'s lap is theirs, and stays'
    if (!target.othersReact || !target.holds) return 'SKIP: the target has no other people, or cannot show what it holds'
    const before = new Set(ids(await lapsOf(api))), own = await shareMany(api, 8)
    for (const p of own) before.add(p.id)
    // At the record's pace somebody answers.
    for (const b of (await api.recordBook()).slice(0, 4)) before.add((await sharing(api, await api.post(b.classes[0]!.lap.id), secs(b.classes[0]!.lap.lapTimeS - 0.2))).id)
    await target.othersReact()
    // The sample's days go on meanwhile (WEB-331): what comes out with them answers nobody.
    const answer = (await lapsOf(api)).find((p) => !before.has(p.id) && !isLater(p.id))
    ok(answer, 'nobody answered with a lap of their own')
    await api.comment(answer.id, 'said of the answer')
    await api.like(answer.id)
    await api.save(answer.id)
    for (const p of (await mine(api))) await api.remove(p.id)
    await refused(api.post(answer.id), 'not-found', 'an answer to a lap that is gone')
    same(await target.holds('said of the answer') || (await target.holds(answer.id)), false, 'what was done about it, in storage')
    return 'a comment, a like and a place on the shelf go from storage with it'
  },

  // WEB-117. `@handle`: whom it names, to whom, and who is told. A lap somebody may not see is not told them by a mention.
  async mentions(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => p.author.id !== me.id)!, [u, v] = [...new Map(laps.filter((p) => p.author.id !== me.id && p.author.id !== like.author.id).map((p) => [p.author.id, p.author])).values()] as [User, User]
    const who = (c: { mentions?: { handle: string; user: { id: string } }[] }) => (c.mentions ?? []).map((m) => [m.handle, m.user.id])
    const c = await api.comment(like.id, `@${u.handle.toUpperCase()}, and (@${v.handle})! again @${u.handle}; <b>@${me.handle}</b> x@${v.handle} @@${v.handle} @no_such_driver @${u.handle}x`)
    same(who(c), [[u.handle, u.id], [v.handle, v.id], [me.handle, me.id]], 'who a comment names')
    same(c.mentions![0]!.user, { id: u.id, handle: u.handle, name: u.name }, 'one of them')
    same((await target.open().comments(like.id)).find((x) => x.id === c.id), c, 'read again')
    same(who(await api.editComment(c.id, `only @${v.handle}`)), [[v.handle, v.id]], 'after an edit')
    same((await api.editComment(c.id, 'nobody')).mentions, undefined, 'nobody named')
    const own = await sharing(api, like, secs(like.lapTimeS + 9), { caption: `with @${u.handle}` })
    same([who(own), who((await lapsOf(api)).find((p) => p.id === own.id)!), who(await api.editPost(own.id, { caption: `with @${v.handle}` })), who(await api.editPost(own.id, { conditions: 'Damp' }))], [[[u.handle, u.id]], [[u.handle, u.id]], [[v.handle, v.id]], [[v.handle, v.id]]], 'who a caption names')
    const crowd = [...new Map(laps.map((p) => [p.author.id, p.author.handle])).values()], many = await api.comment(like.id, crowd.map((h) => `@${h}`).join(' '))
    ok(crowd.length < 11 || many.mentions!.length === MENTIONS_MAX, `${many.mentions?.length} of ${crowd.length} named at once`)
    await api.deleteComment(many.id)
    // Whom to offer.
    const offer = async (t: string) => (await api.mentionable(t)).map((x) => x.id)
    ok((await offer(u.handle)).includes(u.id) && (await offer(u.name.slice(0, 3).toUpperCase())).length && !(await offer(me.handle)).includes(me.id), 'mentionable() by handle or name, and not myself')
    same([(await offer('zzzz_nobody')).length, (await offer('')).length > 0], [0, true], 'mentionable() of nobody and of anybody')
    await api.follow(v.handle)
    same((await offer(''))[0], v.id, 'whom I follow, first')
    await api.mute(v.handle)
    ok(!(await offer(v.handle)).includes(v.id), 'somebody muted is offered')
    await api.mute(v.handle, false)
    await api.block(u.handle)
    ok(!(await offer(u.handle)).includes(u.id), 'somebody blocked is offered')
    same((await api.comment(like.id, `@${u.handle}`)).mentions, undefined, 'somebody I blocked, named')
    await api.block(u.handle, false)
    if (!target.as) return 'found, in a comment and a caption (SKIP who is told: the target cannot sign in as another)'

    const U = target.as(u.handle), V = target.as(v.handle)
    const news = async (a: SocialApi) => (await every((cur) => a.activity(cur), 'activity')).filter((i) => i.kind === 'mention' || i.kind === 'reply').map((i) => [i.kind, i.who.id, i.lap!.id, i.text])
    for (const a of [api, U, V]) { await a.follow(me.handle, false).catch(() => {}); await a.seen(Date.now()) }
    const shut = await sharing(api, like, secs(like.lapTimeS + 8), { caption: `for @${u.handle}`, visibility: 'private' })
    const mine = await news(U)
    ok(!mine.some((i) => i[2] === shut.id), 'a private lap is told to whom it names')
    await api.comment(shut.id, `and here @${u.handle}`)
    same([await news(U), await U.unread()], [mine, 0], 'a comment on it, to whom it names')
    await api.setVisibility(shut.id, 'followers')
    same(await news(U), mine, 'a lap for followers, to one who is none')
    await U.follow(me.handle)
    same((await news(U)).filter((i) => i[2] === shut.id).map((i) => i[3]).sort(), [`and here @${u.handle}`, `for @${u.handle}`], 'to a follower')
    await api.setVisibility(shut.id, 'private')
    same(await news(U), mine, 'closed again')
    // On an open lap: one item for one comment, whatever it is.
    const hello = await api.comment(like.id, `hello @${u.handle}`), back = await U.comment(like.id, `back @${me.handle}`, undefined, undefined, hello.id)
    ok(flat((await news(U))[0]) === flat(['mention', me.id, like.id, hello.text]) && (await U.unread()) > 0, 'a mention is not told')
    same(await news(api), [['reply', u.id, like.id, back.text]], 'an answer that names me, once')
    same((await every((cur) => target.as!(like.author.handle).activity(cur), 'activity')).filter((i) => i.text === hello.text).map((i) => i.kind), ['comment'], 'to whose lap it is')
    const tells = await V.comment(like.id, `see @${me.handle}`)
    same((await news(api))[0], ['mention', v.id, like.id, tells.text], 'a mention of me')
    await V.editComment(tells.id, 'nothing')
    same((await news(api)).length, 1, 'taken out by an edit')
    await V.editComment(tells.id, `see @${me.handle} again`)
    await api.mute(v.handle)
    same((await news(api)).length, 1, 'by somebody muted')
    await api.mute(v.handle, false)
    same((await news(api)).length, 2, 'by somebody muted no more')
    await V.deleteComment(tells.id)
    same((await news(api)).length, 1, 'deleted')
    await V.restoreComment(tells.id)
    await V.comment(own.id, `on yours @${me.handle}`)
    same((await news(api)).filter((i) => i[2] === own.id), [], 'on my own lap it is a comment')
    // A block: no item, no name, no word of the other.
    await api.block(v.handle)
    same(await news(api), [['reply', u.id, like.id, back.text]], 'by somebody blocked')
    const byU = await U.comment(like.id, `@${v.handle} and @${me.handle}`)
    same([who((await api.comments(like.id)).find((x) => x.id === byU.id)!), who((await V.comments(like.id)).find((x) => x.id === byU.id)!), who(byU)], [[[me.handle, me.id]], [[v.handle, v.id]], [[v.handle, v.id], [me.handle, me.id]]], 'who is named, to either of the two and to a third')
    ok(!(await V.mentionable(me.handle)).some((x) => x.id === me.id) && !(await V.comment(like.id, `@${me.handle}`)).mentions, 'I am there for somebody I blocked')
    await api.block(v.handle, false)
    // Another handle: whom it meant is who it still means.
    const now = await api.updateMe({ handle: 'renamed_since', name: 'Renamed' })
    same((await U.comments(like.id)).find((x) => x.id === byU.id)!.mentions!.find((m) => m.user.id === me.id), { handle: me.handle, user: { id: me.id, handle: now.handle, name: now.name } }, 'a mention after its handle changed')
    same(who(await U.editComment(byU.id, `@${me.handle} still`)), [[me.handle, me.id]], 'the old handle, kept by an edit')
    return 'in a comment and a caption, by handle, at most ten; told to whom it names once, only on a lap they may see, not by somebody muted or blocked; a changed handle still leads to who was meant'
  },

  async activity(api, target) {
    if (!target.othersReact) return 'SKIP: the target has no other people'
    const me = (await api.me())!, laps = await lapsOf(api), all = () => every((c) => api.activity(c), 'activity'), about = (l: ActivityItem[]) => l.filter((i) => i.lap)
    await api.seen(Date.now())
    same([await api.unread(), about(await all()).length], [0, 0], 'nothing shared, everything read')
    const book = await api.recordBook(), own: LapPost[] = []
    for (const b of book.slice(0, 4)) own.push(await sharing(api, laps.find((p) => p.id === b.classes[0]!.lap.id)!, secs(b.classes[0]!.lap.lapTimeS - 0.2)))
    own.push(...(await shareMany(api, 8)))
    // What I do on my own laps is not news to me.
    await api.like(own[0]!.id)
    await api.comment(own[0]!.id, 'my own')
    same(about(await all()).length, 0, 'my own like and comment')
    const read = (await api.activity()).seenAt
    await target.othersReact()
    const items = await all(), first = await api.activity(), unread = await api.unread()
    ok(first.next, `${items.length} items are one page: nothing to page through`)
    items.forEach((i, k) => {
      ok(!k || i.at <= items[k - 1]!.at, `item ${i.id} is newer than the one before it`)
      ok(i.who.id !== me.id && ['like', 'comment', 'follow', 'beaten'].includes(i.kind) && !i.targetS, `item ${i.id} is my own doing, or of no kind`)
      ok(i.kind === 'follow' ? !i.lap : own.some((p) => flat(i.lap) === flat({ id: p.id, trackName: p.track.name, vehicleClass: p.vehicleClass, lapTimeS: p.lapTimeS })), `item ${i.id} is about another's lap`)
    })
    const now = await lapsOf(api), { steps } = told(now)
    for (const p of own) {
      const of = (kind: ActivityItem['kind']) => items.filter((i) => i.lap?.id === p.id && i.kind === kind), q = now.find((x) => x.id === p.id)!
      same(of('like').length, q.likeCount - (q.likedByMe ? 1 : 0), `the likes of ${p.id}`)
      same(of('comment').map((i) => [i.who.id, i.text, i.at]).reverse(), (await api.comments(p.id)).filter((c) => c.author.id !== me.id).map((c) => [c.author.id, c.text, c.createdAt]), `what was said of ${p.id}`)
      const line = steps.get(`${p.track.id}|${p.vehicleClass}`)!, k = line.findIndex((s) => s.id === p.id), by = k > 0 ? now.find((x) => x.id === line[k - 1]!.id)! : null
      same(of('beaten').map((i) => [i.by, i.who.id, i.at]), by && by.author.id !== me.id ? [[{ id: by.id, lapTimeS: by.lapTimeS }, by.author.id, by.createdAt]] : [], `the record of ${p.id}, lost`)
    }
    for (const kind of ['like', 'comment', 'follow', 'beaten']) ok(items.some((i) => i.kind === kind), `no '${kind}' among ${items.length} items`)
    same((await api.user(me.handle)).followers, items.filter((i) => i.kind === 'follow').length, 'my followers against the items')
    same([first.seenAt, unread], [read, items.filter((i) => i.at > read).length], 'read so far, and what is new')
    const mid = items[Math.floor(items.length / 2)]!.at
    await api.seen(mid)
    same([(await api.activity()).seenAt, await api.unread()], [mid, items.filter((i) => i.at > mid).length], 'read half way')
    await api.seen(mid - 1000)
    same([(await target.open().activity()).seenAt, await target.open().unread()], [mid, items.filter((i) => i.at > mid).length], 'an earlier time changes nothing, nor does a reload')
    await api.seen(items[0]!.at)
    same(await api.unread(), 0, 'all read')
    // The lap the cursor was cut at goes, and all that was done about it. (Who follows is left out: the sample drivers
    // who do are drawn lap by lap, and move when one goes.)
    const shown = [...first.items]
    let next: string | null = first.next
    while (next && !shown.at(-1)!.lap) { const p = await api.activity(next); shown.push(...p.items); next = p.next }
    const cut = shown.at(-1)!.lap?.id, stays = (i: ActivityItem) => i.lap!.id !== cut
    if (!cut || !next) throw new Error('no page ends with something done about a lap')
    await api.remove(cut)
    same(ids(about(await rest((c) => api.activity(c), next, 'activity'))), ids(about(items).filter((i) => stays(i) && !shown.some((x) => x.id === i.id))), 'the next page after the lap at the cursor was deleted')
    same(ids(about(await all())), ids(about(items).filter(stays)), 'after a lap was deleted')
    return `${items.length} items newest first, each one like, comment, follower or record that the laps show; read is a time that only moves on; a deleted lap takes its own, at the cursor too`
  },

  async search(api) {
    const everyone = await api.search(''), laps = await lapsOf(api)
    same(sorted(everyone.tracks.map((t) => t.track.id)), sorted(ids(await api.tracks())), 'an empty question, its tracks')
    ok([...new Set(laps.map((p) => p.author.id))].every((a) => everyone.drivers.some((d) => d.user.id === a)), 'an empty question leaves a driver out')
    for (const d of everyone.drivers) same(await api.user(d.user.handle), d, `user(${d.user.handle}) against the search's`)
    for (const t of everyone.tracks) same(await api.track(t.track.id), t, `track(${t.track.id}) against the search's`)
    const u = laps.find((p) => p.author.name.includes(' '))!.author, track = everyone.tracks[0]!.track, marks = (s: string) => [...s].map((c) => c + '\u0301').join('')
    const finds = async (q: string, what: 'drivers' | 'tracks', id: string) => ok((await api.search(q))[what].some((x) => ('user' in x ? x.user.id : x.track.id) === id), `search(${q}) does not find ${id}`)
    for (const q of [u.name, u.name.toUpperCase(), u.name.split(' ')[1]!, u.name.slice(2, 6), u.handle, ` ${u.name} `, marks(u.name)]) await finds(q, 'drivers', u.id)
    for (const q of [track.name, track.name.toLowerCase(), track.country, marks(track.name)]) await finds(q, 'tracks', track.id)
    const fresh = [await sharing(api, laps[0]!, 50, { track: { name: 'Köln Ärena' } }), await sharing(api, laps[0]!, 50, { track: { name: 'Zarena' } }), await sharing(api, laps[0]!, 50, { track: { name: 'Arena West' } })]
    same((await api.search('ARENA')).tracks.map((t) => t.track.id), [fresh[2]!, fresh[0]!, fresh[1]!].map((p) => p.track.id), 'a word that begins so before one inside a word, then by name')
    same(await api.search('qqqq'), { drivers: [], tracks: [] }, 'nothing to find')
    return `${everyone.drivers.length} drivers and ${everyone.tracks.length} tracks, each as its own page has it; without capitals or accents; the start of a word first`
  },

  async profile(api, target) {
    const me = (await api.me())!, own = (await shareMany(api, 1))[0]!, said = await api.comment(own.id, 'mine'), prof = await api.user(me.handle)
    same([prof.isMe, prof.following, prof.stats.laps], [true, false, 1], 'my own page')
    const now = await api.updateMe({ handle: ' @New_Name ', name: '  A New Name ', bio: ' fast ' })
    same([now.id, now.handle, now.name, now.bio, now.avatarSeed], [me.id, 'new_name', 'A New Name', 'fast', me.avatarSeed], 'updateMe()')
    // WEB-162: signs nobody sees, or that turn the text around them, are kept in no name, however it came in.
    const hid = await api.updateMe({ handle: 'new_name', name: 'A\u202e New\u200b Name', bio: '\u2066fast', kart: 'Kart\u200b 7' })
    same([hid.name, hid.bio, hid.kart], ['A New Name', 'fast', 'Kart 7'], 'a profile with hidden signs')
    await refused(api.updateMe({ handle: 'new_name', name: '\u200b\u2060' }), 'invalid', 'a name nobody sees')
    await api.updateMe({ handle: 'new_name', name: 'A New Name', bio: 'fast', kart: '' })
    const typed = await api.share({ ...await draftOf(api, own, 50), track: { name: 'Hid\u200bden \u202eLoop' }, caption: 'dry\u202e line' })
    same([typed.track.name, typed.caption], ['Hidden Loop', 'dry line'], 'a lap shared with hidden signs')
    await refused(api.share({ ...await draftOf(api, own, 50), track: { name: '\u200b' } }), 'invalid', 'a track nobody can read')
    same((await api.renameTrack(typed.track.id, 'Plain\u200b Loop')).name, 'Plain Loop', 'renameTrack() with hidden signs')
    await refused(api.renameTrack(typed.track.id, '\u2060'), 'invalid', 'a new name nobody sees')
    await api.remove(typed.id)
    for (const u of [await api.me(), await target.open().me(), (await api.post(own.id)).author, (await api.comments(own.id)).find((c) => c.id === said.id)?.author, (await api.user('new_name')).user, (await mine(api))[0]?.author]) same(u, now, 'my name, wherever it stands')
    await refused(api.user(me.handle), 'not-found', 'the handle I had')
    same((await api.updateMe({ handle: 'new_name', name: 'Other' })).bio, 'fast', 'a bio not given stays')
    same((await api.updateMe({ handle: 'new_name', name: 'Other', bio: '' })).bio, '', 'an empty bio is one')
    const other = (await lapsOf(api)).find((p) => p.author.id !== me.id)!.author
    // WEB-109: colour, home track, class, kart; one left out stays
    const home = (await api.tracks())[0]!, set = { avatarSeed: 200, homeTrackId: home.id, vehicleClass: 'Shifter' as const, kart: `  ${'k'.repeat(KART_MAX + 5)}` }
    const full = await api.updateMe({ handle: 'new_name', name: 'Other', ...set }), of = (u: typeof full) => [u.avatarSeed, u.homeTrackId, u.vehicleClass, u.kart]
    same(of(full), [200, home.id, 'Shifter', 'k'.repeat(KART_MAX)], 'the fields of a profile')
    same(of(await api.updateMe({ handle: 'new_name', name: 'Other' })), of(full), 'fields not given stay')
    const page = await target.open().user('new_name')
    same([page.homeTrack, of(page.user)], [{ id: home.id, name: home.name }, of(full)], 'the profile\'s page')
    const none = await api.updateMe({ handle: 'new_name', name: 'Other', homeTrackId: null, vehicleClass: null, kart: '' })
    same([none.homeTrackId, none.vehicleClass, none.kart || null, (await api.user('new_name')).homeTrack], [null, null, null, null], 'fields taken back')
    await refused(api.updateMe({ handle: 'new_name', name: 'X', homeTrackId: 'no-such-track' }), 'not-found', 'a home track there is not')
    await refused(api.updateMe({ handle: 'new_name', name: 'X', vehicleClass: 'Rocket' as VehicleClass }), 'invalid', 'a class there is not')
    await refused(api.updateMe({ handle: 'new_name', name: 'X', avatarSeed: NaN }), 'invalid', 'a colour that is no number')
    await refused(api.updateMe({ handle: other.handle, name: 'X' }), 'taken', 'another\'s handle')
    await refused(api.updateMe({ handle: other.handle.toUpperCase(), name: 'X' }), 'taken', 'another\'s handle in capitals')
    for (const handle of ['', 'a', 'x'.repeat(21), 'no spaces', 'é_é']) await refused(api.updateMe({ handle, name: 'X' }), 'invalid', `the handle '${handle}'`)
    await refused(api.updateMe({ handle: 'fine', name: '  ' }), 'invalid', 'no name')
    same((await api.me())?.handle, 'new_name', 'after eight refusals')
    for (const f of [api.user, api.userLaps, api.userFront]) await refused(f('no_such_driver'), 'not-found', 'nobody\'s page')
    return 'a handle is trimmed, lower case, its own and one\'s only; a new name is on my laps and comments at once'
  },

  // WEB-120. The corners of a lap marked as tried: the reader's alone, and the laps they are marked on.
  async 'learning a lap'(api, target) {
    const laps = await lapsOf(api), me = (await api.me())!, [a, b, c] = laps.filter((p) => p.author.id !== me.id) as [LapPost, LapPost, LapPost]
    const list = async (r: SocialApi) => { const out: { id: string; tried: number[]; of: number }[] = []; await every(async (q) => { const p = await r.lessons(q); out.push(...p.items.map((l) => ({ id: l.post.id, tried: l.tried, of: l.of }))); return { items: p.items.map((l) => l.post), next: p.next } }, 'lessons'); return out }
    same([await api.lesson(a.id), await list(api)], [{ tried: [], of: 0 }, []], 'before anything is marked')
    const gap = () => new Promise((done) => setTimeout(done, 5))   // two marks of one millisecond have no order
    same(await api.tryCorner(a.id, 10, 12), { tried: [10], of: 12 }, 'one marked')
    same(await api.tryCorner(a.id, 2, 12), { tried: [2, 10], of: 12 }, 'two: by number, not as text')
    await gap()
    same(await api.tryCorner(b.id, 1, 9), { tried: [1], of: 9 }, 'another lap\'s')
    await gap()
    same(await api.tryCorner(a.id, 2, 12), { tried: [2, 10], of: 12 }, 'marked again')
    same(await list(api), [{ id: b.id, tried: [1], of: 9 }, { id: a.id, tried: [2, 10], of: 12 }], 'the last newly marked first; marked again it keeps its place')
    { const bare = (p: LapPost) => ({ ...p, media: p.media && { ...p.media, video: null } }); same(bare((await api.lessons()).items[0]!.post), bare(await api.post(b.id)), 'its lap') }   // a list has no figures of a sample's video
    await Promise.all([3, 4, 5].map((n) => api.tryCorner(c.id, n, 9)))
    same((await api.lesson(c.id)).tried, [3, 4, 5], 'three at once')
    same([await api.tryCorner(b.id, 1, 9, false), await api.tryCorner(b.id, 1, 9, false)], [{ tried: [], of: 0 }, { tried: [], of: 0 }], 'taken back, twice')
    same((await list(api)).map((l) => l.id), [c.id, a.id], 'a lap with none marked is not being learned from')
    for (const [n, of] of [[0, 9], [10, 9], [1.5, 9], [-1, 9], [NaN, 9], [1, 0], [1, CORNERS_MAX + 1], [1, 9.5]] as const) await refused(api.tryCorner(a.id, n, of), 'invalid', `corner ${n} of ${of}`)
    await refused(api.lesson('no-such-lap'), 'not-found', 'no lap')
    await refused(api.tryCorner('no-such-lap', 1, 9), 'not-found', 'a corner of no lap')
    { const bare = (p: LapPost) => ({ ...p, media: p.media && { ...p.media, video: null } }); same(bare(await api.post(a.id)), bare(a), 'the lap itself, marked') }
    await api.block(a.author.handle)
    ok(!(await list(api)).some((l) => l.id === a.id), 'the lap of a driver I blocked is listed')
    await refused(api.lesson(a.id), 'not-found', 'a blocked driver\'s lap')
    await api.block(a.author.handle, false)
    same((await list(api)).map((l) => l.id), [c.id, a.id], 'unblocked, it is back')
    for (const p of laps.filter((q) => q.id !== a.id).slice(0, 26)) await api.tryCorner(p.id, 1, 9)
    ok((await list(api)).length >= 27, 'the pages of many')
    const other = target.as && (await twoOthers(target, laps, me))[0]
    if (other) same([await list(other.api), await other.api.lesson(a.id)], [[], { tried: [], of: 0 }], 'what I marked, to another')
    return `marked, twice and three at once, taken back, by number and paged; ${other ? 'nobody else\'s to see' : 'SKIP what another sees'}; a blocked driver\'s lap goes and comes back`
  },

  async 'signed out'(api, target) {
    const p = (await shareMany(api, 1))[0]!, me = (await api.me())!, other = (await lapsOf(api)).find((q) => q.author.id !== me.id)!
    await api.follow(other.author.handle)
    await api.save(other.id)
    const words = await api.comment(other.id, 'mine')
    await api.tryCorner(other.id, 3, 9)
    await api.rival(other.author.handle)
    const goal = await api.setGoal({ postId: other.id }), club = await api.makeClub({ name: 'Left alone' }), cup = await api.makeChallenge({ title: 'Cup', trackId: other.track.id, vehicleClass: other.vehicleClass, endsAt: Date.now() + DAY })
    await api.signOut()
    same([(await api.club(club.id)).mine, (await api.challenge(cup.id)).mine, (await api.post(p.id)).mine, await api.hiddenGroups()], [undefined, undefined, undefined, { clubs: [], challenges: [] }], 'what I made, signed out')
    same([await api.me(), await target.open().me()], [null, null], 'me() signed out')
    const draft = await draftOf(api, other, 50)
    for (const [what, f] of Object.entries({ like: () => api.like(other.id), unlike: () => api.like(other.id, false), save: () => api.save(other.id), tryCorner: () => api.tryCorner(other.id, 1, 9), follow: () => api.follow(other.author.handle), comment: () => api.comment(other.id, 'hi'), share: () => api.share(draft), remove: () => api.remove(p.id), removeAll: () => api.removeAll(), setVisibility: () => api.setVisibility(p.id, 'private'), mute: () => api.mute(other.author.handle), block: () => api.block(other.author.handle), rival: () => api.rival(other.author.handle), setGoal: () => api.setGoal({ postId: other.id }), dropGoal: () => api.dropGoal(goal.id), standing: () => api.standing(p.id),
      report: () => api.report('lap', other.id, 'Spam'), unreport: () => api.unreport('x'), editClub: () => api.editClub(club.id, { about: 'x' }), closeClub: () => api.closeClub(club.id), editChallenge: () => api.editChallenge(cup.id, { title: 'x' }), closeChallenge: () => api.closeChallenge(cup.id), hideGroup: () => api.hideGroup('club', club.id), setPrivacy: () => api.setPrivacy({ comments: 'nobody' }), updateMe: () => api.updateMe({ handle: 'by_the_back', name: 'X' }) })) await refused(f(), 'signed-out', `${what}() signed out`)
    for (const [what, f] of Object.entries({ editPost: () => api.editPost(p.id, { caption: 'x' }), editComment: () => api.editComment(words.id, 'x'), deleteComment: () => api.deleteComment(words.id), restoreComment: () => api.restoreComment(words.id), likeComment: () => api.likeComment(words.id) })) await refused(f(), 'signed-out', `${what}() signed out`)
    same(await api.mentionable(''), [], 'mentionable() signed out')
    same([await api.me(), await api.hidden(), await api.reports(), await api.privacy()], [null, { muted: [], blocked: [] }, [], { visibility: 'public', comments: 'everyone' }], 'updateMe() signed in, or what is mine is told')
    same([(await api.feed(null, { scope: 'following' })).items, (await api.saved()).items, (await api.activity()).items, await api.unread(), await api.myLaps(p.track.id), await api.learnFrom(), await api.learnFrom(p.id)], [[], [], [], 0, [], null, null], 'what is mine, signed out')
    same([await api.goals(), await api.rivals(), (await api.post(other.id)).goal, (await api.user(other.author.handle)).rival], [[], [], undefined, undefined], 'my goals and rivals, signed out')
    same([(await api.lessons()).items, await api.lesson(other.id)], [[], { tried: [], of: 0 }], 'what I marked, signed out')
    ok((await lapsOf(api)).some((q) => q.id === other.id) && (await api.post(other.id)) && (await api.leaderboard(other.track.id)).length && (await api.user(other.author.handle)), 'signed out there is nothing to read')
    // A card links to its driver, whoever is reading.
    for (const a of new Map((await lapsOf(api)).map((q) => [q.author.id, q.author])).values()) same([(await api.user(a.handle)).user.id, (await api.user(a.handle)).isMe], [a.id, false], `the page of @${a.handle}, signed out`)
    const back = await api.signIn({ handle: 'back_again', name: 'Back' })
    same([await api.me(), (await api.post(p.id)).author, ids((await api.saved()).items), ids(await api.goals()), (await api.rivals()).length], [back, back, [other.id], [goal.id], 1], 'signed in again')
    same(await api.lesson(other.id), { tried: [3], of: 9 }, 'what I marked, signed in again')
    await refused(api.signIn({ handle: other.author.handle, name: 'X' }), 'taken', 'signing in as another')
    return 'everything can be read, nothing written, nothing is mine; signed in again it is all there'
  },

  async share(api, target) {
    const laps = await lapsOf(api), like = laps[0]!, draft = await draftOf(api, like, 41.2345, { caption: `  ${'c'.repeat(CAPTION_MAX + 5)}`, conditions: 'Wet', visibility: 'followers' }), copy = flat(draft), t0 = Date.now()
    const p = await api.share(draft), me = (await api.me())!
    ok(flat(draft) === copy, 'share() changed what it was given')
    same([p.author, p.track, p.lapTimeS, p.caption.trim().length <= CAPTION_MAX && p.caption.startsWith('ccc'), p.vehicleClass, p.conditions, p.visibility, p.likeCount, p.commentCount, p.likedByMe, !!p.savedByMe],
      [me, like.track, Math.round(41.2345 * 1000) / 1000, true, like.vehicleClass, 'Wet', 'followers', 0, 0, false, false], 'what was shared')
    ok(p.createdAt >= t0 && p.createdAt <= Date.now(), 'shared at another time')
    plain(p, 'the post')
    const good = await sharing(api, like, 41.234)
    lapHolds(good)
    same([(await api.feed()).items[0]!.id, await api.post(good.id), await target.open().post(good.id)], [good.id, good, good], 'the lap just shared: first in the feed, and as its author was answered')
    // To the millisecond, as its time is: a server may end the clock with the lap.
    const ends = ({ t, ...f }: LapTelemetry) => ({ ...f, t: [...t.slice(0, -1), secs(t.at(-1)!)] })
    same(ends(await api.telemetry(p.id)), ends(draft.telemetry), 'its telemetry')
    const bare = await sharing(api, like, 42, { telemetry: undefined })
    same(await api.telemetry(bare.id), bare.trace, 'the telemetry of a lap shared without')

    const named = await sharing(api, like, 43, { track: { name: '  Old Quarry ' } }), t = (await api.track(named.track.id)).track, again = await sharing(api, like, 44, { track: { name: 'old quarry' } })
    same([t.name, Math.abs(t.lengthM - like.trace.lengthM) <= 1, t.outline.length > 2, again.track.id], ['Old Quarry', true, true, t.id], 'a new track, and its name given again')
    same((await sharing(api, like, 45, { track: { name: like.track.name.toUpperCase() } })).track.id, like.track.id, 'the name of a track there is')
    await agree(api, 'after six laps')

    const n = (await lapsOf(api)).length, tracks = (await api.tracks()).length, d = await draftOf(api, like, 40), cut = d.trace.t.slice(1)
    const wrong: [string, ShareDraft, SocialErrorCode][] = [
      ['a track there is not', { ...d, track: { id: 'no-such-track' } }, 'not-found'], ['a track without a name', { ...d, track: { name: '  ' } }, 'invalid'],
      ['no time', { ...d, lapTimeS: 0 }, 'invalid'], ['a time that is no number', { ...d, lapTimeS: NaN }, 'invalid'],
      ...(['speed', 'x', 'y'] as const).map((k): [string, ShareDraft, SocialErrorCode] => [`${k} cut short`, { ...d, trace: { ...d.trace, [k]: cut } }, 'invalid']),
      ['no samples', { ...d, trace: { ...d.trace, t: [], speed: [], x: [], y: [] } }, 'invalid'], ['telemetry cut short', { ...d, telemetry: { ...d.telemetry, speed: cut } }, 'invalid'],
      ['g cut short', { ...d, telemetry: { ...d.telemetry, g: { across: cut, along: cut, source: 'gps' } } }, 'invalid'],
      ['a class there is not', { ...d, vehicleClass: 'Rocket' as VehicleClass, track: { name: 'Left Behind' } }, 'invalid'], ['weather there is not', { ...d, conditions: 'Snow' as 'Wet' }, 'invalid'], ['a reader there is not', { ...d, visibility: 'all' as 'public' }, 'invalid'],
      // WEB-111: a time the telemetry does not show, and anything the contract does not name
      ...([['a time that is not its trace\'s last', { lapTimeS: 39.9 }], ['a time that is not its telemetry\'s last', { telemetry: { ...d.telemetry, t: d.telemetry.t.map((v) => v * 0.9) } }],
        ['a clock that goes back', { trace: { ...d.trace, t: d.trace.t.map((v, i, a) => (i === 50 ? a[40]! : v)) } }], ['a clock that starts late', { trace: { ...d.trace, t: d.trace.t.map((v, i) => (i ? v : 0.01)) } }],
        ['a sample that is no number', { trace: { ...d.trace, x: d.trace.x.map((v, i) => (i === 7 ? NaN : v)) } }], ['no length', { trace: { ...d.trace, lengthM: 0 } }], ['a top speed it never had', { trace: { ...d.trace, maxSpeed: 99 } }],
        ['a place in its trace', { trace: { ...d.trace, lat: 46.1, lon: 7.2 } as LapTrace }], ['a file in its telemetry', { telemetry: { ...d.telemetry, file: 'GX01.MP4' } as LapTelemetry }],
        ['more in its g', { telemetry: { ...d.telemetry, g: { across: d.telemetry.t, along: d.telemetry.t, source: 'gps', at: 1 } as LapTelemetry['g'] } }],
        ['a line about somewhere else', { trace: { ...d.trace, x: d.trace.x.map((v) => v + 500) } }], ['a trace that is none', { trace: null as unknown as LapTrace }]] as [string, Partial<ShareDraft>][]).map(([what, x]): [string, ShareDraft, SocialErrorCode] => [what, { ...d, ...x }, 'invalid']),
    ]
    for (const [what, x, code] of wrong) await refused(api.share(x), code, `a lap with ${what}`)
    same([(await lapsOf(api)).length, (await api.tracks()).length], [n, tracks], 'laps and tracks after the refusals')
    await refused(api.track('no-such-track'), 'not-found', 'track() of no track')
    return `as it was given, at the top of the feed, its telemetry whole; a track named again is the same one; ${wrong.length} refused, and nothing of them kept`
  },

  // WEB-109. A session is its best lap's post with the laps of the day beside it: whatever is asked of a lap holds for it.
  async 'a session'(api, target) {
    const like = (await lapsOf(api)).find((p) => !p.session)!, day: SessionLaps = { bestN: 4, laps: [{ n: 1, timeS: 45.5, sectorsS: [15.1, 15.2, 15.2] }, { n: 2, timeS: 41.0004, off: true }, { n: 4, timeS: 42.5, sectorsS: [14, 14.25, 14.25] }] }
    const kept = { ...day, laps: day.laps.map((l) => ({ ...l, timeS: ms(l.timeS) / 1000 })) }
    const p = await sharing(api, like, 42.5, { session: { ...day, laps: day.laps.map((l) => ({ ...l, at: 1, file: 'GX01.MP4' })) } as SessionLaps })
    same(p.session, kept, 'the session as it was shared, times to the ms and nothing more')
    plain(p, 'the session')
    lapHolds(p)
    const lists: [string, LapPost | undefined][] = [['post()', await api.post(p.id)], ['the feed', (await lapsOf(api)).find((q) => q.id === p.id)], ['trackLaps', (await every((c) => api.trackLaps(p.track.id, c), 'trackLaps')).find((q) => q.id === p.id)],
      ['myLaps', (await api.myLaps(p.track.id)).find((q) => q.id === p.id)], ['a second client', await target.open().post(p.id)]]
    for (const [what, q] of lists) same(q?.session, kept, `the session in ${what}`)
    same((await sharing(api, like, 43)).session, undefined, 'the session of a lap shared alone')
    await agree(api, 'after a session')
    const n = (await lapsOf(api)).length, with_ = (x: Partial<SessionLaps>) => ({ session: { ...day, ...x } })
    const wrong: [string, Partial<ShareDraft>][] = [['one lap', with_({ laps: day.laps.slice(2) })], ['a best lap that is not there', with_({ bestN: 3 })], ['a best lap of another time', with_({ bestN: 1 })],
      ['laps out of order', with_({ laps: [...day.laps].reverse() })], ['a lap twice', with_({ laps: [...day.laps, day.laps[2]!] })], ['a lap without a time', with_({ laps: [{ n: 1, timeS: 0 }, day.laps[2]!] })],
      ['thirds that are not the lap', with_({ laps: [{ n: 1, timeS: 45, sectorsS: [15, 15, 14] }, day.laps[2]!] })],
      ['too many laps', with_({ laps: Array.from({ length: SESSION_LAPS_MAX + 1 }, (_, i) => ({ n: i + 1, timeS: i === 3 ? 42.5 : 50 })) })]]
    for (const [what, more] of wrong) await refused(sharing(api, like, 42.5, more), 'invalid', `a session with ${what}`)
    same((await lapsOf(api)).length, n, 'laps after the refusals')
    await api.remove(p.id)
    await refused(api.post(p.id), 'not-found', 'a session, deleted')
    return `the same in ${lists.length} answers, its lap in every record and count; ${wrong.length} refused`
  },

  async 'a track\'s name'(api, target) {
    const like = (await lapsOf(api))[0]!, own = await sharing(api, like, 43, { track: { name: 'In Haste' } }), id = own.track.id
    same([(await api.track(id)).mine, !!(await api.track(like.track.id)).mine], [true, false], 'whose tracks they are')
    const t = await api.renameTrack(id, '  Old Quarry ')
    same([t.id, t.name, (await api.post(own.id)).track.name, (await target.open().track(id)).track], [id, 'Old Quarry', 'Old Quarry', t], 'the new name, on the lap and for a second client')
    same((await api.renameTrack(id, 'OLD quarry')).name, 'OLD quarry', 'its own name in other capitals')
    await refused(api.renameTrack(id, like.track.name.toUpperCase()), 'taken', 'the name of another track')
    await refused(api.renameTrack(id, '  '), 'invalid', 'no name')
    await refused(api.renameTrack(like.track.id, 'Mine Now'), 'forbidden', 'a track somebody else added')
    await refused(api.renameTrack('no-such-track', 'X'), 'not-found', 'a track there is not')
    await agree(api, 'after a track was renamed')
    await api.signOut()
    await refused(api.renameTrack(id, 'X'), 'signed-out', 'renameTrack() signed out')
    return 'renamed by who added it, on its laps at once; four refused, and one signed out'
  },

  // WEB-115. A lap handed over whole: out of one reader's hands and into another's, who here is the same one with the lap deleted.
  // WEB-181. Said by whoever shares it, kept, sent along in a file; ranked nowhere, and nobody's record, best, goal or progress.
  async 'a lap of the demo'(api, target) {
    const me = (await api.me())!, like = (await api.records())[0]!, { track: { id: trackId }, vehicleClass } = like, at = (s: number) => secs(like.lapTimeS + s)
    const mineFirst = await sharing(api, like, at(9)), goal = await api.setGoal({ trackId, vehicleClass, timeS: at(8) }), records = (await api.user(me.handle)).stats.records
    const p = await sharing(api, like, at(-5), { demo: true }), real = await sharing(api, like, at(8.5)), read = await target.open().post(p.id)
    same([p.demo, read.demo, real.demo, p.honour, p.toRecordS], [true, true, undefined, undefined, undefined], 'a lap of the demo as it is read')
    for (const [what, there] of Object.entries(await rankedAt(api, like, me.handle, like.author.handle))) ok(!there.includes(p.id), `a lap of the demo is in ${what}`)
    const s = await api.standing(real.id), own = (await api.goals()).find((g) => g.id === goal.id)!
    same([s.best?.id, s.record?.id, (await api.standing(p.id)).rank], [mineFirst.id, like.id, null], 'my best before a lap, the record, and the place of a lap of the demo')
    same([own.reached, own.best?.id, (await api.user(me.handle)).stats.records], [undefined, real.id, records], 'a goal and my records after it')
    ok((await api.progress(me.handle)).every((t) => t.laps.every((l) => l.id !== p.id)), 'a lap of the demo is progress')
    ok(ids(await api.myLaps(trackId)).includes(p.id) && ids(await lapsOf(api)).includes(p.id), 'a lap of the demo is not among my laps')
    const { lap } = await api.exportPost(p.id)
    same([lap.demo, 'demo' in (await api.exportPost(real.id)).lap], [true, false], 'in a file')
    await api.remove(p.id)
    same((await api.importPost(lap)).post.demo, true, 'out of a file')
    return 'read, ranked, best, goal, progress and in a file'
  },
  async 'a lap from a file'(api, target) {
    await api.updateMe({ handle: 'anna', name: 'Anna Ek', avatarSeed: 200, bio: 'mine to say', kart: 'also mine' })
    const like = (await lapsOf(api)).find((p) => !p.session)!, day: SessionLaps = { bestN: 2, laps: [{ n: 1, timeS: 45.5, sectorsS: [15.1, 15.2, 15.2] }, { n: 2, timeS: 42.5 }, { n: 3, timeS: 60, off: true }] }
    const bare = await sharing(api, like, 42.5, { track: { name: 'Old Quarry' }, caption: 'late & <3 it', visibility: 'followers', conditions: 'Damp', session: day, video: true })
    ok(!(await api.exportPost(bare.id)).clip, 'a clip before there is one')
    const figures = { ...FILM, bytes: film().length, t: bare.trace.t.map((v) => (v / 42.5) * 1.9) }
    await api.setMedia(bare.id, { state: 'preparing', poster: new Blob([still()], { type: 'image/jpeg' }) })
    const own = await api.setMedia(bare.id, { state: 'ready', video: await target.clip(bare.id, film()), ...figures }), tele = await api.telemetry(own.id), track = (await api.track(own.track.id)).track
    const { clip, poster, lap } = await api.exportPost(own.id)
    plain(lap, 'exportPost()')
    const want: SharedLap = { author: { handle: 'anna', name: 'Anna Ek', avatarSeed: 200 }, track: { name: track.name, country: track.country, lengthM: track.lengthM, outline: track.outline }, lapTimeS: 42.5, sharedAt: own.createdAt,
      vehicleClass: own.vehicleClass, conditions: 'Damp', caption: 'late & <3 it', visibility: 'followers', sectorsS: own.sectorsS, trace: own.trace, telemetry: tele, session: own.session, clip: figures }
    same(lap, want, 'exportPost(): the lap and nothing more')
    const bytesOf = async (b?: Blob) => (b ? [...new Uint8Array(await b.arrayBuffer())].join() : 'nothing')
    same([await bytesOf(clip), await bytesOf(poster)], [film().join(), still().join()], 'its clip and its poster')
    const files = { clip: new Blob([film()], { type: 'video/mp4' }), poster: new Blob([still()], { type: 'image/jpeg' }) }, { clip: _, ...without } = lap
    const back = await api.importPost(lap, files)
    same([back.added, back.post.id], [false, own.id], 'my own lap, sent back to me')
    await refused(api.exportPost(like.id), 'forbidden', "another driver's lap as a file")
    await refused(api.exportPost('no-such-lap'), 'not-found', 'no lap as a file')

    await api.remove(own.id)
    const n = (await lapsOf(api)).length, first = await api.importPost(without), id = first.post.id
    same([first.added, first.post.media], [true, undefined], 'the lap without its clip')
    if (target.filesOf) { await api.importPost(without, { poster: files.poster }); same(await target.filesOf(id), [], 'a poster of no clip') }
    const second = await api.importPost(lap, files), again = await target.open().importPost(lap, files), p = await api.post(id)
    same([second.added, second.post.id, again.added, again.post.id, (await lapsOf(api)).length], [false, id, false, id, n + 1], 'the same lap again, with its clip, and again by a second client')
    for (const [what, q] of Object.entries({ 'the feed': (await lapsOf(api)).find((x) => x.id === id), importPost: second.post, 'a second client': await target.open().post(id) })) same([q?.source, q?.author, q?.media?.state], ['file', p.author, 'ready'], `the lap in ${what}`)
    const { author, createdAt, session, trace, sectorsS, lapTimeS, caption, visibility, conditions, vehicleClass } = p
    same([createdAt, session, trace, sectorsS, lapTimeS, caption, visibility, conditions, vehicleClass, await api.telemetry(id), p.track], [own.createdAt, own.session, own.trace, own.sectorsS, 42.5, own.caption, 'followers', 'Damp', own.vehicleClass, tele, own.track], 'every field of the lap')
    lapHolds(p)
    const { url, ...video } = p.media!.video!
    same([video, await bytesOf(await (await fetch(url)).blob()), await bytesOf(await (await fetch(p.media!.posterUrl!)).blob())], [figures, film().join(), still().join()], 'its clip, byte for byte')
    // Its driver is somebody here now, and not me, though the handle was mine.
    same([author.name, author.avatarSeed, author.handle === 'anna', author.bio], ['Anna Ek', 200, false, ''], 'its driver')
    // Where people have accounts a name in a file is none: no page, nobody to follow, mute or block (BACKEND.md, SRV-13).
    const friends = !target.needsAccount
    if (friends) {
      const who = await api.user(author.handle)
      same([who.isMe, who.stats.laps], [false, 1], 'the page of its driver')
      ok((await api.search('anna')).drivers.some((d) => d.user.id === author.id) && (await api.follow(author.handle)).following, 'its driver is not found, or not followed')
      same(ids(await lapsOf(api, { scope: 'following' })), [id], 'the laps of whom I follow')
      await refused(api.updateMe({ handle: author.handle, name: 'Me' }), 'taken', "a handle that is a friend's")
    } else {
      for (const f of [() => api.user(author.handle), () => api.follow(author.handle), () => api.block(author.handle)]) await refused(f(), 'not-found', 'somebody only a file names')
      ok(!(await api.search('anna')).drivers.some((d) => d.user.id === author.id), 'somebody only a file names is found')
      ok(author.byFile && author.id.startsWith('f:') && !HANDLE_RE.test(author.handle), 'somebody only a file names could be an account')
      // Somebody signs up under the very handle in the file (SRV-20): the lap is as it was, and nothing to them.
      if (target.as) {
        const anna = target.as('anna_ek_2'), said = lap.author.handle
        await api.updateMe({ handle: 'was_anna', name: 'Anna Ek' })
        const it = await anna.updateMe({ handle: said, name: 'Another Anna' })
        same([(await api.post(id)).author, it.handle, (await anna.user(said)).stats.laps, (await anna.activity()).items.length], [author, said, 0, 0], 'after somebody took the handle in the file')
        await refused(anna.post(id), 'not-found', 'my copy, to who took the handle in it')
        await anna.updateMe({ handle: 'anna_ek_2', name: 'Another Anna' })
        await api.updateMe({ handle: said, name: 'Anna Ek' })
      }
    }
    await refused(api.exportPost(id), 'forbidden', 'a lap from a file, as a file')
    await refused(api.setMedia(id, { state: 'failed', line: 'x' }), 'forbidden', 'a clip for a lap from a file')
    await api.like(id); await api.save(id); await api.comment(id, 'how?', 12)
    await agree(api, 'with a lap from a file', friends)

    // Another lap of the same friend; one of another circuit of the same name; one by somebody nobody has named.
    // By its line and clock a lap is one, whatever day it was sent (WEB-229): another lap has a clock of its own.
    const another = (k: number): SharedLap => ({ ...without, sharedAt: lap.sharedAt + 1000 * k, trace: { ...lap.trace, t: lap.trace.t.map((v, i) => (i === k ? v + 0.001 : v)) } })
    same((await api.importPost({ ...without, sharedAt: lap.sharedAt + 86_400_000 })).post.id, id, 'the same lap, sent on another day')
    const later = another(1), far = { ...later, sharedAt: lap.sharedAt + 2000, author: { ...lap.author, name: 'Anna Berg' }, track: { ...lap.track, name: 'OLD quarry', lengthM: 2 * track.lengthM, outline: track.outline.map(([x, y]): [number, number] => [2 * x, 2 * y]) }, telemetry: undefined, trace: { ...lap.trace, lengthM: 2 * lap.trace.lengthM, x: lap.trace.x.map((v) => 2 * v), y: lap.trace.y.map((v) => 2 * v) } }
    const more = [await api.importPost(later), await api.importPost(far), await api.importPost({ ...later, sharedAt: Date.now() + 9e6, author: { handle: 'you', name: 'You', avatarSeed: 7 } })].map((x) => x.post)
    same([more[0]!.author, more[0]!.track.id], [author, track.id], 'the same friend and the same track')
    ok(new Set([author.id, more[1]!.author.id, more[2]!.author.id]).size === 3 && new Set([author.handle, more[1]!.author.handle, more[2]!.author.handle, 'you']).size === 4 && more[2]!.author.name !== 'You', 'two drivers of one handle, or somebody who is "You"')
    ok(more[1]!.track.id !== track.id && more[1]!.track.name.toLowerCase() !== 'old quarry', 'another circuit of the same name is taken for this one')
    ok(more[2]!.createdAt <= Date.now(), 'a lap of tomorrow')

    // WEB-111: a copy of this reader's alone, public or not, and it ranks nowhere; its driver is muted, reported and blocked as any other.
    const other = (await lapsOf(api)).find((x) => !x.source && x.author.id !== author.id)!, copy = (await api.importPost({ ...another(3), visibility: 'public' })).post
    ok(ids(await every((c) => api.trackLaps(track.id, c), 'trackLaps')).includes(copy.id) && (await api.track(track.id)).laps > 1, 'a lap from a file is not on its track\'s page')
    for (const [where, l] of Object.entries(await rankedAt(api, copy, friends ? author.handle : (await api.me())!.handle, other.author.handle))) ok(!l.includes(copy.id), `${where} has a lap from a file`)
    same([copy.honour, await api.regulars(track.id), (await api.track(track.id)).record, friends ? (await api.user(author.handle)).stats.records : 0], [undefined, [], null, 0], 'what a lap from a file holds')
    await refused(api.setVisibility(copy.id, 'private'), 'forbidden', 'who sees a lap from a file')
    const reader = target.as?.(other.author.handle)
    if (reader) {
      for (const f of [() => reader.post(copy.id), () => reader.telemetry(copy.id), () => reader.comments(copy.id), () => reader.remove(copy.id)]) await refused(f(), 'not-found', 'my copy of a lap, by another reader')
      await refused(reader.user(author.handle), 'not-found', 'the driver of my copy, to another reader')
      ok(!(await agree(reader, 'to another reader')).some((x) => x.source) && !(await reader.search('')).drivers.some((d) => d.user.id === author.id), 'my copy of a lap is in another reader\'s lists')
    }
    if (friends) {
      same([(await api.report('driver', author.handle, 'Spam')).who?.id, (await api.report('lap', copy.id, 'Spam')).lap?.id], [author.id, copy.id], 'its driver and the lap, reported')
      await api.mute(author.handle)
      ok(!(await lapsOf(api)).some((x) => x.author.id === author.id) && (await api.post(copy.id)).id === copy.id, 'a friend muted')
      await api.mute(author.handle, false)
      same((await api.block(author.handle)).stats.laps, 0, 'a friend blocked')
      await refused(api.post(copy.id), 'not-found', 'a lap of a friend blocked')
      await refused(api.importPost(another(4)), 'forbidden', 'a lap by somebody blocked')
      same([ids((await api.hidden()).blocked), (await api.search('anna')).drivers.some((d) => d.user.id === author.id)], [[author.id], false], 'a friend blocked, in the lists')
      await api.block(author.handle, false)
      await api.follow(author.handle)
    }
    same([(await api.removeAll()).laps, (await api.post(copy.id)).id], [0, copy.id], 'everything I shared, deleted: a copy is not mine')
    await api.remove(copy.id)

    const before = [(await lapsOf(api)).length, (await api.tracks()).length], cut = trace.t.slice(1), at = (k: 'trace' | 'telemetry', x: object) => ({ [k]: { ...lap[k], ...x } }), swap = (v: number[], i: number, x: unknown) => v.map((y, j) => (j === i ? x : y))
    const wrong: Record<string, object> = {
      'no line': { trace: undefined }, 'a column cut short': at('trace', { x: cut }), 'words for numbers': at('trace', { speed: swap(trace.speed, 3, '9') }), 'a number that is none': at('trace', { y: swap(trace.y, 3, null) }), 'a place on the moon': at('trace', { x: swap(trace.x, 3, 4e8) }),
      'a clock that goes back': at('trace', { t: swap(trace.t, 9, 0.001) }), 'another lap time': { lapTimeS: 40 }, 'no lap time': { lapTimeS: 0 }, 'a million samples': at('trace', { t: Array(1e6).fill(0) }), 'telemetry of another lap': at('telemetry', { speed: tele.speed.map((v) => v + 3) }),
      'a million telemetry samples': at('telemetry', { t: Array(1e6).fill(0) }), 'a g-meter of nowhere': at('telemetry', { g: { across: [], along: [], source: 'x' } }),
      'too many laps': { session: { bestN: 1, laps: Array.from({ length: SESSION_LAPS_MAX + 1 }, (_, i) => ({ n: i + 1, timeS: 42.5 })) } }, 'a best lap of another time': { session: { ...day, bestN: 1 } }, 'laps that are not': { session: { bestN: 1, laps: [null, 3] } },
      'HTML in the caption': { caption: 'hi <img src=x onerror=alert(1)>' }, 'HTML in the name': { author: { ...lap.author, name: '<b>Anna</b>' } }, 'HTML in the track': { track: { ...lap.track, name: '<script>1</script>' } }, 'a caption too long': { caption: 'x'.repeat(CAPTION_MAX + 1) }, 'a path for a handle': { author: { ...lap.author, handle: '../../me' } },
      'no driver': { author: undefined }, 'no outline': { track: { ...lap.track, outline: [] } }, 'an outline of a million points': { track: { ...lap.track, outline: Array(1e6).fill([0, 0]) } }, 'a class there is not': { vehicleClass: 'Rocket' }, 'weather there is not': { conditions: 'Snow' }, 'no date': { sharedAt: 'today' },
    }
    const fresh = { ...lap, sharedAt: lap.sharedAt + 5000 }
    for (const [what, x] of Object.entries(wrong)) await refused(api.importPost({ ...fresh, clip: undefined, ...x } as SharedLap), 'invalid', `a file with ${what}`)
    await refused(api.importPost(null as unknown as SharedLap), 'invalid', 'a file with nothing')
    const text = new Blob([new Uint8Array(film().length).fill(65)])
    for (const [what, f] of Object.entries({ 'no clip, though it says so': {}, 'text for a clip': { clip: text }, 'a clip cut short': { clip: files.clip.slice(0, 900) }, 'text for a poster': { ...files, poster: text } })) await refused(api.importPost(fresh, f), 'invalid', `a file with ${what}`)
    await refused(api.importPost({ ...fresh, clip: { ...figures, width: 1280 } }, files), 'invalid', 'a clip of another size than it says')
    await refused(api.importPost({ ...fresh, clip: { ...figures, t: figures.t.map((v) => v + 60) } }, files), 'invalid', 'a clip its lap is not in')
    same([(await lapsOf(api)).length, (await api.tracks()).length], before, 'laps and tracks after the refusals')

    await api.signOut()
    if (target.needsAccount) {   // the copy is kept for somebody, and is there again once they are
      await refused(api.importPost(another(7)), 'signed-out', 'a lap opened signed out')
      await refused(api.post(id), 'not-found', 'my copy, signed out')
      await api.signIn({ handle: 'back_again', name: 'Back' })
    } else same((await api.importPost(another(7))).added, true, 'a lap opened signed out')
    if (target.filesOf) same((await target.filesOf(id)).length, 2, 'the files of the lap')
    await api.remove(id)
    await refused(api.post(id), 'not-found', 'a lap from a file, deleted')
    if (target.filesOf) same(await target.filesOf(id), [], 'the files of a deleted lap')
    same((await lapsOf(api)).filter((x) => x.media?.state === 'ready' && x.source).length, 0, 'clips left')
    return `out and in again, every field and byte the same; the same lap twice is one, and brings the clip it lacked; its driver a friend, never me; ${Object.keys(wrong).length + 7} refused, nothing kept; deleted with its clip${target.needsAccount ? '' : ', signed out too'}`
  },

  async 'a reload'(api, target) {
    const own = await shareMany(api, 2), other = (await lapsOf(api)).find((p) => !own.some((q) => q.id === p.id))!
    await api.updateMe({ handle: 'stays', name: 'Stays', bio: 'here' })
    await api.like(other.id)
    await api.save(own[0]!.id)
    await api.save(other.id)
    await api.tryCorner(other.id, 4, 9)
    await api.follow(other.author.handle)
    await api.comment(other.id, 'kept', 10)
    const all = async (a: SocialApi) => ({ me: await a.me(), feed: await lapsOf(a), following: ids(await lapsOf(a, { scope: 'following' })), saved: ids(await every((c) => a.saved(c), 'saved')), comments: await a.comments(other.id), lessons: (await a.lessons()).items,
      book: await a.recordBook(), pages: await a.trackPages(), unread: await a.unread(), author: await a.user(other.author.handle), telemetry: await a.telemetry(own[0]!.id) })
    const before = await all(api), after = await all(target.open())
    for (const k of Object.keys(before) as (keyof typeof before)[]) same(after[k], before[k], `after a reload, ${k}`)
    ok(before.saved.length === 2 && before.lessons.length === 1 && before.following.length && before.comments.some((c) => c.atM === 10), 'nothing was kept to begin with')
    return `${Object.keys(before).length} answers the same from a second client`
  },

  async 'older laps'(api, target) {
    if (!target.older) return 'SKIP: the target has no older shapes'
    const like = (await lapsOf(api)).find((p) => p.author.id !== 'me')!, { plain: old, filmed } = await target.older(like, like.author.id)
    const p = await api.post(old), film = await api.post(filmed)
    lapHolds(p)
    same([p.author.handle, p.likedByMe, p.likeCount, p.commentCount, !!p.savedByMe, p.media], ['old_hand', true, 1, 1, false, undefined], 'a lap of the first version')
    same(await api.telemetry(old), p.trace, 'its telemetry: the trace alone')
    same((await api.comments(old)).map((c) => [c.text, c.atM]), [['an old comment', undefined]], 'its comment')
    ok(film.media?.state === 'failed' && film.media.line, `a lap whose clip is gone: ${JSON.stringify(film.media)}`)
    ok((await api.user(like.author.handle)).following, 'whom the first version followed')
    ok(await api.unread() > 0, 'everything is read, though nothing was')
    await agree(api, 'with older laps')
    await api.save(old)
    await api.comment(old, 'and a new one', 5)
    await api.remove(old)
    await refused(api.post(old), 'not-found', 'an older lap, deleted')
    return 'laps, a comment, a like, a follow and a profile of the first version open, count and are deleted'
  },

  async 'storage off'(api, target) {
    if (!target.breakStorage) return 'SKIP: the target cannot break its storage'
    const own = await sharing(api, (await lapsOf(api))[0]!, 50, { video: true, track: { name: 'In Haste' } }), other = (await lapsOf(api)).find((p) => p.author.id !== own.author.id)!, draft = await draftOf(api, other, 50), sent = await sharing(api, other, 51), { lap: given } = await api.exportPost(sent.id)
    await api.remove(sent.id)   // or it is here already, and there is nothing to write
    const n = (await lapsOf(api)).length
    const words = await api.comment(other.id, 'mine'), gone = await api.comment(other.id, 'deleted')
    await api.deleteComment(gone.id)
    const club = await api.makeClub({ name: 'Kept' }), cup = await api.makeChallenge({ title: 'Cup', trackId: other.track.id, vehicleClass: other.vehicleClass, endsAt: Date.now() + DAY }), theirs = (await api.clubs()).find((c) => !c.mine)!
    target.breakStorage()
    for (const [what, f] of Object.entries({ like: () => api.like(other.id), save: () => api.save(other.id), tryCorner: () => api.tryCorner(other.id, 1, 9), follow: () => api.follow(other.author.handle), comment: () => api.comment(other.id, 'hi'), share: () => api.share(draft), remove: () => api.remove(own.id), renameTrack: () => api.renameTrack(own.track.id, 'Nope'),
      updateMe: () => api.updateMe({ handle: 'nope', name: 'Nope' }), signIn: () => api.signIn({ handle: 'nope', name: 'Nope' }), signOut: () => api.signOut(), seen: () => api.seen(Date.now()),
      setVisibility: () => api.setVisibility(own.id, 'private'), removeAll: () => api.removeAll(), mute: () => api.mute(other.author.handle), block: () => api.block(other.author.handle), report: () => api.report('lap', other.id, 'Spam'), unreport: () => api.unreport('x'), setPrivacy: () => api.setPrivacy({ comments: 'nobody' }), rival: () => api.rival(other.author.handle), setGoal: () => api.setGoal({ postId: other.id }), dropGoal: () => api.dropGoal('x'),
      editClub: () => api.editClub(club.id, { about: 'x' }), closeClub: () => api.closeClub(club.id), editChallenge: () => api.editChallenge(cup.id, { title: 'x' }), closeChallenge: () => api.closeChallenge(cup.id), hideGroup: () => api.hideGroup('club', theirs.id),
      'share with a key': () => api.share({ ...draft, key: 'a-key-of-mine' }), 'comment with a key': () => api.comment(other.id, 'hi', undefined, 'a-key-of-mine'),
      editPost: () => api.editPost(own.id, { caption: 'x' }), editComment: () => api.editComment(words.id, 'x'), deleteComment: () => api.deleteComment(words.id), restoreComment: () => api.restoreComment(gone.id), likeComment: () => api.likeComment(words.id),
      setMedia: () => api.setMedia(own.id, { state: 'failed', line: 'x' }), importPost: () => api.importPost({ ...given, sharedAt: given.sharedAt + 1 }), 'setMedia, a poster': () => api.setMedia(own.id, { state: 'preparing', poster: new Blob(['p']) }) })) await refused(f(), 'unavailable', `${what}() with the storage off`)
    same([(await lapsOf(api)).length, (await api.post(other.id)).likedByMe, (await api.me())?.handle], [n, false, own.author.handle], 'what is there after 37 writes that failed')
    return '37 writes refused with a line, nothing half done, everything still read'
  },
}

/** Each case with a client of its own, its calls noted down. */
export const cases: Record<string, (t: Target, called: Set<string>) => Promise<string>> = Object.fromEntries(Object.entries({ ...suite, ...twoClients, ...friends }).map(([name, run]) => [name, (t, called) => {
  const api = new Proxy(t.open(), { get: (o, k: keyof SocialApi) => { called.add(k); return (o[k] as (...a: unknown[]) => unknown).bind(o) } })
  return run(api, t)
}]))
