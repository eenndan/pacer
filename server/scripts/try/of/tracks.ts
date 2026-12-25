import { isDeepStrictEqual } from 'node:util'
import { regularsOf as regulars, sharedTracks } from '../../../../web/src/social/discover'
import { feedOf, rankLaps as rank, ranked, recordBook as book } from '../../../../web/src/social/maths'
import { learnFromOf, standingOf } from '../../../../web/src/social/standing'
import { goalsOf, progressOf } from '../../../../web/src/social/strive'
import { VEHICLE_CLASSES, type Goal, type LapClock, type LapPost, type LeaderboardFilters, type Track, type TrackPage, type User, type UserProfile, type VehicleClass } from '../../../../web/src/social/contracts'
// @ts-expect-error plain JavaScript
import { as, done, ok } from '../../client.mjs'

const amy = await as('tracks_amy'), nobody = await as()
const all = async (who: typeof amy): Promise<LapPost[]> => { const out: LapPost[] = []; let at: string | null = null; do { const p = await who.ask('social/feed', at); out.push(...p.items); at = p.next } while (at); const here = new Set(out.flatMap((p) => (/^s\d+$/.test(p.id) ? [p.track.id] : []))); return out.filter((p) => here.has(p.track.id)) }
// As the reader sees them, on the sample's tracks: on others other parts try, at the same moment.
/** rankLaps leaves two laps level in time and in the moment as they were given; the server has them by id, as honoursOf has: so given oldest first. */
const old = (l: readonly LapPost[]): LapPost[] => [...l].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)), rankLaps = (l: readonly LapPost[], v?: VehicleClass) => rank(old(l), v), recordBook = (l: readonly LapPost[]) => book(old(l)), regularsOf = (l: readonly LapPost[]) => regulars(old(l))
/** The same, but for what is another part's or moves while others try: likes, comments. */
const bare = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (k, x) => (['likeCount', 'commentCount', 'likedByMe', 'goal'].includes(k) ? undefined : x)))
const same = (what: string, a: unknown, b: unknown): void => { const is = isDeepStrictEqual(bare(a), bare(b)); ok(what, is); if (!is) console.log(JSON.stringify(bare(a)).slice(0, 600), '\n', JSON.stringify(bare(b)).slice(0, 600)) }

const laps = await all(amy), at = (id: string) => laps.filter((p) => p.track.id === id), sample = new Set(laps.map((p) => p.track.id)), ours = <T extends { track: { id: string } }>(l: T[]): T[] => l.filter((x) => sample.has(x.track.id)), tracks = ((await amy.ask('social/tracks')) as Track[]).filter((t) => sample.has(t.id)), one = tracks.find((t) => at(t.id).length)!
same('the record book', ours(await amy.ask('social/recordBook')), recordBook(laps))
same('the record book of a track', await amy.ask('social/recordBook', one.id), recordBook(at(one.id)))
same('the records', ours(await amy.ask('social/records')), tracks.flatMap((t) => rankLaps(at(t.id))[0]?.post ?? []))
const pages: TrackPage[] = ours(await amy.ask('social/trackPages'))
same('the pages of the tracks', pages.map(({ mine: _, ...p }) => p), tracks.map((track) => ({ track, record: rankLaps(at(track.id))[0]?.post ?? null, laps: at(track.id).length, drivers: new Set(at(track.id).map((p) => p.author.id)).size, classes: VEHICLE_CLASSES.filter((v) => at(track.id).some((p) => p.vehicleClass === v)) })))
same('one page of them', await amy.ask('social/track', one.id), pages.find((p) => p.track.id === one.id))
same('a stranger has the same book', ours(await nobody.ask('social/recordBook')), recordBook(await all(nobody)))
ok('no such track', await amy.fails('not-found', 'social/track', 'nowhere') && await amy.fails('not-found', 'social/track', { a: 1 }) && !(await amy.ask('social/recordBook', 'nowhere')).length)
// ---- a track's table, its drivers, its clocks
const v = at(one.id)[0]!.vehicleClass, c = at(one.id)[0]!.conditions, table = (posts: LapPost[], f: LeaderboardFilters) => rankLaps(feedOf(posts, { trackId: one.id, ...f }), f.vehicleClass)
for (const f of [{}, { vehicleClass: v }, { vehicleClass: v, conditions: c }, { since: at(one.id)[3]!.createdAt }] as LeaderboardFilters[]) same(`the table by ${JSON.stringify(f)}`, await amy.ask('social/leaderboard', one.id, f), table(laps, f))
ok('a filter that is none is refused', (await Promise.all([{ vehicleClass: 'x' }, { conditions: 1 }, { since: 'x' }, { more: 1 }, 'x', []].map((f) => amy.fails('invalid', 'social/leaderboard', one.id, f)))).every(Boolean) && await amy.fails('not-found', 'social/leaderboard', one.id, { clubId: 'nowhere' }))
same('who drives there', await amy.ask('social/regulars', one.id), regularsOf(at(one.id)))
const clocks: LapClock[] = await amy.ask('social/lapClocks', one.id, v), mine = at(one.id).filter((p) => p.vehicleClass === v && ranked(p)).reverse()
same('every lap of the class with its clock', clocks.map(({ t: _, ...l }) => l), mine.map((p) => ({ id: p.id, author: p.author, lapTimeS: p.lapTimeS, createdAt: p.createdAt })))
ok('each clock is its lap', clocks.every((l) => l.t[0] === 0 && l.t.at(-1) === l.lapTimeS && l.t.length >= 201))
same('the clocks again, kept', await amy.ask('social/lapClocks', one.id, v), clocks)
same('of nowhere, nothing', await Promise.all([amy.ask('social/regulars', 'nowhere'), amy.ask('social/lapClocks', 'nowhere', 'Senior'), amy.ask('social/leaderboard', 'nowhere')]), [[], [], []])

// ---- two drivers, and one
const page = async (u: User): Promise<UserProfile> => (await amy.ask('social/search', u.handle)).drivers.find((d: UserProfile) => d.user.id === u.id)
const who = [...new Map(at(one.id).map((p) => [p.author.id, p.author])).values()], [x, y] = [who[0]!, who[1]!], two = await amy.ask('social/versus', x.handle, y.handle)
same('the two of them', two, { a: await page(x), b: await page(y), tracks: sharedTracks(laps, x.id, y.id) })
ok('not with oneself, not with nobody', await amy.fails('invalid', 'social/versus', x.handle, x.handle) && await amy.fails('not-found', 'social/versus', x.handle, 'nobody_at_all') && await amy.fails('not-found', 'social/versus', x.handle, { a: 1 }))
same('the progress of one', await amy.ask('social/progress', x.handle), progressOf(laps.filter((p) => p.author.id === x.id)))

// ---- goals
const me = await amy.ask('social/me'), other = laps.find((p) => p.author.id !== me.id && ranked(p) && p.media === undefined)!, goals = (): Promise<Goal[]> => amy.ask('social/goals')
for (const g of await goals()) await amy.ask('social/dropGoal', g.id)
const [g1, g2] = await Promise.all([1, 2].map(() => amy.ask('social/setGoal', { postId: other.id }))), typedIn = { trackId: one.id, vehicleClass: v, timeS: 900.00004 }
ok('the same goal twice, at once, is one', g1.id === g2.id && g1.setAt === g2.setAt && (await goals()).length === 1 && (await amy.ask('social/post', other.id)).goal === g1.id)
ok('a time is one to the millisecond', (await amy.ask('social/setGoal', typedIn)).id === (await amy.ask('social/setGoal', { ...typedIn, timeS: 900 })).id && (await goals()).length === 2)
const counted = (posts: LapPost[], all: Goal[]) => goalsOf(all.map((g) => ({ id: g.id, trackId: g.track.id, vehicleClass: g.vehicleClass, targetS: g.targetS, setAt: g.setAt, ...(g.lap ? { lap: g.lap.id } : {}) })), me.id, posts, tracks, () => false)
same('the goals', await goals(), counted(laps, await goals()))
ok('a goal that is none is refused', (await Promise.all([{ ...typedIn, timeS: 0 }, { ...typedIn, timeS: -1 }, { ...typedIn, timeS: '40' }, { ...typedIn, timeS: 1e9 }, { ...typedIn, vehicleClass: 'x' }, { ...typedIn, more: 1 }, null, 'x'].map((d) => amy.fails('invalid', 'social/setGoal', d)))).every(Boolean) &&
  await amy.fails('not-found', 'social/setGoal', { postId: 'nowhere' }) && await amy.fails('not-found', 'social/setGoal', { ...typedIn, trackId: 'nowhere' }) && await nobody.fails('signed-out', 'social/setGoal', typedIn))
const bob = await as('tracks_bob')
await bob.ask('social/dropGoal', g1.id)
ok("another's goals are neither seen nor dropped", !(await bob.ask('social/goals')).some((g: Goal) => g.id === g1.id) && (await goals()).length === 2 && !(await nobody.ask('social/goals')).length)
ok('signed out: no rivals, nobody to learn from, no place', !(await nobody.ask('social/rivals')).length && (await nobody.ask('social/learnFrom')) === null && await nobody.fails('signed-out', 'social/standing', other.id))
ok("where another's lap stands is not told", await amy.fails('forbidden', 'social/standing', other.id) && await amy.fails('not-found', 'social/standing', 'nowhere') && await amy.fails('not-found', 'social/learnFrom', 'nowhere'))
ok("a track of the sample's is nobody's to rename", await amy.fails('forbidden', 'social/renameTrack', one.id, 'Mine') && await amy.fails('not-found', 'social/renameTrack', 'nowhere', 'Mine') && await nobody.fails('signed-out', 'social/renameTrack', one.id, 'Mine'))

// ---- with laps of one's own
if ((await amy.raw('social/share')).error?.message !== 'There is no such question.') {
  const run = Date.now().toString(36), drive = (by: typeof amy, like: LapPost, s: number, visibility = 'public', track: object = { id: like.track.id }): Promise<LapPost> => {
    const t = like.trace.t.map((x) => Math.round((x * s * 1000) / like.lapTimeS) / 1000)
    t[t.length - 1] = s
    return by.ask('social/share', { key: `tracks-${run}-${Math.round(s * 1000)}-${visibility}`, track, lapTimeS: s, trace: { ...like.trace, t }, vehicleClass: like.vehicleClass, conditions: like.conditions, visibility, caption: '' })
  }
  const s3 = (s: number) => Math.round(s * 1000) / 1000, best = Math.min(...at(one.id).filter((p) => p.vehicleClass === v).map((p) => p.lapTimeS)), like = at(one.id).find((p) => p.vehicleClass === v)!, made: LapPost[] = []
  made.push(await drive(amy, like, s3(best + 1.5)))
  made.push(await drive(amy, like, s3(best + 1.2), 'private'))
  const open = await drive(amy, like, s3(best + 1.35)), now = await all(amy), theirs = await all(bob)
  made.push(open)
  same('the goals, with one reached', await goals(), counted(now, await goals()))
  ok('one is reached, and told last', (await goals()).at(-1)!.reached?.id === made[0]!.id)
  same('whom to learn from', await amy.ask('social/learnFrom'), learnFromOf(me.id, now, [], () => false))
  same('where a lap stands', await amy.ask('social/standing', open.id), { ...standingOf(now.find((p) => p.id === open.id)!, now), goals: [] })
  same('a lap of mine alone has no place, but reaches a goal', await amy.ask('social/standing', made[1]!.id), { ...standingOf(now.find((p) => p.id === made[1]!.id)!, now), goals: [] })
  same('the table, with mine', await amy.ask('social/leaderboard', one.id, { vehicleClass: v }), table(now, { vehicleClass: v }))
  same('my progress, to me', await amy.ask('social/progress', me.handle), progressOf(now.filter((p) => p.author.id === me.id)))
  same('my progress, to another', await bob.ask('social/progress', me.handle), progressOf(theirs.filter((p) => p.author.id === me.id)))
  ok('a goal my best has beaten is refused', await amy.fails('invalid', 'social/setGoal', { ...typedIn, timeS: 899 }))
  const name = `Tracks ${run}`, own = await drive(amy, like, 50, 'private', { name }), of = own.track.id
  ok('a track I added is mine alone while nobody sees a lap on it', (await amy.ask('social/track', of)).mine === true && await bob.fails('not-found', 'social/track', of) && await bob.fails('not-found', 'social/setGoal', { ...typedIn, trackId: of }))
  const told = await drive(amy, like, 51, 'public', { id: of })
  ok('and there for others once they see one, not theirs to rename', (await bob.ask('social/track', of)).laps === 1 && (await bob.ask('social/track', of)).mine === false && await bob.fails('forbidden', 'social/renameTrack', of, 'x'))
  ok('its name is mine to change, but for one there is', await amy.fails('taken', 'social/renameTrack', of, one.name.toUpperCase()) && await amy.fails('invalid', 'social/renameTrack', of, ' \u200b ') && (await amy.ask('social/renameTrack', of, `${name} b`)).name === `${name} b` && (await bob.ask('social/post', told.id)).track.name === `${name} b`)
  const aim = await bob.ask('social/setGoal', { postId: told.id })
  if ((await amy.raw('social/remove')).error?.message !== 'There is no such question.') {
    for (const p of [...made, own, told]) await amy.ask('social/remove', p.id)
    ok('the lap to beat is gone, its time stays', !(await bob.ask('social/goals')).some((g: Goal) => g.id === aim.id && (g.lap || g.targetS !== 51)))
  }
  await bob.ask('social/dropGoal', aim.id)
} else console.log('--   share is not answered yet: nothing tried with laps of my own')
if ((await amy.raw('social/block')).error?.message !== 'There is no such question.') {
  const holder = rankLaps(at(one.id), v)[0]!.post.author
  await amy.ask('social/block', holder.handle, true)
  const now = await all(amy)
  same('whom I blocked holds no record for me', [ours(await amy.ask('social/recordBook')), await amy.ask('social/regulars', one.id), await amy.ask('social/progress', holder.handle), (await amy.ask('social/versus', holder.handle, me.handle)).tracks], [recordBook(now), regularsOf(now.filter((p) => p.track.id === one.id)), [], []])
  await amy.ask('social/block', holder.handle, false)
} else console.log('--   block is not answered yet')
for (const g of await goals()) await amy.ask('social/dropGoal', g.id)
ok('dropped, and again', !(await goals()).length && (await amy.raw('social/dropGoal', g1.id)).error === undefined)
done()
