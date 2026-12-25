// Holds beginTable.ts: where each sample lap's film begins is what the comparison says today. `-- --write` makes it anew, after the sample or the maths changed.
import { readFileSync, writeFileSync } from 'node:fs'
import type { LapTelemetry } from '../social/contracts'
import { rankLaps } from '../social/maths'
import { NEWEST, POSTS, SEED, worldInSteps } from '../social/synthetic'
import { compareMany } from '../compare/work'
import { actionOf } from './action'

const full = new Map<string, () => LapTelemetry>(), g = worldInSteps(SEED, full, POSTS, NEWEST)
let s = g.next()
while (!s.done) s = g.next()
const { posts, tracks } = s.value, rows: string[] = []
let level = 0
for (const p of posts) {
  const best = rankLaps(posts.filter((q) => q.track.id === p.track.id && q.vehicleClass === p.vehicleClass))[0]!.post, outline = tracks.find((t) => t.id === p.track.id)!.outline
  const b = actionOf(compareMany({ laps: best === p ? [full.get(p.id)!()] : [full.get(p.id)!(), full.get(best.id)!()], ref: 0, outline }))
  if (!b) throw new Error(`${p.id}: no corner`)
  if (!b.ms) level++
  rows.push([b.n, Math.round(b.f * 1e4), b.ms, Math.round(1000 * (p.lapTimeS - best.lapTimeS))].join(','))
}
const file = new URL('./beginTable.ts', import.meta.url), text = `// Made by begin_check.ts (\`npx tsx src/watch/begin_check.ts --write\`), not by hand: of each sample lap, s1 first, the corner its film begins at, the place 2 s before
// it (1/10000 of the lap), what it loses there to the record of its class (ms, 0: all level, its slowest corner), and how far it is from that record (ms).
export const TABLE = '${rows.join(' ')}'
`
if (process.argv.includes('--write')) writeFileSync(file, text)
else if (readFileSync(file, 'utf8') !== text) { console.error('beginTable.ts is not what the comparison says: npx tsx src/watch/begin_check.ts --write'); process.exit(1) }
console.log(`${rows.length} sample laps begin at their action; ${level} of them, level everywhere or the record itself, at their slowest corner`)
