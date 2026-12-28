// Collections, names, rings of stories and the counts of a track, each worked out here from all that is in the store and by the page's own rules, for readers who do not see the same: signed out, one who
// follows, one who blocked, one who was blocked, one who muted, the one whose it is, and somebody shut out by staff in between.
import { isDeepStrictEqual } from 'node:util'
import { matches, plain } from '../../../../web/src/social/maths'
import { ringOf, type Collection, type Ring, type StoryRing } from '../../../../web/src/community/types'
import type { TrackPage, User } from '../../../../web/src/social/contracts'
// @ts-expect-error plain JavaScript
import { BASE, as, done, ok, sampleDrive } from '../../client.mjs'

type Me = { id: string; handle: string; ask: (path: string, ...a: unknown[]) => Promise<any> }   // eslint-disable-line @typescript-eslint/no-explicit-any
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json() as { result: { uuid: string }[] }).result[0]!.uuid, run = Date.now().toString(36).slice(-6)
const db = async (sql: string): Promise<any[][]> => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json() as any; if (!a.success) throw new Error(`${a.errors[0].message}: ${sql.slice(0, 300)}`); return a.result.at(-1).results.rows }   // eslint-disable-line @typescript-eslint/no-explicit-any
/** Asked again while other parts write in between: what is really another stays so. */
async function same(what: string, f: () => Promise<[unknown, unknown]>): Promise<void> {
  let r = await f()
  for (let i = 0; i < 8 && !isDeepStrictEqual(...r); i++) { await new Promise((go) => setTimeout(go, 300 * i)); r = await f() }
  const is = isDeepStrictEqual(...r)
  ok(what, is)
  if (!is) console.log('     is ', JSON.stringify(r[0]).slice(0, 700), '\n     not', JSON.stringify(r[1]).slice(0, 700))
}
const name = (x: string): string => `order_${x}${run}`, NAMES = ['own', 'fan', 'shy', 'cut', 'far', 'out'] as const
const people = Object.fromEntries(await Promise.all(NAMES.map(async (x) => { const p = await as(name(x)); return [x, Object.assign(p, { id: (await p.ask('social/me')).id, handle: name(x) })] }))) as Record<typeof NAMES[number], Me>
const { own, fan, shy, cut, far, out } = people, nobody = Object.assign(await as(), { id: '', handle: '' }) as Me
const READERS: [string, Me][] = [['signed out', nobody], ['whose they are', own], ['a follower', fan], ['who muted', shy], ['who was blocked', cut], ['who blocked', far]]
await fan.ask('social/follow', own.handle, true)
await shy.ask('social/follow', own.handle, true)
await shy.ask('social/mute', own.handle, true)
await own.ask('social/block', cut.handle, true)
await far.ask('social/block', own.handle, true)
/** What this reader follows, mutes, and has a block with; and who is shut out. */
async function ties(p: Me): Promise<{ follows: Set<string>; mutes: Set<string>; cut: Set<string>; shut: Set<string> }> {
  const all = await db(`SELECT kind, by_id, to_id FROM ties WHERE by_id = '${p.id}' OR to_id = '${p.id}'`), mine = (k: string) => all.filter((t) => t[0] === k && t[1] === p.id).map((t) => t[2] as string)
  return { follows: new Set(mine('follow')), mutes: new Set(mine('mute')), cut: new Set(all.filter((t) => t[0] === 'block').map((t) => (t[1] === p.id ? t[2] : t[1]) as string)), shut: new Set((await db('SELECT id FROM users WHERE banned_at IS NOT NULL')).map((r) => r[0] as string)) }
}
const now = Date.now(), quote = (s: string): string => `'${s.replaceAll("'", "''")}'`
/** As the store orders texts. */
const letters = (a: string, b: string): number => Buffer.compare(Buffer.from(a), Buffer.from(b))

// ---- collections: the newest, some at one moment, and between them those that are not for everybody: more than are listed
await db(`INSERT INTO collections (id, owner_id, title, visibility, at) VALUES ${Array.from({ length: 60 }, (_, i) => `('order-${run}-${String(i * 37 % 60).padStart(2, '0')}', '${[own, own, fan, far, out][i % 5]!.id}', 'Order ${run} ${i}', '${['public', 'followers', 'public', 'private'][i % 4]}', ${now + 36e5 - Math.floor(i / 3) * 1000})`).join()}`)
await db(`UPDATE users SET banned_at = 1 WHERE id = '${out.id}'`)
const listed = async (p: Me): Promise<string[]> => {
  const t = await ties(p), all = await db('SELECT id, owner_id, visibility, at FROM collections')
  return all.filter(([, by, v]) => !t.shut.has(by) && !t.mutes.has(by) && (by === p.id || (!t.cut.has(by) && (v === 'public' || (v === 'followers' && t.follows.has(by)))))).sort((a, b) => b[3] - a[3] || letters(b[0], a[0])).slice(0, 24).map((r) => r[0])
}
for (const [who, p] of READERS) await same(`${who}: the collections, the newest first`, async () => {
  const paged: Collection[] = []
  for (let next: string | null = null; ;) { const one = await p.ask('community/collections/shelf', '', next); paged.push(...one.items); if (!(next = one.next)) break }
  const want = await listed(p)
  return [[(await p.ask('community/collections/collections')).map((s: Collection) => s.id), paged.map((s) => s.id)], [want, want]]
})
await db(`DELETE FROM collections WHERE id LIKE 'order-${run}-%'`)

// ---- names: several called the same, by a later word, by the handle, inside a word, letters with accents and ones beyond the first 65,536; and more than a thousand that one letter finds
const word = `q${run}`, crowded = `w${run}`, extra = [`Ab${word}`, `Zz ${word}`, `${word} Ann`, `${word}`, `Ünter ${word}`, `${word} \u{1F3CE} b`, `${word} \uffee a`, `Same ${word}`, `Same ${word}`, `same  ${word}`, `Mid${word}dle`, `Mid${word}dle x`]
await db(`INSERT INTO users (id, handle, name, avatar_seed, created_at) VALUES ${extra.map((n, i) => `('order-${run}-${i}', 'o${i % 3}${word}_${i}', ${quote(n)}, 1, 1)`).join()}`)
await db(`WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < 1100) INSERT INTO users (id, handle, name, avatar_seed, created_at) SELECT 'order-${run}-m' || n, 'm${crowded}' || n, CASE n % 3 WHEN 0 THEN 'Yy' ELSE 'Kk' END || (n * 7919 % 1100) || ' ${crowded}', 1, 1 FROM r`)
await db(`UPDATE users SET banned_at = 1 WHERE id IN ('order-${run}-2', 'order-${run}-10', 'order-${run}-m1007')`)
await own.ask('social/block', `o0${word}_3`, true)
await own.ask('social/block', `o2${word}_11`, true)
for (let i = 0; i < 6; i++) await nobody.ask('social/search', word)
type Named = { id: string; name: string; handle: string }
const everybody = async (p: Me): Promise<Named[]> => { const t = await ties(p); return (await db('SELECT id, name, handle FROM users')).map(([id, n, handle]) => ({ id, name: n, handle })).filter((u) => !t.shut.has(u.id) && !t.cut.has(u.id)) }
const finds = async (p: Me, q: string): Promise<string[]> => {
  const rank = (u: Named): number => Math.max(matches(u.name, q), matches(u.handle, q)), all = (await everybody(p)).map((u) => [u, rank(u)] as const).filter((x) => x[1])
  return all.sort((a, b) => b[1] - a[1] || letters(plain(a[0].name), plain(b[0].name))).slice(0, 100).map((x) => plain(x[0].name))
}
for (const [who, p] of READERS) for (const q of [word, ` ${word.toUpperCase()} `, `same ${word}`, `unter`, `id${word}`, `${word.slice(1)}d`, `o1${word}`, `${word} \u{1F3CE}`, 'nobody at all', ''])
  await same(`${who}: who is called ${JSON.stringify(q.replaceAll(run, '…'))}`, async () => { const [is, want] = [(await p.ask('more/boards/people', q)) as User[], await finds(p, q)]; return [[is.map((u) => plain(u.name)), new Set(is.map((u) => u.id)).size], [want, want.length]] })
// How many there are is said of those one may know of alone: the lists leave out the others by themselves, a count does not.
for (const [who, p] of READERS) for (const q of [word, `id${word}`]) await same(`${who}: how many ${JSON.stringify(q.replaceAll(run, '…'))} finds`, async () => [(await p.ask('more/boards/found', q)).total, (await finds(p, q)).length])
// Of more than a thousand the first thousand words are looked at, those begin with what was asked for; of those the page has the first by name.
for (const [who, p] of READERS.slice(0, 3)) await same(`${who}: a hundred of more than a thousand`, async () => {
  const w = crowded, all = (await everybody(p)).filter((u) => plain(u.name).endsWith(` ${w}`)).sort((a, b) => letters(a.id, b.id)).slice(0, 1000)
  return [((await p.ask('more/boards/people', w)) as User[]).map((u) => plain(u.name)), all.map((u) => plain(u.name)).sort(letters).slice(0, 100)]
})
await own.ask('social/block', `o0${word}_3`, false)
await own.ask('social/block', `o2${word}_11`, false)

// ---- tracks: laps and drivers with those that do not rank, at one and at a page of them, for who follows few and for who follows people with many laps for their followers (server/src/tracks.ts `countsOf` has two ways)
const given = await sampleDrive(), share = (p: Me, key: string, more: object = {}, times = 1.2) => p.ask('social/share', { key: `order-${key}-${run}`, track: { name: `Order ${run}` }, lapTimeS: Math.round(given.trace.t.at(-1) * times * 1000) / 1000, trace: { ...given.trace, t: given.trace.t.map((t: number) => t * times) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const laps = { open: await share(own, 'open'), friends: await share(own, 'friends', { visibility: 'followers', vehicleClass: 'Junior' }), closed: await share(own, 'closed', { visibility: 'private', vehicleClass: 'Car' }), fan: await share(fan, 'fan', { visibility: 'followers' }, 1.1), far: await share(far, 'far', {}, 1.3), hid: await share(own, 'hid', {}, 1.4), best: await share(fan, 'best', {}, 1.05) }
await db(`UPDATE laps SET hidden_at = 1 WHERE id = '${laps.hid.id}'`)
const track = laps.open.track.id as string, also = [0, 1, 2, 3].map((i) => `order-${run}-a${i}`), num = (after: string): string => `CAST(substr(id, ${after.length + 1}) AS INTEGER)`, m = `order-${run}-m`
for (const id of also) await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${id}', 'Order ${run} ${id.slice(-1)}', '${id}', length_m, outline, 0, 0 FROM tracks LIMIT 1`)
const put = async (key: string, from: string, at: string, visibility: string, more = ''): Promise<void> => {
  await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) SELECT 'order-${run}-${key}' || row_number() OVER (ORDER BY id), id, '${at}', 900, ${now}, 'Rental', 'Dry', '${visibility}', '[300,300,300]' FROM (${from}) ${more}`)
  await db(`INSERT INTO lap_data (lap_id, trace) SELECT id, (SELECT trace FROM lap_data LIMIT 1) FROM laps WHERE id LIKE 'order-${run}-${key}%' AND id NOT IN (SELECT lap_id FROM lap_data)`)
}
// One where a private lap is all there is: its driver alone knows of the track. One with laps for followers alone. One out of a file, and one of the demo's.
await put('p', `SELECT '${own.id}' AS id`, also[0]!, 'private')
await put('f', `SELECT '${own.id}' AS id UNION ALL SELECT '${fan.id}' UNION ALL SELECT id FROM users WHERE id LIKE '${m}%' AND ${num(m)} <= 60`, also[1]!, 'followers')
await put('k', `SELECT '${fan.id}' AS id UNION ALL SELECT '${own.id}'`, also[2]!, 'public')
await db(`UPDATE laps SET kept_by = author_id, said_by = '{"id":"f:x","handle":"x","name":"X","avatarSeed":1}' WHERE track_id = '${also[2]}' AND author_id = '${fan.id}'`)
await put('d', `SELECT '${own.id}' AS id`, also[3]!, 'public')
await db(`UPDATE laps SET demo = 1 WHERE track_id = '${also[3]}'`)
/** Of these tracks what this reader sees: none, and they do not know of it. */
const counted = async (p: Me, id: string): Promise<unknown> => {
  const t = await ties(p), all = (await db(`SELECT author_id, visibility, hidden_at, vehicle_class, kept_by, said_by FROM laps WHERE track_id = '${id}' AND gone_at IS NULL`)).filter(([by, v, hid, , kept]) => (kept ? kept === p.id : by === p.id || (!hid && !t.shut.has(by) && !t.cut.has(by) && (v === 'public' || (v === 'followers' && t.follows.has(by))))))
  return all.length ? [id, all.length, new Set(all.map((l) => (l[5] ? JSON.parse(l[5]).id : l[0]) as string)).size, [...new Set(all.map((l) => l[3] as string))].sort()] : null
}
const told = (x: TrackPage | undefined): unknown => x && [x.track.id, x.laps, x.drivers, [...x.classes].sort()]
const counts = async (many: string): Promise<void> => {
  for (const [who, p] of READERS) await same(`${who}${many}: the laps, drivers and classes of a track and of a page of them, and how many tracks`, async () => {
    const want = (await Promise.all([track, ...also].map((id) => counted(p, id)))).filter(Boolean), [one, all, found] = await Promise.all([p.ask('social/track', track), p.ask('social/search', `order ${run}`), p.ask('more/boards/found', `order ${run}`)])
    return [[told(one.page ?? one), all.tracks.map(told), found.total], [want[0], want, want.length]]
  })
}
await counts('')
for (const p of [fan, shy, cut]) await db(`INSERT INTO ties SELECT 'follow', '${p.id}', id, 1 FROM users WHERE id LIKE '${m}%' AND ${num(m)} <= 60`)
await counts(', who follows many')
// Hundreds for followers alone, at another track: all of them would be gone through.
await put('h', `WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < 300) SELECT '${m}1' AS id FROM r`, also[1]!, 'followers')
await counts(', and one of them has hundreds for followers')

// ---- stories: whose, in which order, how many are new and whether a record is among them, out of the stories themselves; and room for forty, of those they follow before others
let n = 0
const tale = async (by: Me, body: object, ago: number, more: { until?: number; hidden?: 1 } = {}): Promise<string> => { const id = `order-${run}-s${++n}`; await db(`INSERT INTO stories (id, by_id, at, until, body, hidden_at) VALUES ('${id}', '${by.id}', ${Date.now() - ago}, ${more.until ?? Date.now() - ago + 864e5}, ${quote(JSON.stringify(body))}, ${more.hidden ?? 'NULL'})`); return id }
const lap = (l: { id: string }) => ({ attach: { kind: 'lap', postId: l.id } })
await tale(own, lap(laps.open), 5000)
await tale(own, lap(laps.friends), 4000)
await tale(own, lap(laps.closed), 3000)
await tale(own, lap(laps.hid), 2900)
await tale(own, { attach: { kind: 'compare', a: laps.open.id, b: laps.far.id } }, 2800)
await tale(own, { attach: { kind: 'compare', a: laps.open.id, b: laps.closed.id } }, 2700)
await tale(own, { poll: { ask: 'Which?', a: { kind: 'lap', postId: laps.best.id }, b: { kind: 'lap', postId: laps.friends.id } } }, 2600)
await tale(own, lap(laps.open), 2500, { hidden: 1 })
const over = await tale(own, lap(laps.open), 864e5 + 6e4)
await db(`INSERT INTO highlights (id, by_id, title, stories, at) VALUES ('order-${run}-h', '${own.id}', 'Kept', '["${over}"]', 1)`)
const best = await tale(fan, lap(laps.best), 2400)
await tale(fan, lap(laps.fan), 2300)
await tale(far, lap(laps.far), 2200)
// A lap by somebody shut out since, beside one that is there: there is nothing to show.
await put('o', `SELECT '${out.id}' AS id`, track, 'public')
await tale(far, { attach: { kind: 'compare', a: laps.far.id, b: `order-${run}-o1` } }, 2150)
// A record that is only in a collection.
const shifter = await share(far, 'shifter', { vehicleClass: 'Shifter' }), few = await far.ask('community/collections/putCollection', { title: `Few ${run}`, visibility: 'public' })
await far.ask('community/collections/collect', few.id, shifter.id)
await tale(far, { attach: { kind: 'collection', id: few.id } }, 2140)
const set = await own.ask('community/collections/putCollection', { title: `Order ${run}`, visibility: 'followers' })
await own.ask('community/collections/collect', set.id, laps.open.id)
await tale(own, { attach: { kind: 'collection', id: set.id } }, 2100)
await tale(own, { attach: { kind: 'collection', id: 'nowhere' } }, 2000)
await tale(out, lap(laps.open), 1900)
const rings = (what: string) => Promise.all(READERS.map(([who, p]) => same(`${who}${what}: the rings are those of the stories`, async () => {
  const [is, whole, row] = await Promise.all([p.ask('community/stories/rings') as Promise<Ring[]>, p.ask('community/stories/stories') as Promise<StoryRing[]>, p.ask('community/stories/row', own.handle)])
  return [[is, row.rings.map((r: StoryRing) => [r.author, r.unseen, r.stories.map((s) => [s.id, s.at, s.until, !!s.seen, !!s.mine])])], [whole.map(ringOf), whole.map((r) => [r.author, r.unseen, r.stories.map((s) => [s.id, s.at, s.until, !!s.seen, !!s.mine])])]]
})))
await rings('')
const record = async (p: Me): Promise<unknown> => ((await p.ask('community/stories/rings')) as Ring[]).find((r) => r.author.id === fan.id)
await same('two stories of the driver with a record in a collection, and it is told', async () => { const r = ((await nobody.ask('community/stories/rings')) as Ring[]).find((x) => x.author.id === far.id); return [[r?.count, r?.record], [2, true]] })
await same('a record is told of, until it has been seen', async () => { const was = [(await record(nobody) as Ring)?.record, (await record(shy) as Ring)?.record]; await shy.ask('community/stories/seenStory', best); return [[...was, (await record(shy) as Ring)?.record ?? null], [true, true, null]] })
await same('nothing of a lap that is not theirs, of one hidden, one over, or of who is muted, blocked or shut out', async () => {
  const of = async (p: Me, by: Me): Promise<number> => ((await p.ask('community/stories/rings')) as Ring[]).find((r) => r.author.id === by.id)?.count ?? 0
  return [await Promise.all([of(nobody, own), of(fan, own), of(own, own), of(shy, own), of(cut, own), of(far, own), of(fan, out), of(cut, far)]), [2, 5, 8, 0, 0, 0, 0, 2]]
})
await fan.ask('community/stories/seenStory', `order-${run}-s1`)
// So many that not all have room: of whom one follows the last forty, though others were later.
await db(`INSERT INTO stories (id, by_id, at, until, body) SELECT 'order-${run}-t' || substr(id, ${`order-${run}-m`.length + 1}), id, ${Date.now() - 6e4} + (CAST(substr(id, ${`order-${run}-m`.length + 1}) AS INTEGER) * 7919 % 101) * 100, ${Date.now() + 8e7}, ${quote(JSON.stringify(lap(laps.best)))} FROM users WHERE id LIKE 'order-${run}-m%' AND CAST(substr(id, ${`order-${run}-m`.length + 1}) AS INTEGER) <= 100`)
await rings(', with a hundred more')
await same('there is room for forty: one\'s own and those one follows, the last to post first', async () => {
  const t = await ties(fan), last = new Map<string, number>()
  for (const [by, when] of await db(`SELECT by_id, at FROM stories WHERE until > ${Date.now()} AND at > ${Date.now() - 864e5} AND hidden_at IS NULL ORDER BY at`)) if (t.follows.has(by) && !t.cut.has(by) && !t.mutes.has(by)) last.set(by, when)
  const want = [fan.id, ...[...last].sort((a, b) => b[1] - a[1] || letters(a[0], b[0])).slice(0, 39).map((x) => x[0])].filter((id) => !t.shut.has(id))
  return [((await fan.ask('community/stories/rings')) as Ring[]).map((r) => r.author.id).sort(), want.sort()]
})
// Whom one blocked takes nobody's place: they have posted last of all, and forty others are there. Whoever staff has shut out does, as ever: so theirs goes first.
await db(`DELETE FROM stories WHERE by_id = '${out.id}'`)
await db(`INSERT INTO ties SELECT 'block', '${far.id}', by_id, 1 FROM (SELECT by_id FROM stories WHERE id LIKE 'order-${run}-t%' ORDER BY at DESC LIMIT 20)`)
await same('nor does whoever is blocked take a place', async () => [((await far.ask('community/stories/rings')) as Ring[]).length, 40])

// ---- Explore: of more than sixty who hold as many records the first by their ids are looked at, whether or not a board of theirs is worked out. (The boards are made up: what is counted is the book.)
// The first of them has two that wait: the one laid in below, and that of their class at the first track.
const level = 60, boards = `order-${run}-b`
await db(`WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < ${level}) INSERT INTO held (track_id, vehicle_class, lap_id, author_id, best_s, at, steps) SELECT '${boards}' || r.n || '-' || u.id, 'Other', 'none', u.id, 1, 0, '[]' FROM r CROSS JOIN (SELECT id FROM users WHERE id LIKE '${m}%' AND ${num(m)} BETWEEN 1 AND 70) u WHERE r.n < ${level - 1} OR u.id <> '${m}1'`)
await put('q', `SELECT id FROM users WHERE id LIKE '${m}%' AND ${num(m)} BETWEEN 1 AND 70`, track, 'public')
await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${boards}', '${boards}', '${boards}', length_m, outline, 0, 0 FROM tracks LIMIT 1`)
await put('e', `SELECT '${m}1' AS id`, boards, 'public')
// The others have shared as much of late, or that one would come first by it.
await put('r', `SELECT id FROM users WHERE id LIKE '${m}%' AND ${num(m)} BETWEEN 2 AND 70`, track, 'public')
await same('the one whose board waits is among the first six', async () => {
  const waits = (await db(`SELECT steps IS NULL FROM held WHERE track_id = '${boards}'`))[0]?.[0]
  // Nobody else holds so many: the sixty first by id, and of those by how much they shared, then by handle.
  const some = (await db(`SELECT id, handle FROM users WHERE id LIKE '${m}%' AND ${num(m)} BETWEEN 1 AND 70 ORDER BY id LIMIT 60`)).map((r) => [r[0], r[1]] as [string, string]), is = (await nobody.ask('social/explore')).drivers.map((d: { profile: { user: User } }) => d.profile.user.id) as string[]
  return [[waits, is.includes(`${m}1`), is.every((id) => some.some((x) => x[0] === id))], [1, true, true]]
})
await db(`DELETE FROM held WHERE track_id LIKE '${boards}%'`)
ok('and who holds how many is right once those are gone', !(await db(`SELECT 1 FROM holders WHERE author_id LIKE '${m}%' AND n <> (SELECT COUNT(*) FROM held WHERE author_id = holders.author_id AND steps IS NOT NULL)`)).length)

await db(`DELETE FROM stories WHERE id LIKE 'order-${run}-%'`)
await db(`DELETE FROM laps WHERE id LIKE 'order-${run}-%'`)
await db(`DELETE FROM users WHERE id LIKE 'order-${run}-%'`)
await db(`DELETE FROM tracks WHERE id LIKE 'order-${run}-%'`)
await db(`UPDATE users SET banned_at = NULL WHERE id = '${out.id}'`)
await Promise.all(Object.values(people).map((p) => p.ask('more/account/close', p.handle, true)))
done()
