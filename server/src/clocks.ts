// The clocks of many laps at once (web/src/social/clocks.ts does it for the page): a telemetry is 30 KB in R2, its clock 3 KB in a row of its own, made when a
// lap is shared (`keepClock` in that batch) or else the first time somebody asks. It goes with its lap; telemetry never changes under a lap's id.
import type { LapTelemetry } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { list, sql, type Sql } from './sql'

/** So many telemetries are read for one question; the laps beyond answer with their trace's clock until it is their turn. */
const READ = 100
/** The steps in ms. Null for a clock this would not give back to the last digit, or that is not of a lap of that time. */
export function steps(t: readonly number[], lapTimeS: number): number[] | null {
  let was = 0
  const out: number[] = []
  for (const s of t) { const ms = Math.round(s * 1000); if (ms / 1000 !== s || ms < was) return null; out.push(ms - was); was = ms }
  return t.length > 1 && was === Math.round(lapTimeS * 1000) ? out : null
}
const clock = (steps: string): number[] => { let ms = 0; return (JSON.parse(steps) as number[]).map((s) => (ms += s) / 1000) }
/** For the batch that shares a lap, after its row. Null: it cannot be kept so, and is read from the telemetry each time. */
export const keepClock = (lapId: string, t: readonly number[], lapTimeS: number): Sql | null => { const s = steps(t, lapTimeS); return s && sql`INSERT INTO lap_clocks (lap_id, steps) SELECT id, ${JSON.stringify(s)} FROM laps WHERE id = ${lapId} ON CONFLICT (lap_id) DO NOTHING` }

export async function clocksOf(c: Ctx, laps: readonly { id: string; lapTimeS: number; createdAt: number }[]): Promise<Map<string, number[]>> {
  const ids = laps.map((l) => l.id), out = new Map((await c.all<{ lap_id: string; steps: string }>(sql`SELECT lap_id, steps FROM lap_clocks WHERE lap_id IN ${list(ids)}`)).map((r) => [r.lap_id, clock(r.steps)]))
  const rest = laps.filter((l) => !out.has(l.id)), made: Sql[] = []
  if (!rest.length) return out
  const [traces, found] = await Promise.all([
    c.all<{ lap_id: string; t: string }>(sql`SELECT lap_id, trace -> '$.t' AS t FROM lap_data WHERE lap_id IN ${list(rest.map((l) => l.id))}`),
    Promise.all(rest.slice(0, READ).map(async (l) => [l.id, (await (await c.env.MEDIA.get(`laps/${l.id}/telemetry.json`))?.json<LapTelemetry>())?.t] as const)),
  ])
  const trace = new Map(traces.map((r) => [r.lap_id, JSON.parse(r.t) as number[]])), tele = new Map(found)
  for (const l of rest) {
    const whole = tele.get(l.id), t = whole ?? trace.get(l.id)
    if (!t) continue
    out.set(l.id, t)
    // Shared without telemetry, its trace is all there is: so it is kept too, but not of a lap whose file may still be on its way.
    const row = (whole || (tele.has(l.id) && l.createdAt < c.now - 6e5)) && keepClock(l.id, t, l.lapTimeS)
    if (row) made.push(row)
  }
  if (made.length) c.later(c.batch(made))
  return out
}
