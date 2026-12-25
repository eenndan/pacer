// Reactions on a whole thing: 'message:<id>', 'story:<id>', 'comment:<id>'. What was felt is read by people/comments.ts reactedTo. Whoever asks has made sure that the reader may see it.
import type { Reaction } from '../../../../web/src/community/types'
import type { Ctx } from '../../ctx'
import { sql, type Sql } from '../../sql'

/** For a batch; null takes it back. `where`: that it may still be done. */
export const react = (c: Ctx, of: string, what: Reaction | null, where: Sql, atM: number | null = null): Sql => (what === null ? sql`DELETE FROM reactions WHERE of_id = ${of} AND by_id = ${c.who}`
  : sql`INSERT INTO reactions (of_id, by_id, what, at_m, at) SELECT ${of}, ${c.who}, ${what}, ${atM}, ${c.now} WHERE ${where} ON CONFLICT (of_id, by_id) DO UPDATE SET what = excluded.what, at_m = excluded.at_m, at = excluded.at`)
export { reactedTo } from '../people/comments'
