// A lap's telemetry in full as an answer (SRV-99): as the text it is kept as, or to a page that says it reads them (lines.ts) a third of that. Each is put short as it is sent.
import type { Clock } from './clocks'
import type { Ctx } from './ctx'
import { ASKS_LINES, READS_WHOLE, clockOf, packedWhole, wholeAnswer } from './lines'

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const short = (text: string): string => JSON.stringify(packedWhole(JSON.parse(text) as object))
export const readsWhole = (c: Ctx): boolean => c.req.headers.get(ASKS_LINES) === READS_WHOLE
/** Text by id. */
export function wholes(c: Ctx, all: readonly (readonly [id: string, text: string])[]): Response {
  const is = readsWhole(c), value = `{${all.map(([id, text]) => `${JSON.stringify(id)}:${is ? short(text) : text}`).join()}}`
  return new Response(is ? wholeAnswer(value, 'each') : `{"value":${value}}`, { headers: HEADERS })
}
/** Laps with their clocks. */
export const clocksWhole = (all: readonly { t: Clock }[]): Response => new Response(wholeAnswer(JSON.stringify(all.map((x) => ({ ...x, t: typeof x.t === 'string' ? x.t : clockOf(x.t) ?? x.t }))), 'clocks'), { headers: HEADERS })
export const oneWhole = (text: string): Response => new Response(wholeAnswer(short(text), 'one'), { headers: HEADERS })
