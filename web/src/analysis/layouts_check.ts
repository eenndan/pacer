// SRV-100: two layouts at one place are two tracks: `npm run check -- layouts`. Three made-up circuits lie at one place. One is saved as the app saves it, another is driven: it has neither the name
// nor, with it, a place in the best times; the same one driven again, by another and under a wandering GPS, has both; and with all saved each has its own. One saved before there were shapes is known
// as ever. How often it was wrong before, on made-up drives of 46 random tracks: docs/walks/2026-12-28-first-asks-tasks.md.
import { readFileSync } from 'node:fs'
import { TRACKS, circuitOf, driveOf, recorded, seedOf } from '../compare/truth'
import { loadCore } from '../core'
import { rowOf } from '../store/pbs'
import { analyzeDetailed } from './index'
import type { TrackSeed } from './track'

let failed = 0, held = 0
const is = (got: unknown, want: unknown, what: string): void => { held++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`layouts: ${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`) } }
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
const run = (c: ReturnType<typeof circuitOf>, seed: number, tracks: TrackSeed[], roamM = 0) => analyzeDetailed(recorded(driveOf(c, seed, { pace: 1 + 0.01 * (seed % 2), brake: 1, lineM: 1, swingM: 1.5 }, 6), seed,
  { gps: 'GPS9', noise: 1.9, driftS: roamM ? 30 : 90, lagS: 0.46, ...(roamM ? { roamM } : {}) } as Parameters<typeof recorded>[2]), core, { key: `${seed}`, name: '', bytes: 0 }, { gpsLagS: 0.46, deferG: true, tracks })
const all = Object.entries(TRACKS).map(([name, legs]) => { const c = circuitOf(legs), a = run(c, 3, [seedOf(c)]); return { name, c, saved: { ...a.analysis.asTrack(a.session.track.line, []), name } as TrackSeed } })
for (const a of all) {
  is(a.saved.shape?.outline.length, 64, `${a.name} is saved with its shape`)
  for (const [seed, roam] of [[4, 0], [5, 4], [6, 8]] as const) {
    const { session: s } = run(a.c, seed, [a.saved], roam)
    is([s.track.name, s.track.unlike, s.track.provisional], [a.name, undefined, false], `${a.name} again, GPS off by up to ${roam} m`)
  }
  for (const b of all) if (b !== a) {
    const { session: s } = run(b.c, 4, [a.saved])
    is([s.track.name, s.track.unlike, s.track.provisional, rowOf(s)], [null, a.name, true, null], `${b.name}, with ${a.name} saved there`)
    is(s.laps.filter((l) => l.valid).length > 3, true, `${b.name} has its laps all the same`)
  }
  const { session: s } = run(a.c, 4, all.map((x) => x.saved))
  is([s.track.name, s.track.unlike], [a.name, undefined], `${a.name}, with all of them saved`)
  const { shape: _, ...old } = a.saved, was = run(a.c, 4, [old]).session
  is([was.track.name, was.track.unlike], [a.name, undefined], `${a.name}, saved before there were shapes`)
}
if (failed) { console.error(`layouts: ${failed} of ${held} failed`); process.exit(1) }
console.log(`layouts: ${held} hold`)
