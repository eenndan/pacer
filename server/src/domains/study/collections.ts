// Collections (web/src/community/api/collections.ts): seen as they say, and of the laps in them those the reader may see.
import { meanwhile } from '../../../../web/src/social/meanwhile'
import { COLLECTION_MAX, type Collection, type ShelfPage } from '../../../../web/src/community/types'
import { VISIBILITIES, type Visibility } from '../../../../web/src/social/contracts'
import { matches } from '../../../../web/src/social/maths'
import { Ctx, cursorIn, cursorOf, lost, mayNot, need, no } from '../../ctx'
import { lapsBy, peopleOf, personAt } from '../../dress'
import { limit } from '../../limit'
import { tell } from '../../live'
import { inSight, open, seesLap, stays, unmuted } from '../../see'
import { and, list, sql, Sql } from '../../sql'
import type { Table } from '../table'
import { idIn, keyed, only, text } from './typed'

interface Row { id: string; owner_id: string; title: string; about: string; visibility: Visibility; at: number }
const OWNER = new Sql('s.owner_id', [])
/** The most of one person, how many of everybody's are listed, and how many laps a list of collections holds: past that each shows its first ones. */
const OWN_MAX = 100, LISTED = 24, IN_ALL = 600, SHELF = 8, LOOKERS = 200
const rows = (c: Ctx, where: Sql, n: number): Promise<Row[]> => c.all<Row>(sql`SELECT s.* FROM collections s WHERE ${and(where, open(c, OWNER, new Sql('s.visibility', [])), stays(OWNER))} ORDER BY s.at DESC, s.id DESC LIMIT ${n}`)
/** `few`: so many laps of each, and how many there are. */
async function dress(c: Ctx, all: readonly Row[], few?: number): Promise<Collection[]> {
  if (!all.length) return []
  const each = few ?? (all.length === 1 ? COLLECTION_MAX : Math.min(COLLECTION_MAX, Math.max(4, Math.floor(IN_ALL / all.length))))
  // Those the reader may not see do not take another's place.
  const items = await c.all<{ of: string; lap_id: string; note: string | null; n: number }>(sql`SELECT * FROM (SELECT i.collection_id AS of, i.lap_id, i.note, i.at, ${few ? sql`COUNT(*) OVER (PARTITION BY i.collection_id)` : sql`0`} AS n, ROW_NUMBER() OVER (PARTITION BY i.collection_id ORDER BY i.at, i.lap_id) AS k FROM collection_items i JOIN laps l ON l.id = i.lap_id WHERE i.collection_id IN ${list(all.map((s) => s.id))} AND ${seesLap(c)}) WHERE k <= ${each} ORDER BY k`)
  const [laps, people] = await Promise.all([lapsBy(c, items.map((i) => i.lap_id)), peopleOf(c, all.map((s) => s.owner_id))])
  return all.flatMap((s): Collection[] => {
    const owner = people.get(s.owner_id)
    return owner ? [{ id: s.id, owner, title: s.title, about: s.about, visibility: s.visibility, items: items.flatMap((i) => { const post = i.of === s.id && laps.get(i.lap_id); return post ? [{ post, ...(i.note ? { note: i.note } : {}) }] : [] }), ...(few ? { of: items.find((i) => i.of === s.id)?.n ?? 0 } : {}), ...(s.owner_id === c.who ? { mine: true } : {}) }] : []
  })
}
/** Those of these the reader may see, by id: for whatever they are attached to. */
export const collectionsBy = async (c: Ctx, ids: Iterable<string>): Promise<Map<string, Collection>> => new Map((await dress(c, await rows(c, sql`s.id IN ${list(new Set(ids))}`, 100))).map((s) => [s.id, s]))
async function one(c: Ctx, id: unknown): Promise<Collection> { const [s] = await dress(c, await rows(c, sql`s.id = ${idIn(id)}`, 1)); if (!s) throw lost('That collection')
  // Who said that they looked is told to whose it is, and to each their own: not that anybody else did. Who may see it no more could not take it back, and is not named.
  if (!c.me) return s
  if (!s.mine) return await c.one(sql`SELECT 1 FROM collection_looked WHERE collection_id = ${s.id} AND user_id = ${c.who}`) ? { ...s, looked: true } : s
  const said = await c.all<{ user_id: string; at: number }>(sql`SELECT w.user_id, w.at FROM collection_looked w WHERE w.collection_id = ${s.id} AND ${inSight(c, new Sql('w.user_id', []))} AND ${s.visibility === 'public' ? sql`1` : s.visibility === 'followers' ? sql`EXISTS (SELECT 1 FROM ties f WHERE f.kind = 'follow' AND f.by_id = w.user_id AND f.to_id = ${c.who})` : sql`0`} ORDER BY w.at DESC LIMIT ${LOOKERS}`), who = await peopleOf(c, said.map((w) => w.user_id))
  return { ...s, lookers: said.flatMap((w) => { const user = who.get(w.user_id); return user ? [{ user, at: w.at }] : [] }) }
}
async function own(c: Ctx, id: string): Promise<void> {
  need(c)
  if (await c.one(sql`SELECT 1 FROM collections WHERE id = ${id} AND owner_id = ${c.who}`)) return
  throw (await rows(c, sql`s.id = ${id}`, 1)).length ? mayNot("That isn't yours to change.") : lost('That collection')
}

export const collections = {
  collections: async (c, handle?: unknown): Promise<Collection[]> => {
    const by = handle ? await personAt(c, idIn(handle)) : null
    if (handle && !by) return []
    return dress(c, by ? await rows(c, sql`s.owner_id = ${by.id}`, OWN_MAX) : await rows(c, unmuted(c, OWNER), LISTED))
  },
  /** Everybody's a page at a time, as their cards show them. */
  shelf: async (c, q: unknown, cursor: unknown): Promise<ShelfPage> => {
    if (typeof q !== 'string' || q.length > 200) throw no('Look for something shorter.')
    const at = Number(cursorIn(cursor as string, 1)?.[0] ?? 0), all = (await rows(c, unmuted(c, OWNER), LISTED)).filter((s) => matches(s.title, q) > 0 || matches(s.about, q) > 0), end = at + SHELF
    if (!Number.isInteger(at) || at < 0) throw no('That could not be read.')
    return { items: await dress(c, all.slice(at, end), 4), next: end < all.length ? cursorOf(end) : null, total: all.length }
  },
  collectionOf: one,
  putCollection: async (c, v: unknown): Promise<Collection> => {
    need(c)
    const asked = only(v, 'id', 'key', 'title', 'about', 'visibility', 'lap', 'was'), of = asked.id === undefined ? null : idIn(asked.id), is = of && (await own(c, of), await c.one<{ title: string; about: string; visibility: Visibility }>(sql`SELECT title, about, visibility FROM collections WHERE id = ${of} AND owner_id = ${c.who}`))
    if (of && !is) throw lost('That collection')
    // Of one that is there, what was left alone in the form is as it stands (social/meanwhile.ts).
    const d = is && asked.was ? { ...is, id: of, ...meanwhile({ title: asked.title, about: asked.about, visibility: asked.visibility, was: asked.was }, is, { title: 'the name', about: 'what it is about', visibility: 'who sees it' }) } as typeof asked : asked, title = text(d.title, 60, 'Give it a name.'), about = text(d.about, 160), visibility = d.visibility as Visibility
    if (!VISIBILITIES.includes(visibility)) throw no("That can't be chosen here.")
    const id = d.id === undefined ? keyed('co', c, d.key) : idIn(d.id)
    if (is) {
      // Another device was quicker by a moment: decided anew, from what stands now.
      if (!(await c.run(sql`UPDATE collections SET title = ${title}, about = ${about}, visibility = ${visibility} WHERE id = ${id} AND owner_id = ${c.who} AND (title, about, visibility) IS (${is.title}, ${is.about}, ${is.visibility})`))) return collections.putCollection(c, v)
    } else {
      if (asked.lap !== undefined && !(await c.one(sql`SELECT 1 FROM laps l WHERE l.id = ${idIn(asked.lap)} AND ${seesLap(c)}`))) throw lost('That lap')   // before there is one without it
      await limit(c, 'collection', 30, 36e5)
      await c.run(sql`INSERT INTO collections (id, owner_id, title, about, visibility, at) SELECT ${id}, ${c.who}, ${title}, ${about}, ${visibility}, ${c.now} WHERE (SELECT COUNT(*) FROM collections WHERE owner_id = ${c.who}) < ${OWN_MAX} ON CONFLICT (id) DO NOTHING`)
      if (!(await c.one(sql`SELECT 1 FROM collections WHERE id = ${id} AND owner_id = ${c.who}`))) throw no(`${OWN_MAX} collections at most.`)
    }
    tell(c, [c.who], { names: ['sets'] })
    if (d.id === undefined && d.lap !== undefined) return collections.collect(c, id, d.lap)   // the lap it was made for (SRV-101)
    return one(c, id)
  },
  removeCollection: async (c, of: unknown): Promise<void> => {
    const id = idIn(of)
    await own(c, id)
    await c.run(sql`DELETE FROM collections WHERE id = ${id} AND owner_id = ${c.who}`)
    tell(c, [c.who], { names: ['sets', 'set-items'] })
  },
  /** Without a `note` the one there is stays; '' takes it away. */
  collect: async (c, of: unknown, lap: unknown, on: unknown = true, note?: unknown): Promise<Collection> => {
    const id = idIn(of), post = idIn(lap), n = note === undefined || note === null ? undefined : text(note, 140) || null
    await own(c, id)
    if (!on) await c.run(sql`DELETE FROM collection_items WHERE collection_id = ${id} AND lap_id = ${post}`)
    else {
      if (!(await c.one(sql`SELECT 1 FROM laps l WHERE l.id = ${post} AND ${seesLap(c)}`))) throw lost('That lap')
      const put = await c.run(sql`INSERT INTO collection_items (collection_id, lap_id, note, at) SELECT ${id}, l.id, ${n}, ${c.now} FROM laps l WHERE l.id = ${post} AND ${seesLap(c)} AND (SELECT COUNT(*) FROM collection_items WHERE collection_id = ${id} AND lap_id <> ${post}) < ${COLLECTION_MAX}
        ON CONFLICT (collection_id, lap_id) DO UPDATE SET note = ${n === undefined ? new Sql('note', []) : sql`excluded.note`}`)
      if (!put) throw no(`${COLLECTION_MAX} laps at most.`)
    }
    tell(c, [c.who], { names: ['set-items'] })
    return one(c, id)
  },
  /** Its laps in this order. One it does not name, for it is not to be seen just now or came meanwhile, stays in the place it has. */
  orderLaps: async (c, of: unknown, laps: unknown): Promise<Collection> => {
    const id = idIn(of)
    if (!Array.isArray(laps) || laps.length > COLLECTION_MAX || !laps.every((x) => typeof x === 'string')) throw no('That could not be read.')
    await own(c, id)
    const had = await c.all<{ lap_id: string; at: number }>(sql`SELECT lap_id, at FROM collection_items WHERE collection_id = ${id} ORDER BY at, lap_id`), at = new Map((laps as string[]).map((x, i) => [x, i])), first = had[0]?.at ?? c.now, said = had.filter((x) => at.has(x.lap_id)).sort((a, b) => at.get(a.lap_id)! - at.get(b.lap_id)!)
    const now = had.map((x) => (at.has(x.lap_id) ? said.shift()! : x)).map((x, i) => ({ id: x.lap_id, at: first + i }))
    await c.run(sql`UPDATE collection_items SET at = (SELECT value ->> 'at' FROM json_each(${JSON.stringify(now)}) WHERE value ->> 'id' = lap_id) WHERE collection_id = ${id} AND lap_id IN (SELECT value ->> 'id' FROM json_each(${JSON.stringify(now)}))`)
    tell(c, [c.who], { names: ['set-items'] })
    return one(c, id)
  },
  /** The reader's own word that they looked at it, or that they did not. */
  looked: async (c, of: unknown, on: unknown = true): Promise<Collection> => {
    const id = idIn(of), me = need(c)
    // Taken back also where it is no more to be seen.
    if (!on) await c.run(sql`DELETE FROM collection_looked WHERE collection_id = ${id} AND user_id = ${me.id}`)
    const s = await one(c, id)
    if (s.mine) throw mayNot('It is yours.')
    if (on) { await limit(c, 'looked', 60, 36e5); await c.run(sql`INSERT INTO collection_looked (collection_id, user_id, at) SELECT id, ${me.id}, ${c.now} FROM collections WHERE id = ${id} ON CONFLICT DO NOTHING`) }
    tell(c, [c.who, s.owner.id], { names: ['sets'] })
    return one(c, id)
  },
} satisfies Table
