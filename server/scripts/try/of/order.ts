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
await db(`UPDATE users SET banned_at = 1 WHERE id IN ('order-${run}-2', 'order-${run}-m1007')`)
await own.ask('social/block', `o0${word}_3`, true)
for (let i = 0; i < 6; i++) await nobody.ask('social/search', word)
type Named = { id: string; name: string; handle: string }
const everybody = async (p: Me): Promise<Named[]> => { const t = await ties(p); return (await db('SELECT id, name, handle FROM users')).map(([id, n, handle]) => ({ id, name: n, handle })).filter((u) => !t.shut.has(u.id) && !t.cut.has(u.id)) }
const finds = async (p: Me, q: string): Promise<string[]> => {
  const rank = (u: Named): number => Math.max(matches(u.name, q), matches(u.handle, q)), all = (await everybody(p)).map((u) => [u, rank(u)] as const).filter((x) => x[1])
  return all.sort((a, b) => b[1] - a[1] || letters(plain(a[0].name), plain(b[0].name))).slice(0, 100).map((x) => plain(x[0].name))
}
for (const [who, p] of READERS) for (const q of [word, ` ${word.toUpperCase()} `, `same ${word}`, `unter`, `id${word}`, `${word.slice(1)}d`, `o1${word}`, `${word} \u{1F3CE}`, 'nobody at all', ''])
  await same(`${who}: who is called ${JSON.stringify(q.replaceAll(run, '…'))}`, async () => { const [is, want] = [(await p.ask('more/boards/people', q)) as User[], await finds(p, q)]; return [[is.map((u) => plain(u.name)), new Set(is.map((u) => u.id)).size], [want, want.length]] })
// Of more than a thousand the first thousand words are looked at, those begin with what was asked for; of those the page has the first by name.
for (const [who, p] of READERS.slice(0, 3)) await same(`${who}: a hundred of more than a thousand`, async () => {
  const w = crowded, all = (await everybody(p)).filter((u) => plain(u.name).endsWith(` ${w}`)).sort((a, b) => letters(a.id, b.id)).slice(0, 1000)
  return [((await p.ask('more/boards/people', w)) as User[]).map((u) => plain(u.name)), all.map((u) => plain(u.name)).sort(letters).slice(0, 100)]
})
await own.ask('social/block', `o0${word}_3`, false)

// ---- a track: laps and drivers with those that do not rank, where it has few laps, where it has many and the reader follows few, and where they follow many (server/src/tracks.ts `countsOf` looks for them in two ways)
const given = await sampleDrive(), share = (p: Me, key: string, more: object = {}, times = 1.2) => p.ask('social/share', { key: `order-${key}-${run}`, track: { name: `Order ${run}` }, lapTimeS: Math.round(given.trace.t.at(-1) * times * 1000) / 1000, trace: { ...given.trace, t: given.trace.t.map((t: number) => t * times) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const laps = { open: await share(own, 'open'), friends: await share(own, 'friends', { visibility: 'followers', vehicleClass: 'Junior' }), closed: await share(own, 'closed', { visibility: 'private', vehicleClass: 'Car' }), fan: await share(fan, 'fan', { visibility: 'followers' }, 1.1), far: await share(far, 'far', {}, 1.3), hid: await share(own, 'hid', {}, 1.4), best: await share(fan, 'best', {}, 1.05) }
await db(`UPDATE laps SET hidden_at = 1 WHERE id = '${laps.hid.id}'`)
const track = laps.open.track.id as string
const counted = async (p: Me): Promise<unknown> => {
  const t = await ties(p), all = (await db(`SELECT author_id, visibility, hidden_at, vehicle_class FROM laps WHERE track_id = '${track}' AND gone_at IS NULL AND kept_by IS NULL`)).filter(([by, v, hid]) => by === p.id || (!hid && !t.shut.has(by) && !t.cut.has(by) && (v === 'public' || (v === 'followers' && t.follows.has(by)))))
  return [all.length, new Set(all.map((l) => l[0])).size, [...new Set(all.map((l) => l[3] as string))].sort()]
}
const told = (x: TrackPage | undefined): unknown => x && [x.laps, x.drivers, [...x.classes].sort()]
async function counts(many: string): Promise<void> {
  for (const [who, p] of READERS) await same(`${who}${many}: the laps, drivers and classes of a track`, async () => { const want = await counted(p); return [[told((await p.ask('social/track', track)).page ?? await p.ask('social/track', track)), told((await p.ask('social/search', `order ${run}`)).tracks[0])], [want, want]] })
}
await counts('')
// Ranked laps of the crowd's, so many that it is by whom the reader follows.
await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) SELECT 'order-${run}-l' || substr(id, ${`order-${run}-m`.length + 1}), id, '${track}', 900, ${now}, 'Rental', 'Dry', 'public', '[300,300,300]' FROM users WHERE id LIKE 'order-${run}-m%' AND CAST(substr(id, ${`order-${run}-m`.length + 1}) AS INTEGER) <= 150`)
await db(`INSERT INTO lap_data (lap_id, trace) SELECT id, (SELECT trace FROM lap_data LIMIT 1) FROM laps WHERE id LIKE 'order-${run}-l%'`)
await counts(', at a full track')
const crowd = [fan, shy, cut].map((p) => `INSERT INTO ties SELECT 'follow', '${p.id}', id, 1 FROM users WHERE id LIKE 'order-${run}-m%' AND CAST(substr(id, ${`order-${run}-m`.length + 1}) AS INTEGER) <= 60`)
for (const sql of crowd) await db(sql)
await counts(', who follows many')

await db(`DELETE FROM stories WHERE id LIKE 'order-${run}-%'`)
await db(`DELETE FROM laps WHERE id LIKE 'order-${run}-%'`)
await db(`DELETE FROM users WHERE id LIKE 'order-${run}-%'`)
await db(`UPDATE users SET banned_at = NULL WHERE id = '${out.id}'`)
await Promise.all(Object.values(people).map((p) => p.ask('more/account/close', p.handle)))
done()
