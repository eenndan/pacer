// By whose clock a day is over (SRV-99.39). A date is a day where its reader is: "Saturday" ends at midnight in Los Angeles and not in London, eight hours before. The page says with each question how far its clock is from the
// world's, and it is kept nowhere. Who does not say it (a page from before this, the clean-up) is anywhere: then a day is over once it is over everywhere.
import type { Env } from './ctx'
import { localAt } from './ready'
import { sql, type Sql } from './sql'

const MIN = 6e4, HOUR = 60 * MIN, DAY = 24 * HOUR
/** Minutes to add to the world's clock for the reader's: -480 in Los Angeles in winter. */
export const ZONE = 'x-zone'
/** The hours after its time that a day is still on: as days/when.ts `over` has it for the page. */
const AFTER = 4 * HOUR
/** From -12 to +14 hours: there is no place beyond. Null: they did not say. */
export function zoneOf(req: Request): number | null {
  const v = req.headers.get(ZONE), n = v !== null && /^-?\d{1,3}$/.test(v) ? Number(v) : null
  return n !== null && n >= -720 && n <= 840 ? n : null
}
/** The time. On a developer's machine alone a question may say what time it is, for trying what happens at midnight (scripts/try/zones.mjs). */
export function nowOf(env: Env, req: Request): number {
  const at = req.headers.get('x-now')
  return at !== null && /^\d{13}$/.test(at) && localAt(env, req) ? Number(at) : Date.now()
}
interface Clock { readonly now: number; readonly zone: number | null }
const iso = (ms: number): string => new Date(ms).toISOString()
/** The day before which a day is over for the reader. The last place where it is still yesterday is twelve hours behind. */
export const today = (c: Clock): string => iso(c.now + (c.zone ?? -720) * MIN).slice(0, 10)
/** What to add to a moment, in seconds, so that its date is the one it had where a lap was driven. `own`: the lap is the reader's, and so is the clock. Of somebody else's it is not known where: half a day less then, for rather a lap
 *  of the day before is one too many than that a coach in Berlin is not told of the one their driver in Los Angeles drove that evening. */
export const shift = (c: Clock, own: boolean): number => (own ? c.zone ?? -720 : -720) * 60
/** `on`, and `at` if it has a time ('09:30'): not over yet. */
export const stillOn = (c: Clock, on: string, at: string | null): boolean => (c.zone === null || !at ? on >= today(c) : `${on}T${at}` > iso(c.now + c.zone * MIN - AFTER).slice(0, 16))
/** The same of two columns. `on` is compared by itself too, so that an index on it serves. */
export const stillOnIn = (c: Clock, on: Sql, at: Sql): Sql => (c.zone === null ? sql`${on} >= ${today(c)}`
  : sql`(${on} >= ${iso(c.now + c.zone * MIN - DAY).slice(0, 10)} AND CASE WHEN ${at} IS NULL THEN ${on} >= ${today(c)} ELSE ${on} || 'T' || ${at} > ${iso(c.now + c.zone * MIN - AFTER).slice(0, 16)} END)`)
