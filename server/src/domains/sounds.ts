// Who may hear a talk's sound: whoever may see what it belongs to. `kind`: 'analysis', 'message', 'review'.
import type { Ctx } from '../ctx'
import { ANALYSES, ASKS, seesAnalysis, seesAsk, shownOf, stays, unblocked } from '../see'
import { sql, Sql } from '../sql'
import { hears } from './talk/messages'

export async function mayHear(c: Ctx, kind: string, id: string): Promise<boolean> {
  if (kind === 'analysis') return !!(await c.one(sql`SELECT 1 FROM ${ANALYSES} WHERE x.id = ${id} AND ${seesAnalysis(c)}`))
  if (kind === 'review') return !!(await c.one(sql`SELECT 1 FROM ${ASKS} JOIN reviews v ON v.ask_id = k.id WHERE v.id = ${id} AND v.gone_at IS NULL AND ${shownOf(c, 'v')} AND ${unblocked(c, new Sql('v.by_id', []))} AND ${stays(new Sql('v.by_id', []))} AND ${seesAsk(c)}`))
  return kind === 'message' && hears(c, id)
}
