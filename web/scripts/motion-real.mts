// SRV-90, by hand, on a recording of your own: what its camera felt of the road, and whether that tells where two laps are at the same place. Files are only read, nothing is written
// or sent, and only counts, differences and timings are printed: nothing that shows where or when it was made.
//
//   npx tsx scripts/motion-real.mts FILE.MP4 [FILE2.MP4 ...]        (the chapters of ONE recording; in web/)
//
// There is no truth to hold it against, so it is held against itself: by the jolts alone and by the tipping alone, two signals that share no figure, a place should come out the same
// within what each says of itself; and with every lap's sensor read some seconds beside the lap, nothing should be felt at all. Against the films: open the recording in the app and
// compare two laps; the page uses both (docs/research/motion.md, "On a real recording").
import { readFileSync, statSync } from 'node:fs'
import { type FileHandle, open } from 'node:fs/promises'
import { basename } from 'node:path'
import { analyzeDetailed } from '../src/analysis'
import { interp } from '../src/analysis/lag'
import { type OnRoad, stripped } from '../src/compare/motion'
import { felt } from '../src/compare/onRoad'
import { quantile } from '../src/compare/partTruth'
import { type RoadLap, limitOf, roadsFor } from '../src/compare/roadTruth'
import { compareMany } from '../src/compare/work'
import { loadCore } from '../src/core'
import { groupRecordings, readRecording } from '../src/demux'
import { telemetryOfLap } from '../src/social/fromSession'

const MOST = 24, paths = process.argv.slice(2), secs = (from: number): string => `${((performance.now() - from) / 1000).toFixed(1)} s`, two = (v: readonly number[], d = 2): string => (v.length ? `${quantile([...v], 0.5).toFixed(d)} / ${quantile([...v], 0.9).toFixed(d)}` : 'none')
if (!paths.length) { console.error('usage: npx tsx scripts/motion-real.mts FILE.MP4 [FILE2.MP4 ...]'); process.exit(2) }
const handles: FileHandle[] = []
/** Not fs.openAsBlob: its size wraps at 4 GB (demux/check.ts). */
const files = await Promise.all(paths.map(async (p) => {
  const fh = await open(p, 'r'), { size, mtimeMs } = statSync(p), name = basename(p)
  handles.push(fh)
  const slice = (s = 0, e = size) => ({ async arrayBuffer() {
    const a = Math.min(s, size), buf = Buffer.alloc(Math.max(0, Math.min(e, size) - a))
    for (let got = 0; got < buf.length;) { const { bytesRead } = await fh.read(buf, got, buf.length - got, a + got); if (!bytesRead) break; got += bytesRead }
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)
  } })
  return { name, file: { size, name, lastModified: mtimeMs, webkitRelativePath: '', slice } as unknown as File }
}))
const fail = (what: string): never => { console.error(`FAIL ${what}`); process.exit(1) }
const recs = groupRecordings(files)
if (recs.length !== 1) fail(`these are ${recs.length} recordings; give the chapters of one`)
let t = performance.now()
const raw = await readRecording(recs[0]!, undefined, { imu: true }).catch(() => fail('it cannot be read'))
await Promise.all(handles.map((h) => h.close()))
console.log(`read in ${secs(t)}: ${raw.gps}, ${raw.imu?.accl.t.length ?? 0} readings of the accelerometer, ${raw.imu?.gyro.t.length ?? 0} of the gyroscope, ${raw.imu?.grav.t.length ?? 0} of gravity`)
const { session: s, analysis } = analyzeDetailed(raw, await loadCore(readFileSync(new URL('../public/core.wasm', import.meta.url))), { key: 'real', name: '', bytes: 0 }, { deferG: true })
s.steady = analysis.steady()
const clean = s.laps.filter((l) => l.clean), step = Math.max(1, clean.length / MOST), some = clean.length > MOST ? Array.from({ length: MOST }, (_, k) => clean[Math.floor(k * step)]!) : clean
const laps = some.flatMap((l): RoadLap[] => { const tele = telemetryOfLap(s, l); return tele ? [{ tele, at: interp(tele.t.map((x) => l.startT + x), s.t, s.mediaT) }] : [] }), wander = laps.some((l) => l.tele.drift)
console.log(`${s.laps.length} laps, ${clean.length} clean, ${laps.length} of them used here; GPS ${wander ? 'wandered' : 'did not wander: the app would not ask the sensor'}`)
if (laps.length < 3) fail('too few laps')
const mv = (raw.imu && stripped(raw.imu)) ?? fail('no sensor in it that can be read'), n = laps.length
t = performance.now()
const roads = roadsFor(mv, laps), took = secs(t), alone = [0, 1].map((c) => roadsFor(mv, laps, c)), beside = roadsFor(mv, laps.map(({ tele, at }, i) => ({ tele, at: Array.from(at, (x) => x + 3 + 1.7 * i) })))
console.log(`laid on one road in ${took}, ${n} laps`)
interface Got { corners: number; felt: number; usable: Set<number>; by: number[]; was: number[]; off: number[]; now: number[]; told: number }
/** Corners felt all through, each lap beside the one half the recording on. As if films said what the road does: here the road alone is asked. */
function look(of: readonly (OnRoad | null)[]): Got {
  const g: Got = { corners: 0, felt: 0, usable: new Set(), by: [], was: [], off: [], now: [], told: 0 }
  for (let i = 0; i < n; i++) {
    const j = (i + (n >> 1)) % n, [x, y, a, b] = [laps[i]!.tele, laps[j]!.tele, of[i], of[j]], ask = { laps: [x, y], ref: 0, outline: [], one: true as const }, gps = compareMany(ask), warp = gps.laps[1]!.warp
    g.corners += gps.corners.length
    if (!a || !b || !gps.laps[1]!.real) continue
    // Films that know nothing, so that only the road counts and none contradicts it.
    const f = felt(a, b, x.lengthM, y.lengthM, warp, { cm: warp.map(() => 0), sd: warp.map(() => 9999) }, gps.corners)
    if (!f) continue
    const now = compareMany({ ...ask, film: [null, f.film], unsure: [null, f.unsure], sure: [null, f.sure] })
    for (const c of gps.corners) {
      const from = Math.round(c.enter * (warp.length - 1)), to = Math.round(c.exit * (warp.length - 1)), gap = (w: typeof gps): number => w.parts[c.part]!.ms[1]! - w.parts[c.part]!.ms[0]!
      if (!f.sure[from] || !f.sure[to]) continue
      g.felt++
      g.usable.add(i).add(j)
      g.off.push(...[from, to].map((k) => Math.abs(f.film[k]!) / 100))
      g.by.push(Math.abs(gap(now) - gap(gps)))
      g.was.push(limitOf(gps, c.part))
      g.now.push(limitOf(now, c.part))
      if (Math.abs(gap(now)) >= limitOf(now, c.part) && Math.abs(gap(gps)) < limitOf(gps, c.part)) g.told++
    }
  }
  return g
}
const got = look(roads), wrong = look(beside)
console.log(`the sensor could be used for ${got.usable.size} of ${n} laps: ${got.felt} of ${got.corners} corners felt all through`)
console.log(`  there it places a lap ${two(got.off)} m from where GPS has it (median / 90 %), and a corner's gap is ${two(got.by, 0)} ms another`)
console.log(`  a corner asks for ${two(got.was, 0)} ms by GPS and ${two(got.now, 0)} with the road; ${got.told} are told that GPS alone left level`)
console.log(`with each lap's sensor read beside the lap: ${wrong.felt} corners felt; it should be 0, or next to it`)
// The two signals against each other, where each has enough to go by.
const z: number[] = [], apart: number[] = []
for (let i = 0; i < n; i++) {
  const [a, b, all] = [alone[0]![i], alone[1]![i], roads[i]]
  if (!a || !b || !all || i === n >> 1) continue
  for (let k = 0; k < all.cm.length; k += 10) if (Math.min(a.told[k]!, b.told[k]!) >= 10 && all.told[k]! >= 20) { const d = Math.abs(a.cm[k]! - b.cm[k]!) / 100; apart.push(d); z.push(d / Math.max(0.05, Math.hypot(a.sd[k]!, b.sd[k]!) / 100)) }
}
console.log(`by the jolts alone and by the tipping alone, ${z.length} places: ${two(apart)} m apart, ${two(z, 1)} of what they say they may be (1 sigma)${z.length ? `; past 3 sigma ${((100 * z.filter((v) => v > 3).length) / z.length).toFixed(1)} %` : ''}`)
