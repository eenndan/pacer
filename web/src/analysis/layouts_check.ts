// SRV-100: two layouts at one place are two tracks: `npm run check -- layouts`. Three made-up circuits lie at one place. One is saved as the app saves it, another is driven: it has neither the name
// nor, with it, a place in the best times; the same one driven again, by another and under a wandering GPS, has both; and with all saved each has its own. One saved before there were shapes is known
// as ever. How often it was wrong before, on made-up drives of 46 random tracks: docs/walks/2026-12-28-first-asks-tasks.md.
import { readFileSync } from 'node:fs'
import { backwards, chicane } from '../compare/layouts'
import { TRACKS, circuitOf, driveOf, recorded, seedOf } from '../compare/truth'
import { loadCore } from '../core'
import { rowOf } from '../store/pbs'
import { analyzeDetailed } from './index'
import type { TrackSeed } from './track'

let failed = 0, held = 0
const is = (got: unknown, want: unknown, what: string): void => { held++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`layouts: ${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`) } }
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
const run = (c: ReturnType<typeof circuitOf>, seed: number, tracks: TrackSeed[], roamM = 0, laps = 6, through?: (raw: ReturnType<typeof recorded>) => ReturnType<typeof recorded>) => analyzeDetailed(recorded(driveOf(c, seed, { pace: 1 + 0.01 * (seed % 2), brake: 1, lineM: 1, swingM: 1.5 }, laps), seed,
  { gps: 'GPS9', noise: 1.9, driftS: roamM ? 30 : 90, lagS: 0.46, ...(roamM ? { roamM } : {}), ...(through ? { through } : {}) } as Parameters<typeof recorded>[2]), core, { key: `${seed}`, name: '', bytes: 0 }, { gpsLagS: 0.46, deferG: true, tracks })
const all = Object.entries(TRACKS).map(([name, legs]) => { const c = circuitOf(legs), a = run(c, 3, [seedOf(c)]); return { name, c, saved: { ...a.analysis.asTrack(a.session.track.line, []), name } as TrackSeed } })
// Read to its end, the recording lets go of its laps; it may still be saved as a track then.
{ const { analysis: x, session: s } = analyzeDetailed(recorded(driveOf(all[0]!.c, 3, { pace: 1, brake: 1, lineM: 1, swingM: 1.5 }, 6), 3, { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }), core, { key: 'x', name: '', bytes: 0 }, { gpsLagS: 0.46 }); is(x.asTrack(s.track.line, []).shape?.outline.length, 64, 'saved once it is read to its end') }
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
// GPS that was lost for some seconds of the quickest lap: over the gap that lap went straight on, and was taken for another layout's; there is another lap to ask (second reader).
const gone = (from: number, s: number) => (raw: ReturnType<typeof recorded>) => { for (let k = 0; k < raw.t.length; k++) if (raw.t[k]! >= from && raw.t[k]! < from + s) raw.fix[k] = 0; return raw }
for (const [i, a] of all.entries()) {
  const b = all[(i + 1) % all.length]!, { shape: _, ...old } = b.saved, one = run(a.c, 4, [a.saved]).session, best = one.laps.find((l) => l.n === one.summary.fastestN)!, t0 = one.t[0]!
  for (let k = 1; k < 9; k++) {
    const s = run(a.c, 4, [old, a.saved], 0, 6, gone(best.startT - t0 + (k * best.timeS) / 10, 4)).session, alone = run(a.c, 4, [a.saved], 0, 6, gone(best.startT - t0 + (k * best.timeS) / 10, 4)).session
    is([s.track.name, alone.track.name, alone.track.unlike], [a.name, a.name, undefined], `${a.name}, GPS gone for 4 s at ${k}0 % of the best lap`)
  }
  // Not once round: the place is all that is known of it, and its line is the track's.
  const brief = run(a.c, 4, [a.saved], 0, 6, (raw) => { const n = raw.t.findIndex((t) => t > 0.8 * best.timeS); return { ...raw, ...Object.fromEntries((['t', 'mediaT', 'lat', 'lon', 'alt', 'speed', 'speed3d', 'gpsMs', 'dop', 'fix'] as const).map((k) => [k, (raw[k] as Float64Array).slice(0, n)])) } as typeof raw }).session
  is([brief.laps.filter((l) => l.valid).length, brief.track.name, brief.track.unlike], [0, a.name, undefined], `${a.name}, not once round`)
  // Two that lie near each other in shape too, both saved: the one that fits better, whichever lies nearer.
  for (const [what, c] of [['the other way round', backwards(a.c).circuit], ['with a small chicane', chicane(a.c, 40, 60, 7).circuit]] as const) {
    const x = run(c, 3, [seedOf(c)]), other = { ...x.analysis.asTrack(x.session.track.line, []), name: what } as TrackSeed
    for (const seed of [4, 5, 7]) is([run(a.c, seed, [other, a.saved]).session.track.name, run(c, seed, [other, a.saved]).session.track.name], [a.name, what], `${a.name}, and ${what}, both saved`)
  }
}
if (failed) { console.error(`layouts: ${failed} of ${held} failed`); process.exit(1) }
console.log(`layouts: ${held} hold`)
