// One's own page and laps, and a club, as others see them (SRV-102.8, SRV-98): the page asks as somebody who follows its reader and nobody else, or as anybody, and gets what the server answers to such a one. There is no such
// person: who asks is still the one signed in, and pays for it. It shows nobody more than they may see: whom they blocked and who blocked them is away from it as from themselves, it follows nobody else, and
// it is no staff. And it does nothing: only questions that read are answered, of these the ones the two pages ask, and what a question would write down for its reader is refused (`Ctx.at`).
import { SocialError } from '../../web/src/social/contracts'
import { need, type Ctx } from './ctx'
import { NONE, sql, Sql } from './sql'

/** The page says so with each question. */
export const LOOKS = 'x-as'
/** Nobody's id, and never one: an account's begins with "u-". */
export const FOLLOWER = 'as-follower'
/** What a driver's page and a lap's ask. */
const SHOWN = new Set([
  'social/me', 'social/user', 'social/userFront', 'social/userLaps', 'social/versus', 'social/progress', 'social/post', 'social/telemetry', 'social/comments', 'social/lesson', 'social/standing', 'social/lapClocks', 'social/learnFrom', 'social/unread', 'social/activity', 'social/track', 'social/recordBook', 'social/myLaps', 'social/challengesOf',
  'more/account/state', 'more/circle/reader', 'more/circle/known', 'more/circle/badges', 'more/circle/outline', 'more/circle/telemetries', 'more/circle/bests', 'more/circle/lapsAt', 'more/circle/ownBests',
  'community/analyses/analyses', 'community/analyses/answersTo', 'community/collections/collections', 'community/stories/rings', 'community/stories/highlights', 'community/places/placeReactions', 'community/places/commentsAt', 'community/places/threadAt', 'community/places/gistAt', 'community/beside/beside',
  // What a club's page and a day of it ask.
  'social/club', 'social/challenges', 'social/feed', 'social/leaderboard', 'more/clubs/top', 'more/clubs/people', 'more/clubs/ids', 'more/clubs/days', 'more/clubs/notes', 'more/clubs/corner', 'more/clubs/cover', 'more/boards/board', 'more/boards/art', 'more/circle/lapsOf',
  'community/reviews/helped', 'community/days/dayNear', 'community/messages/unreadThreads', 'more/boards/near', 'more/kept/since', 'more/requests/fresh',
])
/** In the place of all ties there are, those of the one who is not there, and no others: whom they follow, and away from them whoever is away from `me`. What a page asks of ties is of its reader and somebody, so
 *  these few are all that is needed; with the table beside them, each question about one tie went through all there are (scripts/try/look.mjs counts). A bound value has no kind of its own: it says that it is text. */
const tiesOf = (me: string, who: string): Sql => { const m = sql`CAST(${me} AS TEXT)`, w = sql`CAST(${who} AS TEXT)`
  return sql`ties(kind, by_id, to_id, at) AS NOT MATERIALIZED (SELECT CAST('block' AS TEXT), ${w}, to_id, at FROM main.ties WHERE kind = 'block' AND by_id = ${m} UNION ALL SELECT CAST('block' AS TEXT), by_id, ${w}, at FROM main.ties WHERE kind = 'block' AND to_id = ${m}
  ${who ? sql`UNION ALL SELECT CAST('follow' AS TEXT), ${w}, ${m}, CAST(0 AS INTEGER)` : NONE}) ` }
/** What is worked out for everybody by whoever asks first; the rest a question writes is its reader's. */
const ALL = /^\s*(INSERT|UPDATE|DELETE)( OR \w+)? (INTO |FROM )?(laps_between|finds|parts|unfolded|corner_scores|lap_clocks|held|health)\b/
export const seenAs = (me: string, who: string) => { const ties = tiesOf(me, who); return (q: Sql): Sql => {
  if (/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(q.text)) { if (ALL.test(q.text)) return q; throw only() }
  const has = /^\s*WITH( RECURSIVE)?\s/i.exec(q.text)
  return new Sql(`WITH${has?.[1] ?? ''} ${ties.text}${has ? `, ${q.text.slice(has[0].length)}` : q.text}`, [...ties.args, ...q.args])
} }
export const only = (): SocialError => new SocialError('forbidden', 'You are only looking at how others see it.')
/** Who is asked as, for a question that says so; null: it does not. */
export function lookOf(c: Ctx, path: string): Ctx | null {
  const as = c.req.headers.get(LOOKS)
  if (as === null) return null
  const me = need(c)
  if ((as !== 'follower' && as !== 'anybody') || !SHOWN.has(path)) throw only()
  const by = as === 'follower' ? { id: FOLLOWER, user: { id: FOLLOWER, handle: '-', name: 'A follower', avatarSeed: 7, bio: '', homeTrackId: null }, staff: false, since: me.since } : null
  return c.as(by, seenAs(me.id, by?.id ?? ''))
}
