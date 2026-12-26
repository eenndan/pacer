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

await db(`DELETE FROM stories WHERE id LIKE 'order-${run}-%'`)
await db(`DELETE FROM laps WHERE id LIKE 'order-${run}-%'`)
await db(`DELETE FROM users WHERE id LIKE 'order-${run}-%'`)
await db(`UPDATE users SET banned_at = NULL WHERE id = '${out.id}'`)
await Promise.all(Object.values(people).map((p) => p.ask('more/account/close', p.handle)))
done()
