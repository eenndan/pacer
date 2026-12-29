// SRV-103: the corners over the laps one counts (without.ts) are the desktop's own table while none is left out, on made-up recordings of several tracks; without a spoiled lap they are what the rest of the laps
// drove, and nothing else of the recording has changed: `npm run check -- without`.
import { readFileSync } from 'node:fs'
import { recordingOf } from '../compare/partTruth'
import { circuitOf, type Receiver, TRACKS } from '../compare/truth'
import { loadCore } from '../core/index'
import { without } from './without'

/** A receiver as good as they come (wander_check.ts). */
const GOOD: Receiver = { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }
let failed = 0, held = 0
const holds = (ok: boolean, what: string): void => { held++; if (!ok) { failed++; console.error(`without: ${what}`) } }
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
for (const [name, of] of Object.entries(TRACKS)) for (const seed of [1, 2, 3]) {
  const { s } = recordingOf(core, circuitOf(of), seed, GOOD, 9), was = JSON.stringify([s.laps, s.stats?.corners]), all = without(s, []), its = s.stats?.corners ?? []
  if (!its.length) continue
  holds(all.length === its.length, `${name}: ${all.length} corners of ${its.length}`)
  its.forEach((r, i) => holds(r.cells.slice(1, 7).map((c) => c.replace('◆ ', '')).join() === all[i]!.cells.join(), `${name} ${seed}, ${r.cells[0]}: ${all[i]!.cells} is ${r.cells.slice(1, 7)} there`))
  const n = s.stats!.byLap!.rows[0]!.n, left = without(s, [n])
  left.forEach((r, i) => { const t = s.stats!.byLap!.rows.filter((x) => x.n !== n && !x.muted[i]).map((x) => s.laps.find((l) => l.n === x.n)!.corners![i]!.timeS); holds(!t.length || (Number(r.cells[0]) === Number(Math.min(...t).toFixed(2)) && Number(r.slowest) === Number(Math.max(...t).toFixed(2))), `${name} ${seed}, C${r.n} without lap ${n}: ${r.cells[0]} to ${r.slowest}`) })
  holds(JSON.stringify([s.laps, s.stats?.corners]) === was, `${name}: the recording is another one`)
}
holds(held > 50, `only ${held} looked at`)
console.log(failed ? `without: ${failed} of ${held} failed` : `without: ${held} held, the corners' table to the digit with every lap in it`)
process.exit(failed ? 1 : 0)
