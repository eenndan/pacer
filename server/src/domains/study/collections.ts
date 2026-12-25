// Collections (web/src/community/api/collections.ts): seen as they say, and of the laps in them those the reader may see.
import { COLLECTION_MAX, type Collection } from '../../../../web/src/community/types'
import { VISIBILITIES, type Visibility } from '../../../../web/src/social/contracts'
import { Ctx, lost, mayNot, need, no } from '../../ctx'
import { lapsBy, peopleOf, personAt } from '../../dress'
import { limit } from '../../limit'
import { tell } from '../../live'
import { open, seesLap, stays, unmuted } from '../../see'
import { and, list, sql, Sql } from '../../sql'
import type { Table } from '../table'
import { idIn, keyed, only, text } from './typed'

interface Row { id: string; owner_id: string; title: string; about: string; visibility: Visibility; at: number }
const OWNER = new Sql('s.owner_id', [])
/** The most of one person, how many of everybody's are listed, and how many laps a list of collections holds: past that each shows its first ones. */
const OWN_MAX = 100, LISTED = 24, IN_ALL = 600
const rows = (c: Ctx, where: Sql, n: number): Promise<Row[]> => c.all<Row>(sql`SELECT s.* FROM collections s WHERE ${and(where, open(c, OWNER, new Sql('s.visibility', [])), stays(OWNER))} ORDER BY s.at DESC, s.id DESC LIMIT ${n}`)
async function dress(c: Ctx, all: readonly Row[]): Promise<Collection[]> {
  if (!all.length) return []
  const each = all.length === 1 ? COLLECTION_MAX : Math.min(COLLECTION_MAX, Math.max(4, Math.floor(IN_ALL / all.length)))
  // Those the reader may not see do not take another's place.
  const items = await c.all<{ of: string; lap_id: string; note: string | null }>(sql`SELECT * FROM (SELECT i.collection_id AS of, i.lap_id, i.note, i.at, ROW_NUMBER() OVER (PARTITION BY i.collection_id ORDER BY i.at, i.lap_id) AS k FROM collection_items i JOIN laps l ON l.id = i.lap_id WHERE i.collection_id IN ${list(all.map((s) => s.id))} AND ${seesLap(c)}) WHERE k <= ${each} ORDER BY k`)
  const [laps, people] = await Promise.all([lapsBy(c, items.map((i) => i.lap_id)), peopleOf(c, all.map((s) => s.owner_id))])
  return all.flatMap((s): Collection[] => {
    const owner = people.get(s.owner_id)
    return owner ? [{ id: s.id, owner, title: s.title, about: s.about, visibility: s.visibility, items: items.flatMap((i) => { const post = i.of === s.id && laps.get(i.lap_id); return post ? [{ post, ...(i.note ? { note: i.note } : {}) }] : [] }), ...(s.owner_id === c.who ? { mine: true } : {}) }] : []
  })
}
/** Those of these the reader may see, by id: for whatever they are attached to. */
export const collectionsBy = async (c: Ctx, ids: Iterable<string>): Promise<Map<string, Collection>> => new Map((await dress(c, await rows(c, sql`s.id IN ${list(new Set(ids))}`, 100))).map((s) => [s.id, s]))
async function one(c: Ctx, id: unknown): Promise<Collection> { const [s] = await dress(c, await rows(c, sql`s.id = ${idIn(id)}`, 1)); if (!s) throw lost('That collection'); return s }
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
  collectionOf: one,
  putCollection: async (c, v: unknown): Promise<Collection> => {
    need(c)
    const d = only(v, 'id', 'key', 'title', 'about', 'visibility'), title = text(d.title, 60, 'Give it a name.'), about = text(d.about, 160), visibility = d.visibility as Visibility
    if (!VISIBILITIES.includes(visibility)) throw no("That can't be chosen here.")
    const id = d.id === undefined ? keyed('co', c, d.key) : idIn(d.id)
    if (d.id !== undefined) { await own(c, id); await c.run(sql`UPDATE collections SET title = ${title}, about = ${about}, visibility = ${visibility} WHERE id = ${id} AND owner_id = ${c.who}`) } else {
      await limit(c, 'collection', 30, 36e5)
      await c.run(sql`INSERT INTO collections (id, owner_id, title, about, visibility, at) SELECT ${id}, ${c.who}, ${title}, ${about}, ${visibility}, ${c.now} WHERE (SELECT COUNT(*) FROM collections WHERE owner_id = ${c.who}) < ${OWN_MAX} ON CONFLICT (id) DO NOTHING`)
      if (!(await c.one(sql`SELECT 1 FROM collections WHERE id = ${id} AND owner_id = ${c.who}`))) throw no(`${OWN_MAX} collections at most.`)
    }
    tell(c, [c.who], { names: ['sets'] })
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
} satisfies Table
