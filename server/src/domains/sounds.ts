// Who may hear a talk's sound: whoever may see what it belongs to. `kind`: 'analysis', 'message', 'review'.
import type { Ctx } from '../ctx'
import { ANALYSES, ASKS, seesAnalysis, seesAsk, stays, unblocked } from '../see'
import { sql, Sql } from '../sql'

export async function mayHear(c: Ctx, kind: string, id: string): Promise<boolean> {
  if (kind === 'analysis') return !!(await c.one(sql`SELECT 1 FROM ${ANALYSES} WHERE x.id = ${id} AND ${seesAnalysis(c)}`))
  if (kind === 'review') return !!(await c.one(sql`SELECT 1 FROM ${ASKS} JOIN reviews v ON v.ask_id = k.id WHERE v.id = ${id} AND v.gone_at IS NULL AND ${unblocked(c, new Sql('v.by_id', []))} AND ${stays(new Sql('v.by_id', []))} AND ${seesAsk(c)}`))
  // As messages.ts lets words through: of a thread one is in, and none of a request that was not accepted yet.
  if (kind === 'message') return !!(await c.one(sql`SELECT 1 FROM messages m JOIN thread_people p ON p.thread_id = m.thread_id AND p.user_id = ${c.who} WHERE m.id = ${id} AND m.gone_at IS NULL AND p.request = 0 AND ${unblocked(c, new Sql('m.by_id', []))} AND ${stays(new Sql('m.by_id', []))}`))
  return false
}
