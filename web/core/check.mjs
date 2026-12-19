// The WASM core's gate (WEB-11): replay web/core/fixtures/laps.json — inputs and the DESKTOP
// core's answers, dumped by web/core/dump_fixture.py — through web/public/core.wasm via the real
// wrapper web/src/core/index.ts (Node >= 22.6 strips its types), and compare.
//
//   node web/core/check.mjs            exit 0 = pass, 1 = a mismatch, 2 = could not run
//
// Lap counts and crossing indices must be IDENTICAL; times, distances, speeds and coordinates
// within 1e-9 (seconds, metres, m/s; degrees for cs.global — the tolerance golden_compare.py
// uses). WASM and the desktop's arm64 build differ in the last bits (Apple libm against musl,
// fused multiply-add on arm64), WEB-PLAN §3.3, so exact float equality is not the bar.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

process.removeAllListeners('warning') // the type-stripping notice
const here = dirname(fileURLToPath(import.meta.url))
const web = join(here, '..')
const { loadCore } = await import(join(web, 'src', 'core', 'index.ts'))

const TOL = 1e-9
const f64 = (b64) => {
  const buf = Buffer.from(b64, 'base64')
  return new Float64Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
}

const fixture = JSON.parse(readFileSync(join(here, 'fixtures', 'laps.json'), 'utf8'))
const core = await loadCore(readFileSync(join(web, 'public', 'core.wasm')))

let maxD = 0, maxWhere = '', maxT = 0, failures = 0, compared = 0
const fail = (msg) => { failures++; console.log(`FAIL ${msg}`) }
// `rel`: odometers summed over thousands of chords carry rounding proportional to their length,
// so a whole-trace distance gets 1e-12 of itself on top (measured: 1.1e-9 m at 1.7 km).
const near = (where, got, want, rel = 0) => {
  compared++
  const d = Math.abs(got - want)
  if (!(d <= TOL + rel * Math.abs(want))) fail(`${where}: got ${got} want ${want} (|Δ| ${d})`)
  if (d > maxD) { maxD = d; maxWhere = where }
  if (/(lap_time|start_t|end_t|sector \d+ (time|start))$/.test(where) && d > maxT) maxT = d
}
const nearAll = (where, got, want, rel = 0) => {
  if (got.length !== want.length) return fail(`${where}: length ${got.length} != ${want.length}`)
  for (let i = 0; i < got.length; i++) near(`${where}[${i}]`, got[i], want[i], rel)
}
const same = (where, got, want) => { compared++; if (got !== want) fail(`${where}: got ${got} want ${want}`) }
const sum = (a) => a.reduce((s, v) => s + v, 0)

for (const c of fixture.cases) {
  const pts = { lat: f64(c.lat), lon: f64(c.lon), alt: f64(c.alt), fullSpeed: f64(c.full_speed), t: f64(c.t) }
  const origin = { lat: c.origin[0], lon: c.origin[1], alt: c.origin[2] }
  const laps = core.createLaps()
  laps.setPoints(pts)
  laps.setOrigin(origin)
  const t0 = performance.now()
  c.runs.forEach((run, r) => {
    const w = `${c.name}#${r}`
    const e = run.expect
    const n = laps.setLines(run.start_line, run.sector_lines)
    same(`${w} lap count`, n, e.lap_count)
    laps.laps().forEach((lap, i) => {
      const x = e.laps[i]
      if (!x) return
      same(`${w} lap ${i} start_idx`, lap.startIdx, x.start_idx)
      same(`${w} lap ${i} end_idx`, lap.endIdx, x.end_idx)
      same(`${w} lap ${i} sample_count`, lap.sampleCount, x.sample_count)
      near(`${w} lap ${i} start_t`, lap.startT, x.start_t)
      near(`${w} lap ${i} end_t`, lap.endT, x.end_t)
      near(`${w} lap ${i} lap_time`, lap.timeS, x.lap_time)
      near(`${w} lap ${i} distance`, lap.distanceM, x.distance_m, 1e-12)
      near(`${w} lap ${i} entry_speed`, lap.entrySpeed, x.entry_speed)
      const cols = laps.lapColumns(i)
      ;['t', 'x', 'y', 'fullSpeed', 'dist'].forEach((k, j) => {
        // a column sum over ~500 rows: allow the rounding of the sum itself
        const want = x.cols_sum[j], got = sum(cols[k])
        compared++
        if (!(Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want)))) fail(`${w} lap ${i} Σ${k}: ${got} vs ${want}`)
      })
    })
    const sec = laps.sectors()
    same(`${w} sectors recorded`, sec.length, e.sectors.length)
    sec.forEach((s, k) => {
      if (!e.sectors[k]) return
      near(`${w} sector ${k} time`, s.timeS, e.sectors[k][0])
      near(`${w} sector ${k} start`, s.startT, e.sectors[k][1])
      near(`${w} sector ${k} entry`, s.entrySpeed, e.sectors[k][2])
    })
    const tc = laps.trackColumns()
    const st = e.track_stride
    const pick = (a) => a.filter((_, i) => i % st === 0)
    nearAll(`${w} track x`, pick(tc.x), f64(e.track_xs))
    nearAll(`${w} track y`, pick(tc.y), f64(e.track_ys))
    nearAll(`${w} track cum`, pick(tc.dist), f64(e.track_cum), 1e-12)
    const mm = laps.minMax()
    nearAll(`${w} min_max`, [mm.lonMin, mm.latMin, mm.lonMax, mm.latMax], e.min_max)
    nearAll(`${w} pick_random_start`, laps.pickRandomStart(), e.pick_random_start)
  })
  const ms = performance.now() - t0
  // The desktop's origin rule reproduced by the wrapper.
  const co = laps.centreOrigin()
  if (c.name === 'gopro') nearAll(`${c.name} centreOrigin`, [co.lat, co.lon, co.alt], c.origin)
  laps.dispose()

  // cs.local / cs.global_ on their own.
  const sel = (a) => a.filter((_, i) => i % 7 === 0)
  const loc = core.csLocal(origin, sel(pts.lat), sel(pts.lon), sel(pts.alt))
  nearAll(`${c.name} cs_local x`, loc.x, f64(c.cs_local_x))
  nearAll(`${c.name} cs_local y`, loc.y, f64(c.cs_local_y))
  const glob = core.csGlobal(origin, f64(c.cs_local_x), f64(c.cs_local_y))
  nearAll(`${c.name} cs_global lat`, glob.lat, f64(c.cs_global_lat))
  nearAll(`${c.name} cs_global lon`, glob.lon, f64(c.cs_global_lon))
  console.log(`${c.name}: ${pts.t.length} points, laps ${c.runs.map((r) => r.expect.lap_count).join('/')}, ` +
    `segment+read ${ms.toFixed(1)} ms`)
}

// The wrapper refuses bad input with an Error instead of letting wasm trap.
const refusals = [
  () => core.createLaps().setLines([0, 0, 1, 1]),
  () => { const l = core.createLaps(); l.setPoints({ lat: new Float64Array(2), lon: new Float64Array(3), alt: new Float64Array(2), fullSpeed: new Float64Array(2), t: new Float64Array(2) }) },
  () => core.csLocal({ lat: 0, lon: 0, alt: 0 }, new Float64Array(0), new Float64Array(0)),
  () => core.segmentRatio([0, 0, NaN, 1], 0, 0, 1, 1),
]
refusals.forEach((fn, i) => {
  compared++
  try { fn(); fail(`refusal ${i}: no error`) } catch (e) { if (!(e instanceof Error) || e instanceof WebAssembly.RuntimeError) fail(`refusal ${i}: ${e}`) }
})
same('segmentRatio crossing', core.segmentRatio([0, -1, 0, 1], -1, 0, 1, 0), 0.5)

console.log(`lap/sector times: max|Δ| = ${maxT.toExponential(3)} s`)
console.log(`${compared} comparisons, max|Δ| over all = ${maxD.toExponential(3)}${maxWhere ? ` (${maxWhere})` : ''}, ` +
  `tolerance ${TOL} (+1e-12 relative on odometers): ${failures ? `${failures} FAILED` : 'PASS'}`)
process.exit(failures ? 1 : 0)
