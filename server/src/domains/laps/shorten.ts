// The laps the store has at length are made short (short.ts), a few hundred at a time, every quarter of an hour (cron.ts), while the server runs.
import type { Ctx } from '../../ctx'
import { readOf, wrote } from '../../health'
import { filmClockShort, stepsShort, traceShort } from '../../short'
import { sql } from '../../sql'

/** A deploy goes out by and by and may be taken back (docs/DEPLOY.md): a Worker from before this reads no short lap. So nothing is made short until the clean-up of this one has come for so long without a gap;
 *  where another's came in between, or none, it begins anew. */
const WAIT = 7 * 864e5, GAP = 2 * 36e5
/** Laps in one go, the most signs of what is said of them (D1 takes 2 MB), how long it goes on, and how long the others who ask the same database have it to themselves in between: without that Home
 *  took 0.8 s for as long as it went on. */
const FEW = 100, SIGNS = 1e6, LONG_MS = 8000, REST_MS = 150
interface Row { id: string; trace: string; clip_t: string | null; steps: string | null }

export async function shorten(c: Ctx): Promise<void> {
  const was = (await readOf<{ from: number; seen: number }>(c, 'short'))?.v, from = was && was.seen > c.now - GAP ? was.from : c.now
  await c.run(wrote('short', { from, seen: c.now }, c.now))
  if (from > c.now - WAIT) return
  for (let n = FEW; n === FEW && Date.now() < c.now + LONG_MS;) {
    const rows = await c.all<Row>(sql`SELECT d.lap_id AS id, d.trace, d.clip_t, k.steps FROM lap_data d LEFT JOIN lap_clocks k ON k.lap_id = d.lap_id WHERE d.short = 0 ORDER BY d.lap_id LIMIT ${FEW}`), said: string[] = []
    let signs = 0
    n = rows.length
    for (const r of rows) {
      const s = JSON.stringify([r.id, traceShort(r.trace), r.clip_t, r.clip_t && filmClockShort(r.clip_t), +(r.steps !== null), r.steps && stepsShort(r.steps)])
      if ((signs += s.length) > SIGNS && said.length) break
      said.push(s)
    }
    if (!said.length) return
    // Another film may have come since it was read, or its clock: such a lap is left for the next time. The clock first, for what is asked of both is asked of the lap as it was.
    const all = `[${said.join()}]`, still = sql`d.lap_id = j.value ->> 0 AND d.short = 0 AND d.clip_t IS j.value ->> 2 AND EXISTS (SELECT 1 FROM lap_clocks k WHERE k.lap_id = d.lap_id) = j.value ->> 4`
    // Laid down anew, not changed where they lie: a short row in the place of a long one leaves the rest of its page empty, and of the clocks nothing would have been won.
    await c.batch([
      sql`INSERT OR REPLACE INTO lap_clocks (lap_id, steps) SELECT d.lap_id, j.value ->> 5 FROM json_each(${all}) j CROSS JOIN lap_data d WHERE j.value ->> 5 IS NOT NULL AND ${still}`,
      sql`INSERT OR REPLACE INTO lap_data (lap_id, trace, clip_t, corners, short) SELECT d.lap_id, COALESCE(j.value ->> 1, d.trace), COALESCE(j.value ->> 3, d.clip_t), d.corners, 1 FROM json_each(${all}) j CROSS JOIN lap_data d WHERE ${still}`,
    ])
    await new Promise((r) => setTimeout(r, REST_MS))
  }
}
