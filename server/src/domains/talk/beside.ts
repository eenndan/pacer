// What stands between the reader and somebody besides their words (SRV-101): reviews asked for by name, answers, duels. For the conversation and the list of them; nothing is kept for it, and each is asked for by the rule of
// where it is (`seesAsk`, `shownOf`), so there is nothing here that the reader could not open there. Whom they muted is left out, as in those lists; that they are muted themselves is not told.
import type { BesideRow, ReviewNote } from '../../../../web/src/community/types'
import { need, type Ctx } from '../../ctx'
import { peopleOf, personAt } from '../../dress'
import { ASKS, seesAsk, shownOf, unmuted } from '../../see'
import { and, sql, Sql } from '../../sql'
import type { Table } from '../table'
import { duelsWith } from './duels'
import { idIn } from './given'

/** So many of each kind, what waits for the reader first and then the last. */
const MOST = 40, col = (s: string): Sql => new Sql(s, [])
interface Asked { id: string; at: number; who: string; ask: string; waits: number }
interface Given { id: string; ask_id: string; at: number; who: string; lap_id: string; summary: string; notes: string }

export const beside = {
  /** With one driver, the oldest first; without a name, with everybody, but for whom the reader deleted the conversation since. */
  beside: async (c, handle?: unknown): Promise<BesideRow[]> => {
    if (!c.me) return []
    const me = need(c), them = handle === undefined || handle === null ? null : await personAt(c, idIn(handle))
    if ((handle !== undefined && handle !== null && !them) || them?.id === me.id) return []
    const with_ = (who: Sql): Sql => and(them ? sql`${who} = ${them.id}` : sql`${who} <> ${me.id}`, unmuted(c, who)), answered = (by: Sql): Sql => sql`EXISTS (SELECT 1 FROM reviews v WHERE v.ask_id = k.id AND v.by_id = ${by} AND v.gone_at IS NULL)`
    const asked = (who: Sql, by: Sql, where: Sql): Promise<Asked[]> => c.all<Asked>(sql`SELECT k.id, k.at, ${who} AS who, k.ask, k.closed_at IS NULL AND NOT ${answered(by)} AS waits FROM ${ASKS} JOIN review_people p ON p.ask_id = k.id WHERE ${and(sql`k.offered = 0`, where, with_(who), seesAsk(c))} ORDER BY waits DESC, k.at DESC, k.id LIMIT ${MOST}`)
    const given = (who: Sql, where: Sql): Promise<Given[]> => c.all<Given>(sql`SELECT v.id, v.ask_id, v.at, ${who} AS who, k.lap_id, v.summary, v.notes FROM ${ASKS} JOIN reviews v ON v.ask_id = k.id WHERE ${and(where, with_(who), sql`v.gone_at IS NULL`, shownOf(c, 'v'), seesAsk(c))} ORDER BY v.at DESC, v.id LIMIT ${MOST}`)
    const [theirs, mine, gave, got, duels] = await Promise.all([
      asked(col('k.by_id'), sql`${me.id}`, sql`p.user_id = ${me.id}`), asked(col('p.user_id'), col('p.user_id'), sql`k.by_id = ${me.id}`),
      given(col('k.by_id'), sql`v.by_id = ${me.id}`), given(col('v.by_id'), sql`k.by_id = ${me.id}`), duelsWith(c, them?.id ?? null),
    ])
    // Neither who is shut out, nor anybody with whom there is a block.
    const people = await peopleOf(c, [...theirs, ...mine, ...gave, ...got].map((x) => x.who)), of = (id: string): string => (id < me.id ? `${id}|${me.id}` : `${me.id}|${id}`)
    const left = new Map(them ? [] : (await c.all<{ pair: string; at: number }>(sql`SELECT t.pair, p.left_at AS at FROM thread_people p JOIN threads t ON t.id = p.thread_id WHERE p.user_id = ${me.id} AND p.left_at > t.made_at AND t.pair IS NOT NULL`)).map((t) => [t.pair, t.at]))
    const ask = (x: Asked, own: boolean): BesideRow[] => { const who = people.get(x.who); return who ? [{ kind: 'ask', of: x.id, id: `${x.id}-${x.who}`, at: x.at, who, mine: own, text: x.ask, ...(x.waits ? { waits: own ? 'them' as const : 'me' as const } : {}) }] : [] }
    const review = (x: Given, own: boolean): BesideRow[] => { const who = people.get(x.who); return who ? [{ kind: 'review', of: x.ask_id, id: x.id, at: x.at, who, mine: own, text: x.summary, notes: (JSON.parse(x.notes) as ReviewNote[]).map(({ atM, text }) => ({ atM, text })), lap: x.lap_id }] : [] }
    return [...theirs.flatMap((x) => ask(x, false)), ...mine.flatMap((x) => ask(x, true)), ...gave.flatMap((x) => review(x, true)), ...got.flatMap((x) => review(x, false)),
      ...duels.map((d): BesideRow => { const own = d.me === 'from'; return { kind: 'duel', of: d.id, id: d.id, at: d.state === 'finished' || d.state === 'lapsed' ? d.endsAt : d.startsAt ?? d.askedAt, who: d[own ? 'to' : 'from'].user, mine: own, text: d.track.name, duel: d, ...(d.state === 'asked' ? { waits: own ? 'them' as const : 'me' as const } : {}) } })]
      .filter((x) => x.at > (left.get(of(x.who.id)) ?? 0)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
  },
} satisfies Table
