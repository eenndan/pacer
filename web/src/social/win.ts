// The one thing said of a lap as it is posted (WEB-332): a record, what it gains on the driver's own best, its place there, or that it is level by the
// rule of compare/level.ts. A slower lap is told so, with no praise it has not earned. Pure, no DOM; check.mjs holds it.
import { isLevel, keptOf, lapLevel } from '../compare/level'
import type { LapPlace, LapPost } from './contracts'
import { nth } from './maths'

export interface Told { text: string; /** Something was won by it: it is given sparks. */ won: boolean }
const ms = (s: number): number => Math.round(s * 1000)
const by = (d: number): string => `${(Math.abs(d) / 1000).toFixed(3)} s`

/** `at`: how it stands (api.standing); null: that could not be asked. */
export function toldOf(p: Pick<LapPost, 'lapTimeS' | 'levelS' | 'openMs' | 'trace' | 'vehicleClass' | 'track' | 'honour' | 'demo'>, at: LapPlace | null): Told {
  if (p.demo) return { text: 'Demo lap kept. Only you see it', won: false }
  if (!at) return { text: 'Posted', won: false }
  const cls = p.vehicleClass, h = p.honour, best = at.best, d = best ? ms(p.lapTimeS) - ms(best.lapTimeS) : 0
  // A record that was somebody else's. Of one's own, the gain on it is what there is to say.
  if (h?.kind === 'record' && h.byS !== null && !(best && -d === ms(h.byS))) return isLevel(h.byS, h.levelS)
    ? { text: `${by(ms(h.byS))} from the ${cls} record, too close for GPS to be sure`, won: false } : { text: `New ${cls} record, by ${by(ms(h.byS))}`, won: true }
  if (!best) return at.rank !== null && at.drivers > 1 ? { text: `${nth(at.rank)} of ${at.drivers} drivers at ${p.track.name}`, won: at.rank < 4 } : { text: `Your first ${cls} lap at ${p.track.name}`, won: true }
  // Of one's own two laps apart by their clocks, but not by how far their times are known (SRV-34): a best all the same, not by so much.
  const clocks = lapLevel(...[p, best].map((l) => ({ levelS: keptOf(l).levelS })))
  if (d < 0 && isLevel(d / 1000, lapLevel(p, best)) && !isLevel(d / 1000, clocks)) return { text: 'Your quickest here, by less than GPS can tell', won: true }
  if (isLevel(d / 1000, lapLevel(p, best))) return { text: d ? `${by(d)} from your best here, too close for GPS to be sure` : 'As quick as your best here', won: false }
  return d < 0 ? { text: `${by(d)} quicker than your best here`, won: true } : { text: `One more lap to learn from, ${by(d)} off your best here`, won: false }
}
