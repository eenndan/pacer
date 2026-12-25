import { isDeepStrictEqual } from 'node:util'
import { feedOf, matches } from '../../../../web/src/social/maths'
import { exploreOf } from '../../../../web/src/social/discover'
import type { FeedQuery, LapPost, Track, TrackPage, UserProfile } from '../../../../web/src/social/contracts'
// @ts-expect-error plain JavaScript
import { as, done, ok } from '../../client.mjs'

type Me = { ask: (path: string, ...a: unknown[]) => Promise<any>; fails: (code: string, path: string, ...a: unknown[]) => Promise<boolean> }   // eslint-disable-line @typescript-eslint/no-explicit-any
const [amy, bob, cat, dan, nobody]: Me[] = await Promise.all([as('feeds_amy'), as('feeds_bob'), as('feeds_cat'), as('feeds_dan'), as()]) as Me[]
// Others try things on the same store meanwhile: what came since is left out.
const start = Date.now()
const all = async (who: Me, path = 'social/feed', ...a: unknown[]): Promise<LapPost[]> => { const out: LapPost[] = []; let at: string | null = null; do { const p = await who.ask(path, ...(path === 'social/feed' ? [at, ...a] : [...a, at])); out.push(...p.items); at = p.next } while (at); return out.filter((p) => p.createdAt < start) }
const same = (what: string, a: unknown, b: unknown): void => { const is = isDeepStrictEqual(a, b); ok(what, is); if (!is) console.log(JSON.stringify(a).slice(0, 500), '\n', JSON.stringify(b).slice(0, 500)) }
const ids = (l: readonly LapPost[]): unknown[] => l.map((p) => [p.id, p.offRecord])

// ---- Home
const laps = await all(amy), lap = laps[3]!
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
for (const p of laps.slice(0, 12)) await amy.ask('social/save', p.id, false)
for (const p of laps.slice(0, 11)) await amy.ask('social/save', p.id)
await amy.ask('social/save', laps[0]!.id); await amy.ask('social/save', laps[1]!.id, false); await amy.ask('social/save', laps[1]!.id)
same('the shelf: last saved first, said again it keeps its place', (await all(amy, 'social/saved')).map((p) => p.id), [laps[1]!, ...laps.slice(2, 11).reverse(), laps[0]!].map((p) => p.id))
ok("the shelf is one's own", !(await nobody.ask('social/saved')).items.length && !(await all(dan, 'social/saved')).some((p) => p.id === laps[1]!.id))

// ---- search
const tracks: Track[] = await amy.ask('social/tracks'), u = lap.author, byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
const everybody: UserProfile[] = (await amy.ask('social/search', '')).drivers
ok('an empty text finds everybody', everybody.length >= 10 && (await amy.ask('social/search', '  ')).tracks.length === Math.min(100, tracks.length))
const last = u.name.split(' ').at(-1)!
for (const text of [u.name.slice(0, 3), last.toUpperCase(), u.name.slice(1, 4), tracks[0]!.name.slice(0, 4), tracks[0]!.country, u.handle.slice(0, 4), 'zzzz', "a'%_"]) {
  const r = await amy.ask('social/search', text), rank = (...w: string[]) => Math.max(...w.map((x) => matches(x, text)))
  same(`search ${text}: tracks`, r.tracks.filter((t: { track: Track }) => tracks.some((x) => x.id === t.track.id)).map((t: { track: Track }) => t.track.name), tracks.map((t) => [t, rank(t.name, t.country)] as const).filter((x) => x[1]).sort((a, b) => b[1] - a[1] || byName(a[0], b[0])).map((x) => x[0].name))
  same(`search ${text}: drivers`, r.drivers.filter((d: UserProfile) => everybody.some((x) => x.user.id === d.user.id)).map((d: UserProfile) => d.user.name), everybody.map((d) => [d.user, rank(d.user.name, d.user.handle)] as const).filter((x) => x[1]).sort((a, b) => b[1] - a[1] || byName(a[0], b[0])).map((x) => x[0].name))
}
const me = everybody.find((d) => d.user.id === u.id)!, theirs = laps.filter((p) => p.author.id === u.id)
same('the counts of a driver', me.stats, { laps: theirs.length, tracks: new Set(theirs.map((p) => p.track.id)).size, records: theirs.filter((p) => p.honour?.kind === 'record' && p.honour.stands).length })

// ---- Explore: of the laps there are now, so once more
const now = await all(amy), page = await amy.ask('social/explore'), pages: TrackPage[] = await amy.ask('social/trackPages'), people: UserProfile[] = (await amy.ask('social/search', '')).drivers
const told = exploreOf({ posts: now, comments: [], now: Date.now(), saves: () => 0, tracks: pages, drivers: people, hides: () => false })
same('Explore: the records', page.records, told.records)
same('Explore: near a record', ids(page.near), ids(told.near))
same('Explore: the drivers', page.drivers, told.drivers)
ok('Explore: the tracks', page.tracks.length === Math.min(6, pages.filter((p) => p.laps).length) && page.tracks.every((t: { page: TrackPage; recent: number }) => isDeepStrictEqual(t.page, pages.find((p) => p.track.id === t.page.track.id))))
ok('Explore: never who saves, nor under three', page.studied.every((x: { saves: number }) => x.saves >= 3) && (await nobody.ask('social/explore')).near.length > 0)
ok('a text too long is refused', await amy.fails('invalid', 'social/search', 'x'.repeat(201)) && await amy.fails('invalid', 'social/search', { a: 1 }))
done()
