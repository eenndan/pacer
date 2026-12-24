// The clocks of many laps at once, for the best of everyone (WEB-195): 900 telemetry records of 30 KB were read for one column
// of each. A lap's clock has a record of its own, `~clock:<lap>`, of 1.6 KB: made the first time its telemetry is read for it,
// behind the page, so nothing is upgraded and a lap without one is read as before. It is a copy: a backup leaves it out, and
// whatever puts another telemetry under a lap's id, or takes the lap away, deletes it.

import { change, gets } from '../store/db'
import type { LapPost, LapTelemetry } from './contracts'

/** So many clocks, or whole telemetries, are read in one task. */
const MANY = 256, FEW = 16

/** The steps of a clock in whole milliseconds. Null for one that this would not give back to the last digit, or that is not of its lap. */
export function pack(t: readonly number[], lapTimeS: number): Uint16Array | null {
  const out = new Uint16Array(t.length)
  let was = 0
  for (let i = 0; i < t.length; i++) {
    const ms = Math.round(t[i]! * 1000), step = ms - was
    if (ms / 1000 !== t[i] || step < 0 || step > 65535) return null
    out[i] = step
    was = ms
  }
  return t.length > 1 && was === Math.round(lapTimeS * 1000) ? out : null
}
/** Undefined for what is not the whole clock of a lap of that time: its telemetry is asked then. */
export function unpack(steps: unknown, lapTimeS: number): number[] | undefined {
  if (!(steps instanceof Uint16Array) || steps.length < 2) return undefined
  const out = new Array<number>(steps.length)
  let ms = 0
  for (let i = 0; i < steps.length; i++) out[i] = (ms += steps[i]!) / 1000
  return ms === Math.round(lapTimeS * 1000) ? out : undefined
}

/** `dress`: gives laps their traces (localApi.ts). */
export async function clocksOf(laps: LapPost[], dress: (some: LapPost[]) => Promise<LapPost[]>): Promise<Map<string, number[]>> {
  const out = new Map<string, number[]>(), made: { id: string; clock: Uint16Array }[] = []
  for (let i = 0; i < laps.length; i += MANY) {
    const some = laps.slice(i, i + MANY), found = await gets<{ clock: unknown }>('social', some.map((p) => `~clock:${p.id}`)).catch(() => [])
    some.forEach((p, k) => { const t = unpack(found[k]?.clock, p.lapTimeS); if (t) out.set(p.id, t) })
  }
  const rest = laps.filter((p) => !out.has(p.id))
  for (let i = 0; i < rest.length; i += FEW) {
    const some = rest.slice(i, i + FEW), found = await gets<{ telemetry: LapTelemetry }>('social', some.map((p) => `~tele:${p.id}`)).catch(() => [])
    some.forEach((p, k) => { if (found[k]) out.set(p.id, found[k].telemetry.t) })
    // A lap shared before WEB-102 has its trace alone.
    for (const p of await dress(some.filter((_, k) => !found[k]))) out.set(p.id, p.trace.t)
    for (const p of some) { const clock = out.has(p.id) && pack(out.get(p.id)!, p.lapTimeS); if (clock) made.push({ id: p.id, clock }) }
  }
  void keep(made).catch(() => {})   // no room, or a newer build has the store: they are read again the next time
  return out
}

/** Written when the page has nothing else to do; not for a lap that was deleted meanwhile. */
async function keep(made: { id: string; clock: Uint16Array }[]): Promise<void> {
  for (let i = 0; i < made.length; i += MANY) {
    await new Promise<void>((ok) => ('requestIdleCallback' in self ? requestIdleCallback(() => ok(), { timeout: 1000 }) : setTimeout(ok, 50)))
    const some = made.slice(i, i + MANY)
    await change(['social'], some.map(({ id }) => ['social', `post:${id}`, 'count']), (...there: number[]) =>
      some.flatMap(({ id, clock }, k) => (there[k] ? [{ store: 'social', put: { id: `~clock:${id}`, clock } }] : [])))
  }
}
