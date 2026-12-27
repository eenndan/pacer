import { isDeepStrictEqual } from 'node:util'
import { feedOf, honoursOf, matches, ranked } from '../../../../web/src/social/maths'
import { exploreOf } from '../../../../web/src/social/discover'
import type { Explore, FeedQuery, LapPost, Track, TrackPage, UserProfile } from '../../../../web/src/social/contracts'
// @ts-expect-error plain JavaScript
import { BASE, as, cron, done, ok } from '../../client.mjs'

type Me = { ask: (path: string, ...a: unknown[]) => Promise<any>; fails: (code: string, path: string, ...a: unknown[]) => Promise<boolean> }   // eslint-disable-line @typescript-eslint/no-explicit-any
const [amy, bob, cat, dan, eve, nobody]: Me[] = await Promise.all([as('feeds_amy'), as('feeds_bob'), as('feeds_cat'), as('feeds_dan'), as('feeds_eve'), as()]) as Me[]
// Others try things on the same store meanwhile, on laps of their own: compared are the sample's.
const samples = (l: LapPost[]): LapPost[] => l.filter((p) => /^s\d+$/.test(p.id))
const every = async (who: Me, path = 'social/feed', ...a: unknown[]): Promise<LapPost[]> => { const out: LapPost[] = []; let at: string | null = null; do { const p = await who.ask(path, ...(path === 'social/feed' ? [at, ...a] : [...a, at])); out.push(...p.items); at = p.next } while (at); return out }
const all = async (...a: Parameters<typeof every>): Promise<LapPost[]> => samples(await every(...a))
/** Of the whole store: asked again while others change it in between. */
const settles = async (what: string, f: () => Promise<[unknown, unknown]>): Promise<void> => { let r = await f(); for (let i = 0; i < 40 && !isDeepStrictEqual(...r); i++) { await new Promise((go) => setTimeout(go, 700)); r = await f() } same(what, ...r) }
const same = (what: string, a: unknown, b: unknown): void => { const is = isDeepStrictEqual(a, b); ok(what, is); if (!is) console.log(JSON.stringify(a).slice(0, 500), '\n', JSON.stringify(b).slice(0, 500)) }
/** An honour works out `levelS` as it is read, and says undefined where a server leaves it out. */
const plainly = (h: unknown): unknown => h && JSON.parse(JSON.stringify(h))
const ids = (l: readonly LapPost[]): unknown[] => l.map((p) => [p.id, p.offRecord])

// ---- Home
const laps = await all(amy), ours = laps, lap = ours[3]!
for (const q of [{ sort: 'pace' }, { trackId: lap.track.id }, { vehicleClass: lap.vehicleClass, conditions: lap.conditions }, { since: laps[20]!.createdAt }, { video: true }, { sort: 'pace', trackId: lap.track.id, conditions: 'Dry' }, { sort: 'pace', vehicleClass: lap.vehicleClass, since: laps[40]!.createdAt }] as FeedQuery[])
  same(`the feed by ${JSON.stringify(q)}`, ids(await all(amy, 'social/feed', q)), ids(feedOf(laps, q)))
ok('nobody followed, nothing there; signed out neither', !(await all(cat, 'social/feed', { scope: 'following' })).length && !(await all(nobody, 'social/feed', { scope: 'following' })).length)
ok('a filter that is none is refused', (await Promise.all([{ sort: 'x' }, { more: 1 }, { since: '1' }, { video: 1 }, { trackId: {} }, [], 'x', { vehicleClass: 'x' }].map((q) => amy.fails('invalid', 'social/feed', null, q)))).every(Boolean))
ok('a cursor made up is refused', await amy.fails('invalid', 'social/feed', 'x', { sort: 'pace' }) && await amy.fails('invalid', 'social/saved', btoa('[{},1]')))
ok('no such club', await amy.fails('not-found', 'social/feed', null, { clubId: 'nowhere' }))
same("a track's laps", ids(await all(amy, 'social/trackLaps', lap.track.id)), ids(laps.filter((p) => p.track.id === lap.track.id)))
same("a driver's laps", ids(await all(amy, 'social/userLaps', lap.author.handle)), ids(laps.filter((p) => p.author.id === lap.author.id)))
ok('as many as asked for', (await amy.ask('social/userLaps', lap.author.handle, null, 2)).items.length === 2 && await amy.fails('invalid', 'social/userLaps', lap.author.handle, null, -1) && await amy.fails('not-found', 'social/userLaps', 'nobody_at_all'))

// ---- likes and the shelf
await Promise.all([amy, bob, cat].map((w) => w.ask('social/like', lap.id, false)))
const before = (await dan.ask('social/like', lap.id, false)).likeCount as number
await Promise.all([amy, amy, amy, bob, cat].map((w) => w.ask('social/like', lap.id)))
ok('likes at once are each counted once', (await dan.ask('social/like', lap.id)).likeCount === before + 4)
same('taken back', await dan.ask('social/like', lap.id, false), { likedByMe: false, likeCount: before + 3 })
ok('on the lap itself', (await amy.ask('social/post', lap.id)).likedByMe && !(await dan.ask('social/post', lap.id)).likedByMe)
ok('signed out, no lap, no state', await nobody.fails('signed-out', 'social/like', lap.id) && await amy.fails('not-found', 'social/like', 'nowhere') && await amy.fails('not-found', 'social/save', {}) && await amy.fails('invalid', 'social/save', lap.id, 'yes'))
for (const p of await every(amy, 'social/saved')) await amy.ask('social/save', p.id, false)
for (const p of ours.slice(0, 11)) await amy.ask('social/save', p.id)
await amy.ask('social/save', ours[0]!.id); await amy.ask('social/save', ours[1]!.id, false); await amy.ask('social/save', ours[1]!.id)
same('the shelf: last saved first, said again it keeps its place', (await every(amy, 'social/saved')).map((p) => p.id), [ours[1]!, ...ours.slice(2, 11).reverse(), ours[0]!].map((p) => p.id))
ok("the shelf is one's own", !(await nobody.ask('social/saved')).items.length && !(await all(dan, 'social/saved')).some((p) => p.id === ours[1]!.id))

// ---- search
const tracks: Track[] = await amy.ask('social/tracks'), u = lap.author, byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
const everybody: UserProfile[] = (await amy.ask('social/search', '')).drivers
ok('an empty text finds everybody', everybody.length >= 10 && (await amy.ask('social/search', '  ')).tracks.length === Math.min(100, tracks.length))
const last = u.name.split(' ').at(-1)!, first = tracks.find((t) => ours.some((p) => p.track.id === t.id))!   // one of the sample's: what others name theirs is theirs
for (const text of [u.name.slice(0, 3), last.toUpperCase(), u.name.slice(1, 4), first.name.slice(0, 4), first.country, u.handle.slice(0, 4), 'zzzz', "a'%_"]) {
  const r = await amy.ask('social/search', text), rank = (...w: string[]) => Math.max(...w.map((x) => matches(x, text)))
  same(`search ${text}: tracks`, r.tracks.filter((t: { track: Track }) => tracks.some((x) => x.id === t.track.id)).map((t: { track: Track }) => t.track.name), tracks.map((t) => [t, rank(t.name, t.country)] as const).filter((x) => x[1]).sort((a, b) => b[1] - a[1] || byName(a[0], b[0])).map((x) => x[0].name))
  same(`search ${text}: drivers`, r.drivers.filter((d: UserProfile) => everybody.some((x) => x.user.id === d.user.id)).map((d: UserProfile) => d.user.name), everybody.map((d) => [d.user, rank(d.user.name, d.user.handle)] as const).filter((x) => x[1]).sort((a, b) => b[1] - a[1] || byName(a[0], b[0])).map((x) => x[0].name))
}
const me: UserProfile = (await amy.ask('social/search', u.handle)).drivers[0], theirs = laps.filter((p) => p.author.id === u.id)
same('the counts of a driver', me.stats, { laps: theirs.length, tracks: new Set(theirs.map((p) => p.track.id)).size, records: theirs.filter((p) => p.honour?.kind === 'record' && p.honour.stands).length })

// ---- Explore: of the laps there are now, so once more
const seen = async (who: Me, posts: () => Promise<LapPost[]>, quiet: (id: string) => boolean, pick: (e: Explore) => unknown): Promise<[unknown, unknown]> => {
  const [is, now, tracks, found] = await Promise.all([who.ask('social/explore'), posts(), who.ask('social/trackPages'), who.ask('social/search', '')])
  // The list of everybody ends at a hundred, and a store that was tried on often has more: whoever has a lap and is not in it is asked for by name.
  const listed = new Set(found.drivers.map((d: UserProfile) => d.user.id)), others = [...new Map(now.filter((p) => !p.author.byFile && !listed.has(p.author.id)).map((p) => [p.author.id, p.author.handle])).values()]
  const drivers: UserProfile[] = [...found.drivers, ...(await Promise.all(others.map((h) => who.ask('social/user', h).catch(() => null)))).filter(Boolean)]
  return [pick(is), pick(exploreOf({ posts: now, comments: [], now: Date.now(), saves: () => 0, tracks, drivers, hides: quiet }))]
}
const PARTS: [string, (e: Explore) => unknown][] = [['the records', (e) => e.records], ['near a record', (e) => ids(e.near)], ['the drivers', (e) => e.drivers]]
for (const [what, pick] of PARTS) await settles(`Explore: ${what}`, () => seen(amy, () => every(amy), () => false, pick))
// Laps that are level (SRV-87): with the record, with a driver's own best, and as far off as others at other tracks, shared at the same moments; and a few 1 ms apart. Put there by hand, a new lot each round.
{
  const d1 = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, base = (await (await fetch(d1)).json() as { result: { uuid: string }[] }).result[0]!.uuid
  const db = async (sql: string): Promise<void> => { const a = await (await fetch(`${d1}/${base}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json() as { success: boolean; errors: unknown }; if (!a.success) throw new Error(`${JSON.stringify(a.errors)}: ${sql.slice(0, 200)}`) }
  const run = `level-${Date.now().toString(36)}`, tracks = [0, 1, 2, 3].map((i) => `${run}-${i}`), who = await Promise.all([bob, cat, dan, eve].map(async (w) => (await w.ask('social/me')).id as string)), start = Date.now() - 864e5
  const away = async (): Promise<void> => { await db(`DELETE FROM lap_data WHERE lap_id LIKE '${run}-%'`); await db(`DELETE FROM laps WHERE id LIKE '${run}-%'`); await db(`DELETE FROM held WHERE track_id LIKE '${run}-%'`); await db(`DELETE FROM boards WHERE track_id LIKE '${run}-%'`) }
  let seed = 11
  const any = (n: number): number => { seed = (seed * 48271) % 2147483647; return seed % n }
  for (const t of tracks) await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${t}', '${t}', '${t}', length_m, outline, 0, 1 FROM tracks LIMIT 1`)
  for (let round = 0; round < 8; round++) {
    // Even rounds: level or 0.1 s off. Odd ones: 1 ms steps, where two are as far off once that is rounded, and not before.
    const rows = tracks.flatMap((t, i) => ['Senior', 'Junior'].flatMap((v, j) => Array.from({ length: 3 + any(5) }, (_, k) => `('${run}-${round}-${i}${j}${k}', '${who[any(4)]}', '${t}', ${round % 2 ? (60 + (i * 2 + j) * 0.1 + (k && 1 + any(2)) / 1000).toFixed(3) : (50 + any(2) / 10).toFixed(1)}, ${start + any(3) * 1000}, '${v}', 'Dry', 'public', '[20,20,20]')`)))
    await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) VALUES ${rows.join(', ')}`)
    await db(`INSERT INTO lap_data (lap_id, trace) SELECT id, (SELECT trace FROM lap_data LIMIT 1) FROM laps WHERE id LIKE '${run}-%'`)
    // Whether the record book is worked out or not, the answer is one.
    if (round % 4 < 2) await cron()
    await settles(`Explore: near a record, with laps that are level (${round + 1})`, () => seen(amy, () => every(amy), () => false, PARTS[1]![1]))
    await away()
  }
  await db(`DELETE FROM tracks WHERE id LIKE '${run}-%'`)
}
const page: Explore = await amy.ask('social/explore'), pages: TrackPage[] = await amy.ask('social/trackPages')
ok('Explore: the tracks', page.tracks.length === Math.min(6, pages.filter((p) => p.laps).length) && page.tracks.every((t) => pages.some((p) => p.track.id === t.page.track.id) && t.page.laps > 0))
ok('Explore: never who saves, nor under three', page.studied.every((x) => x.saves >= 3) && (await nobody.ask('social/explore')).near.length > 0)

// ---- with people one follows, muted and blocked; whatever is on the tracks' own pages is all a reader sees, the muted too
const by = [...new Map(ours.map((p) => [p.author.id, p.author])).values()], [liked, muted, blocked] = [lap.author, by.find((u) => u.id !== lap.author.id && laps.some((p) => p.author.id === u.id && p.honour?.kind === 'record'))!, by.findLast((u) => laps.some((p) => p.author.id === u.id && p.honour?.kind === 'record' && p.honour.stands))!]
await eve.ask('social/follow', liked.handle); await eve.ask('social/mute', muted.handle); await eve.ask('social/block', blocked.handle)
const there = async (): Promise<LapPost[]> => (await Promise.all((await eve.ask('social/tracks') as Track[]).map((t) => every(eve, 'social/trackLaps', t.id)))).flat(), theirs2 = samples(await there()), quiet = (id: string) => id === muted.id, friend = (p: LapPost) => p.author.id === liked.id
ok('a blocked driver has no lap here, a muted one has', !theirs2.some((p) => p.author.id === blocked.id) && theirs2.some((p) => quiet(p.author.id)))
for (const q of [{}, { sort: 'pace' }, { conditions: 'Dry' }] as FeedQuery[]) {
  const is = feedOf(theirs2, q).filter((p) => !quiet(p.author.id))
  same(`without them, by ${JSON.stringify(q)}`, ids(await all(eve, 'social/feed', q)), ids(is))
  same('and of whom one follows', ids(await all(eve, 'social/feed', { ...q, scope: 'following' })), ids(is.filter(friend)))
}
await settles('honours and the distance to the record are of the laps she finds', async () => {
  const them = await there(), { honours, book } = honoursOf(them), told = them.filter(ranked)
  return [told.map((p) => [p.id, p.honour, p.toRecordS]), told.map((p) => [p.id, plainly(honours.get(p.id)), Math.round((p.lapTimeS - book.get(`${p.track.id}|${p.vehicleClass}`)![0]!.lap.lapTimeS) * 1000) / 1000])]
})
for (const [what, pick] of PARTS) await settles(`Explore without them: ${what}`, () => seen(eve, there, quiet, pick))
ok('found by nobody who is blocked', !(await eve.ask('social/search', blocked.handle)).drivers.some((d: UserProfile) => d.user.id === blocked.id) && !(await all(eve, 'social/userLaps', blocked.handle)).length)
for (const [what, whom] of [['follow', liked], ['mute', muted], ['block', blocked]] as const) await eve.ask(`social/${what}`, whom.handle, false)
ok('a text too long is refused', await amy.fails('invalid', 'social/search', 'x'.repeat(201)) && await amy.fails('invalid', 'social/search', { a: 1 }))
done()
