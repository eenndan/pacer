// What an implementation of `SocialApi` must do (WEB-110), each case through the interface alone. What a list or a
// record should be is worked out here from the laps themselves, never with the app's own arithmetic (maths.ts): a
// defect there would otherwise be its own witness. web/docs/social/BACKEND.md says the same in words.

import {
  CAPTION_MAX, COMMENTERS, COMMENT_MAX, CONDITIONS, HANDLE_RE, KART_MAX, REPORT_REASONS, SESSION_LAPS_MAX, SocialError, VEHICLE_CLASSES, VISIBILITIES, type ActivityItem, type FeedQuery, type Honour, type LapPost, type LapTelemetry,
  type LapTrace, type MediaUpdate, type Page, type Privacy, type ReportReason, type SessionLaps, type ShareDraft, type SocialApi, type SocialErrorCode, type User, type VehicleClass, type Visibility,
} from '../../src/social/contracts'
import type { Target } from './targets'

/** Every method there is: one added to the interface fails the type check here, and then the run until a case calls it. */
export const METHODS: Record<keyof SocialApi, true> = {
  feed: true, search: true, activity: true, unread: true, seen: true, records: true, recordBook: true, tracks: true, trackPages: true, track: true, trackLaps: true, leaderboard: true,
  user: true, userLaps: true, follow: true, post: true, telemetry: true, like: true, comments: true, comment: true, save: true, saved: true, share: true, setMedia: true, myLaps: true,
  setVisibility: true, remove: true, removeAll: true, mute: true, block: true, hidden: true, report: true, reports: true, unreport: true, privacy: true, setPrivacy: true, renameTrack: true, me: true, updateMe: true, signIn: true, signOut: true,
}

// ---- the tools ----------------------------------------------------------------------------------------------------

function ok(cond: unknown, what: string): asserts cond { if (!cond) throw new Error(what) }
/** As JSON says it: keys in any order, an absent one and an undefined one alike. */
const flat = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? 'undefined'
const same = (got: unknown, want: unknown, what: string): void => { const a = flat(got), b = flat(want); ok(a === b, `${what}: ${a.slice(0, 200)}, not ${b.slice(0, 200)}`) }
const ids = (l: readonly { id: string }[]): string[] => l.map((x) => x.id)
const ms = (s: number): number => Math.round(s * 1000)
const sorted = (l: readonly string[]): string[] => [...l].sort()

async function refused(p: Promise<unknown>, code: SocialErrorCode | SocialErrorCode[], what: string): Promise<void> {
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
const lapsOf = (api: SocialApi, q?: FeedQuery): Promise<LapPost[]> => every((c) => api.feed(c, q), `feed ${JSON.stringify(q ?? {})}`)
const newest = (l: readonly { id: string; createdAt: number }[], what: string): void => l.forEach((p, i) => ok(!i || p.createdAt <= l[i - 1]!.createdAt, `${what}: ${p.id} is newer than the one before it`))

/** A lap to share: `like`'s own telemetry, driven in `timeS`. */
async function draftOf(api: SocialApi, like: LapPost, timeS: number, more: Partial<ShareDraft> = {}): Promise<ShareDraft & { telemetry: LapTelemetry }> {
  const full = await api.telemetry(like.id), k = timeS / like.lapTimeS, r = (v: number, p: number) => Math.round(v * p) / p
  const last = full.t.length - 1, t = full.t.map((v, i) => (i === last ? timeS : r(v * k, 1000))), speed = full.speed.map((v) => r(v / k, 100))
  const telemetry: LapTelemetry = { ...full, t, speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }
  const step = last / (like.trace.t.length - 1), pick = (v: number[]) => v.filter((_, i) => i % step === 0), s = pick(speed)
  const trace: LapTrace = { lengthM: full.lengthM, t: pick(t), speed: s, x: pick(full.x), y: pick(full.y), minSpeed: Math.min(...s), maxSpeed: Math.max(...s) }
  return { track: { id: like.track.id }, lapTimeS: timeS, trace, telemetry, vehicleClass: like.vehicleClass, conditions: like.conditions, caption: 'a lap', visibility: 'public', ...more }
}
const sharing = async (api: SocialApi, like: LapPost, timeS: number, more: Partial<ShareDraft> = {}): Promise<LapPost> => api.share(await draftOf(api, like, timeS, more))
const secs = (v: number): number => Math.round(v * 1000) / 1000
const mine = async (api: SocialApi): Promise<LapPost[]> => { const me = await api.me(); return me ? every((c) => api.userLaps(me.handle, c), 'my laps') : [] }

/** Only what everyone may see is ranked (WEB-111). */
const open = (laps: readonly LapPost[]): LapPost[] => laps.filter((p) => p.visibility === 'public')
/** The class records and the honours, from the laps alone. */
function told(laps: readonly LapPost[]): { honour: Map<string, Honour>; steps: Map<string, { id: string; byS: number | null; until: number | null }[]> } {
  const honour = new Map<string, Honour>(), steps = new Map<string, { id: string; byS: number | null; until: number | null }[]>()
  const order = open(laps).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
  order.forEach((p, i) => {
    const there = (q: LapPost) => q.track.id === p.track.id && q.vehicleClass === p.vehicleClass
    const before = order.slice(0, i).filter(there), after = order.slice(i + 1).filter(there), own = before.filter((q) => q.author.id === p.author.id)
    const quickest = (l: LapPost[]) => Math.min(...l.map((q) => q.lapTimeS)), key = `${p.track.id}|${p.vehicleClass}`
    if (before.every((q) => q.lapTimeS > p.lapTimeS)) {
      const byS = before.length ? secs(quickest(before) - p.lapTimeS) : null, next = after.find((q) => q.lapTimeS < p.lapTimeS)
      honour.set(p.id, { kind: 'record', byS, stands: !next })
      steps.set(key, [{ id: p.id, byS, until: next?.createdAt ?? null }, ...(steps.get(key) ?? [])])
    } else if (own.length && own.every((q) => q.lapTimeS > p.lapTimeS)) {
      honour.set(p.id, { kind: 'best', byS: secs(quickest(own) - p.lapTimeS), stands: !after.some((q) => q.author.id === p.author.id && q.lapTimeS < p.lapTimeS) })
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
async function agree(api: SocialApi, when: string): Promise<LapPost[]> {
  const laps = await lapsOf(api), { honour, steps } = told(laps), at = (t: string) => laps.filter((p) => p.track.id === t)
  for (const p of laps) same(p.honour, honour.get(p.id), `${when}: the honour of ${p.id}`)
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
  for (const u of new Map(laps.map((p) => [p.author.id, p.author])).values()) {
    const own = laps.filter((p) => p.author.id === u.id), prof = await api.user(u.handle)
    same(prof.user, u, `${when}: user(${u.handle})`)
    same(prof.stats, { laps: own.length, tracks: new Set(own.map((p) => p.track.id)).size, records: own.filter((p) => honour.get(p.id)?.kind === 'record' && honour.get(p.id)!.stands).length }, `${when}: the counts of ${u.handle}`)
    same(ids(await every((c) => api.userLaps(u.handle, c), 'userLaps')), ids(own), `${when}: userLaps(${u.handle})`)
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
  ok(VEHICLE_CLASSES.includes(p.vehicleClass) && CONDITIONS.includes(p.conditions) && VISIBILITIES.includes(p.visibility) && p.caption.length <= CAPTION_MAX && HANDLE_RE.test(p.author.handle), `${what}: a field out of its range`)
  if (p.session) {
    const { laps, bestN } = p.session, best = laps.find((l) => l.n === bestN)
    ok(laps.length > 1 && laps.length <= SESSION_LAPS_MAX && laps.every((l, i) => Number.isInteger(l.n) && l.n > (laps[i - 1]?.n ?? 0)), `${what}: its session's laps are not numbered as driven`)
    ok(best && ms(best.timeS) === ms(p.lapTimeS), `${what}: it is not lap ${bestN} of its session`)
    for (const l of laps) ok(ms(l.timeS) / 1000 === l.timeS && (!l.sectorsS || (l.sectorsS.length === 3 && l.sectorsS.reduce((a, s) => a + ms(s), 0) === ms(l.timeS))), `${what}: lap ${l.n} of its session, or its thirds`)
  }
  if (p.media) ok(p.media.state === 'failed' ? p.media.line && !p.media.video : p.media.state === 'ready' || !p.media.video, `${what}: ${JSON.stringify(p.media)}`)
}

/** Two readers other than me, who do not follow me, as the target signs them in. */
async function twoOthers(target: Target, laps: LapPost[], me: User): Promise<[{ api: SocialApi; user: User }, { api: SocialApi; user: User }]> {
  const users = [...new Map(laps.filter((p) => p.author.id !== me.id).map((p) => [p.author.id, p.author])).values()].slice(0, 2)
  const [a, b] = users.map((user) => ({ user, api: target.as!(user.handle) }))
  for (const x of [a!, b!]) await x.api.follow(me.handle, false)
  return [a!, b!]
}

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
    const p = (await lapsOf(api)).find((q) => !q.media)!, n = p.likeCount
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

  async save(api, target) {
    const laps = (await lapsOf(api)).filter((p) => !p.media), [a, b, c] = laps, shelf = async () => ids(await every((k) => api.saved(k), 'saved'))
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
    const p = laps.find((q) => q.commentCount && !q.media)!, len = p.trace.lengthM, was = await api.comments(p.id), me = (await api.me())!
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
    const like = (await lapsOf(api)).find((p) => !p.media)!, before = await agree(api, 'before'), byWho: Partial<Record<Visibility, LapPost>> = {}
    for (const visibility of VISIBILITIES) {
      // Each quicker than anything there: only the one for everyone may take the record.
      const p = byWho[visibility] = await sharing(api, like, secs(like.lapTimeS / 2 - VISIBILITIES.indexOf(visibility)), { visibility })
      for (const q of [p, await api.post(p.id), (await api.feed()).items.find((x) => x.id === p.id), (await target.open().myLaps(like.track.id)).find((x) => x.id === p.id)]) same(q?.visibility, visibility, `a lap for ${visibility}, to its author`)
      same(p.honour?.kind, visibility === 'public' ? 'record' : undefined, `what a lap for ${visibility} is congratulated on`)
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

  // WEB-111. The same content, read by its author, by a follower and by anybody else.
  async 'another reader'(api, target) {
    if (!target.as) return 'SKIP: the target cannot sign in as another'
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => !p.media)!, [a, b] = await twoOthers(target, laps, me)
    const share = (visibility: Visibility, name: string) => sharing(api, like, secs(like.lapTimeS / 2), { visibility, track: { name }, video: true })
    const all = await share('public', 'For All'), fans = await share('followers', 'For Followers'), mineOnly = await share('private', 'For Me')
    await api.updateMe({ handle: me.handle, name: me.name, homeTrackId: mineOnly.track.id })
    for (const p of [all, fans, mineOnly]) await api.comment(p.id, `said of ${p.track.name}`)
    /** Everywhere a lap, its track or what was said of it could show. */
    const everywhere = async (r: SocialApi): Promise<Record<string, string[]>> => ({ feed: ids(await lapsOf(r)), pace: ids(await lapsOf(r, { sort: 'pace' })), profile: ids(await every((c) => r.userLaps(me.handle, c), 'userLaps')), saved: ids(await every((c) => r.saved(c), 'saved')),
      records: ids(await r.records()), book: (await r.recordBook()).flatMap((t) => t.classes.flatMap((c) => c.history.map((h) => h.lap.id))),
      ...Object.fromEntries(await Promise.all([all, fans, mineOnly].map(async (p) => [`track ${p.track.id}`, [...ids(await every((c) => r.trackLaps(p.track.id, c), 'trackLaps')), ...ids((await r.leaderboard(p.track.id)).map((x) => x.post))]]))),
      tracks: [...ids(await r.tracks()), ...(await r.trackPages()).map((t) => t.track.id), ...(await r.search('For')).tracks.map((t) => t.track.id)] })
    const shut = async (r: SocialApi, p: LapPost, who: string) => {
      for (const [where, l] of Object.entries(await everywhere(r))) ok(!l.includes(p.id) && !l.includes(p.track.id), `${where} shows ${who} a lap for ${p.visibility}`)
      for (const [what, f] of Object.entries({ post: () => r.post(p.id), telemetry: () => r.telemetry(p.id), comments: () => r.comments(p.id), track: () => r.track(p.track.id) })) await refused(f(), 'not-found', `${what}() of a lap for ${p.visibility}, by ${who}`)
      const code = await r.me() ? 'not-found' : 'signed-out'
      for (const [what, f] of Object.entries({ like: () => r.like(p.id), save: () => r.save(p.id), comment: () => r.comment(p.id, 'x'), report: () => r.report('lap', p.id, 'Spam'), 'share there': async () => r.share(await draftOf(r, like, 40, { track: { id: p.track.id } })),
        remove: () => r.remove(p.id), setVisibility: () => r.setVisibility(p.id, 'public') })) await refused(f(), code, `${what}() of a lap for ${p.visibility}, by ${who}`)
      if (code === 'not-found') await refused(r.setMedia(p.id, { state: 'failed', line: 'x' }), code, `setMedia() of a lap for ${p.visibility}, by ${who}`)
      await agree(r, `to ${who}`)
    }
    const open_ = async (r: SocialApi, p: LapPost, who: string) => {
      const seen = await everywhere(r)
      for (const where of ['feed', 'pace', 'profile', `track ${p.track.id}`]) ok(seen[where]!.includes(p.id), `${where} hides a lap for ${p.visibility} from ${who}`)
      same([(await r.post(p.id)).author.id, (await r.post(p.id)).likedByMe, (await r.telemetry(p.id)).t.length, (await r.comments(p.id)).map((c) => c.text), (await r.track(p.track.id)).mine ?? false], [me.id, false, 801, [`said of ${p.track.name}`], false], `a lap for ${p.visibility}, to ${who}`)
      for (const [what, f] of Object.entries({ remove: () => r.remove(p.id), setVisibility: () => r.setVisibility(p.id, 'private'), setMedia: () => r.setMedia(p.id, { state: 'failed', line: 'x' }), renameTrack: () => r.renameTrack(p.track.id, 'Theirs') })) await refused(f(), 'forbidden', `${what}() by ${who}`)
    }
    same((await a.api.me())?.id, a.user.id, 'who the other reader is')
    await open_(a.api, all, 'a stranger')
    await shut(a.api, fans, 'a stranger')
    await shut(a.api, mineOnly, 'a stranger')
    same([(await a.api.user(me.handle)).stats.laps, (await a.api.user(me.handle)).homeTrack, (await a.api.search(me.handle)).drivers.map((d) => d.user.id)], [1, null, [me.id]], 'my page, to a stranger: one lap, and no home track they may not know')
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

  async 'mute and block'(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => !p.media && p.author.id !== me.id && p.commentCount)!, u = like.author, was = await api.user(u.handle)
    const without = (l: LapPost[]) => ids(l.filter((p) => p.author.id !== u.id)), about = async () => [ids(await every((c) => api.trackLaps(like.track.id, c), 'trackLaps')), ids(await every((c) => api.userLaps(u.handle, c), 'userLaps')), await api.recordBook()]
    const elsewhere = await about()
    await api.follow(u.handle)
    for (let i = 0; i < 2; i++) same(await api.mute(u.handle), { ...was, following: true, followers: was.followers + 1, muted: true }, 'mute()')
    same([ids(await lapsOf(api)), ids(await lapsOf(api, { scope: 'following' })), sorted(ids(await lapsOf(api, { sort: 'pace', trackId: like.track.id })))], [without(laps), [], sorted(without(laps.filter((p) => p.track.id === like.track.id)))], 'the feed with one muted')
    same(await about(), elsewhere, 'the track\'s laps, theirs and the records, with them muted')
    same(await api.hidden(), { muted: [u], blocked: [] }, 'hidden() with one muted')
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
    same([(await api.user(u.handle)).blocked, (await api.userLaps(u.handle)).items, await api.hidden()], [true, [], { muted: [], blocked: [u] }], 'the page of somebody blocked')
    for (const p of theirs.slice(0, 2)) for (const f of [api.post, api.telemetry, api.comments]) await refused(f(p.id), 'not-found', 'a lap of somebody blocked')
    await refused(api.follow(u.handle), 'forbidden', 'following somebody blocked')
    if (there) {
      await refused(there.user(me.handle), 'not-found', 'my page, to somebody I blocked')
      await refused(there.post(own.id), 'not-found', 'my lap, to somebody I blocked')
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
    same(made.map(({ kind, reason, who, lap, text }) => ({ kind, reason, who, lap, text })), [{ kind: 'driver', reason: 'Spam', who: p.author }, { kind: 'lap', reason: 'Spam', who: p.author, lap }, { kind: 'comment', reason: 'Spam', who: c.author, lap, text: c.text }], 'what report() answers')
    ok(made.every((r) => r.at >= t0 && r.at <= Date.now()), 'reported at another time')
    same(await target.open().reports(), [...made].reverse(), 'the reports, the last first')
    const again = await api.report('lap', p.id, 'Not a real lap')
    same((await api.reports()).map((r) => [r.id, r.reason]), [[again.id, 'Not a real lap'], [made[2]!.id, 'Spam'], [made[0]!.id, 'Spam']], 'the same thing reported again')
    same([again.id, flat(await api.post(p.id).then(({ media: _, ...q }) => q))], [made[1]!.id, before], 'a lap, reported')
    const other = target.as?.(laps.find((q) => ![me.id, p.author.id].includes(q.author.id))!.author.handle)
    if (other) same(await other.reports(), [], 'my reports, to another reader')
    for (let i = 0; i < 2; i++) await api.unreport(again.id)
    same(ids(await api.reports()), [made[2]!.id, made[0]!.id], 'one taken back, twice')
    const own = await sharing(api, laps.find((q) => !q.media)!, 50)
    await refused(api.report('lap', own.id, 'Spam'), 'invalid', 'my own lap')
    await refused(api.report('driver', me.handle, 'Spam'), 'invalid', 'myself')
    await refused(api.report('lap', p.id, 'Because' as ReportReason), 'invalid', 'a reason there is not')
    for (const kind of ['driver', 'lap', 'comment'] as const) await refused(api.report(kind, 'no_such_thing', 'Spam'), 'not-found', `a ${kind} there is not`)
    if (other) {
      // It outlives what it is about.
      await other.report('lap', own.id, 'Something else')
      await api.remove(own.id)
      same((await other.reports()).map((r) => [r.lap?.id, r.who.id]), [[own.id, me.id]], 'a report of a lap deleted since')
    }
    return `a driver, a lap and a comment, the last first; the same again changes the reason; taken back; the lap as it was; seen by nobody else${other ? '' : ' (SKIP: the target cannot sign in as another)'}`
  },

  async privacy(api, target) {
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => !p.media)!
    same(await api.privacy(), { visibility: 'public', comments: 'everyone' }, 'privacy() at first')
    same(await api.setPrivacy({ visibility: 'followers' }), { visibility: 'followers', comments: 'everyone' }, 'setPrivacy(), one of the two')
    const own = await sharing(api, like, secs(like.lapTimeS + 5)), [a, b] = target.as ? await twoOthers(target, laps, me) : []
    if (a) await a.api.comment(own.id, 'while everyone could')
    if (b) await b.api.follow(me.handle)
    for (const comments of COMMENTERS) {
      same(await api.setPrivacy({ comments }), { visibility: 'followers', comments }, `setPrivacy(${comments})`)
      same(await target.open().privacy(), { visibility: 'followers', comments }, 'after a reload')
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
    same(await api.privacy(), { visibility: 'followers', comments: 'nobody' }, 'after the refusals')
    return `kept, one at a time; ${a ? 'everyone, followers and nobody may comment as it says, the author always' : 'SKIP who may comment: the target cannot sign in as another'}; what was said before stays`
  },

  async 'everything deleted'(api, target) {
    same(await api.removeAll(), { laps: 0, comments: 0 }, 'removeAll() of nothing')
    const me = (await api.me())!, laps = await lapsOf(api), like = laps.find((p) => !p.media)!, before = await agree(api, 'before'), tracks = ids(await api.tracks()), counts = (await api.post(like.id)).commentCount
    const film = await sharing(api, like, 41, { video: true, track: { name: 'All Mine' } }), both = await sharing(api, like, 42, { track: { name: 'Ours' } }), hid = await sharing(api, like, 43, { visibility: 'private' })
    await api.setMedia(film.id, { state: 'ready', video: await target.clip(film.id, new Uint8Array(64)), bytes: 64, width: 64, height: 36, durationS: 41, fps: 30, t: film.trace.t })
    const other = target.as && (await twoOthers(target, laps, me))[0], theirs = other && await sharing(other.api, like, 50, { track: { id: both.track.id } })
    if (other) { await other.api.like(film.id); await other.api.comment(film.id, 'nice') }
    for (const p of [film, like]) await api.comment(p.id, 'mine')
    await api.like(like.id)
    await api.save(like.id)
    await api.save(hid.id)
    await api.follow(like.author.handle)
    same(await api.removeAll(), { laps: 3, comments: 2 }, 'removeAll()')
    for (const a of [api, target.open()]) {
      same([sorted(ids(await lapsOf(a))), sorted(ids(await a.tracks()))], [sorted([...ids(before), ...(theirs ? [theirs.id] : [])]), sorted([...tracks, ...(theirs ? [both.track.id] : [])])], 'the laps and tracks then')
      same([(await a.post(like.id)).commentCount, (await a.post(like.id)).likedByMe, ids(await every((c) => a.saved(c), 'saved')), (await a.user(like.author.handle)).following, await a.me()], [counts, true, [like.id], true, me], 'what stays')
    }
    await agree(api, 'after')
    for (const p of [film, both, hid]) { await refused(api.post(p.id), 'not-found', 'a lap deleted with the rest'); same(await target.filesOf?.(p.id) ?? [], [], 'its files') }
    same(await api.removeAll(), { laps: 0, comments: 0 }, 'removeAll() again')
    return `three laps, their files${target.filesOf ? '' : ' (SKIP: the target cannot list them)'}, two comments and my tracks; ${theirs ? 'a track somebody else drove stays' : 'SKIP a track shared with another'}; likes, shelf, follows and profile stay`
  },

  // WEB-111. An answer that was lost, asked for again.
  async 'a retry'(api, target) {
    const like = (await lapsOf(api)).find((p) => !p.media)!, n = (await lapsOf(api)).length, key = crypto.randomUUID(), draft = await draftOf(api, like, 40, { key, track: { name: 'Twice' } }), tracks = (await api.tracks()).length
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
    await api.setMedia(p.id, { state: 'preparing', poster: new Blob(['poster'], { type: 'image/jpeg' }) })
    await api.setMedia(p.id, { state: 'ready', video: await target.clip(p.id, new Uint8Array(64)), bytes: 64, width: 64, height: 36, durationS: 12, fps: 30, t: p.trace.t })
    await api.like(p.id)
    await api.save(p.id)
    await api.comment(p.id, 'mine')
    if (target.filesOf) ok((await target.filesOf(p.id)).length, 'the clip is not where the target looks for it')
    await api.remove(p.id)
    const lists: Record<string, string[]> = { feed: ids(await lapsOf(api)), pace: ids(await lapsOf(api, { sort: 'pace' })), video: ids(await lapsOf(api, { video: true })), track: ids(await every((c) => api.trackLaps(p.track.id, c), 'trackLaps')),
      mine: ids(await mine(api)), myLaps: ids(await api.myLaps(p.track.id)), saved: ids(await every((c) => api.saved(c), 'saved')), records: ids(await api.records()), leaderboard: ids((await api.leaderboard(p.track.id)).map((r) => r.post)),
      book: (await api.recordBook()).flatMap((b) => b.classes.flatMap((c) => c.history.map((h) => h.lap.id))), activity: (await every((c) => api.activity(c), 'activity')).flatMap((i) => [i.lap?.id ?? '', i.by?.id ?? '']) }
    for (const [what, l] of Object.entries(lists)) ok(!l.includes(p.id), `a deleted lap is still in ${what}`)
    same((await agree(api, 'after')).length, counted.length - 1, 'laps after one is deleted')
    for (const [what, f] of Object.entries({ post: () => api.post(p.id), telemetry: () => api.telemetry(p.id), like: () => api.like(p.id), save: () => api.save(p.id), comment: () => api.comment(p.id, 'late'), setMedia: () => api.setMedia(p.id, { state: 'failed', line: 'late' }), remove: () => api.remove(p.id) })) await refused(f(), 'not-found', `${what}() of a deleted lap`)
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
    const laps = await lapsOf(api), like = laps.find((p) => !p.media)!, silent = await sharing(api, like, secs(like.lapTimeS + 9))
    same(silent.media, undefined, 'the media of a lap shared without a video')
    const p = await sharing(api, like, secs(like.lapTimeS + 8), { video: true }), filmed = async () => ids(await lapsOf(api, { video: true })).includes(p.id)
    same(p.media, { state: 'preparing', posterUrl: null, video: null }, 'the media of a lap shared with one to come')
    ok(!(await filmed()), 'a video in the making counts as one')
    const jpg = new Uint8Array([255, 216, 1, 2, 3]), mp4 = Uint8Array.from({ length: 5000 }, (_, i) => i % 251), bytes = async (url: string, head?: string) => { const r = await fetch(url, head ? { headers: { Range: head } } : {}); return [r.status, ...new Uint8Array(await r.arrayBuffer())] }
    for (let i = 0; i < 2; i++) {   // harmless to repeat
      const q = await api.setMedia(p.id, { state: 'preparing', poster: new Blob([jpg], { type: 'image/jpeg' }) })
      ok(q.media?.state === 'preparing' && !q.media.video && q.media.posterUrl, `after its poster: ${JSON.stringify(q.media)}`)
      same(await bytes(q.media.posterUrl), [200, ...jpg], 'the poster')
    }
    const figures = { bytes: mp4.length, width: 1280, height: 720, durationS: p.lapTimeS, fps: 29.97, t: p.trace.t }, video = await target.clip(p.id, mp4)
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
    const other = mp4.map((b) => b ^ 1), figs = { ...figures, bytes: other.length }, now = (await api.setMedia(p.id, { state: 'ready', video: new Blob([other], { type: 'video/mp4' }), ...figs })).media
    same(await bytes(now!.video!.url), [200, ...other], 'a clip handed over that was in no place before')
    const bad: [string, Partial<Extract<MediaUpdate, { state: 'ready' }>>][] = [['of another size than it says', { bytes: 7 }], ['with nothing in it', { video: new Blob([]), bytes: 0 }], ['with no length', { durationS: 0 }], ['with no width', { width: NaN }],
      ['tied to the lap by too few times', { t: figures.t.slice(1) }], ['whose clock goes back', { t: [...figures.t].reverse() }]]
    for (const [what, x] of bad) await refused(api.setMedia(p.id, { state: 'ready', video: new Blob([other]), ...figs, ...x }), 'invalid', `a clip ${what}`)
    const still = (await target.open().post(p.id)).media
    same([still?.state, still?.video?.bytes, await bytes(still!.video!.url)], ['ready', other.length, [200, ...other]], 'the clip after the refusals')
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
      ok(i.who.id !== me.id && ['like', 'comment', 'follow', 'beaten'].includes(i.kind), `item ${i.id} is my own doing, or of no kind`)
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
    same([none.homeTrackId, none.vehicleClass, none.kart, (await api.user('new_name')).homeTrack], [null, null, '', null], 'fields taken back')
    await refused(api.updateMe({ handle: 'new_name', name: 'X', homeTrackId: 'no-such-track' }), 'not-found', 'a home track there is not')
    await refused(api.updateMe({ handle: 'new_name', name: 'X', vehicleClass: 'Rocket' as VehicleClass }), 'invalid', 'a class there is not')
    await refused(api.updateMe({ handle: 'new_name', name: 'X', avatarSeed: NaN }), 'invalid', 'a colour that is no number')
    await refused(api.updateMe({ handle: other.handle, name: 'X' }), 'taken', 'another\'s handle')
    await refused(api.updateMe({ handle: other.handle.toUpperCase(), name: 'X' }), 'taken', 'another\'s handle in capitals')
    for (const handle of ['', 'a', 'x'.repeat(21), 'no spaces', 'é_é']) await refused(api.updateMe({ handle, name: 'X' }), 'invalid', `the handle '${handle}'`)
    await refused(api.updateMe({ handle: 'fine', name: '  ' }), 'invalid', 'no name')
    same((await api.me())?.handle, 'new_name', 'after eight refusals')
    for (const f of [api.user, api.userLaps]) await refused(f('no_such_driver'), 'not-found', 'nobody\'s page')
    return 'a handle is trimmed, lower case, its own and one\'s only; a new name is on my laps and comments at once'
  },

  async 'signed out'(api, target) {
    const p = (await shareMany(api, 1))[0]!, me = (await api.me())!, other = (await lapsOf(api)).find((q) => q.author.id !== me.id && !q.media)!
    await api.follow(other.author.handle)
    await api.save(other.id)
    await api.signOut()
    same([await api.me(), await target.open().me()], [null, null], 'me() signed out')
    const draft = await draftOf(api, other, 50)
    for (const [what, f] of Object.entries({ like: () => api.like(other.id), unlike: () => api.like(other.id, false), save: () => api.save(other.id), follow: () => api.follow(other.author.handle), comment: () => api.comment(other.id, 'hi'), share: () => api.share(draft), remove: () => api.remove(p.id), removeAll: () => api.removeAll(), setVisibility: () => api.setVisibility(p.id, 'private'), mute: () => api.mute(other.author.handle), block: () => api.block(other.author.handle),
      report: () => api.report('lap', other.id, 'Spam'), unreport: () => api.unreport('x'), setPrivacy: () => api.setPrivacy({ comments: 'nobody' }), updateMe: () => api.updateMe({ handle: 'by_the_back', name: 'X' }) })) await refused(f(), 'signed-out', `${what}() signed out`)
    same([await api.me(), await api.hidden(), await api.reports(), await api.privacy()], [null, { muted: [], blocked: [] }, [], { visibility: 'public', comments: 'everyone' }], 'updateMe() signed in, or what is mine is told')
    same([(await api.feed(null, { scope: 'following' })).items, (await api.saved()).items, (await api.activity()).items, await api.unread(), await api.myLaps(p.track.id)], [[], [], [], 0, []], 'what is mine, signed out')
    ok((await lapsOf(api)).some((q) => q.id === other.id) && (await api.post(other.id)) && (await api.leaderboard(other.track.id)).length && (await api.user(other.author.handle)), 'signed out there is nothing to read')
    // A card links to its driver, whoever is reading.
    for (const a of new Map((await lapsOf(api)).map((q) => [q.author.id, q.author])).values()) same([(await api.user(a.handle)).user.id, (await api.user(a.handle)).isMe], [a.id, false], `the page of @${a.handle}, signed out`)
    const back = await api.signIn({ handle: 'back_again', name: 'Back' })
    same([await api.me(), (await api.post(p.id)).author, ids((await api.saved()).items)], [back, back, [other.id]], 'signed in again')
    await refused(api.signIn({ handle: other.author.handle, name: 'X' }), 'taken', 'signing in as another')
    return 'everything can be read, nothing written, nothing is mine; signed in again it is all there'
  },

  async share(api, target) {
    const laps = await lapsOf(api), like = laps.find((p) => !p.media)!, draft = await draftOf(api, like, 41.2345, { caption: `  ${'c'.repeat(CAPTION_MAX + 5)}`, conditions: 'Wet', visibility: 'followers' }), copy = flat(draft), t0 = Date.now()
    const p = await api.share(draft), me = (await api.me())!
    ok(flat(draft) === copy, 'share() changed what it was given')
    same([p.author, p.track, p.lapTimeS, p.caption.trim().length <= CAPTION_MAX && p.caption.startsWith('ccc'), p.vehicleClass, p.conditions, p.visibility, p.likeCount, p.commentCount, p.likedByMe, !!p.savedByMe],
      [me, like.track, Math.round(41.2345 * 1000) / 1000, true, like.vehicleClass, 'Wet', 'followers', 0, 0, false, false], 'what was shared')
    ok(p.createdAt >= t0 && p.createdAt <= Date.now(), 'shared at another time')
    plain(p, 'the post')
    const good = await sharing(api, like, 41.234)
    lapHolds(good)
    same([(await api.feed()).items[0]!.id, await api.post(good.id), await target.open().post(good.id)], [good.id, good, good], 'the lap just shared: first in the feed, and as its author was answered')
    same(await api.telemetry(p.id), draft.telemetry, 'its telemetry')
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
    const like = (await lapsOf(api)).find((p) => !p.media && !p.session)!, day: SessionLaps = { bestN: 4, laps: [{ n: 1, timeS: 45.5, sectorsS: [15.1, 15.2, 15.2] }, { n: 2, timeS: 41.0004, off: true }, { n: 4, timeS: 42.5, sectorsS: [14, 14.25, 14.25] }] }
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
    const like = (await lapsOf(api)).find((p) => !p.media)!, own = await sharing(api, like, 43, { track: { name: 'In Haste' } }), id = own.track.id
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

  async 'a reload'(api, target) {
    const own = await shareMany(api, 2), other = (await lapsOf(api)).find((p) => !p.media && !own.some((q) => q.id === p.id))!
    await api.updateMe({ handle: 'stays', name: 'Stays', bio: 'here' })
    await api.like(other.id)
    await api.save(own[0]!.id)
    await api.save(other.id)
    await api.follow(other.author.handle)
    await api.comment(other.id, 'kept', 10)
    const all = async (a: SocialApi) => ({ me: await a.me(), feed: await lapsOf(a), following: ids(await lapsOf(a, { scope: 'following' })), saved: ids(await every((c) => a.saved(c), 'saved')), comments: await a.comments(other.id),
      book: await a.recordBook(), pages: await a.trackPages(), unread: await a.unread(), author: await a.user(other.author.handle), telemetry: await a.telemetry(own[0]!.id) })
    const before = await all(api), after = await all(target.open())
    for (const k of Object.keys(before) as (keyof typeof before)[]) same(after[k], before[k], `after a reload, ${k}`)
    ok(before.saved.length === 2 && before.following.length && before.comments.some((c) => c.atM === 10), 'nothing was kept to begin with')
    return `${Object.keys(before).length} answers the same from a second client`
  },

  async 'older laps'(api, target) {
    if (!target.older) return 'SKIP: the target has no older shapes'
    const like = (await lapsOf(api)).find((p) => !p.media && p.author.id !== 'me')!, { plain: old, filmed } = await target.older(like, like.author.id)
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
    const own = await sharing(api, (await lapsOf(api))[0]!, 50, { video: true, track: { name: 'In Haste' } }), other = (await lapsOf(api)).find((p) => !p.media && p.author.id !== own.author.id)!, draft = await draftOf(api, other, 50), n = (await lapsOf(api)).length
    target.breakStorage()
    for (const [what, f] of Object.entries({ like: () => api.like(other.id), save: () => api.save(other.id), follow: () => api.follow(other.author.handle), comment: () => api.comment(other.id, 'hi'), share: () => api.share(draft), remove: () => api.remove(own.id), renameTrack: () => api.renameTrack(own.track.id, 'Nope'),
      updateMe: () => api.updateMe({ handle: 'nope', name: 'Nope' }), signIn: () => api.signIn({ handle: 'nope', name: 'Nope' }), signOut: () => api.signOut(), seen: () => api.seen(Date.now()),
      setVisibility: () => api.setVisibility(own.id, 'private'), removeAll: () => api.removeAll(), mute: () => api.mute(other.author.handle), block: () => api.block(other.author.handle), report: () => api.report('lap', other.id, 'Spam'), unreport: () => api.unreport('x'), setPrivacy: () => api.setPrivacy({ comments: 'nobody' }),
      'share with a key': () => api.share({ ...draft, key: 'a-key-of-mine' }), 'comment with a key': () => api.comment(other.id, 'hi', undefined, 'a-key-of-mine'),
      setMedia: () => api.setMedia(own.id, { state: 'failed', line: 'x' }), 'setMedia, a poster': () => api.setMedia(own.id, { state: 'preparing', poster: new Blob(['p']) }) })) await refused(f(), 'unavailable', `${what}() with the storage off`)
    same([(await lapsOf(api)).length, (await api.post(other.id)).likedByMe, (await api.me())?.handle], [n, false, own.author.handle], 'what is there after 22 writes that failed')
    return '22 writes refused with a line, nothing half done, everything still read'
  },
}

/** Each case with a client of its own, its calls noted down. */
export const cases: Record<string, (t: Target, called: Set<string>) => Promise<string>> = Object.fromEntries(Object.entries(suite).map(([name, run]) => [name, (t, called) => {
  const api = new Proxy(t.open(), { get: (o, k: keyof SocialApi) => { called.add(k); return (o[k] as (...a: unknown[]) => unknown).bind(o) } })
  return run(api, t)
}]))
