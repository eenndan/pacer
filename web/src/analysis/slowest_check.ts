// SRV-103: a corner's slowest time (slowest.ts) is counted over the very laps of the desktop's table beside it: by the same way its quickest is that table's "Best" to the digit, on made-up recordings of several
// tracks; and it is never quicker than the median: `npm run check -- slowest`.
import { readFileSync } from 'node:fs'
import { recordingOf } from '../compare/partTruth'
import { circuitOf, type Receiver, TRACKS } from '../compare/truth'
import { loadCore } from '../core/index'
import { slowest } from './slowest'

/** A receiver as good as they come (wander_check.ts). */
const GOOD: Receiver = { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }
let failed = 0, held = 0
const holds = (ok: boolean, what: string): void => { held++; if (!ok) { failed++; console.error(`slowest: ${what}`) } }
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
for (const [name, of] of Object.entries(TRACKS)) for (const seed of [1, 2, 3]) {
  const { s } = recordingOf(core, circuitOf(of), seed, GOOD, 9), its = s.stats?.corners ?? [], last = slowest(s), first = slowest(s, Math.min)
  if (!its.length) continue
  holds(last.length === its.length, `${name}: ${last.length} corners of ${its.length}`)
  its.forEach((r, i) => {
    const [best, median] = r.cells.slice(1, 3).map((c) => c.replace('◆ ', ''))
    holds(first[i] === best, `${name} ${seed}, ${r.cells[0]}: its quickest is ${first[i]}, and ${best} in the table`)
    holds(median === '—' ? last[i] === '—' : Number(last[i]) >= Number(median), `${name} ${seed}, ${r.cells[0]}: ${last[i]} is quicker than the median ${median}`)
  })
}
holds(held > 50, `only ${held} looked at`)
console.log(failed ? `slowest: ${failed} of ${held} failed` : `slowest: ${held} held, over the laps of the corners' table`)
process.exit(failed ? 1 : 0)
