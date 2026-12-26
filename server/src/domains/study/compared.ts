// Two laps held against each other here, with the page's own maths (web/src/compare/work.ts).
import { type CompareAnswer, partLevel } from '../../../../web/src/compare/types'
import { compareMany } from '../../compare.js'
import type { LapTelemetry, Track } from '../../../../web/src/social/contracts'
import { Ctx, lost } from '../../ctx'
import { traceIn } from '../../short'
import { list, sql } from '../../sql'

/** `ref` is the first. Whether the reader may see them was asked before. */
export async function comparedHere(c: Ctx, a: string, b: string): Promise<CompareAnswer> {
  const rows = await c.all<{ lap_id: string; trace: string; tele_key: string | null; outline: string }>(sql`SELECT d.lap_id, d.trace, l.tele_key, t.outline FROM lap_data d JOIN laps l ON l.id = d.lap_id JOIN tracks t ON t.id = l.track_id WHERE d.lap_id IN ${list([a, b])}`)
  const of = async (id: string): Promise<LapTelemetry> => {
    const r = rows.find((x) => x.lap_id === id)
    if (!r) throw lost('One of the laps')
    const o = r.tele_key ? await c.env.MEDIA.get(r.tele_key) : null
    return o ? await o.json<LapTelemetry>() : traceIn<LapTelemetry>(r.trace)
  }
  const laps = await Promise.all([of(a), of(b)])
  return compareMany({ laps, ref: 0, outline: JSON.parse(rows[0]!.outline) as Track['outline'] })
}
/** The corners `a` loses most in to `b`, over what can be told there. */
export const lostIn = (w: CompareAnswer): number[] => w.corners.map((k) => { const p = w.parts[k.part]!; return { n: k.n, ms: p.ms[0]! - p.ms[1]!, level: partLevel(p) } }).filter((k) => k.ms >= k.level).sort((p, q) => q.ms - p.ms).map((k) => k.n)
