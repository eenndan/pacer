// The clocks of many laps at once (web/src/social/clocks.ts does it for the page): a telemetry is 30 KB in R2, its clock 3 KB in a row of its own, made when a
// lap is shared (`keepClock` in that batch) or else the first time somebody asks. It goes with its lap; telemetry never changes under a lap's id.
import type { LapTelemetry } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { stepsIn, traceIn } from './short'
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
/** A clock as numbers, or as the store has it (short.ts), which is how it goes to a page that reads it so (lines.ts `clockOf`). */
export type Clock = number[] | string
const clock = (steps: string, short: boolean): Clock => { if (short && !steps.startsWith('[')) return steps; let ms = 0; return stepsIn(steps).map((s) => (ms += s) / 1000) }
/** For the batch that shares a lap, after its row. Null: it cannot be kept so, and is read from the telemetry each time. */
export const keepClock = (lapId: string, t: readonly number[], lapTimeS: number): Sql | null => { const s = steps(t, lapTimeS); return s && sql`INSERT INTO lap_clocks (lap_id, steps) SELECT id, ${JSON.stringify(s)} FROM laps WHERE id = ${lapId} ON CONFLICT (lap_id) DO NOTHING` }

export async function clocksOf(c: Ctx, laps: readonly { id: string; lapTimeS: number }[], short = false): Promise<Map<string, Clock>> {
  const ids = laps.map((l) => l.id), out = new Map((await c.all<{ lap_id: string; steps: string }>(sql`SELECT lap_id, steps FROM lap_clocks WHERE lap_id IN ${list(ids)}`)).map((r) => [r.lap_id, clock(r.steps, short)]))
  const rest = laps.filter((l) => !out.has(l.id)), made: Sql[] = []
  if (!rest.length) return out
  const [traces, filed] = await Promise.all([
    c.all<{ id: string; t: string }>(sql`SELECT lap_id AS id, trace AS t FROM lap_data WHERE lap_id IN ${list(rest.map((l) => l.id))}`),
    c.all<{ id: string; tele_key: string }>(sql`SELECT id, tele_key FROM laps WHERE id IN ${list(rest.map((l) => l.id))} AND tele_key IS NOT NULL`),
  ])
  const trace = new Map(traces.map((r) => [r.id, traceIn(r.t).t])), has = new Set(filed.map((r) => r.id))
  const tele = new Map(await Promise.all(filed.slice(0, READ).map(async (r) => [r.id, (await (await c.env.MEDIA.get(r.tele_key))?.json<LapTelemetry>())?.t] as const)))
  for (const l of rest) {
    const whole = tele.get(l.id), t = whole ?? trace.get(l.id)
    if (!t) continue
    out.set(l.id, t)
    // Shared without telemetry, its trace is all there is, and is kept.
    const row = (whole || !has.has(l.id)) && keepClock(l.id, t, l.lapTimeS)
    if (row) made.push(row)
  }
  if (made.length) c.later(c.batch(made))
  return out
}
