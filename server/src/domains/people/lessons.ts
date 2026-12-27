// How far one is with learning a lap, corner by corner: a note to oneself, told to nobody.
import { CORNERS_MAX, type Lesson } from '../../../../web/src/social/contracts'
import { type Ctx, cursorIn, cursorOf, lost, need, no } from '../../ctx'
import { laps } from '../../dress'
import { limit } from '../../limit'
import { seesLap } from '../../see'
import { and, sql } from '../../sql'
import type { SocialPart } from '../table'
import { text } from './comments'

const PAGE = 8
interface Tried { lap_id: string; corners: string; of: number; at: number }
const lessonOf = (r: Tried | null | undefined): Lesson => ({ tried: r ? (JSON.parse(r.corners) as number[]).sort((a, b) => a - b) : [], of: r?.of ?? 0 })
const there = async (c: Ctx, id: unknown): Promise<string> => { const l = await c.one<{ id: string }>(sql`SELECT l.id FROM laps l WHERE l.id = ${text(id)} AND ${seesLap(c)}`); if (!l) throw lost('That lap'); return l.id }
const mine = (c: Ctx, id: string) => c.one<Tried>(sql`SELECT lap_id, corners, of, at FROM tried WHERE user_id = ${c.who} AND lap_id = ${id}`)

export const social = {
  lesson: async (c, id) => lessonOf(await mine(c, await there(c, id))),
  tryCorner: async (c, lapId, corner, of, on = true) => {
    const me = need(c).id, id = await there(c, lapId)
    if (!Number.isInteger(corner) || !Number.isInteger(of) || corner < 1 || corner > of || of > CORNERS_MAX) throw no("That corner isn't on this lap.")
    await limit(c, 'corner', 1200, 36e5)
    // Each mark is one statement about what is there, so that marks at once are all kept; one said again keeps its time.
    if (on) await c.run(sql`INSERT INTO tried (user_id, lap_id, corners, of, at) VALUES (${me}, ${id}, json_array(${corner}), ${of}, ${c.now}) ON CONFLICT (user_id, lap_id) DO UPDATE SET corners = json_insert(corners, '$[#]', ${corner}), of = excluded.of, at = excluded.at
      WHERE NOT EXISTS (SELECT 1 FROM json_each(tried.corners) WHERE value = ${corner})`)
    else await c.batch([sql`UPDATE tried SET corners = (SELECT json_group_array(value) FROM json_each(tried.corners) WHERE value <> ${corner}) WHERE user_id = ${me} AND lap_id = ${id}`, sql`DELETE FROM tried WHERE user_id = ${me} AND lap_id = ${id} AND corners = '[]'`])
    return lessonOf(await mine(c, id))
  },
  lessons: async (c, cursor) => {
    const at = cursorIn(cursor, 2)
    if (!c.me) return { items: [], next: null }
    const rows = await c.all<Tried>(sql`SELECT t.lap_id, t.corners, t.of, t.at FROM tried t JOIN laps l ON l.id = t.lap_id WHERE ${and(sql`t.user_id = ${c.who}`, seesLap(c), at && sql`t.at <= ${at[0]} AND (t.at < ${at[0]} OR (t.at = ${at[0]} AND t.lap_id < ${at[1]}))`)} ORDER BY t.at DESC, t.lap_id DESC LIMIT ${PAGE + 1}`)
    const on = rows.slice(0, PAGE), last = on.at(-1), posts = new Map((await laps(c, on.map((r) => r.lap_id))).map((p) => [p.id, p]))
    return { items: on.flatMap((r) => { const post = posts.get(r.lap_id); return post ? [{ post, ...lessonOf(r) }] : [] }), next: rows.length > PAGE && last ? cursorOf(last.at, last.lap_id) : null }
  },
} satisfies SocialPart
