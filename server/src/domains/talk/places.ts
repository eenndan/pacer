// Reactions at a place of a lap, those to comments, and questions ticked off (community.md §4.1). The comments themselves are people.ts's.
import { SocialError } from '../../../../web/src/social/contracts'
import { REACTION_BIN_M, type PlaceReaction, type Reacted, type Reaction } from '../../../../web/src/community/types'
import { lost, mayNot, need, type Ctx } from '../../ctx'
import { peopleOf } from '../../dress'
import { limit } from '../../limit'
import { tell } from '../../live'
import { say, unsay } from '../../news'
import { reach, seesLap, unblocked } from '../../see'
import { sql } from '../../sql'
import type { Table } from '../table'
import { idIn, number, on, reaction } from './given'
import { commentsOf, gistOf, threadOf, writeComment, type At } from '../people/comments'
import { react, reactedTo } from './reacted'

async function along(c: Ctx, lap: string): Promise<PlaceReaction[]> {
  // ';' is the sign after ':': all that begin with 'place:<lap>:', by the table's own order.
  const rows = await c.all<{ by_id: string; what: Reaction; at_m: number; at: number }>(sql`SELECT by_id, what, at_m, at FROM reactions WHERE of_id > ${`place:${lap}:`} AND of_id < ${`place:${lap};`} AND ${unblocked(c, sql`reactions.by_id`)} ORDER BY at_m LIMIT 1000`), people = await peopleOf(c, rows.map((r) => r.by_id))
  return rows.flatMap((r) => { const u = people.get(r.by_id); return u ? [{ atM: r.at_m, what: r.what, at: r.at, user: { id: u.id, handle: u.handle, name: u.name }, ...(u.id === c.who ? { mine: true as const } : {}) }] : [] })
}
async function lapAt(c: Ctx, id: unknown): Promise<{ id: string; author_id: string; kept_by: string | null; length_m: number }> {
  const l = await c.one<{ id: string; author_id: string; kept_by: string | null; length_m: number }>(sql`SELECT l.id, l.author_id, l.kept_by, t.length_m FROM laps l JOIN tracks t ON t.id = l.track_id WHERE l.id = ${idIn(id)} AND ${seesLap(c)}`)
  if (!l) throw lost('That lap')
  return l
}
export const places = {
  placeReactions: async (c, id: unknown): Promise<PlaceReaction[]> => along(c, (await lapAt(c, id)).id),
  /** One a person per REACTION_BIN_M; null takes mine back. */
  reactAt: async (c, id: unknown, atM: unknown, what: unknown): Promise<PlaceReaction[]> => {
    need(c)
    const w = reaction(what), l = await lapAt(c, id), at = number(atM, 0, l.length_m * 1.2 + 50, "That place isn't on the lap."), of = `place:${l.id}:${Math.floor(at / REACTION_BIN_M)}`, key = `reaction:${of}:${c.who}`, m = Math.round(at)
    if (w) {
      await reach(c, l.author_id, 'comments').catch((e) => { throw e instanceof SocialError && e.code === 'forbidden' ? new SocialError('forbidden', "This driver doesn't take reactions from everyone.") : e })
      await limit(c, 'react', 120, 6e4)
    }
    const data = { lap: l.id, atM: m, what: w }
    await c.batch([react(c, of, w, sql`EXISTS (SELECT 1 FROM laps l WHERE l.id = ${l.id} AND ${seesLap(c)})`, m),
      // Another one at the same place is the same news, said otherwise.
      ...(w ? [sql`UPDATE news SET data = ${JSON.stringify(data)} WHERE user_id = ${l.author_id} AND key = ${key}`, ...(l.kept_by ? [] : [say(c, { to: l.author_id, kind: 'reaction', key, data })])] : [unsay(key, l.author_id)])])
    tell(c, [c.who, l.author_id], { names: ['place-reactions', 'activity'] })
    return along(c, l.id)
  },
  commentsAt: async (c, lap: unknown) => commentsOf(c, lap),
  threadAt: async (c, lap: unknown, order?: unknown, cursor?: unknown, also?: unknown) => threadOf(c, lap, order, cursor, also),
  gistAt: async (c, lap: unknown) => gistOf(c, lap),
  commentAt: async (c, lap: unknown, words: unknown, at?: At | null, key?: unknown, replyTo?: unknown) => writeComment(c, lap, words, at ?? {}, key, replyTo),
  reactToComment: async (c, id: unknown, what: unknown): Promise<Reacted> => {
    need(c)
    const w = reaction(what), here = sql`SELECT m.id, m.lap_id, m.author_id FROM comments m JOIN laps l ON l.id = m.lap_id WHERE m.id = ${idIn(id)} AND m.gone_at IS NULL AND (m.hidden_at IS NULL OR m.author_id = ${c.who}) AND ${unblocked(c, sql`m.author_id`)} AND ${seesLap(c)}`
    const k = await c.one<{ id: string; author_id: string }>(here), of = `comment:${k?.id}`
    if (!k) throw lost('That comment')
    await limit(c, 'react', 120, 6e4)
    await c.batch([react(c, of, w, sql`EXISTS (${here})`)])
    tell(c, [c.who, k.author_id], { names: ['reactions'] })
    return (await reactedTo(c, [of])).get(of) ?? { counts: {} }
  },
  /** By the lap's driver: the question is answered. */
  markAnswered: async (c, lapId: unknown, commentId: unknown, yes?: unknown): Promise<void> => {
    need(c)
    const l = await lapAt(c, lapId), id = idIn(commentId)
    if (l.author_id !== c.who || l.kept_by) throw mayNot("Only the lap's driver can tick that off.")
    if (!(await c.run(sql`UPDATE comments SET answered = ${on(yes, true)} WHERE id = ${id} AND lap_id = ${l.id} AND gone_at IS NULL`))) throw lost('That comment')
    const by = await c.one<{ author_id: string }>(sql`SELECT author_id FROM comments WHERE id = ${id}`)
    tell(c, [c.who, by?.author_id ?? ''], { names: ['comment-more', 'comments'] })
  },
} satisfies Table
