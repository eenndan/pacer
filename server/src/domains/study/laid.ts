// How the author of a post had its two laps on one another by their films (SRV-62): so that whoever reads it has the corner times it speaks of. It is that person's word, said by their browser, and is
// told with their posts alone: nobody else's comparison goes by it, nor does anything that is counted here (docs/research/place-film.md).
import { isLaid, isOne, type Laid } from '../../../../web/src/compare/lay'
import { lost, need, no, type Ctx } from '../../ctx'
import { peopleOf } from '../../dress'
import { limit } from '../../limit'
import { ANALYSES, ASKS, seesAnalysis, seesAsk, seesLap, shownOf, stays, unblocked } from '../../see'
import { list, sql, Sql } from '../../sql'
import { duelsBy } from '../talk/duels'
import { pairIn } from '../talk/messages'
import { pairOf } from '../talk/stories'
import type { Table } from '../table'
import { idIn } from './typed'

/** Whose post it is and of which laps, the lap to learn from first; null: none the reader may see, or not of two laps. */
interface Of { by: string[]; on: string; lap: string }
async function postOf(c: Ctx, id: string): Promise<Of | null> {
  const row = (q: Sql) => c.one<{ by: string; on: string | null; lap: string | null }>(q).then((r) => (r?.on && r.lap ? { by: [r.by], on: r.on, lap: r.lap } : null)), by = new Sql('v.by_id', [])
  switch (id.slice(0, 3)) {
    case 'an-': return row(sql`SELECT x.author_id AS by, x.b_id AS "on", x.a_id AS lap FROM ${ANALYSES} WHERE x.id = ${id} AND ${seesAnalysis(c)}`)
    case 'rv-': return row(sql`SELECT v.by_id AS by, v.spoken ->> '$.b' AS "on", v.spoken ->> '$.a' AS lap FROM ${ASKS} JOIN reviews v ON v.ask_id = k.id WHERE v.id = ${id} AND v.gone_at IS NULL AND ${shownOf(c, 'v')} AND ${unblocked(c, by)} AND ${stays(by)} AND ${seesAsk(c)}`)
    case 'ms-': return pairIn(c, id)
    case 'st-': return pairOf(c, id)
    case 'du-': { const d = (await duelsBy(c, [id]))[0]; return d?.from.lap && d.to.lap ? { by: [d.from.user.id, d.to.user.id], on: d.from.lap.id, lap: d.to.lap.id } : null }
    default: return null
  }
}

export const laid = {
  async of(c: Ctx, post: unknown): Promise<Laid | { wants: [string, string] } | null> {
    const p = await postOf(c, idIn(post))
    if (!p) return null
    const two = list([p.on, p.lap]), sees = sql`(SELECT COUNT(*) FROM laps l WHERE l.id IN ${two} AND ${seesLap(c)}) = 2`
    const r = await c.one<{ by_id: string; on_id: string; lap_id: string; at: string }>(sql`SELECT by_id, on_id, lap_id, at FROM laid WHERE by_id IN ${list(p.by)} AND on_id IN ${two} AND lap_id IN ${two} AND ${sees} ORDER BY made_at DESC, by_id LIMIT 1`)
    if (r) { const who = p.by.length > 1 ? (await peopleOf(c, [r.by_id])).get(r.by_id)?.name : undefined; return { on: r.on_id, lap: r.lap_id, at: r.at, ...(who ? { by: who } : {}) } }
    return p.by.includes(c.who) && await c.one(sql`SELECT 1 FROM laps l WHERE l.id = ${p.on} AND l.clip_key IS NOT NULL AND EXISTS (SELECT 1 FROM laps WHERE id = ${p.lap} AND clip_key IS NOT NULL) AND ${sees}`) ? { wants: [p.on, p.lap] } : null
  },
  /** `films`: of which files it was read, by the names they have here; if a lap has another by now, it is refused. */
  async put(c: Ctx, on: unknown, lap: unknown, films: unknown, at: unknown): Promise<void> {
    need(c)
    const x = idIn(on), y = idIn(lap), NOT = "Where the films place a lap can't be read."
    if (x === y || !Array.isArray(films) || films.length !== 2 || !films.every((k) => typeof k === 'string' && k.length <= 200) || typeof at !== 'string') throw no(NOT)
    await limit(c, 'laid', 120, 36e5)
    const from = sql`FROM laps l JOIN laps m ON m.id = ${y} AND m.track_id = l.track_id WHERE l.id = ${x} AND ${seesLap(c, 'l')} AND ${seesLap(c, 'm')}`
    const two = await c.one<{ m: number; one: number }>(sql`SELECT (SELECT trace ->> '$.lengthM' FROM lap_data WHERE lap_id = m.id) AS m, (l.author_id = ${c.who} AND m.author_id = ${c.who}) AS one ${from}`)
    if (!two) throw lost('One of the laps')
    // Of one recording, and what its camera felt (SRV-95): nobody but the driver of both has it.
    if (!isLaid(at, two.m) || (isOne(at) && !two.one)) throw no(NOT)
    // The other way round it is the same pair: the last word stands.
    const done = await c.batch([
      sql`INSERT INTO laid (by_id, on_id, lap_id, at, made_at) SELECT ${c.who}, l.id, m.id, ${at}, ${c.now} ${from} AND l.clip_key = ${films[0]} AND m.clip_key = ${films[1]} ON CONFLICT DO UPDATE SET at = excluded.at, made_at = excluded.made_at`,
      sql`DELETE FROM laid WHERE by_id = ${c.who} AND on_id = ${y} AND lap_id = ${x} AND EXISTS (SELECT 1 FROM laid WHERE by_id = ${c.who} AND on_id = ${x} AND lap_id = ${y} AND made_at = ${c.now})`,
    ])
    if (!done[0]) throw no('One of the laps has another video by now.')
  },
} satisfies Table
