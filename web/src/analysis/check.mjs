// The lap pipeline's parity gate (WEB-13): replay web/src/analysis/fixtures/oracle.json — raw fixes
// and the DESKTOP's answers, dumped by dump_oracle.py from studio's real Session.load — through
// analyze() on web/public/core.wasm (Node >= 22.15 strips the types), and compare.
//
//   node web/src/analysis/check.mjs        exit 0 = pass, 1 = a mismatch, 2 = could not run
//   node web/src/analysis/check.mjs --oracle OUT.json FILE.MP4 [...]   (WEB-40: real footage)
//       OUT.json from `dump_oracle.py --real`; the raw columns are the web demux's own read of
//       the files (only ever READ), so this is the whole web pipeline against Session.load.
//       WEB-44: with its `real_extra`, also the IMU demux, the g-meter, the deferred path, the
//       Stats cells and five compare pairs (checkRealExtra).
//
// Lap count, crossing indices, valid and clean flags, best lap and track name must be IDENTICAL;
// lap times and crossings within 1e-6 s; the summary to its printed precision (0.01 s); the start
// line and the per-sample x/y/speed within 1e-6 (m, m/s). Where the fixture carries the gyro
// (WEB-28), the GPS lag measured from it within 1e-6 s of the desktop's, and every lap's start
// and end on the lag-corrected media clock within 1e-6 s.
//
// WEB-30 (fixtures/corners.json, one more case "cut" with a lap across the infield): `clean` is the
// desktop's consistency set (valid, no dropout, on the line), each lap's reason (dropout / off
// line) identical, the corner count and directions identical, enter/apex/exit within 1e-6 m, and
// every valid lap's corner time, minimum speed and its place, entry and exit speed within 1e-6.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { existsSync } from 'node:fs'

// The "on track" tile prints wall-clock times in the machine's zone; dump_tiles.py cuts its fixture
// (and the --real dump) in UTC, so the comparison runs in UTC wherever it is run.
process.env.TZ = 'UTC'

process.removeAllListeners('warning') // the type-stripping notice
// The sources import extensionless (Vite's bundler resolution); resolve './x' to './x.ts' here.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.endsWith('.css')) return { url: 'data:text/javascript,', shortCircuit: true }
    if ((spec.startsWith('./') || spec.startsWith('../')) && !/\.[cm]?[jt]s$/.test(spec) && ctx.parentURL) {
      const u = new URL(spec + '.ts', ctx.parentURL)
      if (existsSync(fileURLToPath(u))) return next(u.href, ctx)
    }
    return next(spec, ctx)
  },
})

const here = dirname(fileURLToPath(import.meta.url))
const web = join(here, '..', '..')
let analyze, loadCore, analyzeDetailed, fma, lapDelta, idealGapMs, decodeDemo, reasonSentence, suggestFromSession
try {
  ;({ suggestFromSession } = await import(pathToFileURL(join(here, 'sectorSuggest.ts')).href))
  ;({ idealGapMs } = await import(pathToFileURL(join(here, 'ideal.ts')).href))
  ;({ reasonSentence } = await import(pathToFileURL(join(here, 'coaching.ts')).href))
  ;({ decodeDemo } = await import(pathToFileURL(join(web, 'src', 'demo', 'format.ts')).href))
  ;({ lapDelta } = await import(pathToFileURL(join(here, 'delta.ts')).href))
  ;({ loadCore } = await import(pathToFileURL(join(web, 'src', 'core', 'index.ts')).href))
  ;({ fma } = await import(pathToFileURL(join(web, 'src', 'demux', 'gpmf.ts')).href))
  ;({ analyze, analyzeDetailed } = await import(pathToFileURL(join(here, 'index.ts')).href))
} catch (e) {
  console.log(`could not load: ${e.stack}`)
  process.exit(2)
}

// WEB-36: every Session the gate builds, by its key, for the Stats cells compared at the end.
const statsSeen = new Map()
const analysisSeen = new Map()   // WEB-53: the Analysis beside it, for its sectors(lines) data path
{
  const inner = analyzeDetailed
  analyzeDetailed = (raw, core, meta, opts) => {
    const r = inner(raw, core, meta, opts)
    statsSeen.set(meta.key, r.session)
    analysisSeen.set(meta.key, r.analysis)
    return r
  }
}

const f64 = (b64) => {
  const buf = Buffer.from(b64, 'base64')
  return new Float64Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
}
const typed = (b64, T) => {
  const buf = Buffer.from(b64, 'base64')
  return new T(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
}
/** The desktop's GYRO/GRAV rebuilt from dump_oracle.py's lossless compact form. */
function imuOf(m) {
  const spanIn = f64(m.spanIn), spanOut = f64(m.spanOut), off = f64(m.offset)
  const one = (st) => {
    const counts = typed(st.counts, Uint16Array), xyz = typed(st.xyz, Int16Array)
    const n = counts.reduce((a, b) => a + b, 0)
    const t = new Float64Array(n), x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n)
    let i = 0
    counts.forEach((c, p) => {
      for (let s = 0; s < c; s++, i++) {
        t[i] = fma(spanOut[p] - spanIn[p], s / c, spanIn[p]) + off[p]
        x[i] = xyz[3 * i] / st.scal; y[i] = xyz[3 * i + 1] / st.scal; z[i] = xyz[3 * i + 2] / st.scal
      }
    })
    return { t, x, y, z }
  }
  return { gyro: one(m.gyro), grav: one(m.grav) }
}
const argv = process.argv.slice(2)
const oi = argv.indexOf('--oracle')
const oraclePath = oi >= 0 ? argv.splice(oi, 2)[1] : join(here, 'fixtures', 'oracle.json')
const realFiles = argv
const fixture = JSON.parse(readFileSync(oraclePath, 'utf8'))
// A --real oracle carries its own corners (dump_oracle.py --real); the fixture's are beside it.
const cornersFx = fixture.corners ? { corners: fixture.corners }
  : JSON.parse(readFileSync(join(here, 'fixtures', 'corners.json'), 'utf8'))
if (!fixture.corners) fixture.cases.push(...cornersFx.cases)
// WEB-35: the compare fixture (dump_oracle.py compare_of), beside the others.
// WEB-44: a --real oracle carries its own five pairs (dump_oracle.py compare_real_of).
const realExtra = fixture.real_extra
const compareFx = fixture.corners ? { cases: realExtra ? { real: realExtra.compare } : {} }
  : JSON.parse(readFileSync(join(here, 'fixtures', 'compare.json'), 'utf8'))
const compareMod = await import(pathToFileURL(join(here, 'compare.ts')).href)

/** The web demux's read of real files: File stand-ins on read-only handles (not fs.openAsBlob,
 * whose size wraps at 2^32 on Node 22 — see demux/check.ts). */
async function readReal(paths) {
  const { open } = await import('node:fs/promises')
  const { statSync } = await import('node:fs')
  const { basename } = await import('node:path')
  const { groupRecordings, readRecording } = await import(pathToFileURL(join(web, 'src', 'demux', 'index.ts')).href)
  const handles = []
  const files = await Promise.all(paths.map(async (p) => {
    const fh = await open(p, 'r'); handles.push(fh)
    const st = statSync(p)
    const slice = (s = 0, e = st.size) => ({
      async arrayBuffer() {
        const a = Math.max(0, Math.min(s, st.size)), n = Math.max(0, Math.min(e, st.size) - a)
        const buf = Buffer.alloc(n)
        let got = 0
        while (got < n) { const r = await fh.read(buf, got, n - got, a + got); if (!r.bytesRead) break; got += r.bytesRead }
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + got)
      },
    })
    return { file: { size: st.size, name: basename(p), lastModified: st.mtimeMs, slice }, name: basename(p) }
  }))
  const recs = groupRecordings(files)
  const t0 = performance.now()
  const raw = await readRecording(recs[0], undefined, { imu: true })
  console.log(`web demux: ${raw.lat.length} fixes, ${raw.gps}, in ${(performance.now() - t0).toFixed(0)} ms`)
  for (const fh of handles) await fh.close()
  return raw
}
const core = await loadCore(readFileSync(join(web, 'public', 'core.wasm')))

let failures = 0
const fail = (m) => { failures++; console.log(`FAIL ${m}`) }
const count = (a) => a.reduce((n, v) => n + (v ? 1 : 0), 0)
const same = (where, got, want) => { if (got !== want) fail(`${where}: got ${got} want ${want}`) }

/** A fixture case's raw columns (dump_oracle.raw_of) as RawTelemetry. */
const rawOf = (r) => ({
  t: f64(r.t), mediaT: f64(r.mediaT), lat: f64(r.lat), lon: f64(r.lon), alt: f64(r.alt),
  speed: f64(r.speed), speed3d: f64(r.speed3d), gpsMs: f64(r.gpsMs),
  dop: Float32Array.from(r.dop), fix: Uint8Array.from(r.fix),
  chapterFirstIdx: Uint32Array.from(r.chapterFirstIdx),
  chapterMediaStartS: Float64Array.from(r.chapterMediaStartS),
  chapterDurationS: Float64Array.from(r.chapterDurationS),
  camera: r.camera, gps: r.gps,
  ...(r.imu ? { imu: { ...imuOf(r.imu), ...(r.accl_span ? { accl: { t: Float64Array.from(r.accl_span) } } : {}) } } : {}),
})

for (const c of fixture.cases) {
  const raw = realFiles.length ? await readReal(realFiles) : rawOf(c.raw)
  const t0 = performance.now()
  // WEB-71: a fixture without the gyro is given the desktop's measured lag (the app measures it from
  // the gyro, proven on "known"), so DATA TRUST's Video sync row states the same correction.
  const { session: s, analysis } = analyzeDetailed(raw, core, { key: c.name, name: c.name, bytes: 0 },
    raw.imu || !c.expect?.media_clock?.gps_lag ? {} : { gpsLagS: c.expect.media_clock.gps_lag })
  const ms = performance.now() - t0
  const e = c.expect
  const ce = cornersFx.corners[c.name]
  let maxLap = 0, maxXY = 0, maxV = 0
  same(`${c.name} lap count`, s.laps.length, e.lap_count)
  same(`${c.name} track`, s.track.name, e.track_name)
  same(`${c.name} provisional`, s.track.provisional, !e.timing_verified)
  for (let i = 0; i < Math.min(s.laps.length, e.laps.length); i++) {
    const a = s.laps[i], b = e.laps[i], w = `${c.name} lap ${b.n}`
    for (const k of ['n', 'startIdx', 'endIdx', 'valid']) {
      const bk = { n: 'n', startIdx: 'start_idx', endIdx: 'end_idx', valid: 'valid' }[k]
      same(`${w} ${k}`, a[k], b[bk])
    }
    same(`${w} clean`, a.clean, b.desktop_clean)
    for (const [k, bk] of [['timeS', 'time_s'], ['startT', 'start_t'], ['endT', 'end_t']]) {
      const d = Math.abs(a[k] - b[bk])
      maxLap = Math.max(maxLap, d)
      if (!(d <= 1e-6)) fail(`${w} ${k}: got ${a[k]} want ${b[bk]} (|Δ| ${d})`)
    }
    const dd = Math.abs(a.distanceM - b.distance_m)
    if (!(dd <= 1e-6)) fail(`${w} distance: got ${a.distanceM} want ${b.distance_m}`)
  }
  same(`${c.name} best lap`, s.summary.fastestN, e.best_n)
  same(`${c.name} clean count`, s.summary.cleanCount, ce.clean_count)
  const p2 = (v) => (v == null ? null : v.toFixed(2))
  same(`${c.name} fastest (printed)`, p2(s.summary.fastestS), p2(e.best_s))
  same(`${c.name} spread (printed)`, p2(s.summary.spreadS), p2(ce.clean_count >= 3 ? ce.spread_s : null))
  same(`${c.name} sigma (printed)`, p2(s.summary.sigmaS), p2(ce.clean_count >= 3 ? ce.sigma_s : null))
  const cornerLine = checkCorners(c.name, s, ce) + '; ' + checkCoaching(c.name, s, ce, analysis) + '; ' + checkChannels(c.name, ce, analysis, s)
  let maxLine = 0
  for (let k = 0; k < 4; k++) maxLine = Math.max(maxLine, Math.abs(s.track.line[k] - e.start_line[k]))
  if (!(maxLine <= 1e-6)) fail(`${c.name} start line: got ${s.track.line} want ${e.start_line}`)
  const [tx, ty, tv, tt] = [f64(e.x), f64(e.y), f64(e.speed), f64(e.t)]
  same(`${c.name} sample count`, s.x.length, tx.length)
  let maxT = 0
  for (let i = 0; i < Math.min(tx.length, s.x.length); i++) {
    maxXY = Math.max(maxXY, Math.abs(s.x[i] - tx[i]), Math.abs(s.y[i] - ty[i]))
    maxV = Math.max(maxV, Math.abs(s.speed[i] - tv[i]))
    maxT = Math.max(maxT, Math.abs(s.t[i] - tt[i]))
  }
  if (!(maxXY <= 1e-6)) fail(`${c.name} x/y: max |Δ| ${maxXY} m`)
  if (!(maxV <= 1e-6)) fail(`${c.name} speed: max |Δ| ${maxV} m/s`)
  if (!(maxT <= 1e-6)) fail(`${c.name} t: max |Δ| ${maxT} s`)
  const mc = e.media_clock
  let lagLine = `desktop gps lag ${mc.gps_lag.toFixed(3)} s, no IMU in the fixture`
  if (raw.imu) {
    // WEB-28: the lag measured from the same gyro, and every lap's start/end on the corrected map.
    const dLag = Math.abs(analysis.clock.gpsLag - mc.gps_lag)
    if (!(dLag <= 1e-6)) fail(`${c.name} gps lag: got ${analysis.clock.gpsLag} want ${mc.gps_lag} (|Δ| ${dLag})`)
    same(`${c.name} session.gpsLagS`, s.gpsLagS, analysis.clock.gpsLag || undefined)
    let dMedia = 0
    for (let i = 0; i < Math.min(s.laps.length, e.laps.length); i++) {
      dMedia = Math.max(dMedia, Math.abs(s.laps[i].startMediaT - e.laps[i].start_media_t),
        Math.abs(s.laps[i].endMediaT - e.laps[i].end_media_t))
    }
    if (!(dMedia <= 1e-6)) fail(`${c.name} lap start/end media t: max |Δ| ${dMedia} s`)
    lagLine = `gps lag ${analysis.clock.gpsLag.toFixed(6)} s vs desktop ${mc.gps_lag.toFixed(6)} `
      + `(|Δ| ${dLag.toExponential(2)} s, r ${analysis.lag?.corr.toFixed(3)}), lap media t max|Δ| ${dMedia.toExponential(2)} s`
  }
  let deltaLine = ''
  if (e.delta) {
    // WEB-31: the Δ-to-best trace on the 400-point grid, the plain distance-fraction one against
    // the desktop's with its warp forced off; WEB-30: the default (corner-warped) one against the
    // desktop's default.
    let dX = 0, dD = 0, dV = 0, dEnd = 0, dW = 0, dGap = 0, worst = 0
    const t1 = performance.now()
    for (const L of e.delta) {
      const got = lapDelta(s, L.n, e.best_n, true)
      const warped = lapDelta(s, L.n, e.best_n)
      if (!got || !warped) { fail(`${c.name} lap ${L.n}: no Δ`); continue }
      const [x, d, v, w] = [f64(L.x), f64(L.delta), f64(L.speed_kmh), f64(L.delta_warped)]
      same(`${c.name} lap ${L.n} Δ grid`, got.dist.length, x.length)
      for (let i = 0; i < x.length; i++) {
        dX = Math.max(dX, Math.abs(got.dist[i] - x[i]))
        dD = Math.max(dD, Math.abs(got.deltaS[i] - d[i]))
        dV = Math.max(dV, Math.abs(got.speed[i] * 3.6 - v[i]))
        dW = Math.max(dW, Math.abs(warped.deltaS[i] - w[i]))
        dGap = Math.max(dGap, Math.abs(d[i] - w[i]))
      }
      // The trace's end is the lap table's gap: the two lap times' difference, exactly.
      const lapT = s.laps.find((l) => l.n === L.n).timeS, bestT = s.summary.fastestS
      dEnd = Math.max(dEnd, Math.abs(got.deltaS[x.length - 1] - (lapT - bestT)))
      worst = Math.max(worst, Math.abs(got.deltaS[x.length - 1]))
    }
    const per = (performance.now() - t1) / e.delta.length
    if (!(dD <= 1e-6)) fail(`${c.name} Δ: max |Δ| ${dD} s`)
    if (!(dX <= 1e-6)) fail(`${c.name} Δ x: max |Δ| ${dX} m`)
    if (!(dV <= 1e-6)) fail(`${c.name} Δ speed: max |Δ| ${dV} km/h`)
    if (!(dEnd <= 1e-9)) fail(`${c.name} Δ end vs lap-time gap: ${dEnd} s`)
    if (!(dW <= 1e-6)) fail(`${c.name} warped Δ: max |Δ| ${dW} s`)
    deltaLine = `; Δ-to-best (${e.delta.length} laps, end up to ${worst.toFixed(3)} s) max|Δ| ${dD.toExponential(2)} s, `
      + `x ${dX.toExponential(2)} m, speed ${dV.toExponential(2)} km/h, end vs gap ${dEnd.toExponential(2)} s, `
      + `${per.toFixed(2)} ms/lap; default (corner-warped) Δ max|Δ| ${dW.toExponential(2)} s (the warp moves it up to ${dGap.toFixed(3)} s inside the lap)`
  }
  if (compareFx.cases[c.name]) console.log(`${c.name} ${checkCompare(c.name, s, compareFx.cases[c.name])}`)
  if (realExtra) console.log(await checkRealExtra(c.name, raw, s, analysis, realExtra))
  const dRate = Math.abs(analysis.clock.rate - mc.rate), dOff = Math.abs(analysis.clock.offset - mc.offset)
  if (!(dRate <= 1e-12 && dOff <= 1e-9)) fail(`${c.name} media clock: rate Δ ${dRate}, offset Δ ${dOff}`)
  console.log(`${c.name}: ${s.laps.length} laps (${s.summary.cleanCount} clean), best ${s.summary.fastestN} `
    + `${s.summary.fastestS?.toFixed(3)} s, track ${JSON.stringify(s.track.name)}; max|Δ| lap time/crossing `
    + `${maxLap.toExponential(2)} s, start line ${maxLine.toExponential(2)} m, x/y ${maxXY.toExponential(2)} m, `
    + `speed ${maxV.toExponential(2)} m/s, t ${maxT.toExponential(2)} s, clock rate ${dRate.toExponential(2)} `
    + `offset ${dOff.toExponential(2)} s; ${lagLine}${deltaLine}; ${cornerLine}; ${ms.toFixed(1)} ms`)
}

/** WEB-44, --real only: the IMU columns the g-meter reads (ACCL, GRAV, CORI) EQUAL to the
 *  desktop's read; the loaded g-meter against dump_gmeter.case_of (gmeter_check.ts's tolerances);
 *  and the deferred path (the worker's: Session posted first, analysis.late() after) ending in the
 *  same Session as the direct one. Stats cells and compare are checked by their own blocks. */
async function checkRealExtra(name, raw, s, analysis, X) {
  const { axisRefusal, sourceNote } = await import(pathToFileURL(join(here, 'gmeter.ts')).href)
  const { sessionTheta } = await import(pathToFileURL(join(here, 'channels.ts')).href)
  const out = []
  // (1) the demux: every IMU column bit-equal
  let cols = 0, colsEq = 0
  for (const [k, keys] of [['accl', 'txyz'], ['grav', 'txyz'], ['cori', 'twxyz']]) {
    const mine = raw.imu?.[k], want = X.imu[k]
    same(`${name} ${k} samples`, mine?.t.length, want.n)
    for (const c of keys) {
      cols++
      const w = f64(want[c]), g = mine?.[c]
      let d = g && g.length === w.length ? 0 : Infinity
      for (let i = 0; d < Infinity && i < w.length; i++) if (!Object.is(g[i], w[i])) d = Math.max(d, Math.abs(g[i] - w[i]) || 1)
      if (d === 0) colsEq++; else fail(`${name} ${k}.${c}: max |Δ| ${d}`)
    }
  }
  out.push(`IMU demux: ACCL ${X.imu.accl.n}, GRAV ${X.imu.grav.n}, CORI ${X.imu.cori.n} samples, ${colsEq}/${cols} columns bit-equal`)
  // (2) the loaded g-meter
  // gmeter_check.ts's figure tolerance; the series' is 10× its 1e-9 g: on the real recording the
  // lateral g (not the dial's longitudinal, ~1e-15) drifts up to ~1.1e-9 g in the longest chapter's
  // fit (the per-chapter mount-yaw sums are not summed in numpy's order: gmeter.ts says why).
  const g = analysis.gmeter, c = X.gmeter, TOL = 1e-9, SERIES_TOL = 1e-8
  let dS = 0, dF = 0
  const near = (what, a, b, series) => {
    const d = Math.abs(a - b)
    if (series) dS = Math.max(dS, d); else dF = Math.max(dF, d)
    if (!(d <= (series ? SERIES_TOL : TOL))) fail(`${name} g-meter ${what}: |Δ| ${d} (web ${a}, desktop ${b})`)
  }
  if (!g) { fail(`${name}: no g-meter`); return out.join('; ') }
  const refusal = axisRefusal(g.axis)
  same(`${name} g-meter source`, g.source, c.source)
  same(`${name} g-meter refusal`, refusal, c.refusal)
  same(`${name} g-meter note`, sourceNote(g.source, refusal), c.note)
  if (g.axis && c.axis) {
    for (const [k, kk] of [['n', 'n'], ['ok', 'ok'], ['measurable', 'measurable'], ['hasDirection', 'has_direction']]) same(`${name} axis.${k}`, g.axis[k], c.axis[kk])
    if (c.axis.tilt_deg !== null) near('axis tilt', g.axis.tiltDeg, c.axis.tilt_deg)
  } else same(`${name} axis present`, !!g.axis, !!c.axis)
  if (g.cross && c.cross) {
    same(`${name} cross.n`, g.cross.n, c.cross.n); same(`${name} cross.ok`, g.cross.ok, c.cross.ok)
    same(`${name} cross.reflect`, g.cross.alignReflect, c.cross.align_reflect)
    for (const [k, kk] of [['latCorr', 'lat_corr'], ['longCorr', 'long_corr'], ['latRmsAccl', 'lat_rms_accl'], ['latRmsGps', 'lat_rms_gps'],
      ['longRmsAccl', 'long_rms_accl'], ['longRmsGps', 'long_rms_gps'], ['alignYawDeg', 'align_yaw_deg']]) near(`cross.${k}`, g.cross[k], c.cross[kk])
  } else same(`${name} cross present`, !!g.cross, !!c.cross)
  // WEB-71: the partial-GPS coverage (dump_gmeter.coverage_of; absent from older oracles)
  if (c.coverage !== undefined) same(`${name} coverage`, JSON.stringify(g.coverage ? { footage_s: g.coverage.footageS,
    no_fix_share: g.coverage.noFixShare, moving_s: g.coverage.movingS, judged: g.coverage.judged, explains_source: g.coverage.explainsSource } : null),
    JSON.stringify(c.coverage && { footage_s: c.coverage.footage_s, no_fix_share: c.coverage.no_fix_share, moving_s: c.coverage.moving_s,
      judged: c.coverage.judged, explains_source: c.coverage.explains_source }))
  same(`${name} g-meter samples`, g.times.length, c.n)
  same(`${name} g-meter t0`, g.times[0], c.t0); same(`${name} g-meter t1`, g.times[g.times.length - 1], c.t1)
  const long = g.longGps ?? g.long
  const [rt, rl, rg] = [f64(c.t), f64(c.lat), f64(c.long)]
  const stride = 10
  if (g.times.length === c.n) {
    for (let k = 0; k < rt.length; k++) {
      const i = k * stride
      if (g.times[i] !== rt[k]) { fail(`${name} g-meter t[${i}]`); break }
      near(`lat[${i}]`, g.lat[i], rl[k], true); near(`long[${i}]`, long[i], rg[k], true)
    }
  }
  const kmh = Float64Array.from(s.speed, (v) => v * 3.6)
  const theta = sessionTheta(s.t, kmh, g.source === 'accl' ? [raw.imu.accl.t[0], raw.imu.accl.t[raw.imu.accl.t.length - 1]] : undefined)
  near('theta_b', theta ?? NaN, c.theta_b, true)
  if (analysis.channels) near('analyze() theta_b', analysis.channels.thetaB, c.theta_b, true)
  out.push(`g-meter: ${g.source}, ${g.times.length} samples, axis ${g.axis ? `${g.axis.ok ? 'ok' : 'refused'} (n ${g.axis.n})` : 'none'}, `
    + `cross ${g.cross ? `${g.cross.ok ? 'ok' : 'refused'} (lat r ${g.cross.latCorr.toFixed(3)}, long r ${g.cross.longCorr.toFixed(3)})` : 'none'}, `
    + `refusal ${JSON.stringify(refusal)}, note ${JSON.stringify(sourceNote(g.source, refusal))}; series max|Δ| ${dS.toExponential(2)} g, `
    + `figures ${dF.toExponential(2)}; theta_b ${theta?.toFixed(4)} g`)
  // (3) deferred = direct
  const t0 = performance.now()
  const d = analyzeDetailed(raw, core, { key: `${name}-deferred`, name, bytes: 0 }, { deferG: true })
  const tEarly = performance.now() - t0
  const t1 = performance.now()
  const patch = d.analysis.late()
  const tLate = performance.now() - t1
  const b = d.session
  for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete b[k]; else b[k] = v }
  const ser = (x) => JSON.stringify([x.g?.source, x.g?.refusal, x.g?.note, x.g && Array.from(x.g.lat), x.g && Array.from(x.g.long),
    x.brake && Array.from(x.brake), x.coast && Array.from(x.coast), x.coaching, x.stats, x.ideal])
  const eqD = ser(s) === ser(b)
  if (!eqD) fail(`${name}: the deferred g-meter path ends in a different Session`)
  out.push(`deferred = direct: ${eqD ? 'equal' : 'DIFFERENT'} (late patch: ${Object.keys(patch).join(', ')}; analyze ${tEarly.toFixed(0)} ms + late ${tLate.toFixed(0)} ms)`)
  // (4) compare, per pair
  for (const P of X.compare.pairs) {
    const along = compareMod.pairDeltaAlongLap(s, P.a, P.b)
    const ta = s.laps.find((l) => l.n === P.a).timeS, tb = s.laps.find((l) => l.n === P.b).timeS
    const w = f64(P.along)
    let m = 0
    for (let i = 0; i < w.length; i++) m = Math.max(m, Math.abs(along.deltaS[i] - w[i]))
    out.push(`  ${P.label} (${P.a} vs ${P.b}${P.flagged ? ', flagged' : ''}): Δ max|Δ| ${m.toExponential(2)} s, finish ${along.deltaS[w.length - 1].toFixed(3)} s vs gap ${(ta - tb).toFixed(3)} s, ${P.ghost.length} ghost samples`)
  }
  out.push(`  desktop off-line laps: ${JSON.stringify(X.compare.off_line)}; refusals ${JSON.stringify(X.compare.refusals)}`)
  return `${name} WEB-44: ${out.join('\n')}`
}

/** WEB-32: the ideal lap (its total, every lap's printed gap to it, the hide rule) and where the
 * time is (the ranking, the headline, the theme sentence, the Start line, the refusal) against the
 * desktop's. The ideal |Δ| ≤ 1e-6 s; every string equal. */
function checkCoaching(name, s, ce, analysis) {
  let dLever = 0, dPhase = 0, dSeg = 0
  const sb = analysis.segmentBests
  const dLev6 = [0, 0, 0, 0, 0, 0]
  const want = ce.ideal, got = s.ideal
  same(`${name} ideal shown`, Boolean(got), Boolean(want))
  let dIdeal = 0
  if (got && want) {
    dIdeal = Math.abs(got.totalS - want.total_s)
    if (!(dIdeal <= 1e-6)) fail(`${name} ideal total: got ${got.totalS} want ${want.total_s}`)
    same(`${name} ideal gap ms`, got.gapMs, want.gap_ms)
    for (const k of ['laps', 'donors', 'corners']) same(`${name} ideal ${k}`, got[k], want[k])
    // WEB-43: the partition behind it — every segment's donor lap and best time.
    if (want.seg_donors && sb) {
      same(`${name} ideal segment donors`, sb.donors.map((d) => (d === null ? '-' : d + 1)).join(','),
        want.seg_donors.map((d) => (d === null ? '-' : d)).join(','))
      sb.bests.forEach((v, k) => { dSeg = Math.max(dSeg, Math.abs(v - want.seg_bests[k])) })
      if (!(dSeg <= 1e-6)) fail(`${name} ideal segment bests |Δ| ${dSeg}`)
    }
    for (const L of s.laps) {
      const w = want.lap_gaps_ms[L.n]
      if (w !== undefined) same(`${name} lap ${L.n} gap to ideal (ms)`, idealGapMs(L.timeS, got.totalS), w)
    }
  }
  const wc = ce.coaching, gc = s.coaching
  if (!wc || !ce.corners.length) { same(`${name} coaching present`, Boolean(gc), false); return `ideal ${got ? 'shown' : 'hidden'}, no coaching` }
  if (!gc) { fail(`${name} coaching missing`); return 'coaching missing' }
  same(`${name} coaching headline`, gc.headline, wc.headline)
  same(`${name} coaching sentence`, gc.sentence, wc.sentence)
  same(`${name} coaching start`, gc.start, wc.start)
  same(`${name} coaching shortlist`, gc.rows.map((r) => r.n).join(','), wc.shortlist.join(','))
  same(`${name} coaching done-it`, gc.rows.map((r) => r.doneIt).join('|'), wc.done_it.join('|'))
  same(`${name} coaching lost`, gc.rows.map((r) => r.lost).join('|'), wc.lost.join('|'))
  same(`${name} coaching empty`, JSON.stringify(gc.empty ?? null), JSON.stringify(wc.empty ? { title: wc.empty[0], body: wc.empty[1] } : null))
  // The whole ranking, not only the three shown: order, loss and the evidence gate's verdict.
  const sc = analysis.opportunities
  let dLoss = 0
  if (sc) {
    same(`${name} coaching ranking`, sc.rows.map((r) => `C${r.cid}:${r.evidence.abstain || 'ranked'}:${r.evidence.reach}`).join(' '),
      wc.rows.map((r) => `C${r.n}:${r.abstain || 'ranked'}:${r.reach}`).join(' '))
    for (let k = 0; k < Math.min(sc.rows.length, wc.rows.length); k++) dLoss = Math.max(dLoss, Math.abs(sc.rows[k].timeLost - wc.rows[k].lost_s))
    if (!(dLoss <= 1e-6)) fail(`${name} coaching losses |Δ| ${dLoss}`)
    // WEB-33: each row's reason, its six lever numbers and its thirds, and the lever sentence.
    if (wc.rows.length && wc.rows[0].reason !== undefined) {
      same(`${name} coaching reasons`, sc.rows.map((r) => `C${r.cid}:${r.reason?.kind}`).join(' '), wc.rows.map((r) => `C${r.n}:${r.reason}`).join(' '))
      for (let k = 0; k < Math.min(sc.rows.length, wc.rows.length); k++) {
        const r = sc.rows[k].reason, w = wc.rows[k]
        const got6 = r ? [r.apexDeficit, r.brakeExtra, r.coastExtra, r.sigma, r.apexGain, r.exitGain] : []
        got6.forEach((v, q) => { dLev6[q] = Math.max(dLev6[q], Math.abs(v - w.levers[q])); dLever = Math.max(dLever, dLev6[q]) })
        ;(sc.rows[k].phases ?? []).forEach((v, q) => { dPhase = Math.max(dPhase, Math.abs(v - w.phases[q])) })
        same(`${name} C${w.n} reason sentence`, reasonSentence(sc.rows[k]), w.sentence)
      }
      // The three speed levers (km/h) inherit the corner stats' speeds, which sit on the lap
      // odometer's own ~1e-9 m (above): 1e-8 km/h there, as the odometer gets 1e-8 m. The real
      // recording (WEB-43) moved the exit-speed gain 1.05e-9 km/h; the seconds stay at 1e-9.
      const tol6 = [1e-8, 1e-9, 1e-9, 1e-9, 1e-8, 1e-8]
      if (dLev6.some((v, q) => !(v <= tol6[q]))) fail(`${name} coaching levers |Δ| ${dLever} (per lever ${dLev6.map((v) => v.toExponential(2))})`)
      if (!(dPhase <= 1e-9)) fail(`${name} coaching thirds |Δ| ${dPhase}`)
      same(`${name} coaching cause`, gc.cause ?? '', wc.cause)
    }
  }
  return `ideal ${got ? `${got.totalS.toFixed(3)} s (|Δ| ${dIdeal.toExponential(2)} s, on the table ${got.gapMs} ms, `
    + `${sb?.donors.length ?? 0} segments from ${got.donors} donors, bests |Δ| ${dSeg.toExponential(2)} s)` : 'hidden'}, `
    + `coaching ${wc.rows.length} rows (loss |Δ| ${dLoss.toExponential(2)} s, levers |Δ| ${dLever.toExponential(2)}, thirds |Δ| ${dPhase.toExponential(2)} s): `
    + `${JSON.stringify(gc.sentence || gc.empty?.title)} ${JSON.stringify(gc.cause ?? '')} ${JSON.stringify(gc.start)} `
    + `reasons ${JSON.stringify(gc.rows.map((r) => r.reason ?? ''))}${checkBrakes(name, ce, gc, analysis)}`
}

/** WEB-34: the braking-direction test against Session.coaching_brake_direction — every lap's
 *  onsets within 1e-6 m, and per tested corner n, family and verdict IDENTICAL and ρ, p and the
 *  Holm p EQUAL as doubles (the ranks make every sum exact; the draws are numpy's); each row's
 *  line verbatim. A real oracle (dump_oracle.py --real) carries only the figures and lines. */
function checkBrakes(name, ce, gc, analysis) {
  const wc = ce.coaching, real = ce.desktop_only
  const want = wc?.brake_directions ?? real?.brake_directions
  if (!want) return ''
  let dOn = 0, onLaps = 0
  if (wc?.brake_onsets) {
    // The web's rows rebuilt from the same pairs it tested (brakePairs → brakeOnsetRows).
    const mine = new Map(analysis.brakeRows.map(([id, row]) => [id + 1, row]))
    same(`${name} brake rows laps`, [...mine.keys()].join(','), wc.brake_onsets.map((r) => r[0]).join(','))
    for (const [n, row] of wc.brake_onsets) {
      const g = mine.get(n)
      if (!g) continue
      onLaps++
      same(`${name} lap ${n} brake row corners`, [...g.keys()].join(','), Object.keys(row).join(','))
      for (const [cid, v] of Object.entries(row)) if (g.has(+cid)) dOn = Math.max(dOn, Math.abs(g.get(+cid) - v))
    }
    if (!(dOn <= 1e-6)) fail(`${name} brake onsets |Δ| ${dOn} m`)
  }
  const got = [...analysis.brakes.values()]
  same(`${name} brake corners tested`, got.map((d) => d.cid).join(','), want.map((d) => d.n).join(','))
  let fired = 0
  for (const w of want) {
    const d = analysis.brakes.get(w.n)
    if (!d) continue
    const v = d.pHolm >= 0.05 || d.rho === 0 ? null : d.rho < 0 ? 'later' : 'earlier'
    if (v) fired++
    same(`${name} C${w.n} brake laps/family/verdict`, `${d.nLaps}/${d.family}/${v}`, `${w.laps}/${w.family}/${w.verdict}`)
    same(`${name} C${w.n} brake rho`, d.rho, w.rho)
    same(`${name} C${w.n} brake p`, d.p, w.p)
    same(`${name} C${w.n} brake p Holm`, d.pHolm, w.p_holm)
  }
  if (wc?.brake_lines) same(`${name} brake lines`, gc.rows.map((r) => r.brakeLine ?? '').join('|'), wc.brake_lines.join('|'))
  else if (real?.brake_lines) for (const r of gc.rows) same(`${name} C${r.n} brake line`, r.brakeLine ?? '', real.brake_lines[r.n] ?? '')
  return `; braking direction: ${want.length} corners tested, ${fired} fire, ρ/p/Holm equal`
    + (onLaps ? `, onsets on ${onLaps} laps |Δ| ${dOn.toExponential(2)} m` : '')
    + (gc.rows.some((r) => r.brakeLine) ? ` ${JSON.stringify(gc.rows.map((r) => r.brakeLine ?? ''))}` : '')
}

/** WEB-33: the brake threshold and every valid lap's channels against DrivingChannels'. */
function checkChannels(name, ce, analysis, s) {
  const want = ce.channels, got = analysis.channels
  if (!want) return 'no channels in the fixture'
  if (!got) { fail(`${name} channels missing`); return 'channels missing' }
  const dTheta = Math.abs(got.thetaB - want.theta_b)
  if (!(dTheta <= 1e-12)) fail(`${name} theta_b: got ${got.thetaB} want ${want.theta_b}`)
  // Times, g and the indicator to 1e-9; the odometer to 1e-8 m: it inherits the lap columns' own
  // ~1e-9 m (the corners' positions above carry the same).
  let dEv = 0, dDist = 0, nEv = 0, nCo = 0, onSame = 0, onLaps = 0
  for (const [n, w] of Object.entries(want.laps)) {
    const g = got.laps.get(Number(n) - 1)
    if (!g) { fail(`${name} lap ${n} channels missing`); continue }
    same(`${name} lap ${n} brake events`, g.events.length, w.events.length)
    same(`${name} lap ${n} coast spans`, g.coasts.length, w.coasts.length)
    for (let k = 0; k < Math.min(g.events.length, w.events.length); k++) {
      const e = g.events[k]
      dDist = Math.max(dDist, Math.abs(e.onsetDist - w.events[k][0]))
      ;[e.onsetTime, e.peakDecel, e.duration].forEach((v, q) => { dEv = Math.max(dEv, Math.abs(v - w.events[k][q + 1])) })
    }
    for (let k = 0; k < Math.min(g.coasts.length, w.coasts.length); k++) {
      const c = g.coasts[k]
      dDist = Math.max(dDist, Math.abs(c.startDist - w.coasts[k][0]), Math.abs(c.endDist - w.coasts[k][1]))
      dEv = Math.max(dEv, Math.abs(c.duration - w.coasts[k][2]))
    }
    nEv += w.events.length; nCo += w.coasts.length
    const mine = /[^01]/.test(w.on)   // a sha256 (laps past CHANNEL_LAPS), else the indicator itself
      ? createHash('sha256').update(new Uint8Array(Float64Array.from(g.on).buffer)).digest('hex')
      : Array.from(g.on, (v) => (v ? '1' : '0')).join('')
    onLaps++; if (mine === w.on) onSame++; else fail(`${name} lap ${n} brake_on differs`)
  }
  if (!(dEv <= 1e-9)) fail(`${name} channels |Δ| ${dEv}`)
  if (!(dDist <= 1e-8)) fail(`${name} channels odometer |Δ| ${dDist}`)
  return `channels: theta_b ${got.thetaB} (|Δ| ${dTheta.toExponential(2)}), ${nEv} brake events + ${nCo} coasts `
    + `over ${Object.keys(want.laps).length} laps |Δ| ${dEv.toExponential(2)} (s, g), ${dDist.toExponential(2)} m, brake_on equal on ${onSame}/${onLaps}`
    + (s?.brake ? `; the chart's bands: ${count(s.brake)} braking + ${count(s.coast)} coasting fixes of ${s.brake.length}` : '')
}

/** WEB-30: the corners and every lap's reason against the desktop's (corners.json). */
function checkCorners(name, s, ce) {
  const got = s.corners
  same(`${name} corners ref lap`, got?.refLapN ?? null, ce.best_n)
  if (ce.ref_dist_m != null && !(Math.abs(got.refDistM - ce.ref_dist_m) <= 1e-6)) fail(`${name} corners ref distance`)
  const list = got?.list ?? []
  same(`${name} corner count`, list.length, ce.corners.length)
  let dPos = 0, dXY = 0, dTurn = 0, dStat = 0
  for (let k = 0; k < Math.min(list.length, ce.corners.length); k++) {
    const a = list[k], b = ce.corners[k]
    same(`${name} C${b.n} n`, a.n, b.n)
    same(`${name} C${b.n} direction`, a.direction, b.direction > 0 ? 'left' : 'right')
    dPos = Math.max(dPos, Math.abs(a.startDist - b.enter), Math.abs(a.apexDist - b.apex), Math.abs(a.endDist - b.exit))
    dXY = Math.max(dXY, Math.abs(a.x - b.x), Math.abs(a.y - b.y))
    dTurn = Math.max(dTurn, Math.abs(a.turnDeg - b.turn_deg))
  }
  if (!(dPos <= 1e-6)) fail(`${name} corner enter/apex/exit: max |Δ| ${dPos} m`)
  if (!(dXY <= 1e-6)) fail(`${name} corner apex x/y: max |Δ| ${dXY} m`)
  if (!(dTurn <= 1e-6)) fail(`${name} corner turn: max |Δ| ${dTurn} deg`)
  let off = 0
  for (const b of ce.laps) {
    const a = s.laps.find((l) => l.n === b.n), w = `${name} lap ${b.n}`
    if (!a) continue
    const why = !b.valid || b.clean ? undefined : b.off_line_m != null ? 'off-line' : 'dropout'
    same(`${w} excludedBy`, a.excludedBy, why)
    same(`${w} offLine`, !!a.offLine, b.off_line_m != null)
    if (b.off_line_m != null) off++
    if (!b.stats) continue
    same(`${w} corner stats count`, a.corners?.length ?? 0, b.stats.length)
    for (let k = 0; k < Math.min(a.corners?.length ?? 0, b.stats.length); k++) {
      const x = a.corners[k], y = b.stats[k]
      const d = [x.timeS - y[0], x.minSpeed - y[1], x.minSpeedDist - y[2], x.entrySpeed - y[3], x.exitSpeed - y[4]]
      dStat = Math.max(dStat, ...d.map(Math.abs))
    }
  }
  if (!(dStat <= 1e-6)) fail(`${name} corner stats: max |Δ| ${dStat}`)
  return `${list.length} corners (|Δ| pos ${dPos.toExponential(2)} m, apex x/y ${dXY.toExponential(2)} m, `
    + `turn ${dTurn.toExponential(2)}°, stats ${dStat.toExponential(2)}), ${off} off the line`
}

/** WEB-35: any lap against any other (compare.ts) against the desktop's Session.delta_between at
 * every sample of lap A, the pair's 400-point trace (its two Δ-to-best curves' difference), the map
 * ghost's sample (CompareController.tick) and enter_pair's refusals. */
function checkCompare(name, s, cf) {
  const { deltaBetween, pairDeltaAlongLap, pairDelta, refSampleAt, comparable, pairFlagged } = compareMod
  let dAlong = 0, dGrid = 0, dEnd = 0, dOne = 0, ghosts = 0, ghostOff = 0, ms = 0
  for (const P of cf.pairs) {
    const t0 = performance.now()
    const along = pairDeltaAlongLap(s, P.a, P.b), grid = pairDelta(s, P.a, P.b)
    ms = Math.max(ms, performance.now() - t0)
    if (!along || !grid) { fail(`${name} compare ${P.a} vs ${P.b}: no Δ`); continue }
    const [wa, wg] = [f64(P.along), f64(P.grid)]
    same(`${name} compare ${P.a} vs ${P.b} samples`, along.deltaS.length, wa.length)
    for (let i = 0; i < wa.length; i++) dAlong = Math.max(dAlong, Math.abs(along.deltaS[i] - wa[i]))
    for (let i = 0; i < wg.length; i++) dGrid = Math.max(dGrid, Math.abs(grid.deltaS[i] - wg[i]))
    // The scalar reader at every sample is the vector one; the finish is the two lap times apart.
    for (let i = 0; i < wa.length; i += 7) dOne = Math.max(dOne, Math.abs(deltaBetween(s, P.a, P.b, along.elapsed[i]) - wa[i]))
    const ta = s.laps.find((l) => l.n === P.a).timeS, tb = s.laps.find((l) => l.n === P.b).timeS
    dEnd = Math.max(dEnd, Math.abs(along.deltaS[wa.length - 1] - (ta - tb)))
    same(`${name} compare ${P.a} vs ${P.b} flagged`, pairFlagged(s, P.a, P.b), P.flagged)
    const la = s.laps.find((l) => l.n === P.a)
    for (const [k, want] of P.ghost) {
      ghosts++
      const got = refSampleAt(s, P.a, P.b, la.startIdx + k - 1)
      if (got !== want) { ghostOff = Math.max(ghostOff, Math.abs(got - want)); if (Math.abs(got - want) > 1) fail(`${name} ghost ${P.a} vs ${P.b} at ${k}: ${got} want ${want}`) }
    }
  }
  for (const [a, b, ok] of cf.refusals) same(`${name} compare ${a} vs ${b} allowed`, comparable(s, a, b), ok)
  if (!(dAlong <= 1e-9)) fail(`${name} compare Δ along lap: max |Δ| ${dAlong} s`)
  if (!(dOne <= 1e-9)) fail(`${name} compare Δ scalar: max |Δ| ${dOne} s`)
  if (!(dGrid <= 1e-9)) fail(`${name} compare Δ grid: max |Δ| ${dGrid} s`)
  if (!(dEnd <= 1e-9)) fail(`${name} compare Δ end vs lap-time gap: ${dEnd} s`)
  return `compare (${cf.pairs.map((P) => `${P.a} vs ${P.b}`).join(', ')}): Δ along lap max|Δ| ${dAlong.toExponential(2)} s, `
    + `scalar ${dOne.toExponential(2)} s, grid ${dGrid.toExponential(2)} s, end vs gap ${dEnd.toExponential(2)} s; `
    + `ghost ${ghosts} samples, max off ${ghostOff}; ${cf.refusals.length} refusals equal; ≤ ${ms.toFixed(2)} ms/pair`
}

// WEB-32's planted habit: the demo itself (src/demo/demo.bin, make_demo.py's habit at C1),
// against the desktop's load of the same synthetic GoPro (corners.json "habit": its laps prove
// the two are the same recording).
if (cornersFx.corners.habit && !realFiles.length) {
  const buf = readFileSync(join(web, 'src', 'demo', 'demo.bin'))
  const raw = decodeDemo(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
  const { session: s, analysis } = analyzeDetailed(raw, core, { key: 'demo', name: 'demo', bytes: 0 }, { gpsLagS: 0 })
  const ce = cornersFx.corners.habit
  same('habit lap count', s.laps.length, ce.lap_times.length)
  let d = 0
  for (let i = 0; i < Math.min(s.laps.length, ce.lap_times.length); i++) d = Math.max(d, Math.abs(s.laps[i].timeS - ce.lap_times[i]))
  if (!(d <= 1e-6)) fail(`habit: the demo is not the desktop's recording (lap time |Δ| ${d})`)
  same('habit best lap', s.corners?.refLapN ?? null, ce.best_n)
  if (compareFx.cases.habit) console.log(`habit ${checkCompare('habit', s, compareFx.cases.habit)}`)
  console.log(`habit (the demo): ${s.laps.length} laps, lap time |Δ| ${d.toExponential(2)} s; ${checkCorners('habit', s, ce)}; ${checkCoaching('habit', s, ce, analysis)}; ${checkChannels('habit', ce, analysis)}`)
}

// WEB-34's firing case: a graded braking habit (dump_oracle.py BRAKE_HABIT), its raw in
// fixtures/brake.bin (the demo format), against the desktop's load of the same recording.
if (cornersFx.corners.brake && !realFiles.length) {
  const buf = readFileSync(join(here, 'fixtures', 'brake.bin'))
  const raw = decodeDemo(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
  const { session: s, analysis } = analyzeDetailed(raw, core, { key: 'brake', name: 'brake', bytes: 0 }, { gpsLagS: 0 })
  const ce = cornersFx.corners.brake
  same('brake lap count', s.laps.length, ce.lap_times.length)
  let d = 0
  for (let i = 0; i < Math.min(s.laps.length, ce.lap_times.length); i++) d = Math.max(d, Math.abs(s.laps[i].timeS - ce.lap_times[i]))
  if (!(d <= 1e-6)) fail(`brake: brake.bin is not the desktop's recording (lap time |Δ| ${d})`)
  if (!s.coaching?.rows.some((r) => r.brakeLine)) fail('brake: the firing case printed no braking line')
  console.log(`brake (graded habit): ${s.laps.length} laps, lap time |Δ| ${d.toExponential(2)} s; ${checkCorners('brake', s, ce)}; ${checkCoaching('brake', s, ce, analysis)}; ${checkChannels('brake', ce, analysis)}`)
}

// WEB-34: numpy's generator, draw for draw (fixtures/pcg64.json, dump_pcg64.py): per (seed, n) the
// first 64 raw outputs and three successive shuffles, EQUAL.
{
  const { PCG64 } = await import(pathToFileURL(join(here, 'pcg64.ts')).href)
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'pcg64.json'), 'utf8'))
  let raws = 0, perms = 0
  for (const c of fx.cases) {
    const g = new PCG64(BigInt(c.seed))
    const raw = c.raw.map(() => g.nextUint64().toString())
    if (raw.join() === c.raw.join()) raws += raw.length
    else fail(`pcg64 seed ${c.seed}: raw stream differs from draw ${raw.findIndex((v, i) => v !== c.raw[i])}`)
    const h = new PCG64(BigInt(c.seed))
    c.perms.forEach((want, r) => {
      const a = Array.from({ length: c.n }, (_, i) => i)
      h.shuffle(a)
      if (a.join() === want.join()) perms++
      else fail(`pcg64 seed ${c.seed} n ${c.n}: shuffle ${r} differs`)
    })
  }
  if (!realFiles.length) console.log(`pcg64 (numpy ${fx.numpy}): ${fx.cases.length} seeds, ${raws} raw draws and ${perms} shuffles equal`)
}

// The no-GPS refusal.
try {
  const z = new Float64Array(0)
  await analyze({ t: z, mediaT: z, lat: z, lon: z, alt: z, speed: z, dop: new Float32Array(0),
    fix: new Uint8Array(0), chapterFirstIdx: new Uint32Array(1), chapterMediaStartS: new Float64Array(1),
    chapterDurationS: new Float64Array(1), camera: 'HERO5 Session', gps: 'none' }, core, { key: '', name: '', bytes: 0 })
  fail('no-gps: analyze did not throw')
} catch (err) {
  same('no-gps code', err.code, 'no-gps')
  same('no-gps line', err.message,
    'No GPS in this recording (HERO5 Session), so no lap can be timed; the video still plays.')
}

// WEB-36: the Stats page's CORNERS table (fixtures/stats.json, dump_gmeter.py --stats): every cell
// string-equal to the desktop's, the ◆ marks included.
{
  // WEB-44: a --real oracle carries its own cells (dump_gmeter.corner_cells / braking_cells).
  const statsFx = realExtra ? { corners: { real: realExtra.stats.corners }, braking: { real: realExtra.stats.braking },
    byLap: { real: realExtra.stats.byLap ?? null }, perLap: { real: realExtra.stats.perLap ?? [] } }
    : JSON.parse(readFileSync(join(here, 'fixtures', 'stats.json'), 'utf8'))
  const want = statsFx.corners
  for (const [name, rows] of Object.entries(want)) {
    const s = statsSeen.get(name)
    if (!s) { if (oi < 0) fail(`stats: no session for ${name}`); continue }
    const got = s.stats?.corners ?? []
    let cells = 0
    const bad = []
    if (got.length !== rows.length) bad.push(`${got.length} rows, desktop ${rows.length}`)
    for (let i = 0; i < Math.min(got.length, rows.length); i++) {
      if (got[i].direction !== rows[i].direction) bad.push(`C${rows[i].n} direction`)
      // WEB-45: the row's tint flag is the ◆ mark's twin
      if (!!got[i].marked !== rows[i].cells[4].startsWith('◆')) bad.push(`C${rows[i].n} marked ${got[i].marked}`)
      rows[i].cells.forEach((c, k) => { cells++; if (got[i].cells[k] !== c) bad.push(`C${rows[i].n} col ${k}: web "${got[i].cells[k]}" ≠ "${c}"`) })
    }
    if (bad.length) fail(`stats ${name}: ${bad.slice(0, 6).join('; ')}`)
    else console.log(`stats ${name}: CORNERS ${rows.length} rows × 7, ${cells} cells string-equal${rows.some((r) => r.cells[4].startsWith('◆')) ? ' (◆ marks equal)' : ''}`)
  }
  // ...and BRAKING, the same way.
  const wantB = statsFx.braking ?? {}
  for (const [name, rows] of Object.entries(wantB)) {
    const s = statsSeen.get(name)
    if (!s) continue
    const got = s.stats?.braking ?? []
    const bad = []
    if (got.length !== rows.length) bad.push(`${got.length} rows, desktop ${rows.length}`)
    let cells = 0
    for (let i = 0; i < Math.min(got.length, rows.length); i++) {
      rows[i].cells.forEach((c, k) => { cells++; if (got[i].cells[k] !== c) bad.push(`C${rows[i].n} col ${k}: web "${got[i].cells[k]}" ≠ "${c}"`) })
    }
    if (bad.length) fail(`stats braking ${name}: ${bad.slice(0, 6).join('; ')}`)
    else console.log(`stats ${name}: BRAKING ${rows.length} rows × 6, ${cells} cells string-equal`)
  }
  // WEB-38: CORNERS BY LAP — the columns, every cell, its heat level and its muted flag; absent where
  // the desktop hides the grid.
  for (const [name, want] of Object.entries(statsFx.byLap ?? {})) {
    const s = statsSeen.get(name)
    if (!s) continue
    const got = s.stats?.byLap ?? null
    if (!want || !got) { if (!want !== !got) fail(`stats by-lap ${name}: web ${got ? 'has' : 'lacks'} the grid, desktop ${want ? 'has' : 'lacks'} it`); else console.log(`stats ${name}: CORNERS BY LAP absent on both`); continue }
    const bad = []
    if (got.columns.join('|') !== want.columns.join('|')) bad.push(`columns ${got.columns} ≠ ${want.columns}`)
    if (got.rows.length !== want.rows.length) bad.push(`${got.rows.length} rows, desktop ${want.rows.length}`)
    let cells = 0, marks = 0
    for (let i = 0; i < Math.min(got.rows.length, want.rows.length); i++) {
      const a = got.rows[i], b = want.rows[i]
      b.cells.forEach((c, k) => { cells++; if (c.startsWith('▼')) marks++; if (a.cells[k] !== c) bad.push(`lap ${b.n} col ${k}: web "${a.cells[k]}" ≠ "${c}"`) })
      if (a.heat.join() !== b.heat.join()) bad.push(`lap ${b.n} heat ${a.heat} ≠ ${b.heat}`)
      if (a.muted.join() !== b.muted.join()) bad.push(`lap ${b.n} muted ${a.muted} ≠ ${b.muted}`)
    }
    if (bad.length) fail(`stats by-lap ${name}: ${bad.slice(0, 6).join('; ')}`)
    else console.log(`stats ${name}: CORNERS BY LAP ${want.rows.length} laps × ${want.columns.length}, ${cells} cells string-equal (${marks} ▼), heat and muted equal`)
  }
}

// WEB-38: PER LAP, every cell (its g, brake and coast columns read the late g-meter).
{
  const fx = realExtra ? { real: realExtra.stats.perLap ?? [] }
    : JSON.parse(readFileSync(join(here, 'fixtures', 'stats.json'), 'utf8')).perLap ?? {}
  for (const [name, rows] of Object.entries(fx)) {
    const s = statsSeen.get(name)
    if (!s) continue
    const got = s.stats?.perLap ?? []
    const bad = []
    if (got.length !== rows.length) bad.push(`${got.length} rows, desktop ${rows.length}`)
    let cells = 0
    for (let i = 0; i < Math.min(got.length, rows.length); i++) {
      rows[i].cells.forEach((c, k) => { cells++; if (got[i].cells[k] !== c) bad.push(`lap ${rows[i].n} col ${k}: web "${got[i].cells[k]}" ≠ "${c}"`) })
    }
    if (bad.length) fail(`stats per-lap ${name}: ${bad.slice(0, 6).join('; ')}`)
    else console.log(`stats ${name}: PER LAP ${rows.length} rows × 9, ${cells} cells string-equal`)
  }
}

// WEB-39: STRAIGHTS and COASTING on the sessions (heading, note, every cell), then COASTING's ranking
// on seeded matrices (the synthetic laps never coast) and coast_seconds_by_piece on seeded spans.
{
  // WEB-45: a --real oracle carries its own (dump_oracle.py real_extra_of); older ones lack them.
  const rs = realExtra?.stats
  const fx = realExtra ? { ...('straights' in rs ? { straights: { real: rs.straights } } : {}),
    ...('coasting' in rs ? { coasting: { real: rs.coasting } } : {}), ...(rs.grip ? { grip: { real: rs.grip } } : {}) }
    : JSON.parse(readFileSync(join(here, 'fixtures', 'stats.json'), 'utf8'))
  const table = (what, name, want, got) => {
    if (!want || !got) {
      if (!want !== !got) fail(`stats ${what} ${name}: web ${got ? 'has' : 'lacks'} it, desktop ${want ? 'has' : 'lacks'} it`)
      else console.log(`stats ${name}: ${what} absent on both`)
      return
    }
    const bad = []
    if (got.heading !== want.heading) bad.push(`heading "${got.heading}" ≠ "${want.heading}"`)
    if ((got.note ?? null) !== (want.note ?? null)) bad.push(`note "${got.note}" ≠ "${want.note}"`)
    if (got.rows.length !== want.rows.length) bad.push(`${got.rows.length} rows, desktop ${want.rows.length}`)
    let cells = 0
    for (let i = 0; i < Math.min(got.rows.length, want.rows.length); i++) {
      if (got.rows[i].n !== want.rows[i].n) bad.push(`row ${i} rings C${got.rows[i].n} ≠ C${want.rows[i].n}`)
      want.rows[i].cells.forEach((c, k) => { cells++; if (got.rows[i].cells[k] !== c) bad.push(`row ${i} col ${k}: web "${got.rows[i].cells[k]}" ≠ "${c}"`) })
    }
    if (bad.length) fail(`stats ${what} ${name}: ${bad.slice(0, 6).join('; ')}`)
    else console.log(`stats ${name}: ${what} ${want.rows.length} rows, ${cells} cells, heading${want.note !== undefined ? ' and note' : ''} string-equal`)
  }
  for (const [name, want] of Object.entries(fx.straights ?? {})) { const s = statsSeen.get(name); if (s) table('STRAIGHTS', name, want, s.stats?.straights ?? null) }
  for (const [name, want] of Object.entries(fx.coasting ?? {})) { const s = statsSeen.get(name); if (s) table('COASTING', name, want, s.stats?.coasting ?? null) }
  for (const [name, want] of Object.entries(fx.grip ?? {})) {
    const s = statsSeen.get(name)
    if (!s) continue
    const got = (s.stats?.corners ?? []).map((r) => r.cells[7])
    if (got.join() !== want.join()) fail(`stats grip ${name}: web ${got.join(' ')} ≠ desktop ${want.join(' ')}`)
    else console.log(`stats ${name}: CORNERS Grip (est) ${want.length} cells string-equal (${want.join(' ')})`)
  }
  if (fx.coastCases) {
    const { coastTable, coastSecondsByPiece } = await import('./statsTables.ts')
    fx.coastCases.reports.forEach((c, i) => table('COASTING', `matrix ${i + 1}`, c.want, coastTable(c.cids, c.rows)))
    const p = fx.coastCases.pieces
    const got = coastSecondsByPiece(p.spans.map(([a, b]) => ({ startDist: a, endDist: b })), p.edges, Float64Array.from(p.dist), Float64Array.from(p.elapsed))
    const d = Math.max(...got.map((v, j) => Math.abs(v - p.want[j])))
    if (!(d <= 1e-12) || got.length !== p.want.length) fail(`coast_seconds_by_piece: max |Δ| ${d}`)
    else console.log(`coast_seconds_by_piece: ${got.length} pieces, max |Δ| ${d.toExponential(2)} s`)
  }
}

const TRUST_PORTED = ['Start/finish line', 'Track', 'Statistics use', 'GPS dropout', 'Off the line', 'Missing chapter', 'Crossings', 'g-meter',
  'IMU↔GPS cross-check', 'Timing', 'GPS quality over time', 'Video sync',
  'Break in series', 'Chapter not read', 'Rotation cross-check']
// WEB-47: PACE (heading, every tile's caption and value) and DATA TRUST (every row the browser
// states: term, sentence and caveat flag, in the card's order); since WEB-73 + WEB-74 every desktop row
// is stated, so one the web does not know fails as a stranger. WEB-50: on a --real oracle too (dump_oracle.py
// real_extra_of carries both since WEB-50; older ones lack them).
{
  const rs = realExtra?.stats
  const fx = realExtra ? { ...(rs.pace ? { pace: { real: rs.pace } } : {}), ...(rs.trust ? { trust: { real: rs.trust } } : {}),
    ...('cornersNote' in rs ? { cornersNote: { real: rs.cornersNote } } : {}) }
    : JSON.parse(readFileSync(join(here, 'fixtures', 'stats.json'), 'utf8'))
  for (const [name, want] of Object.entries(fx.pace ?? {})) {
    const s = statsSeen.get(name)
    if (!s) continue
    const got = s.stats?.pace
    const bad = []
    if (!got) bad.push('no PACE')
    else {
      if (got.heading !== want.heading) bad.push(`heading "${got.heading}" ≠ "${want.heading}"`)
      if (got.rows.length !== want.rows.length) bad.push(`${got.rows.length} tiles, desktop ${want.rows.length}`)
      want.rows.forEach((w, k) => {
        const g = got.rows[k] ?? {}
        if (g.caption !== w.caption) bad.push(`tile ${k} caption "${g.caption}" ≠ "${w.caption}"`)
        if (g.value !== w.value) bad.push(`tile ${k} (${w.caption}) "${g.value}" ≠ "${w.value}"`)
      })
    }
    if (bad.length) fail(`stats PACE ${name}: ${bad.slice(0, 6).join('; ')}`)
    else console.log(`stats ${name}: PACE heading + ${want.rows.length} tiles × caption, value: ${1 + 2 * want.rows.length} cells string-equal`)
  }
  for (const [name, want] of Object.entries(fx.trust ?? {})) {
    const s = statsSeen.get(name)
    if (!s) continue
    const stranger = want.filter(([t]) => !TRUST_PORTED.includes(t)).map(([t]) => t)
    // WEB-73.1: a fixture whose gyro was not dumped has no Rotation row on the web (proven on "known")
    const gyroless = oi < 0 && !fixture.cases.find((c) => c.name === name)?.raw?.imu
    const ported = want.filter(([t]) => !(gyroless && t === 'Rotation cross-check'))
    const got = s.stats?.trust ?? []
    const bad = stranger.length ? [`desktop rows neither ported nor listed: ${stranger}`] : []
    if (got.length !== ported.length) bad.push(`${got.length} rows (${got.map((r) => r.term)}), desktop ${ported.length} (${ported.map((r) => r[0])})`)
    ported.forEach(([t, v, c], k) => {
      const g = got[k] ?? {}
      if (g.term !== t) bad.push(`row ${k} term "${g.term}" ≠ "${t}"`)
      if (g.value !== v) bad.push(`${t}: "${g.value}" ≠ "${v}"`)
      if (g.caveat !== c) bad.push(`${t}: caveat ${g.caveat} ≠ ${c}`)
    })
    const left = want.length - ported.length
    if (bad.length) fail(`stats DATA TRUST ${name}: ${bad.slice(0, 6).join('; ')}`)
    else console.log(`stats ${name}: DATA TRUST ${ported.length} rows × term, value, caveat string-equal (${ported.map((r) => r[0]).join(', ')})${left ? '; no gyro dumped, so no Rotation row (WEB-73.1)' : ''}`)
  }
  // WEB-51: the note under CORNERS, string-equal to the real section's (dump_gmeter.section_note).
  for (const [name, want] of Object.entries(fx.cornersNote ?? {})) {
    const s = statsSeen.get(name)
    if (!s) continue
    const got = s.stats?.cornersNote ?? null
    if (got !== want) fail(`stats CORNERS note ${name}: web "${got}" ≠ desktop "${want}"`)
    else console.log(`stats ${name}: CORNERS note string-equal (${want === null ? 'absent on both' : `${want.length} chars`})`)
  }
  // ...and its branches the sessions never reach (laps left out, an untimed corner, all dashes, the
  // Coaching sentence's every clause, no ideal lap): the real _note_text on replaced fields
  // (dump_gmeter.corners_note_cases), through cornersNote itself.
  const { cornersNote } = await import('./statsTables.ts')
  for (const c of fx.cornersNoteCases ?? []) {
    const got = cornersNote(c.input.rows, c.input.opps, c.input.gapMs)
    if (got !== c.want) fail(`stats CORNERS note case "${c.name}": web "${got}" ≠ desktop "${c.want}"`)
    else console.log(`stats CORNERS note case "${c.name}": string-equal (${got.length} chars)`)
  }
  // WEB-51: the STRAIGHTS note's branches (the sessions' straights are all level, so they reach only
  // its empty state, checked with the table above): the real _note_text on replaced fields
  // (dump_gmeter.straights_note_cases), through straightsNote itself.
  const { straightsNote } = await import('./statsTables.ts')
  for (const c of fx.straightsNoteCases ?? []) {
    const i = c.input
    const got = straightsNote(i.report, i.sb, i.best, i.opps, i.estimated)
    if (got !== c.want) fail(`stats STRAIGHTS note case "${c.name}": web "${got}" ≠ desktop "${c.want}"`)
    else console.log(`stats STRAIGHTS note case "${c.name}": string-equal (${got.length} chars)`)
  }
  // ...and the rows the synthetic sessions never reach, on the real card with one accessor patched
  // (dump_gmeter.trust_cases), through trustRows itself.
  const { trustRows } = await import('./statsPace.ts')
  for (const c of fx.trustCases ?? []) {
    const i = c.input
    // WEB-68: the cases are the "known" session's card, its Timing row included
    const got = trustRows({ ...i, excluded: new Map(Object.entries(i.excluded).map(([k, v]) => [Number(k), v])),
      quality: statsSeen.get('known')?.timing, rotation: analysisSeen.get('known')?.rotation?.() })
    const ported = c.want
    const bad = []
    if (got.length !== ported.length) bad.push(`${got.length} rows (${got.map((r) => r.term)}), desktop ${ported.length} (${ported.map((r) => r[0])})`)
    ported.forEach(([t, v, cv], k) => {
      const g = got[k] ?? {}
      if (g.term !== t || g.value !== v || g.caveat !== cv) bad.push(`${t}: web "${g.term}: ${g.value}" (${g.caveat}) ≠ "${v}" (${cv})`)
      if (g.words && !g.value.startsWith((g.lead ?? '') + g.words)) bad.push(`${t}: the verdict "${g.words}" does not open the value`)
    })
    if (bad.length) fail(`stats DATA TRUST case "${c.name}": ${bad.slice(0, 4).join('; ')}`)
    else console.log(`stats DATA TRUST case "${c.name}": ${ported.length} rows string-equal (${ported.map((r) => r[0]).join(', ')})`)
  }
}

// WEB-53: sector timing and the SECTORS / SPLITS tables (fixtures/sectors.json, dump_sectors.py):
// per session and line set — the lines passed explicitly, as an editor would — every valid lap's
// splits (max |Δ|), the collapsed lines, and every cell, column and note string-equal.
// WEB-56: a --real oracle carries its own (dump_sectors.real_of; older ones lack them).
const sectorsFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'sectors.json'), 'utf8')) : realExtra?.sectors
if (sectorsFx) {
  const fx = sectorsFx
  if (fx.drift_counts) console.log(`sectors real: the desktop's de-drift words over the valid laps ${JSON.stringify(fx.drift_counts)}`)
  for (const [name, sets] of Object.entries(fx.cases)) {
    const a = analysisSeen.get(name)
    if (!a?.sectors) { fail(`sectors: no session for ${name}`); continue }
    for (const c of sets) {
      const got = a.sectors(c.lines)
      const bad = []
      let dmax = 0, nSplits = 0
      for (const [n, want] of Object.entries(c.splits)) {
        const g = got.byLap.get(Number(n) - 1)
        if (!g || g.length !== want.length) { bad.push(`lap ${n}: ${g?.length} splits, desktop ${want.length}`); continue }
        want.forEach((v, k) => { nSplits++; dmax = Math.max(dmax, Math.abs(g[k] - v)) })
      }
      if (got.byLap.size !== Object.keys(c.splits).length) bad.push(`${got.byLap.size} laps, desktop ${Object.keys(c.splits).length}`)
      if (!(dmax <= 1e-9)) bad.push(`splits max |Δ| ${dmax}`)
      if (got.collapsed.join() !== c.collapsed.join()) bad.push(`collapsed [${got.collapsed}] ≠ [${c.collapsed}]`)
      let cells = 0
      const rows = (what, w, g) => {
        if (!w || !g) { if (!w !== !g) bad.push(`${what}: web ${g ? 'has' : 'lacks'} it, desktop ${w ? 'has' : 'lacks'} it`); return }
        if (w.length !== g.length) bad.push(`${what}: ${g.length} rows, desktop ${w.length}`)
        for (let i = 0; i < Math.min(w.length, g.length); i++) {
          w[i].cells.forEach((x, k) => { cells++; if (g[i].cells[k] !== x) bad.push(`${what} row ${i} col ${k}: web "${g[i].cells[k]}" ≠ "${x}"`) })
        }
      }
      rows('SECTORS', c.sectors, got.sectors)
      rows('SPLITS', c.grid?.rows, got.splits?.rows)
      if (c.grid && got.splits) {
        if (got.splits.columns.join('|') !== c.grid.columns.join('|')) bad.push(`columns ${got.splits.columns} ≠ ${c.grid.columns}`)
        if (got.splits.note !== c.grid.note) bad.push(`note "${got.splits.note}" ≠ "${c.grid.note}"`)
      }
      // WEB-55: the lap table's S columns (the real LapTable's texts, ★ included) and the charts'
      // boundary guides (sector_plot_positions('distance'), no reference: S/F at 0 then the bounds).
      let sCells = 0, gmax = 0
      if (c.lap_s) {
        const ls = got.lapS
        if (!ls || ls.cols !== c.lap_s.columns.length) bad.push(`S columns: web ${ls?.cols}, desktop ${c.lap_s.columns.length}`)
        else {
          if (c.lap_s.columns.join() !== Array.from({ length: ls.cols }, (_, i) => `S${i + 1}`).join()) bad.push(`S headers ${c.lap_s.columns}`)
          if (Object.keys(ls.byN).length !== Object.keys(c.lap_s.rows).length) bad.push(`S rows: web ${Object.keys(ls.byN).length}, desktop ${Object.keys(c.lap_s.rows).length}`)
          for (const [n, want] of Object.entries(c.lap_s.rows)) {
            want.forEach((x, k) => { sCells++; if (ls.byN[n]?.[k] !== x) bad.push(`S lap ${n} col ${k}: web "${ls.byN[n]?.[k]}" ≠ "${x}"`) })
          }
        }
        const want = c.guides.slice(1).map((g) => g[1])
        const gd = got.guides?.d ?? []
        if (c.guides[0]?.[0] !== 'S/F' || gd.length !== want.length) bad.push(`guides: web ${gd.length}, desktop ${want.length}`)
        else want.forEach((x, k) => { gmax = Math.max(gmax, Math.abs(gd[k] - x)) })
        // 1e-8 m, as suggest's endpoints: the local frame itself differs by ~1e-9 m (WEB-6).
        if (!(gmax <= 1e-8)) bad.push(`guides max |Δ| ${gmax}`)
        c.guides.forEach((g, k) => { if (g[0] !== (k ? `S${k}` : 'S/F')) bad.push(`guide label ${g[0]}`) })
      }
      if (bad.length) fail(`sectors ${name} "${c.label}": ${bad.slice(0, 6).join('; ')}`)
      else console.log(`sectors ${name} "${c.label}": ${nSplits} splits max |Δ| ${dmax.toExponential(2)} s, ` +
        `collapsed [${c.collapsed}], ${cells} SECTORS/SPLITS cells${c.grid ? ', columns and note' : ''} string-equal` +
        `${c.grid ? '' : ' (SPLITS absent on both)'}; ${sCells} lap-table S cells (${c.verified ? 'verified' : 'provisional'}) ` +
        `string-equal; ${c.guides.length} chart guides max |Δ| ${gmax.toExponential(2)} m`)
    }
  }
}

// WEB-54: Session.suggest_sectors(n), n = 1..4 — the lines Add sector places — endpoint by endpoint.
if (sectorsFx) {
  const fx = sectorsFx
  for (const [name, byN] of Object.entries(fx.suggest ?? {})) {
    const a = analysisSeen.get(name)
    if (!a?.suggestSectors) { fail(`suggest: no session for ${name}`); continue }
    let dmax = 0, vals = 0
    const bad = []
    for (const [n, want] of Object.entries(byN)) {
      const got = a.suggestSectors(Number(n))
      if (got.length !== want.length) { bad.push(`n=${n}: ${got.length} lines, desktop ${want.length}`); continue }
      want.forEach((w, k) => w.forEach((v, e) => { vals++; dmax = Math.max(dmax, Math.abs(got[k][e] - v)) }))
    }
    // 1e-8 m: the local frame itself differs from the desktop core's by ~1e-9 m (libm and fused
    // multiply-add in the WASM build, WEB-6); a different sample index would be metres off.
    if (!(dmax <= 1e-8)) bad.push(`endpoints max |Δ| ${dmax}`)
    // The main thread's copy (sectorSuggest.ts), from the Session alone: bit-equal to the worker's
    // where it answers.
    const sess = statsSeen.get(name)
    let answered = 0, mism = 0
    for (const n of Object.keys(byN)) {
      const m = suggestFromSession(sess, Number(n))
      if (!m) continue
      answered++
      const w = a.suggestSectors(Number(n))
      m.forEach((l, k) => l.forEach((v, e) => { if (v !== w[k][e]) mism++ }))
    }
    if (mism) bad.push(`main-thread suggestion differs from the worker's in ${mism} values`)
    if (answered === 0) bad.push('the main-thread suggestion never answered')
    // The worker's re-derivation from the stored Session's raw GPS (a reopen, or a Session whose
    // scan worker is gone): the same tables, string for string.
    {
      const re = analyzeDetailed(sess.raw, core, { key: `${name}-re`, name, bytes: 0 }, { gpsLagS: 0 }).analysis
      const lines = a.suggestSectors(3)
      const t0 = a.sectors(lines), t1 = re.sectors(lines)
      if (JSON.stringify([t0.sectors, t0.splits]) !== JSON.stringify([t1.sectors, t1.splits])) bad.push('re-derived tables differ')
    }
    if (bad.length) fail(`suggest ${name}: ${bad.join('; ')}`)
    else console.log(`suggest ${name}: n = 1..4, ${vals} endpoint values max |Δ| ${dmax.toExponential(2)} m; ` +
      `main thread bit-equal on ${answered}/4; tables re-derived from Session.raw string-equal`)
  }
}

// WEB-59: the map line's colouring (fixtures/mapline.json, dump_mapline.py): theme.rainbow_colors
// string-equal; per session, valid lap and channel (speed, Δ, Δ rate, grip, pedal, elevation —
// WEB-60 added grip and elevation) the status and hint, the legend texts (Elevation's short pair and
// tooltip too) string-equal, the [lo, hi] limits within 1e-12 (1e-9 s for the Δ channels), every
// segment's bucket identical, and the per-segment values within 1e-9 where the fixture carries
// them. WEB-60: each session's grip envelope within 1e-9 relative (the speed derivative a GPS meter's
// envelope reads carries ~3e-11 of noise), and the seeded cases (dump_mapline.py
// seeded_of: the real desktop functions on patched inputs) through the same comparison.
// WEB-63: a --real oracle carries its own (dump_mapline.real_of: the six channels on every valid
// lap, on the ACCL meter and the recording's altitude; older ones lack it), with no seeded cases.
const maplineFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'mapline.json'), 'utf8')) : realExtra?.mapline
if (maplineFx) {
  const fx = maplineFx
  const { rainbowColors, lapLine, speedColour, RAINBOW_N } = await import('./mapLine.ts')
  const { modeColour, gripEnvelope } = await import('./mapLineModes.ts')
  const bad = []
  for (const [n, want] of Object.entries(fx.colors)) if (rainbowColors(Number(n)).join() !== want.join()) bad.push(`rainbow_colors(${n}): ${rainbowColors(Number(n))} ≠ ${want}`)
  if (RAINBOW_N !== fx.n) bad.push(`MAP_RAINBOW_N ${RAINBOW_N} ≠ ${fx.n}`)
  if (bad.length) fail(`map line ramp: ${bad.join('; ')}`)
  else console.log(`map line ramp: rainbow_colors(n) for n = ${Object.keys(fx.colors).join(', ')} string-equal (${Object.values(fx.colors).flat().length} RGB values)`)
  // The seeded cases: "known" with the browser's side of each patch (dump_mapline.py's module doc).
  const known = statsSeen.get('known')
  const runs = Object.entries(fx.cases).map(([name, laps]) => [name, laps, statsSeen.get(name)])
  if (oi >= 0) { /* real footage: no seeded cases */ } else if (known && fx.seeded) {
    const C = 31.0, K = 0.05, GK = 0.1
    const hole = (s) => {
      const alt = Float64Array.from(s.alt)
      for (const lap of s.laps.filter((l) => l.valid)) {
        const a = lap.startT + (lap.endT - lap.startT) / 3, b = lap.startT + (lap.endT - lap.startT) / 2
        for (let i = lap.startIdx; i < lap.endIdx; i++) if (s.t[i] >= a && s.t[i] <= b) alt[i] = NaN
      }
      return alt
    }
    const scaled = { ...known.g, source: 'accl', lat: known.g.lat.map((v) => v * GK), long: known.g.long.map((v) => v * GK) }
    const env = gripEnvelope(known, scaled)
    if (Math.abs(env - fx.seeded.grip_floor_env) > 1e-12) fail(`map line seeded grip floor: envelope ${env} ≠ ${fx.seeded.grip_floor_env}`)
    runs.push(['known/elev_flat', fx.seeded.elev_flat, { ...known, alt: known.alt.map((v) => C + K * (v - C)) }],
      ['known/elev_nan', fx.seeded.elev_nan, { ...known, alt: known.alt.map(() => NaN) }],
      ['known/elev_hole', fx.seeded.elev_hole, { ...known, alt: hole(known) }],
      ['known/grip_none', fx.seeded.grip_none, { ...known, g: undefined }],
      ['known/grip_floor', fx.seeded.grip_floor, { ...known, g: scaled }])
  } else fail('map line: no seeded cases or no "known" session')
  for (const [name, laps, s0] of runs) {
    const s = s0
    if (!s) { fail(`map line: no session for ${name}`); continue }
    if (fx.env?.[name] !== undefined) {
      const env = s.g ? gripEnvelope(s, s.g) : null
      if (env === null || Math.abs(env - fx.env[name]) > 1e-9 * Math.max(1, fx.env[name])) fail(`map line ${name}: grip envelope ${env} ≠ ${fx.env[name]}`)
      else console.log(`map line ${name}: grip envelope ${env.toFixed(6)} g (${s.g.source} meter), rel |Δ| ${(Math.abs(env - fx.env[name]) / fx.env[name]).toExponential(2)} to the desktop's`)
    }
    const bad = [], tally = {}
    let vmax = 0, lmax = 0, dmaxL = 0, nVals = 0, nBuckets = 0, nMph = 0
    for (const [lapN, modes] of Object.entries(laps)) {
      const lap = s.laps.find((l) => l.n === Number(lapN))
      const line = lap && lapLine(s, lap)
      if (!line) { bad.push(`lap ${lapN}: no line`); continue }
      for (const [mode, w] of Object.entries(modes)) {
        const g = mode === 'speed' ? speedColour(line) : modeColour(mode, s, lap, s.summary.fastestN, line)
        const st = g?.kind ?? 'none'
        tally[`${mode} ${st}`] = (tally[`${mode} ${st}`] ?? 0) + 1
        const at = `lap ${lapN} ${mode}`
        if (st !== w.status) { bad.push(`${at}: web ${st}, desktop ${w.status}`); continue }
        if (w.mph) {     // WEB-105: the desktop's other unit
          const m = speedColour(line, 'mph', 0.621371), said = m.kind === 'hint' ? [m.text, ''] : [m.loText, m.hiText]
          nMph++
          if (said.join('…') !== w.mph.join('…') || m.kind !== st) bad.push(`${at} in mph: "${said.join('…')}" ≠ "${w.mph.join('…')}"`)
        }
        if (st === 'hint' && g.text !== w.text) bad.push(`${at}: hint "${g.text}" ≠ "${w.text}"`)
        if (st !== 'painted') continue
        if (g.loText !== w.loText || g.hiText !== w.hiText) bad.push(`${at}: legend "${g.loText}"…"${g.hiText}" ≠ "${w.loText}"…"${w.hiText}"`)
        if (String(g.short ?? '') !== String(w.short ?? '') || (g.tip ?? '') !== (w.tip ?? '')) bad.push(`${at}: short "${g.short}" / tip ≠ the desktop's "${w.short}"`)
        // Speed's limits are the lap's own samples (an end may be the crossing's interpolated speed)
        // and pedal's are fixed: equal to 1e-12 relative. The two
        // Δ channels' are read off the Δ curve, whose values carry the core's ~1e-10 s noise.
        const dl = Math.max(Math.abs(g.lo - w.lo) / Math.max(1, Math.abs(w.lo)), Math.abs(g.hi - w.hi) / Math.max(1, Math.abs(w.hi)))
        if (mode === 'delta' || mode === 'delta_rate') dmaxL = Math.max(dmaxL, dl); else lmax = Math.max(lmax, dl)
        const ids = Array.from(g.ids, (b) => (b < 0 ? '-' : b.toString(16))).join('')
        nBuckets += ids.length
        if (ids !== w.buckets) {
          const k = [...ids].findIndex((c, i) => c !== w.buckets[i])
          bad.push(`${at}: buckets differ (${ids.length} vs ${w.buckets.length}) first at ${k}: ${ids[k]} ≠ ${w.buckets[k]}`)
        }
        if (w.seg) {
          if (w.seg.length !== g.seg.length) bad.push(`${at}: ${g.seg.length} segments, desktop ${w.seg.length}`)
          w.seg.forEach((v, i) => {
            nVals++
            if (v === null) { if (!Number.isNaN(g.seg[i])) bad.push(`${at} seg ${i}: web ${g.seg[i]}, desktop a gap`) }
            else vmax = Math.max(vmax, Math.abs(g.seg[i] - v) / Math.max(1, Math.abs(v)))
          })
        }
      }
    }
    if (!(vmax <= 1e-9)) bad.push(`values max |Δ| ${vmax}`)
    if (!(lmax <= 1e-12)) bad.push(`speed / pedal limits max |Δ| ${lmax}`)
    if (!(dmaxL <= 1e-9)) bad.push(`Δ / Δ rate limits max |Δ| ${dmaxL}`)
    if (bad.length) fail(`map line ${name}: ${bad.slice(0, 6).join('; ')}`)
    else console.log(`map line ${name}: ${Object.keys(laps).length} laps × ${Object.keys(Object.values(laps)[0] ?? {}).length} channels ` +
      `(${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(', ')}): statuses, hints and legends string-equal${nMph ? ` (Speed's in mph too, ${nMph})` : ''}, ` +
      `${nBuckets} segment buckets identical, speed / pedal limits max rel |Δ| ${lmax.toExponential(2)}, Δ / Δ rate limits ${dmaxL.toExponential(2)}, ${nVals} values max rel |Δ| ${vmax.toExponential(2)}`)
  }
}

// WEB-161: the colour-blind palette (fixtures/palette.json, dump_palette.py: the real theme accessors under each palette):
// the ramp, the report's tokens, the figures' hues, the pair burnt into a clip and the note's hue words, each palette
// chosen in turn as the tick does; the page's CSS variables in the colour-blind one (in the standard one ahead and
// behind are the web's own vivid pair, WEB-27).
if (oi < 0) {
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'palette.json'), 'utf8'))
  const { HUE, setCues } = await import('../app/format.ts'), { rainbowColors } = await import('./mapLine.ts')
  const { FIGURE_COLOURS: F } = await import('./reportFigures.ts'), { reportTokens } = await import('./reportHtml.ts')
  const { burnt } = await import('../export/overlay.ts'), { cornerGridNote, paletteNote } = await import('./statsTables.ts')
  const bad = [], vars = {}, was = globalThis.document
  let n = 0
  const is = (what, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${what}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`) }
  const note = cornerGridNote(5, [1], [10], [0.3], [[10]], [[true]], { excluded: 0, kinds: [] })
  globalThis.document = { documentElement: { dataset: {}, style: { setProperty: (k, v) => { vars[k] = v } } } }
  for (const name of ['cb', 'standard']) {
    const w = fx[name]
    setCues(name === 'cb')
    is(`${name} ramp`, rainbowColors(16), w.ramp)
    is(`${name} report tokens`, Object.fromEntries(reportTokens()), w.tokens)
    is(`${name} figures`, [F.best, F.ahead, F.behind], [w.bestLap, w.ahead, w.behind])
    is(`${name} burnt`, burnt(), w.burnt)
    is(`${name} best sector`, HUE.best.toUpperCase(), w.bestSector)
    is(`${name} verdicts and marks`, [HUE.ramp[1], HUE.ramp[1], vars['--mid']], [w.verdict.caution[0], w.marks.warn, w.mid])
    is(`${name} note`, paletteNote(note, HUE.cb).match(/(\w+) slower than usual, (\w+) quicker/)?.slice(1), w.words)
    is(`${name} variables`, [vars['--lo'], vars['--mid'], vars['--hi'], vars['--best'].toUpperCase()], [w.behind, w.mid, w.ahead, w.bestSector])
    if (HUE.cb) is('cb page', [vars['--faster'], vars['--slower'], HUE.ahead, HUE.behind], [w.ahead, w.behind, w.ahead, w.behind])
  }
  globalThis.document = was
  if (!readFileSync(join(here, '..', 'app', 'Cues.tsx'), 'utf8').includes(`<span>${fx.item}`)) bad.push(`the tick does not say "${fx.item}"`)
  if (bad.length) fail(`palette: ${bad.join('; ')}`)
  else console.log(`palette: ${n} comparisons equal in the standard and the colour-blind palette (ramp, tokens, figures, burnt pair, best sector, verdicts, note words, variables)`)
}

// WEB-61: Corners ▸ Quickest passes (fixtures/quickest.json, dump_quickest.py): the real
// QuickestPassTable's cells after refresh() — every row's Corner · Quickest · Lap · Level with, its
// play order and the "Level with" text at each step of it, the sector rule, "N laps not counted",
// the legend and the empty state — on every synthetic session with no line and with dump_sectors'
// five line sets, then on seeded matrices through the real stats.quickest_passes / quickest_sectors.
// WEB-63: a --real oracle carries its own (dump_quickest.real_of: no line, line_sets' five and the
// even 2 and 4; older ones lack it), with no seeded matrices.
const quickestFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'quickest.json'), 'utf8')) : realExtra?.quickest
if (quickestFx) {
  const { quickestCorners, quickestSectors, quickestView } = await import(pathToFileURL(join(here, 'quickest.ts')).href)
  const { cornerGridNote } = await import(pathToFileURL(join(here, 'statsTables.ts')).href)
  const fx = quickestFx
  const { cellHover: quickHover } = await import('./statsHoverMore.ts')
  const compare = (at, want, got, corners, sect, asm) => {
    const bad = []
    let cells = 0
    // WEB-80: every row's Corner / Quickest / Lap / Level with hover, string-equal (older oracles lack them)
    const hs = { stats: { quickest: { corners }, quickestS: sect ?? undefined, splits: { tip: { asm: asm ?? [] } } } }
    want.rows.forEach((b, i) => b.tips?.forEach((w, k) => {
      cells++
      const h = quickHover('quickest', i, k, hs) ?? ''
      if (h !== w) bad.push(`${b.cells[0]} hover ${k}: web "${h.slice(0, 80)}" ≠ "${w.slice(0, 80)}"`)
    }))
    for (const k of ['level', 'notCounted']) if (got[k] !== want[k]) bad.push(`${k}: web ${JSON.stringify(got[k])} ≠ ${JSON.stringify(want[k])}`)
    if (JSON.stringify(got.empty) !== JSON.stringify(want.empty)) bad.push(`empty: web ${JSON.stringify(got.empty)} ≠ ${JSON.stringify(want.empty)}`)
    if (got.rows.length !== want.rows.length) bad.push(`${got.rows.length} rows, desktop ${want.rows.length}`)
    for (let i = 0; i < Math.min(got.rows.length, want.rows.length); i++) {
      const a = got.rows[i], b = want.rows[i]
      if (a.key !== b.key) bad.push(`row ${i} key ${a.key} ≠ ${b.key}`)
      b.cells.forEach((c, k) => { cells++; if (a.cells[k] !== c) bad.push(`${b.cells[0]} col ${k}: web "${a.cells[k]}" ≠ "${c}"`) })
      if (a.laps.join() !== b.laps.join()) bad.push(`${b.cells[0]} play order ${a.laps} ≠ ${b.laps}`)
      b.cycle.forEach((c, k) => { cells++; if (a.cycle[k] !== c) bad.push(`${b.cells[0]} cycle ${k}: web "${a.cycle[k]}" ≠ "${c}"`) })
      if (a.cycle.length !== b.cycle.length) bad.push(`${b.cells[0]} ${a.cycle.length} cycle steps, desktop ${b.cycle.length}`)
      const rule = a.key < 0 && (i === 0 || got.rows[i - 1].key > 0)
      if (rule !== b.rule) bad.push(`${b.cells[0]} sector rule ${rule} ≠ ${b.rule}`)
    }
    return { bad, cells }
  }
  for (const [name, states] of Object.entries(fx.sessions)) {
    const s = statsSeen.get(name), a = analysisSeen.get(name)
    if (!s || !a) { fail(`quickest: no session for ${name}`); continue }
    const bad = []
    let cells = 0, rows = 0, stars = 0
    for (const st of states) {
      const q = s.stats?.quickest
      const sect = st.lines.length ? a.sectors(st.lines).quickest ?? null : null
      const got = quickestView(q?.corners ?? null, sect, q?.counted ?? 0)
      const r = compare(`${name} "${st.label}"`, st, got, q?.corners ?? null, sect, st.lines.length ? a.sectors(st.lines).splits?.tip.asm : [])
      cells += r.cells; rows += st.rows.length; stars += st.rows.filter((x) => x.cells[1].endsWith('★')).length
      bad.push(...r.bad.map((x) => `"${st.label}" ${x}`))
    }
    // ...and the line under CORNERS BY LAP (StatsView._corner_grid_note_text), absent with no grid
    const note = s.stats?.byLap?.note ?? null
    if (note !== states[0].gridNote) bad.push(`grid note: web ${JSON.stringify(note)} ≠ ${JSON.stringify(states[0].gridNote)}`)
    if (bad.length) fail(`quickest ${name}: ${bad.slice(0, 6).join('; ')}`)
    else console.log(`quickest ${name}: ${states.length} states, ${rows} rows (${stars} ★), ${cells} cells and cycle texts string-equal; ` +
      `legend, not-counted and empty state equal${states[0].empty ? ' (empty: needs more laps)' : ''}; ` +
      (note ? `CORNERS BY LAP note string-equal (${note.length} chars)` : 'no CORNERS BY LAP note on both'))
  }
  for (const c of fx.seeded) {
    const corners = quickestCorners(c.matrix, c.corners, c.expected, c.estimated, c.verified)
    const sect = c.splits ? quickestSectors(c.splits, c.expected, c.estimated, c.verified) : null
    const r = compare(c.name, c, quickestView(corners, sect, c.counted), corners, sect, c.asm)
    if (c.matrix) {
      const m = c.matrix, note = cornerGridNote(m.ids.length, c.corners.map((x) => x.cid), m.medians, m.scales, m.cells, m.resolved,
        { excluded: c.excluded, kinds: c.kinds })
      if (note !== c.gridNote) r.bad.push(`grid note: web ${JSON.stringify(note)} ≠ ${JSON.stringify(c.gridNote)}`)
    }
    if (r.bad.length) fail(`quickest seeded "${c.name}": ${r.bad.slice(0, 6).join('; ')}`)
    else console.log(`quickest seeded "${c.name}": ${c.rows.length} rows, ${r.cells} cells and cycle texts string-equal` +
      (c.gridNote ? `, CORNERS BY LAP note string-equal` : ''))
  }
}

// WEB-64: the Stats page's SESSION, SPEED · G and DRIVING tiles (fixtures/tiles.json, dump_tiles.py):
// the real StatsView's groups after refresh() — each heading, each visible tile's caption and value
// in grid order, SPEED · G's no-g note, a hidden group null — string-equal on every synthetic session
// (the GPS-derived meter, as the gate's web sessions have), then on seeded primitives through
// statsTiles itself (a real stats.SessionStats over the same primitives on the desktop side).
// A --real oracle carries its own (dump_tiles.real_of, on the loaded ACCL meter), with no seeded cases.
const tilesFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'tiles.json'), 'utf8')) : realExtra?.tiles
if (tilesFx) {
  const { statsTiles } = await import(pathToFileURL(join(here, 'statsTiles.ts')).href)
  const compare = (want, got) => {
    const bad = []
    let cells = 0
    for (const k of ['session', 'speed', 'driving']) {
      const w = want[k], g = got?.[k] ?? null
      if (!w || !g) { if (!!w !== !!g) bad.push(`${k}: web ${g ? 'shown' : 'hidden'}, desktop ${w ? 'shown' : 'hidden'}`); continue }
      cells++
      if (g.heading !== w.heading) bad.push(`${k} heading "${g.heading}" ≠ "${w.heading}"`)
      if ((g.note ?? null) !== (w.note ?? null)) bad.push(`${k} note ${JSON.stringify(g.note)} ≠ ${JSON.stringify(w.note)}`)
      if (w.note) cells++
      if (g.tiles.length !== w.tiles.length) bad.push(`${k}: ${g.tiles.length} tiles (${g.tiles.map((t) => t.caption)}), desktop ${w.tiles.length} (${w.tiles.map((t) => t.caption)})`)
      w.tiles.forEach((t, i) => {
        const a = g.tiles[i] ?? {}
        cells += 2
        if (a.caption !== t.caption) bad.push(`${k} tile ${i} caption "${a.caption}" ≠ "${t.caption}"`)
        if (a.value !== t.value) bad.push(`${k} ${t.caption}: "${a.value}" ≠ "${t.value}"`)
      })
    }
    return { bad, cells }
  }
  for (const [name, want] of Object.entries(tilesFx.sessions)) {
    const s = statsSeen.get(name)
    if (!s) { fail(`tiles: no session for ${name}`); continue }
    const r = compare(want, s.stats?.tiles)
    if (r.bad.length) fail(`tiles ${name}: ${r.bad.slice(0, 6).join('; ')}`)
    else console.log(`tiles ${name}: SESSION ${want.session.tiles.length}, SPEED · G ${want.speed?.tiles.length ?? 'hidden'}, ` +
      `DRIVING ${want.driving?.tiles.length ?? 'hidden'} tiles — ${r.cells} headings, notes, captions and values string-equal`)
  }
  for (const c of tilesFx.seeded) {
    const p = c.input, by = new Map(p.laps.map((l) => [l.id, l]))
    const F = (a) => Float64Array.from(a)
    const got = statsTiles({
      valid: p.valid, clean: p.clean, excluded: p.excluded, warned: new Set(p.warned), best: null, wallMs: p.wallMs,
      trace: { t: F(p.trace.t), x: F(p.trace.x), y: F(p.trace.y), speed: F(p.trace.speed) },
      lapTime: (i) => by.get(i).time, start: (i) => by.get(i).window[0],   // window = [start, start + time]
      arrays: (i) => ({ d: F(by.get(i).d), v: F(by.get(i).v), elapsed: F(by.get(i).elapsed) }),
      channel: (i) => (p.g ? { events: Array(by.get(i).brakeN).fill({}), on: new Float64Array(0), coasts: by.get(i).coasts.map((d) => ({ duration: d })) } : undefined),
      brakeTime: (i) => by.get(i).brakeS,
      g: p.g ? { t: F(p.g.t), lat: F(p.g.lat), long: F(p.g.long) } : null,
    })
    const r = compare(c.want, got)
    if (r.bad.length) fail(`tiles seeded "${c.name}": ${r.bad.slice(0, 6).join('; ')}`)
    else console.log(`tiles seeded "${c.name}": ${r.cells} headings, notes, captions and values string-equal`)
  }
}

// WEB-65: STINTS, MOMENTS and the IDEAL LAP section (fixtures/stats_more.json, dump_stats_more.py):
// the real StatsView._refresh_stints, MomentsSection.refresh and IdealSection.refresh on offscreen
// widgets — every heading, cell, note, caveat line, tile, row hover, Jump / ring target and the
// tiles' mute — on every synthetic session, then on seeded inputs through the real stats.stint_rows,
// story.session_moments over stats.corner_matrix and a corner_model.SegmentBests. A --real oracle
// carries its own (dump_stats_more.real_of), with no seeded cases.
const moreFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'stats_more.json'), 'utf8')) : realExtra?.statsMore
if (moreFx) {
  const { stintTable } = await import(pathToFileURL(join(here, 'statsStints.ts')).href)
  const { momentsView, withScales } = await import(pathToFileURL(join(here, 'statsMoments.ts')).href)
  const { idealSection } = await import(pathToFileURL(join(here, 'statsIdeal.ts')).href)
  // the web views in the dump's shape
  const shape = {
    stints: (v) => v ? { heading: v.heading, note: v.note, rows: v.rows.map((r) => r.cells) } : null,
    moments: (v) => v ? { note: v.note, caveat: v.caveat, rows: v.rows.map((r) => ({ text: `${r.label}: ${r.value}`, lapN: r.lapN, cid: r.cid })) } : null,
    ideal: (v) => v ? { tiles: v.tiles, muted: v.muted, sample: v.sample, note: v.note,
      rows: v.rows.map((r) => ({ cells: r.cells, ring: r.ring, tip: r.tip })) } : null,
  }
  /** Walk the desktop's answer: every string leaf counted, every leaf compared. */
  const walk = (got, want, at, bad, n = { cells: 0 }) => {
    if (want === null || typeof want !== 'object') {
      if (typeof want === 'string') n.cells++
      if (got !== want) bad.push(`${at}: web ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`)
      return n
    }
    if (got === null || typeof got !== 'object') { bad.push(`${at}: web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want).slice(0, 80)}`); return n }
    if (Array.isArray(want) && got.length !== want.length) bad.push(`${at}: ${got.length} items, desktop ${want.length}`)
    for (const k of Object.keys(want)) walk(got[k], want[k], `${at}.${k}`, bad, n)
    return n
  }
  const report = (what, got, want) => {
    const bad = [], n = walk(got, want, what, bad)
    if (bad.length) fail(`stats-more ${what}: ${bad.slice(0, 5).join('; ')}`)
    return n.cells
  }
  for (const [name, want] of Object.entries(moreFx.sessions)) {
    const s = statsSeen.get(name)
    if (!s) { fail(`stats-more: no session for ${name}`); continue }
    const st = s.stats ?? {}
    const got = { stints: shape.stints(st.stints), moments: shape.moments(st.moments), ideal: shape.ideal(st.idealLap) }
    // WEB-68: the tiles' mute follows GPS-low timing too (the "damaged" session), compared like the rest.
    const cells = report(name, got, want)
    console.log(`stats-more ${name}: ${cells} strings string-equal — STINTS ${want.stints ? `${want.stints.rows.length} runs` : 'hidden on both'}, ` +
      `MOMENTS ${want.moments ? `${want.moments.rows.length} rows` : 'hidden on both'}, IDEAL LAP ${want.ideal ? `${want.ideal.rows.length} rows` : 'hidden on both'}`)
  }
  const seeded = moreFx.seeded
  let total = 0
  for (const c of seeded.stints) total += report(`seeded stints "${c.name}"`, shape.stints(stintTable(c.input)), c.view)
  for (const c of seeded.moments) {
    const m = c.matrix ? withScales(c.matrix, c.matrix.cids) : null
    total += report(`seeded moments "${c.name}"`, shape.moments(momentsView(new Map(c.times), m, c.best, c.provisional, c.estimated)), c.view)
  }
  for (const c of seeded.ideal) {
    let sum = 0
    for (const b of c.sb.bests) sum += b
    const sb = { ...c.sb, times: c.sb.times.map((r) => Float64Array.from(r)), total: sum }
    total += report(`seeded ideal "${c.name}"`, shape.ideal(idealSection(sb, c.best, !c.verified, c.estimated)), c.view)
  }
  const n = seeded.stints.length + seeded.moments.length + seeded.ideal.length
  if (n) console.log(`stats-more seeded: ${seeded.stints.length} STINTS, ${seeded.moments.length} MOMENTS, ${seeded.ideal.length} IDEAL LAP ` +
    `cases, ${total} strings compared (hidden states included: ${[...seeded.stints, ...seeded.moments, ...seeded.ideal].filter((c) => c.view === null).length})`)
}

// WEB-67: the Stats page's three charts (fixtures/charts.json, dump_charts.py): what the real
// StatsView handed its plot items after refresh() — the PACE sparkline's curve, PB and plain dots,
// off-scale triangles, floor, view range, tick labels and tooltip; each DISTRIBUTIONS chart's bars
// (centres, heights, width), step outlines, view range, tick labels and x label, with the group's
// heading and note; the friction circle's cloud (count, sums, 41 sampled points), rings, envelope
// ring, tick labels, range and key — against statsCharts.ts on the same Session (chartsInput), then
// on seeded primitives. Strings string-equal; numbers within 1e-8 (the GPS-derived g series' own
// tolerance above, SERIES_TOL; times and band seconds agree to ~1e-13, numpy summing a band in
// sorted order), the cloud's two sums within 1e-5 (4000 of those 1e-8s). A --real oracle carries
// its own (dump_charts.real_of), with no seeded cases.
const chartsFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'charts.json'), 'utf8')) : realExtra?.charts
if (chartsFx) {
  const C = await import(pathToFileURL(join(here, 'statsCharts.ts')).href)
  const { gripEnvelope } = await import(pathToFileURL(join(here, 'statsTiles.ts')).href)
  const shape = (p) => {
    const sp = C.sparkChart(p), bd = C.bandsChart(p), gg = C.ggChart(p)
    const band = (b) => b && { centres: b.edges.slice(1).map((e, i) => 0.5 * (b.edges[i] + e)), heights: b.all.seconds,
      barWidth: (b.edges[1] - b.edges[0]) * C.BAND_BAR_FRAC, range: [b.x, b.y], xTicks: b.xTicks, yTicks: b.yTicks, xLabel: b.xLabel,
      fast: b.fast && { edges: b.edges, seconds: b.fast.seconds }, slow: b.slow && { edges: b.edges, seconds: b.slow.seconds } }
    let idx = []
    if (gg) { const n = gg.lat.length; idx = [...new Set(Array.from({ length: 41 }, (_, k) => Math.trunc(k * ((n - 1) / 40))))].sort((a, b) => a - b) }
    return {
      spark: sp && { laps: sp.laps, times: sp.times, dots: [sp.laps.filter((_, i) => !sp.pb[i]), sp.times.filter((_, i) => !sp.pb[i])],
        pbDots: [sp.laps.filter((_, i) => sp.pb[i]), sp.times.filter((_, i) => sp.pb[i])], over: [sp.over, sp.over.map(() => sp.overY)],
        baseline: sp.lo, range: [sp.x, sp.y], yTicks: sp.yTicks, xTicks: sp.xTicks, tip: sp.tip },
      bands: bd && { heading: bd.heading, speed: band(bd.speed), lat: band(bd.lat), note: bd.note },
      gg: gg && { n: gg.lat.length, sum: [gg.lat.reduce((a, b) => a + b, 0), gg.lon.reduce((a, b) => a + b, 0)],
        points: idx.map((k) => [k, gg.lat[k], gg.lon[k]]), rings: gg.rings, env: gg.env, ticks: gg.ticks, yTicks: gg.ticks,
        range: [gg.range, gg.range], key: gg.key },
    }
  }
  const walk = (got, want, at, bad, n) => {
    if (typeof want === 'number') {
      n.nums++
      const tol = /\.sum\./.test(at) ? 1e-5 : 1e-8
      if (!(typeof got === 'number' && Math.abs(got - want) <= tol)) bad.push(`${at}: web ${got} ≠ ${want}`)
      return
    }
    if (want === null || typeof want !== 'object') {
      if (typeof want === 'string') n.strs++
      if (got !== want) bad.push(`${at}: web ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`)
      return
    }
    if (got === null || typeof got !== 'object') { bad.push(`${at}: web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want).slice(0, 80)}`); return }
    if (Array.isArray(want) && got.length !== want.length) { bad.push(`${at}: ${got.length} items, desktop ${want.length}`); return }
    for (const k of Object.keys(want)) walk(got[k], want[k], `${at}.${k}`, bad, n)
  }
  const report = (what, got, want) => {
    const bad = [], n = { nums: 0, strs: 0 }
    walk(got, want, what, bad, n)
    const shown = ['spark', 'bands', 'gg'].map((k) => `${k} ${want[k] ? 'shown' : 'hidden'}`).join(', ')
    if (bad.length) fail(`charts ${what}: ${bad.slice(0, 6).join('; ')}`)
    else console.log(`charts ${what}: ${shown} — ${n.strs} strings string-equal, ${n.nums} numbers within tolerance`)
  }
  for (const [name, want] of Object.entries(chartsFx.sessions)) {
    const s = statsSeen.get(name)
    if (!s) { fail(`charts: no session for ${name}`); continue }
    report(name, shape(C.chartsInput(s)), want)
  }
  for (const c of chartsFx.seeded) {
    const p = c.input, by = new Map(p.laps.map((l) => [l.id, l]))
    const F = (a) => Float64Array.from(a)
    report(`seeded "${c.name}"`, shape({ valid: p.valid, clean: p.clean, lapTime: (i) => by.get(i).time, window: (i) => by.get(i).window,
      speed: (i) => ({ v: F(by.get(i).v), elapsed: F(by.get(i).elapsed) }),
      g: p.g ? { t: F(p.g.t), lat: F(p.g.lat), long: F(p.g.long), source: p.g.source, ...(p.g.refusal ? { refusal: p.g.refusal } : {}) } : null,
      // the envelope the worker carries (statsTiles.gripEnvelope over the clean laps' windows)
      env: p.g ? gripEnvelope({ g: { t: F(p.g.t), lat: F(p.g.lat), long: F(p.g.long) }, clean: p.clean, start: (i) => by.get(i).window[0], lapTime: (i) => by.get(i).time }) : null }), c.want)
  }
}

// WEB-66: (a) pyRound / pyFixed against CPython (fixtures/round.json, dump_round.py): every case's
// format(x, ".{d}f") string-equal and round(x, d) the same double, signed zero included. (b) PER
// LAP cuts a lap's g by the TELEMETRY window as stats.lap_stats does (fixtures/lapwindow.json,
// dump_lap_window.py): every cell equal, and the case must discriminate — the old media window
// (rate·t + offset − GPS lag) must print a different cell, or the case proves nothing.
{
  const { pyRound, perLapRows } = await import(pathToFileURL(join(here, 'statsTables.ts')).href)
  const { pyFixed } = await import(pathToFileURL(join(here, 'ideal.ts')).href)
  const { toMedia } = await import(pathToFileURL(join(here, 'clock.ts')).href)
  const rc = JSON.parse(readFileSync(join(here, 'fixtures', 'round.json'), 'utf8')).cases
  const bad = []
  for (const [x, d, r, s] of rc) {
    if (pyFixed(x, d) !== s) bad.push(`pyFixed(${x}, ${d}) "${pyFixed(x, d)}" ≠ "${s}"`)
    if (!Object.is(pyRound(x, d), r)) bad.push(`pyRound(${x}, ${d}) ${pyRound(x, d)} ≠ ${r}`)
  }
  if (bad.length) fail(`round: ${bad.length} of ${rc.length * 2}: ${bad.slice(0, 4).join('; ')}`)
  else console.log(`round: ${rc.length} CPython cases, pyFixed = format and pyRound = round on every one`)

  const lw = JSON.parse(readFileSync(join(here, 'fixtures', 'lapwindow.json'), 'utf8'))
  const valid = lw.lapTimes.map((_, i) => i)
  const rows = (start) => perLapRows({ valid, lapTime: (i) => lw.lapTimes[i], start, channel: () => undefined,
    arrays: (i) => { const [d, v, elapsed] = lw.arrays[i].map((a) => Float64Array.from(a)); return { d, v, elapsed } },
    brakeTime: () => 0, best: null, warned: new Set(),
    g: { t: Float64Array.from(lw.g.t), lat: Float64Array.from(lw.g.lat), long: Float64Array.from(lw.g.long) } })
  const diff = (got) => lw.rows.flatMap((r, i) => r.cells.flatMap((c, k) => (got[i]?.cells[k] === c ? [] : [`lap ${r.n} col ${k}: web "${got[i]?.cells[k]}" ≠ "${c}"`])))
  const now = diff(rows((i) => lw.starts[i]))
  const clock = { rate: lw.clock.rate, offset: lw.clock.offset, gpsLag: lw.clock.gpsLag }
  const old = diff(rows((i) => toMedia(clock, lw.starts[i])))
  if (now.length) fail(`lap window: ${now.slice(0, 4).join('; ')}`)
  else if (!old.length) fail('lap window: the media window prints the same cells — the seeded case no longer discriminates')
  else console.log(`lap window: PER LAP ${lw.rows.length} rows × 9 string-equal on the telemetry window; the media window would differ in ${old.length} cells`)
}


// WEB-68: the GPS timing quality (fixtures/timing.json, dump_timing.py; a --real oracle's
// real_extra.timing): per session Session.timing against Session.timing_quality — the census counts
// (moving raw fixes, rejected ones, both inside the timed window) exactly, the shares and seconds
// within 1e-12 relative, the lap vote exactly, and detail(), cost_parts(), the lap vote's sentence,
// the percentage, low_gps_quality and degraded string-equal; then TimingQuality.over_laps on seeded
// censuses (the edge guard either side), seeded verdicts through the real DATA TRUST card's Timing
// row and the MOMENTS caveat, and no_laps_body_for on stand-in sessions.
{
  const T = await import('./timing.ts')
  const { exclusionSummary } = await import('./statsPace.ts')
  const fx = realExtra ? { sessions: realExtra.timing ? { real: realExtra.timing } : {} }
    : JSON.parse(readFileSync(join(here, 'fixtures', 'timing.json'), 'utf8'))
  const near = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b))
  const words = (q, w, bad) => {
    const got = { detail: T.detail(q), costParts: T.costParts(q), low: T.lowGps(q), degraded: T.degraded(q),
      lineSentence: T.lineSentence(q), pct: T.droppedPct(q) }
    for (const k of Object.keys(got)) if (JSON.stringify(got[k]) !== JSON.stringify(w[k])) bad.push(`${k}: web ${JSON.stringify(got[k])} ≠ ${JSON.stringify(w[k])}`)
  }
  for (const [name, w] of Object.entries(fx.sessions ?? {})) {
    const s = statsSeen.get(name)
    if (!s) { fail(`timing: no session for ${name}`); continue }
    const q = s.timing, bad = []
    if (!q) bad.push('no Session.timing')
    else {
      for (const k of ['media', 'moving', 'rejected']) if (q[k] !== w[k]) bad.push(`${k}: web ${q[k]} ≠ ${w[k]}`)
      for (const k of ['lapDropouts', 'dropoutWhere']) if (JSON.stringify(q[k]) !== JSON.stringify(w[k])) bad.push(`${k}: web ${q[k]} ≠ ${w[k]}`)
      if ((q.inLaps !== null) !== w.inLaps) bad.push(`judged over the laps: web ${q.inLaps !== null} ≠ ${w.inLaps}`)
      if (w.window && JSON.stringify(q.inLaps) !== JSON.stringify(w.window)) bad.push(`in the window: web ${q.inLaps} ≠ ${w.window}`)
      for (const k of ['droppedFraction', 'movingFraction', 'outsideS', 'spacingS']) if (!near(q[k], w[k])) bad.push(`${k}: web ${q[k]} ≠ ${w[k]}`)
      words(q, w, bad)
    }
    if (bad.length) fail(`timing ${name}: ${bad.slice(0, 5).join('; ')}`)
    else console.log(`timing ${name}: ${w.moving} moving fixes, ${w.rejected} rejected${w.window ? ` (${w.window[1]} of ${w.window[0]} inside the laps)` : ''} equal; ` +
      `share ${w.droppedFraction}, vote ${w.lapDropouts.join('/')}${w.low ? ' — GPS low' : ''}; 6 printed values equal`)
  }
  let n = 0
  for (const c of fx.overLaps ?? []) {
    const axis = Float64Array.of(0, 1e6)
    const q = T.judge({ naive: Float64Array.from(c.t), rejected: Uint8Array.from(c.rejected), spacingS: c.spacingS }, axis, axis,
      c.window, false, { flagged: 0, laps: 0, atLine: 0, inside: 0 })
    const bad = []
    if ((q.inLaps !== null) !== c.want.inLaps) bad.push(`judged over the laps: web ${q.inLaps !== null} ≠ ${c.want.inLaps}`)
    for (const k of ['droppedFraction', 'movingFraction', 'outsideS']) if (!near(q[k], c.want[k])) bad.push(`${k}: web ${q[k]} ≠ ${c.want[k]}`)
    if (bad.length) fail(`timing over_laps "${c.name}": ${bad.join('; ')}`)
    else n++
  }
  for (const c of fx.text ?? []) {
    const q = { ...c.q, inLaps: c.q.inLaps ? [0, 0] : null, moving: 0, rejected: 0, spacingS: 0.1 }
    const bad = []
    words(q, c, bad)
    const r = T.timingRow(q), value = r.tone ? r.lead + r.words + r.rest : r.rest
    if ('Timing' !== c.row[0] || value !== c.row[1] || r.caveat !== c.row[2]) bad.push(`Timing row: web "${value}" (${r.caveat}) ≠ "${c.row[1]}" (${c.row[2]})`)
    if (q.media && T.detail(q) !== c.caveat[0]) bad.push(`MOMENTS caveat: web "${T.detail(q)}" ≠ "${c.caveat[0]}"`)
    if (bad.length) fail(`timing text "${c.name}": ${bad.slice(0, 4).join('; ')}`)
    else n++
  }
  for (const c of fx.noLaps ?? []) {
    const q = { media: false, moving: 0, rejected: 0, spacingS: 0.1, droppedFraction: c.low ? 0.2 : 0, inLaps: [0, 0],
      movingFraction: 0, outsideS: 0, lapDropouts: [0, 0], dropoutWhere: [0, 0] }
    const why = exclusionSummary(new Map(Object.entries(c.reasons).map(([k, v]) => [Number(k), v])))
    const got = T.noLapsBody(q, c.verified, c.crossings, why, c.open)
    if (why !== c.why || got !== c.want) fail(`timing no-laps "${c.name}": web "${why}" / "${got}" ≠ "${c.why}" / "${c.want}"`)
    else n++
  }
  const total = (fx.overLaps ?? []).length + (fx.text ?? []).length + (fx.noLaps ?? []).length
  if (total) console.log(`timing seeded: ${n} of ${total} cases equal — ${(fx.overLaps ?? []).length} over_laps, ` +
    `${(fx.text ?? []).length} verdicts (6 values + the Timing row + the MOMENTS caveat), ${(fx.noLaps ?? []).length} no-laps bodies`)
}

// WEB-71: the per-second GPS quality strip (fixtures/stats.json stripCases, dump_gmeter.strip_cases):
// seeded raw fixes graded by build_quality_timeline, the ⚠ holes put in, verdict() string-equal and
// worst_between exactly (the four sessions' "GPS quality over time" rows are the DATA TRUST block's);
// and the partial-GPS trust cases' lateral-g note (stats_panel.gps_lateral_clause) and toggle
// sentence (gmeter_overlay.source_sentence on `refusal or coverage.refusal()`). The coverage itself
// and its clauses are gmeter_check.ts's (the real IMU on the demux fixture).
if (!realExtra) {
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'stats.json'), 'utf8'))
  const Q = await import('./quality.ts')
  const { gpsLateralClause } = await import('./statsCharts.ts')
  const { sourceNote } = await import('./gmeter.ts')
  let n = 0, total = 0
  for (const c of fx.stripCases ?? []) {
    total++
    const m = c.t.length, z = () => new Float64Array(m)
    const f = { ms: z(), naive: Float64Array.from(c.t), lat: z().fill(46), lon: z().fill(-31), alt: z(), speed3d: z().fill(10),
      speed2d: z().fill(10), dop: Float32Array.from(c.dop), fix: Uint8Array.from(c.fix) }
    const sp = Q.withHoles(Q.buildStrip(f, c.span), c.holes)
    const got = { verdict: Q.stripVerdict(sp), cells: sp.cls.length, worst: c.windows.map(([a, b]) => Q.worstBetween(sp, a, b)) }
    if (JSON.stringify(got) !== JSON.stringify(c.want)) fail(`quality strip "${c.name}": web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(c.want)}`)
    else n++
  }
  for (const c of fx.trustCases ?? []) {
    if (!c.input.coverage) continue
    total++
    const g = c.input.g, lat = gpsLateralClause(g)
    const note = g.source === 'gps' ? sourceNote('gps', g.refusal ?? g.notShown ?? null) : null
    if (lat !== c.lateral) fail(`partial GPS "${c.name}": lateral note web ${JSON.stringify(lat)} ≠ desktop ${JSON.stringify(c.lateral)}`)
    else if (c.note !== undefined && note !== c.note) fail(`partial GPS "${c.name}": toggle web ${JSON.stringify(note)} ≠ desktop ${JSON.stringify(c.note)}`)
    else n++
  }
  // the Video sync row's branches (dump_gmeter.sync_cases: the real _video_sync on stand-ins)
  const { videoSync } = await import('./statsPace.ts')
  let ns = 0
  for (const c of fx.syncCases ?? []) {
    const r = videoSync(c.input), got = [ 'Video sync', r.lead + r.words + r.rest, r.caveat ]
    if (JSON.stringify(got) !== JSON.stringify(c.want)) fail(`video sync "${c.name}": web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(c.want)}`)
    else ns++
  }
  if ((fx.syncCases ?? []).length) console.log(`video sync seeded: ${ns} of ${fx.syncCases.length} rows string-equal`)
  if (total) console.log(`quality strip + partial GPS: ${n} of ${total} seeded cases equal (${(fx.stripCases ?? []).length} strips: verdict, cells, worst_between; ` +
    `${total - (fx.stripCases ?? []).length} lateral-g notes and toggle sentences)`)
}

// WEB-74: Break in series / Chapter not read and the status line's skip and desync clauses
// (fixtures/unread.json, dump_unread.py: the real data_quality / chapters functions on stand-in
// sessions), through ./unread.ts. A --real oracle carries the loaded Session's own (real_extra.unread),
// compared against the web demux's read of the same files: what it skipped, why, what it chained.
{
  const U = await import('./unread.ts')
  const read = (i) => {
    const skipped = i.skipped.map(([n]) => n), reasons = new Map(i.skipped)
    const desynced = U.desyncedChapters({ names: i.loaded, durationS: i.durationS, metaS: i.metaS })
    return { brk: U.breakInSeriesParts(skipped, reasons, i.loaded, desynced.length), ends: U.unreadEndParts(skipped, reasons, i.loaded),
      skippedNotice: U.skippedNotice(skipped, reasons, i.loaded), desynced, desyncNotice: U.desyncNotice(desynced) }
  }
  const cmp = (where, got, want) => {
    const bad = Object.keys(want).filter((k) => JSON.stringify(got[k]) !== JSON.stringify(want[k]))
    if (bad.length) fail(`${where}: ${bad.map((k) => `${k} web ${JSON.stringify(got[k])} ≠ desktop ${JSON.stringify(want[k])}`).join('; ')}`)
    return !bad.length
  }
  if (realExtra?.unread) {
    const raw = await readReal(realFiles), w = realExtra.unread
    const i = { skipped: raw.unreadChapters ?? [], loaded: raw.chapterNames ?? [], durationS: [...raw.chapterDurationS], metaS: [...(raw.chapterMetaS ?? [])] }
    if (cmp('unread chapters real', { skipped: i.skipped, loaded: i.loaded }, { skipped: w.skipped, loaded: w.loaded }) && cmp('unread chapters real', read(i), w.want)) {
      console.log(`unread chapters real: ${w.skipped.length} skipped, ${w.loaded.length} chained, both rows and both clauses string-equal`)
    }
  } else if (!realExtra) {
    const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'unread.json'), 'utf8'))
    let n = 0
    for (const c of fx.cases) if (cmp(`unread chapters "${c.name}"`, read(c.input), c.want)) n++
    const rows = fx.cases.reduce((a, c) => a + (c.want.brk ? 1 : 0) + (c.want.ends ? 1 : 0), 0)
    console.log(`unread chapters seeded: ${n} of ${fx.cases.length} cases equal (${rows} DATA TRUST rows, ` +
      `${fx.cases.filter((c) => c.want.skippedNotice).length} skip and ${fx.cases.filter((c) => c.want.desyncNotice).length} desync clauses, desynced_chapters)`)
  }
}

// WEB-73: the Rotation cross-check (fixtures/rotation.json, dump_rotation.py; a --real oracle's
// real_extra.rotation): every RotationCheck figure within 1e-9, its counts, verdict and offset-or-none
// identical, RotationCheck.summary and the DATA TRUST row string-equal — on the gyro-carrying
// session, the demux fixture through the web's own demux, `_cross_check` on seeded inputs, and
// stand-in checks through the row and the summary.
{
  const R = await import('./rotation.ts')
  const L = await import('./lag.ts')
  const rfx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'rotation.json'), 'utf8'))
    : realExtra?.rotation ? { sessions: { real: realExtra.rotation } } : null
  const camel = (k) => k.replace(/_([a-z])/g, (_, ch) => ch.toUpperCase())
  const COUNTS = ['n', 'corner_n', 'straight_n', 'loop_n', 'ok']
  const checkOf = (w) => Object.fromEntries(Object.entries(w).map(([k, v]) => [camel(k), v === null && k !== 'gps_lag_s' ? NaN : v]))
  const rowOf = (rc) => {
    const r = trustRowsR({ laps: [], closed: 0, excluded: new Map(), trackName: 'x', provisional: false, g: { source: 'gps' }, rotation: rc })
      .find((x) => x.term === 'Rotation cross-check')
    return r ? [r.term, r.value, r.caveat] : null
  }
  const { trustRows: trustRowsR } = await import('./statsPace.ts')
  let worst = 0, worstAt = "", n = 0, total = 0
  const compare = (where, got, want, fieldsToo = true) => {
    total++
    const bad = []
    if ((got ?? null) === null || want.check === null) {
      if ((got ?? null) !== want.check) bad.push(`check web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want.check)}`)
    } else {
      if (fieldsToo) for (const [k, w] of Object.entries(want.check)) {
        const g = got[camel(k)]
        if (COUNTS.includes(k)) { if (g !== w) bad.push(`${k} ${g} ≠ ${w}`) }
        else if (w === null) { if (!(k === 'gps_lag_s' ? g === null : Number.isNaN(g))) bad.push(`${k} ${g} ≠ ${k === 'gps_lag_s' ? 'None' : 'nan'}`) }
        else { const d = Math.abs(g - w); if (d > worst) { worst = d; worstAt = `${where} ${k}` } if (!(d <= 1e-9)) bad.push(`${k} |Δ| ${d} (web ${g}, desktop ${w})`) }
      }
      if (R.rotationSummary(got) !== want.summary) bad.push(`summary web "${R.rotationSummary(got)}" ≠ "${want.summary}"`)
    }
    if ('row' in want && JSON.stringify(got ? rowOf(got) : null) !== JSON.stringify(want.row)) bad.push(`row web ${JSON.stringify(got && rowOf(got))} ≠ ${JSON.stringify(want.row)}`)
    if (bad.length) fail(`rotation ${where}: ${bad.slice(0, 4).join('; ')}`)
    else n++
  }
  if (rfx) {
    for (const [name, want] of Object.entries(rfx.sessions ?? {})) {
      if (name === 'demux') {
        const raw = await readReal(want.files.map((f) => join(web, 'src', 'demux', 'fixtures', f)))
        compare('demux fixture', analyzeDetailed(raw, core, { key: 'rotation-demux', name: 'demux', bytes: 0 }).analysis.rotation?.(), want)
      } else if (analysisSeen.has(name)) compare(`session ${name}`, analysisSeen.get(name).rotation?.(), want)
    }
    const sets = Object.fromEntries(Object.entries(rfx.sets ?? {}).map(([k, st]) => [k, {
      laps: st.laps.map((l) => ({ t: f64(l.t), x: f64(l.x), y: f64(l.y), dist: f64(l.d) })), t: f64(st.gyro_t), yaw: f64(st.yaw) }]))
    for (const c of rfx.seeded ?? []) {
      const st = sets[c.set], tf = c.transform, sign = tf.mirror ? -1 : 1, scale = tf.scale ?? 1
      const laps = (tf.laps ? st.laps.slice(0, tf.laps) : st.laps).map((l) => tf.mirror ? { ...l, y: l.y.map((v) => -v) } : l)
      const yr = { t: st.t.map((v) => v + (tf.shift ?? 0)), yaw: st.yaw.map((v) => v * scale * sign) }
      const lag = c.lag ? { lagS: c.lag[0], corr: c.lag[1], corrAtZero: c.lag[2] } : null
      compare(`seeded "${c.name}"`, R.crossCheck({ yr, path: L.pathReference(laps) }, lag), c)
    }
    for (const c of rfx.fields ?? []) compare(`stand-in "${c.name}"`, checkOf(c.check), c, false)
    console.log(`rotation cross-check: ${n} of ${total} equal (${Object.keys(rfx.sessions ?? {}).join(', ')}; ${(rfx.seeded ?? []).length} seeded ` +
      `_cross_check cases; ${(rfx.fields ?? []).length} stand-ins) — figures max |Δ| ${worst.toExponential(2)} (${worstAt}), summary and row string-equal`)
  }
}

// WEB-76: the Stats page's hovers (fixtures/hovers.json, dump_hovers.py; a --real oracle's
// real_extra.hovers): the DATA TRUST card's tooltip read off the real desktop card — per session,
// the worker's statsPace.trustTips through statsHovers.trustHover (a fixture whose gyro was not
// dumped against the card with no rotation check, WEB-73.1); and the branches the sessions never
// reach, the real card with its accessors patched, through trustTips itself.
{
  const { trustHover } = await import('./statsHovers.ts')
  const { trustTips } = await import('./statsPace.ts')
  const hfx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'hovers.json'), 'utf8'))
    : realExtra?.hovers ? { trust: { sessions: { real: { tip: realExtra.hovers.trust } } } } : null
  const camel = (k) => k.replace(/_([a-z])/g, (_, ch) => ch.toUpperCase())
  const rotOf = (w) => w && Object.fromEntries(Object.entries(w).map(([k, v]) => [camel(k), v === null && k !== 'gps_lag_s' ? NaN : v]))
  const firstDiff = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return `at char ${i}: web "${a.slice(i, i + 60)}" ≠ desktop "${b.slice(i, i + 60)}"` }
  let n = 0, chars = 0
  const total = Object.keys(hfx?.trust?.sessions ?? {}).length + (hfx?.trust?.cases ?? []).length
  for (const [name, want] of Object.entries(hfx?.trust?.sessions ?? {})) {
    const s = statsSeen.get(name)
    if (!s) { if (oi < 0) fail(`hovers: no session for ${name}`); continue }
    const gyroless = oi < 0 && !fixture.cases.find((c) => c.name === name)?.raw?.imu
    const w = gyroless ? want.noGyro : want.tip
    const got = trustHover(s.stats?.trustTip ?? [])
    if (got !== w) fail(`hover DATA TRUST ${name}: ${firstDiff(got, w)}`)
    else { n++; chars += w.length }
  }
  for (const c of hfx?.trust?.cases ?? []) {
    const i = c.input
    const q = i.quality && { ...i.quality, inLaps: i.quality.inLaps ? [0, 0] : null, moving: 0, rejected: 0, spacingS: 0.1 }
    const got = trustHover(trustTips({ quality: q ?? undefined, sync: i.sync ? {} : undefined, strip: i.strip ? {} : undefined,
      axis: i.axis && { ...i.axis, tiltDeg: i.axis.tiltDeg ?? NaN }, coverage: i.coverage, cross: i.cross, rotation: rotOf(i.rotation), device: i.device }))
    if (got !== c.want) fail(`hover DATA TRUST case "${c.name}": ${firstDiff(got, c.want)}`)
    else { n++; chars += c.want.length }
  }
  // WEB-76 area 2: the tables' and sections' explanations by data-hover key (TABLE_TIP; PER LAP
  // through lapTableHover on the session's own g), and PER LAP's provenance forms on a patched view.
  const { TABLE_TIP, lapTableHover } = await import('./statsHovers.ts')
  const tfx = oi < 0 ? hfx?.tables : realExtra?.hovers?.tables ? { sessions: { real: realExtra.hovers.tables } } : null
  let tn = 0, tt = 0
  for (const [name, want] of Object.entries(tfx?.sessions ?? {})) {
    const s = statsSeen.get(name)
    if (!s) { if (oi < 0) fail(`hovers: no session for ${name}`); continue }
    for (const [key, w] of Object.entries(want)) {
      tt++
      const got = key === 'perlap' ? lapTableHover(s.g) : TABLE_TIP[key]
      if (got !== w) fail(`hover ${key} ${name}: ${got === undefined ? 'no web hover' : firstDiff(got, w)}`)
      else { tn++; chars += w.length }
    }
  }
  for (const c of tfx?.perLapCases ?? []) {
    tt++
    const got = lapTableHover(c.g)
    if (got !== c.want) fail(`hover perlap case "${c.name}": ${firstDiff(got, c.want)}`)
    else { tn++; chars += c.want.length }
  }
  if (tfx) console.log(`hovers: tables' explanations ${tn} of ${tt} string-equal (${Object.keys(tfx.sessions ?? {}).length} sessions × ` +
    `${Object.keys(Object.values(tfx.sessions ?? {})[0] ?? {}).length} keys; ${(tfx.perLapCases ?? []).length} PER LAP provenance cases)`)
  if (hfx) console.log(`hovers: DATA TRUST tooltip ${n} of ${total} string-equal (${Object.keys(hfx.trust?.sessions ?? {}).join(', ')}; ` +
    `${(hfx.trust?.cases ?? []).length} patched-card cases; ${chars} chars)`)
}

// WEB-77 area 3: the tiles' and charts' hovers (statsHoverTiles.ts) by data-hover key, against the
// real StatsView's toolTip() — every synthetic session (each key a tile caption the web prints, or a
// chart), the provenance forms on a patched view, and seeded primitives (dump_tiles' own, PACE's
// shortfall runs, the targets' provisional / degraded mute) through statsTiles and paceTable.
{
  const { tileHover, chartHover } = await import('./statsHoverTiles.ts')
  const { statsTiles } = await import('./statsTiles.ts')
  const { paceTable } = await import('./statsPace.ts')
  const fx3 = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'hovers.json'), 'utf8')).tiles
    : realExtra?.hovers?.tiles ? { sessions: { real: realExtra.hovers.tiles } } : null
  const str = (w) => (fx3.strings ? fx3.strings[w] : w)
  const hov = (key, s) => (key.startsWith('tile:') ? tileHover(key.slice(5), s) : chartHover(key, s)) ?? ''
  const firstDiff = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return `at char ${i}: web "${a.slice(i, i + 60)}" ≠ desktop "${b.slice(i, i + 60)}"` }
  let n = 0, total = 0, chars = 0
  const each = (label, want, s) => {
    for (const [key, w0] of Object.entries(want)) {
      const w = str(w0), got = hov(key, s)
      total++
      if (got !== w) fail(`hover ${key} ${label}: ${firstDiff(got, w)}`)
      else { n++; chars += w.length }
    }
  }
  for (const [name, want] of Object.entries(fx3?.sessions ?? {})) {
    const s = statsSeen.get(name)
    if (!s) { if (oi < 0) fail(`hovers: no session for ${name}`); continue }
    // each tile key is a caption the page prints, so the hover is reachable
    const st = s.stats ?? {}
    const shown = new Set([...[st.tiles?.session, st.tiles?.speed, st.tiles?.driving].flatMap((g) => g?.tiles ?? []),
      ...(st.pace?.rows ?? []), ...(st.idealLap?.tiles ?? [])].map((t) => `tile:${t.caption}`))
    for (const key of Object.keys(want)) if (key.startsWith('tile:') && !shown.has(key)) fail(`hover ${key} ${name}: the web prints no such tile`)
    each(name, want, s)
  }
  for (const c of fx3?.provCases ?? []) {
    each(`case "${c.name}"`, c.want, { g: c.g, laps: [], track: { provisional: false },
      stats: { tiles: { driving: { heading: c.lack ? 'DRIVING · needs 1 clean lap' : 'DRIVING' } } } })
  }
  const tilesIn = oi < 0 ? new Map(JSON.parse(readFileSync(join(here, 'fixtures', 'tiles.json'), 'utf8')).seeded.map((c) => [c.name, c.input])) : new Map()
  for (const c of fx3?.seeded ?? []) {
    const p = c.input ?? tilesIn.get(c.name), by = new Map(p.laps.map((l) => [l.id, l]))
    const F = (a) => Float64Array.from(a)
    const tiles = statsTiles({
      valid: p.valid, clean: p.clean, excluded: p.excluded, warned: new Set(p.warned), best: null, wallMs: p.wallMs,
      trace: { t: F(p.trace.t), x: F(p.trace.x), y: F(p.trace.y), speed: F(p.trace.speed) },
      lapTime: (i) => by.get(i).time, start: (i) => by.get(i).window[0],
      arrays: (i) => ({ d: F(by.get(i).d), v: F(by.get(i).v), elapsed: F(by.get(i).elapsed) }),
      channel: (i) => (p.g ? { events: Array(by.get(i).brakeN).fill({}), on: new Float64Array(0), coasts: by.get(i).coasts.map((d) => ({ duration: d })) } : undefined),
      brakeTime: (i) => by.get(i).brakeS,
      g: p.g ? { t: F(p.g.t), lat: F(p.g.lat), long: F(p.g.long) } : null,
    })
    if (c.muteText) tiles.tip.mute = c.muteText
    const laps = p.valid.map((i) => ({ n: i + 1, timeS: by.get(i).time, clean: p.clean.includes(i) }))
    each(`seeded "${c.name}"`, c.want, { g: p.g ? { source: 'accl' } : null, laps, track: { provisional: c.mute === 'provisional' },
      timing: { media: c.estimated }, stats: { tiles, pace: paceTable(laps, c.rolling, c.estimated) } })
  }
  if (fx3) console.log(`hovers: tiles and charts ${n} of ${total} string-equal (${Object.keys(fx3.sessions ?? {}).length} sessions; ` +
    `${(fx3.provCases ?? []).length} provenance cases; ${(fx3.seeded ?? []).length} seeded; ${chars} chars)`)
}

// WEB-79: the per-cell hovers (statsHoverCells.ts) — EVERY body cell of PER LAP, CORNERS BY LAP,
// STINTS and the IDEAL LAP rows on every synthetic session, against the real StatsView's item
// toolTip() ("" where an item has none), the web's own rows (each table's row count held equal
// first); then the branches the sessions miss: every ⚠ kind, provisional timing and a degraded clock
// on the "known" session's cells, a seeded corner grid (gridCols over its matrix) and seeded runs.
{
  let { cellHover } = await import('./statsHoverCells.ts')
  const moreRows = { sectors: 1, splits: 1, corners: 1, braking: 1, straights: 1 }
  const { gridCols } = await import('./statsTables.ts')
  const fx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'hovers.json'), 'utf8')).cells
    : realExtra?.hovers?.cells ? { sessions: { real: realExtra.hovers.cells }, ...(realExtra.hovers.sectors ? { sectors: { real: realExtra.hovers.sectors } } : {}) } : null
  const str = (w) => (fx.strings ? fx.strings[w] : w)
  const firstDiff = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return `at char ${i}: web "${a.slice(i, i + 60)}" ≠ desktop "${b.slice(i, i + 60)}"` }
  const rowsOf = { corners: (st) => st.corners ?? [], braking: (st) => st.braking ?? [], straights: (st) => st.straights?.rows ?? [], perlap: (st) => st.perLap ?? [], bylap: (st) => st.byLap?.rows ?? [], stints: (st) => st.stints?.rows ?? [], ideal: (st) => st.idealLap?.rows ?? [], momentsTable: (st) => st.moments?.rows ?? [] }
  let n = 0, total = 0, chars = 0
  const each = (label, want, s) => {
    for (const [table, rows] of Object.entries(want)) {
      const have = rowsOf[table](s.stats ?? {}).length
      if (have !== rows.length) { fail(`hover cells ${table} ${label}: web ${have} rows, desktop ${rows.length}`); continue }
      rows.forEach((row, r) => row.forEach((w0, c) => {
        const w = str(w0), got = cellHover(table, r, c, s) ?? ''
        total++
        if (got !== w) fail(`hover cell ${table}[${r}][${c}] ${label}: ${firstDiff(got, w)}`)
        else { n++; chars += w.length }
      }))
    }
  }
  const more = await import('./statsHoverMore.ts')
  const { cellHover: cellHover1 } = await import('./statsHoverCells.ts')
  cellHover = (t, r, c, s) => (t in moreRows ? more.cellHover : cellHover1)(t, r, c, s)
  for (const [name, want] of Object.entries(fx?.sessions ?? {})) {
    const s = statsSeen.get(name)
    if (!s) { if (oi < 0) fail(`hovers: no session for ${name}`); continue }
    each(name, want, s)
  }
  // MOMENTS: the heading's hover per session, then seeded moments through the web's momentsView
  const { momentsHead } = await import('./statsHoverCells.ts')
  const { momentsView } = await import('./statsMoments.ts')
  const head = (label, s, w) => {
    const got = momentsHead(s) ?? ''
    total++
    if (got !== w) fail(`hover MOMENTS heading ${label}: ${firstDiff(got, w)}`)
    else { n++; chars += w.length }
  }
  for (const [name, w] of Object.entries(fx?.heads ?? {})) { const s = statsSeen.get(name); if (s) head(name, s, w) }
  for (const c of fx?.moments ?? []) {
    const moments = momentsView(new Map(c.times), null, c.best, c.provisional, false) ?? undefined
    const s = { track: { provisional: c.provisional }, stats: { moments } }
    head(`case "${c.name}"`, s, c.head)
    each(`case "${c.name}"`, c.want, s)
  }
  const known = statsSeen.get('known')
  for (const c of fx?.cases ?? []) {
    const i = c.input, st = known?.stats ?? {}
    let s
    if (i.matrix) {
      const rows = i.texts.map((t, r) => ({ n: i.matrix.ids[r] + 1, cells: t, heat: i.heat[r], muted: i.muted[r] }))
      s = { track: { provisional: false }, stats: { byLap: { columns: i.columns, rows }, cellTip: { warn: [], grid: gridCols(i.matrix, i.columns.length - 2) } } }
    } else if (i.crn || i.str) {
      s = { track: { provisional: false }, stats: { corners: i.corners ?? [], ...(i.straights ? { straights: { rows: i.straights } } : {}),
        cellTip: { warn: [], grid: null, crn: i.crn, str: i.str } } }
    } else if (i.runs) {
      s = { track: { provisional: false }, stats: { stints: { rows: i.runs.map((x, k) => ({ first: x.first, last: x.last, span: x.span, cells: [`R${k + 1}`, String(x.n)] })) } } }
    } else {
      // the session's own rows with the case's ⚠ marks, provisional line or degraded clock
      const perLap = (st.perLap ?? []).map((r, k) => ({ ...r, cells: [i.lapText[k] ?? r.cells[0], ...r.cells.slice(1)] }))
      s = { ...known, track: { ...known.track, provisional: !!i.provisional },
        stats: { ...st, perLap, tiles: { ...st.tiles, tip: { ...st.tiles?.tip, mute: i.mute } }, cellTip: { ...st.cellTip, warn: i.warn ?? st.cellTip?.warn ?? [] } } }
      if (!c.want.bylap.length) s.stats.byLap = undefined
    }
    each(`case "${c.name}"`, c.want, s)
  }
  // WEB-80: SECTORS and SPLITS on every session's five line sets (the worker's sectors(lines), as
  // the sectors gate runs them), then laps timed as measured (the case's lap numbers as `asm`).
  rowsOf.sectors = (st) => st.sectors ?? []
  rowsOf.splits = (st) => st.splits?.rows ?? []
  let nSets = 0
  const sectorSet = (name, c, asm) => {
    const a = analysisSeen.get(name)
    if (!a?.sectors) { fail(`hover cells: no sectors for ${name}`); return }
    const t = a.sectors(c.lines)
    const splits = t.splits && asm ? { ...t.splits, tip: { ...t.splits.tip, asm } } : t.splits ?? undefined
    each(`${name} "${c.label}"${asm ? ` (${c.name})` : ''}`, c.want, { track: { provisional: false }, stats: { sectors: t.sectors ?? undefined, splits } })
    nSets++
  }
  for (const [name, sets] of Object.entries(fx?.sectors ?? {})) for (const c of sets) sectorSet(name, c, null)
  for (const c of fx?.sectorCases ?? []) sectorSet('known', c, c.asm)
  if (fx) console.log(`hovers: cells ${n} of ${total} string-equal (${Object.keys(fx.sessions ?? {}).length} sessions × ` +
    `${Object.keys(rowsOf).join(', ')}, MOMENTS heading; ${(fx.cases ?? []).length + (fx.moments ?? []).length} cases; ` +
    `${nSets} sector line sets; ${chars} chars)`)
}

// WEB-82: the GPS quality bar under the seek bar (fixtures/stats.json qbar + qbarCases, dump_gmeter.qbar_of):
// the desktop's video_view._QualityStrip.runs() and describe_at() run on the real strip, against the
// web's video/qualityBar.ts runs() and video/qualityTip.ts describeAt() / restTip(). On the four
// sessions the web's OWN holed strip (Session.stats.qbar, from the worker) must equal the desktop's
// Session.quality_timeline cell for cell, and the bar's range the desktop's (0 … the chapters' end);
// on the seeded strips the cells are the desktop's. Segments [x, width, class] equal at three travel
// widths; the hover string-equal at every run edge and every 23rd pixel of the 300 px bar; the resting tooltip equal.
const qbarCheck = async () => {
  const { runs } = await import('../video/qualityBar.ts')
  const { describeAt, restTip } = await import('../video/qualityTip.ts')
  let nSeg = 0, nTip = 0, nCase = 0
  const barOf = (w) => ({ cellS: w.cellS, cls: Int8Array.from(w.cls), n: Int32Array.from(w.n), drop: Int32Array.from(w.drop),
    dop: Float64Array.from(w.dop, (v) => v ?? NaN), reports: w.reports, summary: w.summary })
  const one = (name, bar, want) => {
    const bad = []
    if (restTip(bar) !== want.rest) bad.push(`rest tooltip ${JSON.stringify(restTip(bar))} ≠ ${JSON.stringify(want.rest)}`)
    for (const [w, ww] of Object.entries(want.widths)) {
      const got = runs(bar.cls, bar.cellS, want.t0, want.t1, Number(w))
      if (JSON.stringify(got) !== JSON.stringify(ww.runs)) bad.push(`${w} px: runs ${JSON.stringify(got).slice(0, 200)} ≠ ${JSON.stringify(ww.runs).slice(0, 200)}`)
      else nSeg += got.length
      for (const [x, text] of ww.hover) {
        const g = describeAt(bar, want.t0, want.t1, Number(w), x)
        if (g !== text) { bad.push(`${w} px, x ${x}: hover ${JSON.stringify(g)} ≠ ${JSON.stringify(text)}`); break }
        nTip++
      }
    }
    if (bad.length) fail(`quality bar "${name}": ${bad.slice(0, 4).join('; ')}`)
    else nCase++
  }
  return { one, session: (name, want) => {
    const s = statsSeen.get(name), q = s?.stats?.qbar
    if (!q) { fail(`quality bar "${name}": no Session.stats.qbar on the web`); return }
    const st = s.raw.chapterMediaStartS, d = s.raw.chapterDurationS
    let end = 0
    for (let k = 0; k < st.length; k++) end = Math.max(end, st[k] + d[k])
    if (Math.abs(end - want.t1) > 1e-6) fail(`quality bar "${name}": the bar spans 0…${end} s, desktop 0…${want.t1} s`)
    if (JSON.stringify([...q.cls]) !== JSON.stringify(want.cls) || q.cellS !== want.cellS || q.summary !== want.summary)
      fail(`quality bar "${name}": the web's holed strip differs from Session.quality_timeline (${q.cls.length} vs ${want.cls.length} cells, "${q.summary}" vs "${want.summary}")`)
    else one(name, q, want)
  }, barOf, counts: () => ({ nSeg, nTip, nCase }) }
}
if (!realExtra) {
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'stats.json'), 'utf8'))
  const { one, session, barOf, counts } = await qbarCheck()
  for (const [name, want] of Object.entries(fx.qbar ?? {})) session(name, want)
  for (const c of fx.qbarCases ?? []) one(c.name, barOf(c), c)
  const { nSeg, nTip, nCase } = counts()
  const total = Object.keys(fx.qbar ?? {}).length + (fx.qbarCases ?? []).length
  if (total) console.log(`quality bar: ${nCase} of ${total} strips equal (${Object.keys(fx.qbar ?? {}).length} sessions with the web's own holed cells, ` +
    `${(fx.qbarCases ?? []).length} seeded): ${nSeg} segments × [x, width, class] at ${Object.keys((fx.qbarCases ?? [])[0]?.widths ?? {}).join('/')} px, ${nTip} hovers and the resting tooltips string-equal`)
}

// WEB-85: the lap ruler on the seek bar (fixtures/stats.json ruler + rulerCases, dump_gmeter.ruler_of): the
// desktop's CentralView._push_lap_ruler, VideoView._apply_lap_ticks and _LapRulerSlider.tick_plan /
// mark_plan / _refresh_tooltip / segment_at, run on the real code, against the web's video/lapRuler.ts.
// On the four sessions the web's OWN laps (rulerLaps: windows in chained media ms, ★, hover lines) must
// equal the desktop's segments; on the seeded rulers the segments are the desktop's. At three travel
// widths: the step, the minor and major ticks, the bracketable gate, the bracket at the playhead in the
// middle and on the start of every lap and at both ends, the ★ xs, the resting tooltip; the hover at
// every 23rd pixel of the 300 px bar.
const rulerCheck = async () => {
  const R = await import('../video/lapRuler.ts')
  let nCase = 0, nTick = 0, nBr = 0, nTip = 0
  const nMark = {}
  const one = (name, laps, want) => {
    const bad = []
    const ticks = want.comparing ? [] : [...new Set(laps.flatMap((l) => [l[0], l[1]]))].sort((a, b) => a - b)
    const shown = want.comparing ? [] : laps
    const note = want.comparing ? R.COMPARE_NOTE : ''
    for (const [w, ww] of Object.entries(want.widths)) {
      const span = Number(w), xs = R.tickXs(ticks, 0, want.hi, span)
      const p = R.plan(xs, want.handle, R.xFor(0, want.hi, span, 0))
      const got = { step: p.step, minor: p.minor, major: p.major, bracketable: p.bracketable }
      const exp = { step: ww.step, minor: ww.minor, major: ww.major, bracketable: ww.bracketable }
      if (JSON.stringify(got) !== JSON.stringify(exp)) bad.push(`${w} px: plan ${JSON.stringify(got).slice(0, 160)} ≠ ${JSON.stringify(exp).slice(0, 160)}`)
      else nTick += p.minor.length + p.major.length
      for (const [v, cur] of ww.current) {
        const c = R.plan(xs, want.handle, R.xFor(0, want.hi, span, v)).current
        if (JSON.stringify(c) !== JSON.stringify(cur)) { bad.push(`${w} px, playhead ${v} ms: bracket ${JSON.stringify(c)} ≠ ${JSON.stringify(cur)}`); break }
        nBr++
      }
      // WEB-90: the ▼ and its reduced tick too, on the desktop's mark-font metrics (want.font)
      const marks = R.markPlan(shown, 0, want.hi, span, want.font)
      if (JSON.stringify(marks) !== JSON.stringify(ww.marks)) bad.push(`${w} px: marks ${JSON.stringify(marks)} ≠ ${JSON.stringify(ww.marks)}`)
      else for (const [, g] of marks) nMark[g] = (nMark[g] ?? 0) + 1
      const rest = R.restTip(note, ticks.length > 0, p)
      if (rest !== ww.rest) bad.push(`${w} px: rest ${JSON.stringify(rest)} ≠ ${JSON.stringify(ww.rest)}`)
      for (const [x, text] of ww.hover) {
        const seg = R.segmentAt(shown, 0, want.hi, span, x), g = seg ? `${seg[3]}\n${rest}` : rest
        if (g !== text) { bad.push(`${w} px, x ${x}: hover ${JSON.stringify(g)} ≠ ${JSON.stringify(text)}`); break }
        nTip++
      }
    }
    if (bad.length) fail(`lap ruler "${name}": ${bad.slice(0, 4).join('; ')}`)
    else nCase++
  }
  return { one, R, session: (name, want) => {
    const s = statsSeen.get(name)
    if (!s) { fail(`lap ruler "${name}": no web session`); return }
    const laps = R.rulerLaps(s)
    if (JSON.stringify(laps) !== JSON.stringify(want.segments)) {
      fail(`lap ruler "${name}": the web's laps differ from the desktop's segments: ${JSON.stringify(laps).slice(0, 300)} ≠ ${JSON.stringify(want.segments).slice(0, 300)}`)
      return
    }
    one(name, laps, want)
  }, counts: () => ({ nCase, nTick, nBr, nTip, nMark }) }
}
if (!realExtra) {
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'stats.json'), 'utf8'))
  const { one, session, counts } = await rulerCheck()
  for (const [name, want] of Object.entries(fx.ruler ?? {})) session(name, want)
  for (const c of fx.rulerCases ?? []) one(c.name, c.segments, c)
  const { nCase, nTick, nBr, nTip, nMark } = counts()
  const total = Object.keys(fx.ruler ?? {}).length + (fx.rulerCases ?? []).length
  if (total) console.log(`lap ruler: ${nCase} of ${total} rulers equal (${Object.keys(fx.ruler ?? {}).length} sessions with the web's own laps, ` +
    `${(fx.rulerCases ?? []).length} seeded) at ${Object.keys((fx.rulerCases ?? [])[0]?.widths ?? {}).join('/')} px: ${nTick} ticks, ${nBr} brackets, ${nTip} hovers, the resting tooltips and the marks equal (${Object.entries(nMark).map(([g, k]) => `${k} ${g}`).join(', ')})`)
  else fail('lap ruler: no fixture (dump_gmeter.py --stats)')
}
if (realExtra?.ruler) {
  const { session, counts } = await rulerCheck()
  const before = failures
  session('real', realExtra.ruler)
  const { nTick, nBr, nTip } = counts()
  console.log(`lap ruler (real): ${realExtra.ruler.segments.length} laps; ${nTick} ticks, ${nBr} brackets, ${nTip} hovers${failures > before ? ' — NOT EQUAL' : ' equal'}`)
}

// WEB-84: the quality bar on the recording you name (dump_oracle.py --real real_extra.qbar): the web's
// own holed strip from the real files against Session.quality_timeline, the range, the segments at
// three widths, the hovers and the resting tooltip — the synthetic block's checks, on real data.
if (realExtra?.qbar) {
  const { session, counts } = await qbarCheck()
  const before = failures
  session('real', realExtra.qbar)
  const { nSeg, nTip, nCase } = counts()
  console.log(`quality bar (real): ${nCase} of 1 strips equal, ${realExtra.qbar.cls.length} cells; ${nSeg} segments × [x, width, class] at ` +
    `${Object.keys(realExtra.qbar.widths).join('/')} px, ${nTip} hovers and the resting tooltip string-equal${failures > before ? ' — NOT EQUAL' : ''}`)
}

// WEB-113: the derived marks, the band over the seek bar and the , / . jumps (fixtures/marks.json,
// dump_marks.py: the desktop's Session.auto_marks, _MarksBand.runs / describe_at / _refresh_tooltip, the
// Marks page's line on the runs too short to mark, StudioWindow._jump_to_mark), against marks.ts and
// video/marksBand.ts. On the sessions the web's OWN marks (Session.stats.marks, from the worker); on the
// seeded ones autoMarks() over the same strip, laps and exclusions. Kind, colour and words identical, times
// within 1e-6 s; the ink [x, width, mark] at three widths over the whole bar and over a lap's window; the
// hovers; every jump's target and status line. A --real oracle carries its own.
const marksFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'marks.json'), 'utf8')) : realExtra?.marks ? { sessions: { real: realExtra.marks } } : null
if (marksFx) {
  const B = await import(pathToFileURL(join(web, 'src', 'video', 'marksBand.ts')).href)
  const { autoMarks } = await import(pathToFileURL(join(here, 'marks.ts')).href)
  const KIND = ['degraded', 'dropout', 'excluded'], count = { cases: 0, marks: 0, short: 0, ink: 0, hovers: 0, jumps: 0 }
  const one = (name, got, want) => {
    const bad = [], same = (what, a, b) => JSON.stringify(a) === JSON.stringify(b) || (bad.push(`${what}: web ${JSON.stringify(a)?.slice(0, 220)} ≠ desktop ${JSON.stringify(b)?.slice(0, 220)}`), false)
    if (!got) { fail(`marks "${name}": no Session.stats.marks on the web`); return }
    const { list } = got
    same('runs too short', [got.short, got.short ? B.shortNote(got.short) : ''], [want.short, want.shortNote])
    same('marks', list.map((m) => [KIND[m[0]], m[0] === 0 && m[3][0] === 2 ? 'warn' : 'bad', B.line(m).replace(/^.*? · /, '')]), want.marks.map(([k, , , c, w]) => [k, c, w]))
    list.forEach((m, k) => { for (const e of [1, 2]) if (!(Math.abs(m[e] - want.marks[k]?.[e]) <= 1e-6)) bad.push(`mark ${k}: ${m[e]} s, desktop ${want.marks[k]?.[e]} s`) })
    same('resting text', B.restTip({ list, short: 0 }), want.rest)
    for (const b of want.bands) for (const [w, ww] of Object.entries(b.widths)) {
      const ink = B.runs(list, b.t0, b.t1, Number(w))
      if (same(`${w} px over ${b.t0}…${b.t1}`, ink, ww.runs)) count.ink += ink.length
      for (const [x, text] of ww.hover) if (same(`hover at ${x} of ${w} px over ${b.t0}…${b.t1}`, B.describeAt(list, ink, x), text)) count.hovers++
    }
    for (const [t, dir, to, said] of want.jumps) {
      const m = B.neighbour(list, t, dir)
      if (!(m ? to !== null && Math.abs(m[1] - to) <= 1e-6 : to === null)) bad.push(`${dir > 0 ? '.' : ','} at ${t} s: to ${m?.[1] ?? 'nowhere'}, desktop ${to ?? 'nowhere'}`)
      else if (same(`status at ${t} s`, m ? B.line(m, true) : dir > 0 ? 'no more marks ahead' : 'no marks before here', said)) count.jumps++
    }
    if (bad.length) { fail(`marks "${name}": ${bad.slice(0, 4).join('; ')}`); return }
    count.cases++; count.marks += list.length; count.short += got.short
  }
  for (const [name, want] of Object.entries(marksFx.sessions)) one(name, statsSeen.get(name)?.stats?.marks, want)
  for (const { name, input: c, want } of marksFx.seeded ?? []) one(name, autoMarks({ cls: Int8Array.from(c.cls), cellS: c.cellS },
    c.laps.map(([i, from, to, spans]) => ({ i, from, to, spans })), c.excluded.map(([, from, to, why]) => ({ from, to, why })), (t) => t + c.lag), want)
  const total = Object.keys(marksFx.sessions).length + (marksFx.seeded ?? []).length
  console.log(`marks: ${count.cases} of ${total} cases equal (${Object.keys(marksFx.sessions).length} sessions with the web's own marks): ${count.marks} marks and ` +
    `${count.short} runs too short, ${count.ink} pieces of ink, ${count.hovers} hovers, ${count.jumps} jumps with their status lines`)
}

// WEB-161: the driver's own marks (fixtures/own_marks.json, dump_own_marks.py: the desktop's studio.marks, its MarksPanel and
// MarkDialog offscreen, _MarksBand, _jump_to_mark and _on_mark_extend) against ownMarks.ts and video/marksBand.ts: what the
// store holds read back, a new mark, the anchors, his and the derived ones merged, the band with its ink and hovers, every
// jump, the page's rows with their hovers, filters, searches and orders, what Extend says, and each mark's lap.
if (oi < 0) {
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'own_marks.json'), 'utf8')), S = fx.seeded
  const B = await import(pathToFileURL(join(web, 'src', 'video', 'marksBand.ts')).href), O = await import(pathToFileURL(join(here, 'ownMarks.ts')).href)
  const bad = [], n = { anchors: 0, records: 0, rows: 0, views: 0, ink: 0, hovers: 0, jumps: 0, extends: 0, laps: 0 }
  const same = (what, a, b, k, by = 1) => { if (JSON.stringify(a) === JSON.stringify(b)) n[k] += by; else bad.push(`${what}: web ${JSON.stringify(a)?.slice(0, 260)} ≠ desktop ${JSON.stringify(b)?.slice(0, 260)}`) }
  const starts = S.chapters.map((_, k) => S.chapters.slice(0, k).reduce((a, [, d]) => a + d, 0)), clock = { stems: S.chapters.map(([c]) => c), starts, durs: S.chapters.map(([, d]) => d) }
  for (const [t, c, l] of S.anchors) { const [wc, wl] = O.anchor(clock, t); same(`anchor of ${t}`, [wc, Math.abs(wl - l) < 1e-9], [c, true], 'anchors') }
  for (const [raw, want] of S.raw) same(`record ${raw.id}`, O.normMark(raw), want, 'records')
  for (const want of S.new) {
    const m = O.newMark(want.chapter, want.t, want.type)
    same(`a new ${want.type}`, [/^[0-9a-f]{12}$/.test(m.id), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(m.created), { ...m, id: '', created: '' }], [true, true, want], 'records')
  }
  same('types', O.TYPES.map((t) => [t, O.cap(t)]), S.dialog.types, 'records')
  same('colours', O.COLOURS.map((c) => [c, O.cap(c)]), S.dialog.colours, 'records')
  for (const [type, colour, to, want] of S.dialog.turns) same(`${type} in ${colour} to ${to}`, colour === O.typeColour(type) ? O.typeColour(to) : colour, want, 'records')
  // the desktop's derived marks as the web's tuples, off their own words
  const autos = (c) => c.merged.filter(([id]) => id === null).map(([, type, t, end, , , , note]) => (type === 'dropout' ? [1, t, end, parseFloat(note)] : [2, t, end, note.replace('lap left out of the times — ', '')]))
  for (const [name, c] of Object.entries(S.cases)) {
    const mine = name === 'derived only' ? [] : S.stored, { list, off } = O.merged(autos(c), mine, clock), all = [...list, ...off]
    same(`${name}: merged`, all.map((m, k) => (k < list.length ? [m[0] === 3 ? m[3].id : null, m[1], m[0] === 3 && m[3].t_end === null ? null : m[2]] : [m.id, null, null])), c.merged.map(([id, , t, end]) => [id, t, end]), 'rows', all.length)
    same(`${name}: resting text`, B.restTip({ list, short: 0 }), c.rest, 'rows', 0)
    for (const [t, dir, k] of c.near) { const m = B.neighbour(list, t, dir); same(`${name}: neighbour of ${t}`, m ? all.indexOf(m) : null, k, 'jumps') }
    for (const [t, dir, to, said] of c.jumps) { const m = B.neighbour(list, t, dir); same(`${name}: jump from ${t}`, [m?.[1] ?? null, m ? B.line(m, true) : dir > 0 ? 'no more marks ahead' : 'no marks before here'], [to, said], 'jumps') }
    for (const b of c.bands) for (const [w, ww] of Object.entries(b.widths)) {
      const ink = B.runs(list, b.t0, b.t1, Number(w))
      same(`${name}: ${w} px over ${b.t0}…${b.t1}`, ink, ww.runs, 'ink', ink.length)
      for (const [x, text] of ww.hover) same(`${name}: hover at ${x}`, B.describeAt(list, ink, x), text, 'hovers')
    }
    // the page; the seeded recording has no laps, so a derived mark's lap is the one of its fixture (the sessions below have the web's own)
    const P = c.panel, rows = O.rowsOf([], { list, off }, B.words), at = (r) => rows.indexOf(r)
    rows.forEach((r, k) => { if (c.merged[k][8] !== null) { r.lap = c.merged[k][8] + 1; r.cells[1] = String(r.lap) } })
    rows.forEach((r, k) => same(`${name}: row ${k}`, [r.cells, r.tip, r.colour], P.cells[k], 'rows'))
    same(`${name}: buttons`, rows.map((r) => [!!r.own, !!r.own && !!r.mark, !!r.own]), P.allow, 'rows', 0)
    same(`${name}: headers`, [O.HEADERS, O.FILTERS], [P.headers, P.filters], 'views')
    same(`${name}: opens on`, O.sorted(rows, 0, true).map(at), P.first, 'views')
    for (const [f, needle, want] of P.views) { const got = O.shown(rows, f, needle).map(at); same(`${name}: ${f} "${needle}"`, got.length ? got : null, want, 'views') }
    // its Lap column sorts the digits as text; the web's by number (WEB-161.23)
    for (const [col, down, want] of P.sorts) if (col !== 1) same(`${name}: by ${P.headers[col]} ${down ? 'down' : 'up'}`, O.sorted(rows, col, !!down).map(at), want, 'views')
  }
  for (const [id, t, said, end] of S.extends) { const m = S.stored.find((x) => x.id === id), [text, e] = O.extended(clock, m, t); same(`extend ${id} to ${t}`, [text, e === null ? null : +e.toFixed(6)], [said, end === null ? null : +end.toFixed(6)], 'extends') }
  for (const [name, want] of Object.entries(fx.sessions)) {
    const s = statsSeen.get(name)
    if (!s) { bad.push(`${name}: not seen`); continue }
    for (const [t, lap] of want.own) same(`${name}: the lap at ${t} s`, O.lapOf(s.laps, [3, t, t, {}]), lap, 'laps')
    s.stats.marks.list.forEach((m, k) => same(`${name}: mark ${k}'s lap`, O.lapOf(s.laps, m), want.auto[k], 'laps'))
  }
  if (bad.length) fail(`own marks: ${bad.length}: ${bad.slice(0, 6).join('; ')}`)
  console.log(`own marks: ${n.records} records and choices, ${n.anchors} anchors, ${n.rows} rows, ${n.views} filters and orders, ${n.ink} pieces of ink, ${n.hovers} hovers, ${n.jumps} jumps, ${n.extends} extensions, ${n.laps} laps${bad.length ? ' — NOT EQUAL' : ' equal'}`)
}

// WEB-88: the copied stats summary (fixtures/report.json, dump_report.py: the desktop's real
// export_data.stats_summary_text, never the clipboard) — every synthetic session through
// report.reportInput on the web's own Session (its loaded chapters' names from the dump: the title
// is built from them, as the desktop builds it), then seeded inputs over dump_tiles.py's primitives
// for the branches the sessions do not reach; compared line by line, in UTC (the date and "on track").
// A --real oracle carries its own (dump_report.real_of), with no seeded cases.
const reportFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'report.json'), 'utf8')) : realExtra?.report
if (reportFx) {
  const R = await import(pathToFileURL(join(here, 'report.ts')).href)
  const { statsTiles } = await import(pathToFileURL(join(here, 'statsTiles.ts')).href)
  const { paceTable, exclusionSummary } = await import(pathToFileURL(join(here, 'statsPace.ts')).href)
  let lines = 0, cases = 0
  const cmp = (where, got, want) => {
    cases++
    if (want === null || got === null) {
      if (got !== want) fail(`report ${where}: web ${got === null ? 'copies nothing' : 'copies a summary'}, desktop ${want === null ? 'copies nothing' : 'copies one'}`)
      else console.log(`report ${where}: nothing copied, as on the desktop (no valid lap)`)
      return
    }
    const g = got.split('\n'), w = want.split('\n')
    const bad = w.flatMap((l, k) => (g[k] === l ? [] : [`line ${k + 1}: web ${JSON.stringify(g[k])} ≠ desktop ${JSON.stringify(l)}`]))
    if (g.length !== w.length) bad.push(`${g.length} lines, desktop ${w.length}`)
    lines += w.length
    if (bad.length) fail(`report ${where}: ${bad.slice(0, 4).join('; ')}`)
    else console.log(`report ${where}: ${w.length} lines string-equal`)
  }
  for (const [name, c] of Object.entries(reportFx.sessions)) {
    const s = statsSeen.get(name)
    if (!s) { fail(`report: no session for ${name}`); continue }
    const i = R.reportInput(s, false)
    cmp(name, i && R.summaryText({ ...i, chapters: c.chapters }), c.want)
  }
  const prims = oi < 0 ? new Map(JSON.parse(readFileSync(join(here, 'fixtures', 'tiles.json'), 'utf8')).seeded.map((c) => [c.name, c.input])) : new Map()
  for (const c of reportFx.seeded ?? []) {
    const p = prims.get(c.tiles), x = c.extra, by = new Map(p.laps.map((l) => [l.id, l]))
    const F = (a) => Float64Array.from(a)
    const tiles = statsTiles({
      valid: p.valid, clean: p.clean, excluded: p.excluded, warned: new Set(p.warned), best: null, wallMs: p.wallMs,
      trace: { t: F(p.trace.t), x: F(p.trace.x), y: F(p.trace.y), speed: F(p.trace.speed) },
      lapTime: (i) => by.get(i).time, start: (i) => by.get(i).window[0],
      arrays: (i) => ({ d: F(by.get(i).d), v: F(by.get(i).v), elapsed: F(by.get(i).elapsed) }),
      channel: (i) => (p.g ? { events: Array(by.get(i).brakeN).fill({}), on: new Float64Array(0), coasts: by.get(i).coasts.map((d) => ({ duration: d })) } : undefined),
      brakeTime: (i) => by.get(i).brakeS,
      g: p.g ? { t: F(p.g.t), lat: F(p.g.lat), long: F(p.g.long) } : null,
    })
    const cleanSet = new Set(p.clean)
    const laps = p.valid.map((i) => ({ n: i + 1, timeS: by.get(i).time, valid: true, clean: cleanSet.has(i) }))
    const kinds = { dropout: 0, offLine: 0, gap: 0 }
    for (const k of Object.values(x.kinds)) kinds[k]++
    const input = {
      chapters: x.chapters, track: x.track, wall: p.wallMs[0], verified: x.verified, timing: x.timing, skipped: x.skipped,
      tiles: { session: tiles.session, speed: tiles.speed, driving: tiles.driving, kept: tiles.tip.kept },
      valid: p.valid.length, excluded: p.excluded, why: exclusionSummary(new Map(x.reasons.map((r, k) => [k, r]))), kinds,
      clean: p.clean.map((i) => ({ id: i, t: by.get(i).time })), rolling: paceTable(laps, x.rolling, x.timing.media).rows[3],
      ideal: null, ...(x.thetaB === null ? {} : { thetaB: x.thetaB }), demo: false,
    }
    cmp(`seeded "${c.name}"`, R.summaryText(input), c.want)
  }
  console.log(`report: ${cases} cases, ${lines} lines compared`)
}

// WEB-90: the slow-lap notes (fixtures/slowlaps.json, dump_slowlaps.py: the desktop's real
// Session.slow_lap_notes on every synthetic session, held at the Laps table's surface; then the real
// story.slow_lap_notes over stats.corner_matrix on seeded inputs for every branch the sessions miss) —
// which laps, the culprit cue, the row text, the text and the rule, string-equal. The sessions' notes
// are the web's own (the late message's stats.slow); the seeded ones go through slowLaps.ts on the
// dump's inputs. A --real oracle carries its own (dump_slowlaps.real_of), with no seeded cases.
const slowFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'slowlaps.json'), 'utf8')) : realExtra?.slowLaps
if (slowFx) {
  const { slowLapNotes } = await import(pathToFileURL(join(here, 'slowLaps.ts')).href)
  const { withScales } = await import(pathToFileURL(join(here, 'statsMoments.ts')).href)
  let strings = 0, notes = 0, cases = 0
  const cmp = (where, got, want) => {
    cases++
    if (!want || !got) {
      if (Boolean(got) !== Boolean(want)) fail(`slow laps ${where}: web ${got ? `${got.notes.length} notes` : 'none'}, desktop ${want ? `${want.notes.length} notes` : 'none'}`)
      return
    }
    const bad = []
    if (got.rule !== want.rule) bad.push(`rule: web ${JSON.stringify(got.rule)} ≠ ${JSON.stringify(want.rule)}`)
    if (got.notes.length !== want.notes.length) bad.push(`laps: web ${got.notes.map((n) => n[0])} ≠ desktop ${want.notes.map((n) => n[0])}`)
    want.notes.forEach((w, k) => w.forEach((v, j) => {
      if (got.notes[k]?.[j] !== v) bad.push(`note ${k} [${j}]: web ${JSON.stringify(got.notes[k]?.[j])} ≠ ${JSON.stringify(v)}`)
    }))
    strings += 1 + 3 * want.notes.length
    notes += want.notes.length
    if (bad.length) fail(`slow laps ${where}: ${bad.slice(0, 4).join('; ')}`)
  }
  for (const [name, want] of Object.entries(slowFx.sessions)) {
    const s = statsSeen.get(name)
    if (!s) { fail(`slow laps: no session for ${name}`); continue }
    cmp(name, s.stats?.slow ?? null, want)
  }
  for (const c of slowFx.seeded ?? []) {
    const m = c.matrix ? withScales(c.matrix, c.matrix.cids) : null
    const got = slowLapNotes(new Map(c.times), m, c.first, new Map(c.leftOut))
    cmp(`seeded "${c.name}"`, got?.notes.length ? got : null, c.want)
  }
  console.log(`slow laps: ${cases} cases (${Object.keys(slowFx.sessions).length} sessions, ${(slowFx.seeded ?? []).length} seeded), ` +
    `${notes} notes, ${strings} strings (lap n, cue, row text, text, rule) compared`)

  // WEB-96: what the desktop's real LapTable widget does with them (slowTips.ts): the Lap and Time
  // cells' hovers with the trust lines, the finder footer and its hover — on the sessions from the
  // web's own stats.slow, on planted notes under every timing verdict and count; where "next ›"
  // lands, press by press; and the clip a cue plays, passClip for every valid lap × corner (within
  // 1e-6 s of CornerModel.pass_clip) and the clip each cued note carries.
  const { passClip, trustLines } = await import(pathToFileURL(join(here, 'slowLaps.ts')).href)
  const T = await import(pathToFileURL(join(here, 'slowTips.ts')).href)
  const Q = await import(pathToFileURL(join(here, 'timing.ts')).href)
  const { lapColumnsOf } = await import(pathToFileURL(join(here, 'delta.ts')).href)
  let tips = 0, tables = 0, clips = 0, worst = 0, landings = 0
  const table = (where, slow, want) => {
    tables++
    const got = { tips: Object.fromEntries((slow?.notes ?? []).map((n) => [n[0], [T.noteTip(slow, n), T.noteTip(slow, n)]])),
      finder: (slow && T.finderText(slow)) || null, finderTip: slow && T.finderText(slow) ? T.finderTip(slow) : null }
    const bad = []
    if (Object.keys(got.tips).join() !== Object.keys(want.tips).join()) bad.push(`laps ${Object.keys(got.tips)} ≠ ${Object.keys(want.tips)}`)
    for (const [n, w] of Object.entries(want.tips)) w.forEach((v, c) => { tips++; if (got.tips[n]?.[c] !== v) bad.push(`lap ${n} ${c ? 'Time' : 'Lap'} cell: web ${JSON.stringify(got.tips[n]?.[c])} ≠ ${JSON.stringify(v)}`) })
    for (const k of ['finder', 'finderTip']) { tips++; if (got[k] !== want[k]) bad.push(`${k}: web ${JSON.stringify(got[k])} ≠ ${JSON.stringify(want[k])}`) }
    if (bad.length) fail(`slow-lap table ${where}: ${bad.slice(0, 3).join('; ')}`)
  }
  const nearClip = (where, got, want) => {
    clips++
    const off = got && want ? Math.max(Math.abs(got[0] - want[0]), Math.abs(got[1] - want[1])) : got || want ? Infinity : 0
    worst = Math.max(worst, off)
    if (!(off <= 1e-6)) fail(`pass clip ${where}: web ${got} ≠ ${want}`)
  }
  for (const [name, want] of Object.entries(slowFx.tables ?? {})) {
    const s = statsSeen.get(name)
    if (s) table(name, s.stats?.slow ?? null, want)
  }
  for (const [name, want] of Object.entries(slowFx.clips ?? {})) {
    const s = statsSeen.get(name)
    if (!s?.corners) { if (want.length) fail(`pass clips: no corners for ${name}`); continue }
    const ca = { list: s.corners.list.map((c) => ({ cid: c.n, enter: c.startDist, exit: c.endDist })), totalRef: s.corners.refDistM,
      aligns: new Map(s.laps.flatMap((l) => (l.warpToBest ? [[l.n - 1, [l.warpToBest.best, l.warpToBest.lap]]] : []))) }
    // seconds from the recording's first lap, off which the media clock is one affine map
    const cols = (id) => { const l = s.laps[id], c = lapColumnsOf(s, l); return { t: c.elapsed.map((v) => v + l.startT), dist: c.dist } }
    const media = (l, t) => (t - l.startT) * (l.endMediaT - l.startMediaT) / (l.endT - l.startT)
    for (const [n, cid, w] of want) {
      const l = s.laps[n - 1], got = passClip(ca, cols, n - 1, cid)
      nearClip(`${name} lap ${n} C${cid}`, got && got.map((t) => media(l, t)), w)
    }
    for (const x of s.stats?.slow?.notes ?? []) {
      const cid = Number(/\d+/.exec(x[1])?.[0]), w = want.find((c) => c[0] === x[0] && c[1] === cid)?.[2] ?? null
      nearClip(`${name} lap ${x[0]}'s cue "${x[1]}"`, x[4] ? x[4].map((t) => t - s.laps[x[0] - 1].startMediaT) : null, w)
    }
  }
  for (const c of slowFx.planted ?? []) {
    const q = { ...c.q, inLaps: c.q.inLaps ? [0, 0] : null, moving: 0, rejected: 0, spacingS: 0.1 }
    const trust = trustLines(!c.verified, Q.degraded(q) ? Q.detail(q) : '')
    table(`planted "${c.name}"`, c.slow && { ...c.slow, ...(trust ? { trust } : {}) }, c.want)
  }
  for (const w of slowFx.walks ?? []) w.steps.forEach(([last, top, want], k) => {
    landings++
    const got = T.nextCue(w.rows, last, top)
    if (got !== want) fail(`next › over rows ${w.rows}, press ${k + 1} (last ${last}, top ${top}): web row ${got} ≠ ${want}`)
  })
  console.log(`slow-lap table: ${tables} tables, ${tips} hovers and footers string-equal; ${landings} landings of next › equal; ` +
    `${clips} pass clips within ${worst.toExponential(1)} s`)
}

// WEB-155: a compare at one pass (fixtures/typical.json, dump_typical.py: the real desktop code). Per session: every coaching
// row's Compare (its hover, caption and status); every counted pass, corner and sector, set beside the typical one or
// refused, in words; and per stretch compared, the edges and clips both videos are read through, and each badge through the clip.
if (oi < 0) {
  const T = await import(pathToFileURL(join(here, 'typical.ts')).href)
  const { badge } = await import(pathToFileURL(join(here, 'badge.ts')).href)
  let rows = 0, reads = 0, pairs = 0, worst = 0
  const same = (at, got, want) => { rows++; if (JSON.stringify(got) !== JSON.stringify(want)) fail(`typical ${at}: web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want)}`) }
  for (const [name, fx] of Object.entries(JSON.parse(readFileSync(join(here, 'fixtures', 'typical.json'), 'utf8')).sessions)) {
    const s0 = statsSeen.get(name), a = analysisSeen.get(name)
    if (!s0 || !a) { fail(`typical: no session for ${name}`); continue }
    const page = new Map((s0.coaching?.page?.rows ?? []).map((r) => [r[0], r]))
    for (const [cid, tip, caption, say] of fx.coach) {
      const r = page.get(cid), p = r?.[4] ? T.coachPass(s0, cid) : null
      same(`${name} C${cid} Compare`, [T.coachTip(cid, p, !!r?.[4]), p && T.coachCaption(p), p && T.coachStatus(p, r[1], T.toSecond(r[3]))], [tip, caption, say])
    }
    for (const st of fx.states) {
      const t = st.lines.length ? a.sectors(st.lines) : null
      const s = { ...s0, stats: { ...s0.stats, sectorGuides: t?.guides ?? undefined, splits: t?.splits ?? undefined, lapS: t?.lapS ?? undefined, quickestS: t?.quickest ?? undefined } }
      for (const [n, key, no, caption, say, tip] of st.passes) {
        const at = `${name} lap ${n} ${key}`, v = T.versus(s, n, key)
        same(at, T.refusal(s, n, key), no)
        if (no === null) same(at, v && [T.versusCaption(v), T.versusStatus(v), T.versusTip(v)], [caption, say, tip])
      }
      for (const w of st.reads) {
        const at = `${name} ${w.pair} ${w.key}`, t0 = w.pair.map((n) => s.laps.find((l) => l.n === n).startT)
        const e = w.pair.map((n) => T.stretchOf(s, n, w.key)), of = T.counted(s, w.key)
        pairs++
        const off = Math.max(...e.flatMap((x, i) => x.map((v, k) => Math.abs(v - t0[i] - w.sides[i][k]))))
        worst = Math.max(worst, off)
        if (!(off < 1e-6)) fail(`typical ${at}: edges and clips ${off} s off`)
        const A = new T.Anchor(s, w.pair, w.key, e[0], e[1], of.get(w.pair[0]), of.get(w.pair[1]), w.key > 0 ? 0.07 : T.levelOf(s, w.key))
        same(at, T.anchorTip(A), w.tip)
        for (const [i, tIn, text, coloured] of w.at) {
          const [d, neutral] = A.value(i, t0[i] + tIn), b = badge(d, neutral)
          reads++
          if (b.text !== text || !!b.cls !== coloured) fail(`typical ${at} pane ${i} at ${tIn}: web ${JSON.stringify(b)} ≠ desktop ${JSON.stringify([text, coloured])}`)
        }
      }
    }
  }
  if (pairs < 8 || rows < 200) fail(`typical: only ${pairs} pairs and ${rows} lines compared`)
  console.log(`  compare at one pass (WEB-155): ${rows} refusals, captions and status lines string-equal to the desktop's; ${reads} badges through ${pairs} pairs' clips, their edges within ${worst.toExponential(1)} s`)
}

// WEB-113: a played pass (fixtures/pass.json, dump_pass.py: the real desktop code). Per session, with no
// sector line and with two sets of them: every Quickest passes row's clips (withClips, seconds from the
// lap's start), its window on the best lap and the chart's framing of it, the map's square and the
// status line; every grid cell's "Playing lap …" line; and the N walk on every valid lap — the stops in
// order, the framing as fractions of the axis, the readout's head. A --real oracle carries its own.
const passFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'pass.json'), 'utf8')) : realExtra?.pass
if (passFx) {
  const P = await import(pathToFileURL(join(here, 'pass.ts')).href)
  const { lapDelta } = await import(pathToFileURL(join(here, 'delta.ts')).href)
  const { ownDelta } = await import(pathToFileURL(join(here, 'chartInk.ts')).href)
  let passes = 0, strings = 0, stops = 0, frames = 0
  const worst = { clip: 0, frame: 0, box: 0, walk: 0 }
  const near = (what, at, got, want, tol) => {
    const off = !got && !want ? 0 : !got || !want ? Infinity : Math.max(...want.map((v, i) => Math.abs(v - got[i])))
    worst[what] = Math.max(worst[what], off)
    if (!(off <= tol)) fail(`pass ${at}: ${what} ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want)}`)
  }
  const same = (at, got, want) => { strings++; if (got !== want) fail(`pass ${at}: web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want)}`) }
  for (const [name, fx] of Object.entries(passFx.sessions)) {
    const s0 = statsSeen.get(name), a = analysisSeen.get(name)
    if (!s0 || !a) { fail(`pass: no session for ${name}`); continue }
    for (const st of fx.states) {
      const t = st.lines.length ? a.sectors(st.lines) : null
      const s = { ...s0, stats: { ...s0.stats, sectorGuides: t?.guides ?? undefined } }
      const rows = [...(s.stats.quickest?.corners?.rows ?? []), ...(t?.quickest?.rows ?? [])]
      if (rows.length !== st.rows.length) fail(`pass ${name} "${st.label}": ${rows.length} rows, desktop ${st.rows.length}`)
      st.rows.forEach((w, i) => {
        const r = rows[i], at = `${name} "${st.label}" ${P.label(w.key)}`, win = P.window(s, w.key)
        if (r?.key !== w.key) return fail(`pass ${at}: row ${r?.key}`)
        frames++
        near('frame', at, win, w.window, 1e-6)
        near('frame', at, win && P.framed(win, w.key), w.frame, 1e-6)
        w.passes.forEach((q, k) => {
          passes++
          const clip = r.clips?.[k] ?? null, l = s.laps.find((x) => x.n === q.lap)
          near('clip', `${at} lap ${q.lap}`, clip && clip.map((v) => v - l.startT), q.clip, 1e-6)
          near('box', `${at} lap ${q.lap}`, clip && P.box(s, ...clip), q.box, 1e-6)
          same(`${at} step ${k + 1}`, P.quickestStatus(r, k), q.say)
        })
      })
    }
    for (const [n, cid, want] of fx.laps) {
      const k = s0.corners.list.findIndex((c) => c.n === cid)
      same(`${name} lap ${n} C${cid}`, P.lapRefusal(s0, n, cid) ?? P.lapStatus(n, cid, s0.laps.find((l) => l.n === n)?.corners?.[k]?.timeS ?? NaN), want)
    }
    // No synthetic pass is unmatched at an edge; the real recording's are (--real), so here one is made so.
    const row = s0.stats.byLap?.rows[0]
    if (row) {
      const held = { ...s0, stats: { ...s0.stats, byLap: { ...s0.stats.byLap, rows: [{ ...row, muted: row.muted.map(() => true) }] } } }, cid = s0.corners.list[0].n
      if (!/not matched on track at both edges/.test(P.lapRefusal(held, row.n, cid)) || !/^Lap 999 is not counted/.test(P.lapRefusal(held, 999, cid))) fail(`pass ${name}: an uncounted pass is not refused`)
    }
    for (const [n, want] of fx.losses) {
      // the fastest lap is walked along its Δ to the ideal, as its strip draws it (WEB-168)
      const d = n === s0.summary.fastestN ? ownDelta(s0, n) : lapDelta(s0, n, s0.summary.fastestN).deltaS, got = d ? P.losses(d) : []
      if (got.length !== want.length) fail(`pass ${name} lap ${n}: ${got.length} losses, desktop ${want.length}`)
      want.forEach(([lo, hi, head], k) => {
        if (!got[k]) return
        stops++
        near('walk', `${name} lap ${n} loss ${k + 1}`, P.framed([got[k][0] / 399, got[k][1] / 399]), [lo, hi], 1e-9)
        same(`${name} lap ${n} loss ${k + 1}`, P.lossStatus(k, got.length, n, got[k][2]), head)
      })
    }
  }
  for (const [v, want] of passFx.lengths) same(`scale bar under ${v} m`, String(P.niceLength(v)), String(want))
  console.log(`passes: ${passes} clips within ${worst.clip.toExponential(1)} s and squares within ${worst.box.toExponential(1)} m, ${frames} framings within ` +
    `${worst.frame.toExponential(1)} m; ${stops} stops of the N walk in order; ${strings} strings equal`)
}

// WEB-168: the brake points, the gain shading and the ideal line (fixtures/chart_ink.json, dump_chart_ink.py: the real desktop code):
// every onset's place, size and glyph; every shaded run of every pair and the legend's words; the ideal's curve, and what
// becomes of its button. A --real oracle carries its own.
const inkFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'chart_ink.json'), 'utf8')) : realExtra?.chart_ink
if (inkFx) {
  const I = await import(pathToFileURL(join(here, 'chartInk.ts')).href)
  const { setCues, HUE } = await import(pathToFileURL(join(web, 'src', 'app', 'format.ts')).href)
  const { interp } = await import(pathToFileURL(join(here, 'lag.ts')).href)
  let marks = 0, shaded = 0, points = 0, worst = 0
  const near = (at, got, want, tol = 1e-6) => { const off = Math.abs(got - want); worst = Math.max(worst, off); if (!(off <= tol)) fail(`chart ink ${at}: ${got}, desktop ${want}`) }
  const same = (at, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) fail(`chart ink ${at}: ${g} ≠ desktop ${w}`) }
  for (const [name, fx] of Object.entries(inkFx.sessions)) {
    const s = statsSeen.get(name)
    if (!s) { fail(`chart ink: no session for ${name}`); continue }
    same(`${name} fastest`, s.summary.fastestN, fx.best)
    for (const [n, want] of fx.brakes) {
      const got = I.brakePoints(s, n), lap = s.laps.find((l) => l.n === n), w = lap.warpToBest
      same(`${name} lap ${n} brake points`, got.length, want.length)
      want.forEach(([x, y, decel, plot, size], i) => {
        const p = got[i]
        if (!p) return
        marks++
        near(`${name} lap ${n} ▼${i + 1} x`, p.x, x); near(`${name} lap ${n} ▼${i + 1} y`, p.y, y); near(`${name} lap ${n} ▼${i + 1} g`, p.decel, decel)
        near(`${name} lap ${n} ▼${i + 1} on the best lap`, n === fx.best ? p.dist : w ? interp([p.dist], w.lap, w.best)[0] : p.dist * s.corners.refDistM / lap.distanceM, plot, w || n === fx.best ? 1e-6 : 1e-3)
        near(`${name} lap ${n} ▼${i + 1} px`, I.glyphSize(p.decel), size)
      })
    }
    for (const [a, b, want, rows] of fx.gain) {
      const g = I.gainSigns(s, a, b), at = `${name} lap ${a} against ${b}`
      const runs = [1, -1].flatMap((way) => I.runsOf(g.sign, way).map(([i, j]) => [way, i, g.sign[j] === way ? j : j - 1])).sort((x, y) => x[1] - y[1])
      shaded += want.length
      same(at, runs, want)
      same(`${at}, the legend`, [1, -1].filter((way) => want.some((r) => r[0] === way)).map((way) => I.gainWords(I.lapName(s, a), way)), rows)
    }
    for (const w of fx.ideal) {
      const state = I.idealState(s, w.lap), y = state === 'baseline' ? I.ownDelta(s, w.lap) : I.idealLine(s)
      same(`${name} lap ${w.lap} the button`, [state === 'ok', state === 'ok' ? '' : I.IDEAL_WHY[state], state === 'baseline' ? 'ideal' : 'best'], [w.live, w.why, w.kind])
      if (!y !== !w.y) fail(`chart ink ${name} lap ${w.lap}: ${y ? 'a' : 'no'} curve to the ideal`)
      w.y?.forEach((v, i) => { points++; near(`${name} lap ${w.lap} ideal ${i}`, y[i * 19], v) })
    }
    // The two states no synthetic session has: one lap quickest everywhere, and no corners.
    const one = { ...s, stats: { ...s.stats, idealSegs: s.stats.idealSegs.map((g) => [g[0], g[1] === null ? null : 0, g[2], g[3]]) } }, none = { ...s, corners: undefined }
    same(`${name} one donor, no corners`, [I.idealState(one, 1), I.ownDelta(one, fx.best), I.idealState(none, 1), I.ownDelta(none, fx.best)], ['one', null, 'none', null])
    same(`${name} no threshold yet`, I.brakePoints({ ...s, thetaB: undefined }, fx.best), [])
  }
  same('tips', [I.gainTip(false, ['green', 'red']), I.gainTip(true, ['green', 'red'])], inkFx.tips.map((t) => t.replace(/ Distance axis only:.*$/, '')))
  same('reasons', [I.IDEAL_WHY.baseline, I.IDEAL_WHY.one, I.IDEAL_WHY.none], inkFx.ideal)
  same('a lap\'s shape by its place', I.SHAPES, inkFx.shapes)
  for (const [k, pts] of Object.entries(inkFx.symbols)) same(`glyph ${k}`, I.GLYPHS[k], pts.map((p) => p.map((v) => Number(v.toFixed(4)))))
  for (const [best, k, chart, map, fill, edge] of inkFx.styles) same(`style ${best} ${k}`, [I.glyphShape(best, k), I.glyphShape(best, k), k ? I.MAP_PLATE : I.MAP_BRAKE, k ? I.MAP_BRAKE : I.RIM], [chart, map, fill, edge])
  same('gate, floor, alpha', [I.GAIN_GATE_KMH, Math.round(I.GAIN_ALPHA * 255)], [inkFx.gate, inkFx.alpha])
  for (const [d, want] of inkFx.sizes) near(`size at ${d} g`, I.glyphSize(d), want, 1e-12)
  setCues(true)
  same('colour-blind palette', [HUE.ahead, HUE.behind, HUE.best, I.MAP_BRAKE].map((c) => c.toLowerCase()), inkFx.colours.colorblind)
  setCues(false)
  same('ideal hue, violet', [HUE.best.toLowerCase(), I.MAP_BRAKE], inkFx.colours.standard.slice(2))
  console.log(`chart ink: ${marks} brake points, ${shaded} shaded runs and ${points} points of the ideal within ${worst.toExponential(1)}`)
}

// WEB-91: the HTML session report (fixtures/report_html.json, dump_report_html.py: the desktop's real
// export_data.write_report_html with no figures, written into a temp dir of its own and read back).
// Both pages are cut into their blocks (the head with the CSS, the meta header, COACHING, each Stats
// group, MOMENTS, CORNERS, SLOW LAPS, the Laps table) and every block the web builds
// (analysis/reportHtml.ts) is compared string-equal, the generator <meta>'s version set aside, in the
// desktop's order; the blocks not built yet are named. Seeded stand-ins (timing, track, day and
// unread chapters patched) compare the meta header, SLOW LAPS and the Laps table, the blocks those patches reach.
const htmlSeen = new Map()   // WEB-150 reads the same sessions
let htmlDoc = null           // ...and WEB-154 their pages' writer
const htmlFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'report_html.json'), 'utf8')) : realExtra?.reportHtml
if (htmlFx) {
  const R = await import(pathToFileURL(join(here, 'report.ts')).href)
  const H = await import(pathToFileURL(join(here, 'reportHtml.ts')).href)
  const GEN = /<meta name="generator" content="[^"]*"\/>/
  /** The page's blocks, in order: [name, text]. */
  const blocks = (doc) => {
    const out = [], lines = doc.replace(GEN, '<meta name="generator"/>').split('\n')
    let k = lines.indexOf('<header>')
    out.push(['head', lines.slice(0, k).join('\n')])
    const grab = (end) => { const from = k; while (lines[k] !== end) k++; k++; return lines.slice(from, k) }
    const named = (ls) => (ls.find((l) => l.startsWith('<h2>')) ?? '').replace(/^<h2>|<\/h2>$/g, '').split(/ · | \(/)[0]
    while (k < lines.length) {
      const l = lines[k]
      if (l === '<header>') out.push(['meta', grab('</header>').join('\n')])
      else if (l === '<div class="groups">') {
        k++
        while (lines[k] !== '</div>') { const ls = grab('</section>'); out.push([`group ${named(ls)}`, ls.join('\n')]) }
        k++
      } else if (l.startsWith('<section')) { const ls = grab('</section>'); out.push([named(ls), ls.join('\n')]) }
      else { out.push([`line ${k}`, l]); k++ }
    }
    return out
  }
  const webDoc = (h) => [...H.headBlock(h.summary, 'Pacer Studio (web)'), ...H.metaBlock(h), ...H.coachingBlock(h), ...H.groupsBlock(h),
    ...H.cornersBlock(h), ...H.slowLapsBlock(h), ...H.lapsBlock(h), '</main></body></html>'].join('\n')
  htmlDoc = (s, input) => { const h = input && H.reportHtmlInput(s, input); return h ? webDoc(h).replace(GEN, '') : null }
  let cases = 0, equal = 0, left = new Set()
  const cmp = (where, s, input, want, only) => {
    cases++
    htmlSeen.set(where, [s, input])
    const h = s && input && H.reportHtmlInput(s, input)
    if (!want || !h) {
      if (Boolean(want) !== Boolean(h)) fail(`report html ${where}: web ${h ? 'writes a page' : 'writes none'}, desktop ${want ? 'writes one' : 'writes none'}`)
      return
    }
    const got = new Map(blocks(webDoc(h))), order = []
    for (const [name, text] of blocks(want)) {
      if (only && !only.includes(name)) continue
      if (!got.has(name)) { if (!name.startsWith('line')) left.add(name); continue }
      order.push(name)
      const g = got.get(name)
      if (g === text) { equal++; continue }
      const gl = g.split('\n'), wl = text.split('\n'), j = wl.findIndex((l, x) => gl[x] !== l)
      fail(`report html ${where} ${name}: line ${j + 1}: web ${JSON.stringify(gl[j])} ≠ desktop ${JSON.stringify(wl[j])}`)
    }
    const webOrder = [...got.keys()].filter((n) => order.includes(n))
    if (webOrder.join('|') !== order.join('|')) fail(`report html ${where}: block order web ${webOrder} ≠ desktop ${order}`)
  }
  for (const [name, c] of Object.entries(htmlFx.sessions)) {
    const s = statsSeen.get(name)
    if (!s) { fail(`report html: no session for ${name}`); continue }
    const i = R.reportInput(s, false)
    cmp(name, s, i && { ...i, chapters: c.chapters }, c.want)
  }
  for (const c of htmlFx.seeded ?? []) {
    const s = statsSeen.get(c.base), i = R.reportInput(s, false), x = c.extra
    const input = { ...i, chapters: x.chapters, verified: x.verified, timing: x.timing, track: x.track, skipped: x.skipped,
      wall: x.day ? i.wall : 0 }
    cmp(`seeded "${c.name}"`, s, input, c.want, ['meta', 'SLOW LAPS', 'Laps'])
  }
  // WEB-95: three more recordings, whole pages: brake.bin with its stamps put back on the desktop's
  // wall clock (the demo format keeps only their spacing), and the "cut" raw with the fixture's
  // edited runs laid over it
  for (const [name, c] of Object.entries(htmlFx.recordings ?? {})) {
    let raw, gpsLagS = 0
    if (c.base) {
      const base = fixture.cases.find((x) => x.name === c.base)
      raw = rawOf(base.raw)
      gpsLagS = base.expect.media_clock.gps_lag
      for (const [col, at, b64] of c.edits) raw[col].set(f64(b64), at)
    } else {
      const buf = readFileSync(join(here, 'fixtures', `${name}.bin`))
      raw = decodeDemo(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
      const off = c.wall - statsSeen.get(name).stats.report.wall
      raw.gpsMs = raw.gpsMs.map((v) => (v > 0 ? v + off : 0))
    }
    const { session: s } = analyzeDetailed(raw, core, { key: name, name, bytes: 0 }, { gpsLagS })
    const i = R.reportInput(s, false)
    cmp(name, s, i && { ...i, chapters: c.chapters }, c.want)
  }
  // ...pages with sector lines placed: the tables the sectors worker builds, put on the Session as
  // the page puts them (app/Sectors.tsx)
  for (const c of htmlFx.sectors ?? []) {
    const base = statsSeen.get(c.base), lapS = analysisSeen.get(c.base)?.sectors?.(c.lines).lapS
    if (!base || !lapS) { fail(`report html sectors "${c.name}": no session or no splits`); continue }
    const s = { ...base, sectorLines: c.lines, stats: { ...base.stats, lapS } }
    cmp(`sectors "${c.name}"`, s, { ...R.reportInput(s, false), chapters: c.chapters }, c.want)
  }
  // ...and COACHING over seeded times, both sides' own summarize
  const C = await import(pathToFileURL(join(here, 'coaching.ts')).href)
  for (const c of htmlFx.coaching ?? []) {
    const base = statsSeen.get(c.base), cids = c.enter.map((_, k) => k + 1), zero = cids.map(() => 0)
    const row = (n) => ({ brake: c.cells[0][n], coast: c.cells[1][n], apex: c.cells[2][n], exit: c.cells[3][n] })
    const opps = C.summarize(cids.map((cid, k) => ({ cid, enter: c.enter[k] })), c.times.length, c.times, c.on, c.best, cids.map(() => true),
      C.MIN_LAPS, { byLap: c.times.map((_, n) => row(n)), best: { brake: zero, coast: zero, apex: zero, exit: zero },
        sigmas: new Map(cids.map((cid, k) => [cid, c.sigmas[k]])), phases: new Map(cids.map((cid, k) => [cid, c.phases[k]])) })
    const directions = new Map(c.rhos.map(([cid, rho]) => [cid, { cid, nLaps: 8, rho, p: 0.001, family: 4, pHolm: 0.004 }]))
    const s = { ...base, coaching: C.coachingField(opps, base.laps.filter((l) => l.valid).length, 0, directions) }
    cmp(`coaching "${c.name}"`, s, { ...R.reportInput(s, false), chapters: base.raw.chapterNames ?? ['GX019001.MP4', 'GX029001.MP4'] }, c.want, ['COACHING'])
  }
  // A branch no case prints any more would pass unseen: each must be on some desktop page.
  if (!realFiles.length) {
    const pages = [...Object.values(htmlFx.recordings), ...htmlFx.sectors, ...htmlFx.coaching].map((c) => c.want).join('\n')
    for (const [what, text] of [['⊘ stopped', 'excluded: the kart stopped during it'], ['⊘ band', 'excluded: off the session median'],
      ['⊘ open, reversed', 'from its start, heading the other way'], ['⊘ open, a gap', ' m from its start</td>'], ['splits', '>Splits (s)</th>'],
      ['a missing split', /class="flag"><\/td>(<td>[\d.]+<\/td>)+<td>—<\/td>/], ['braking line', '<br/>Braking later went'], ['braking caveat', 'The braking line under '],
      ['too few', 'Not ranked: only 2 clean laps could'], ['too few, one lap', 'Not ranked: only 1 clean lap could'],
      ['spread', 'is inside your own lap-to-lap spread here'], ['level reason', 'no one habit explains it'], ['line reason', 'take your best lap&#x27;s line'],
      ['carried phase', ', and it carries to '], ['one-off, level', 'second-quickest pass here, level with your best lap'],
      ['one-off, sized', 'your best lap was a one-off'], ['interpolated times', 'and are named lap by lap'],
      ['same interpolated times', 'leaving out the same interpolated times']]) {
      if (!(text instanceof RegExp ? text.test(pages) : pages.includes(text))) fail(`report html: no case prints "${what}"`)
    }
  }
  console.log(`report html: ${cases} cases, ${equal} blocks string-equal; not built yet: ${[...left].join(', ') || 'none'}`)
}

// WEB-150: the lap times file, the selected lap's corners and the corner walk (fixtures/parity.json, dump_parity.py:
// the real write_laps_csv, CornerTable and step_corner_pass over the same sessions as the block above). The file is
// compared byte for byte; the table cell by cell in km/h and in mph; the walk by what it plays, or says.
const parityFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'parity.json'), 'utf8')) : null
if (parityFx) {
  const { lapsCsv } = await import(pathToFileURL(join(here, 'lapsCsv.ts')).href)
  const { LAP_CORNER_COLUMNS, lapCorners } = await import(pathToFileURL(join(here, 'lapCorners.ts')).href)
  const { inMph } = await import(pathToFileURL(join(here, 'mph.ts')).href)
  const P = await import(pathToFileURL(join(here, 'pass.ts')).href)
  let files = 0, rows = 0, cells = 0, steps = 0, heads = 0
  const marks = new Set(), said = new Set()
  // `w`: the session with the sector lines' guides and Quickest passes, which the walk reads
  const hold = (name, want, s, input, w) => {
    const got = lapsCsv(s, input)
    if ((got ?? null) !== (want?.csv ?? null)) {
      const g = (got ?? '').split('\r\n'), w = (want?.csv ?? '').split('\r\n'), k = w.findIndex((l, i) => g[i] !== l)
      fail(`lap times file, ${name}: line ${k + 1}: web ${JSON.stringify(g[k])} ≠ desktop ${JSON.stringify(w[k])}`)
    }
    if (want) { files++; rows += want.csv.split('\r\n').length }
    for (const [unit, t] of Object.entries(want?.corners ?? {})) {
      const x = unit === 'mph' ? inMph(s) : s
      for (const [n, [self, wantRows]] of Object.entries(t.laps)) {
        const v = lapCorners(x, Number(n)), at = `lap corners, ${name} lap ${n} (${unit})`
        if (!v) { if (wantRows.length) fail(`${at}: no table`); continue }
        if (v.caption !== t.caption || v.self !== self) fail(`${at}: web ${JSON.stringify([v.caption, v.self])} ≠ desktop ${JSON.stringify([t.caption, self])}`)
        v.tips.forEach((tip, k) => { if (tip !== t.tips[k]) fail(`${at}: the hover of ${LAP_CORNER_COLUMNS[k]}: web ${JSON.stringify(tip)} ≠ desktop ${JSON.stringify(t.tips[k])}`) })
        if (v.rows.length !== wantRows.length) fail(`${at}: ${v.rows.length} rows, desktop ${wantRows.length}`)
        wantRows.forEach((r, i) => r.forEach((c, k) => {
          const q = v.rows[i]?.cells[k], mark = !q ? '' : q.best ? 'b' : q.muted ? 'm' : q.tone ? (q.tone > 0 ? '-' : '+') : ''
          const g = q && (mark || q.tip ? [q.text, mark, q.tip ?? ''] : q.text)
          cells++
          marks.add(mark)
          if (JSON.stringify(g) !== JSON.stringify(c)) fail(`${at} C${i + 1} ${LAP_CORNER_COLUMNS[k]}: web ${JSON.stringify(g)} ≠ desktop ${JSON.stringify(c)}`)
        }))
      }
    }
    for (const [[n, a, quick], step, answer] of want?.walk ?? []) {
      const lap = s.laps.find((l) => l.n === n)
      const to = quick === undefined ? P.walk(w, step, null, P.mediaAt(s, lap.startT + a)) : P.walk(w, step, { lapN: n, key: a, quick: !!quick }, 0)
      steps++
      // a lap that is no row of the grid: the desktop adds its ⚠ kind in brackets, which the Laps table gives here (lapRefusal)
      const wanted = typeof answer === 'string' ? answer.replace(/(not counted in the corner times) \([^)]*\)/, '$1') : answer
      if ('say' in to) said.add(to.say.replace(/[\d.]+/g, '#'))
      if (JSON.stringify('say' in to ? to.say : [to.lapN, to.key]) !== JSON.stringify(wanted))
        fail(`corner walk, ${name} from ${JSON.stringify([n, a, quick])} ${step > 0 ? '⌥→' : '⌥←'}: web ${JSON.stringify(to.say ?? [to.lapN, to.key])} ≠ desktop ${JSON.stringify(wanted)}`)
    }
  }
  const cutBy = (s, t) => (t ? { ...s, stats: { ...s.stats, sectorGuides: t.guides ?? undefined, quickestS: t.quickest } } : s)
  for (const [name, want] of Object.entries(parityFx.sessions)) {
    const [s, input] = htmlSeen.get(name) ?? []
    if (!s) { fail(`parity: no session for ${name}`); continue }
    const lines = htmlFx.sectors.find((c) => name === `sectors "${c.name}"`)
    hold(name, want, s, input, cutBy(s, lines ? analysisSeen.get(lines.base).sectors(lines.lines) : null))
  }
  // WEB-165: all of it once more after the start/finish line was moved (fixtures/moved.json, dump_moved.py), on the STORED Session cut anew as the
  // sectors worker does; and the lap a playhead beside each line is in, by which playing on follows into the next one.
  const R = await import(pathToFileURL(join(here, 'report.ts')).href)
  const movedFx = JSON.parse(readFileSync(join(here, 'fixtures', 'moved.json'), 'utf8'))
  for (const [name, steps_] of Object.entries(movedFx.sessions)) {
    const s0 = statsSeen.get(name)
    if (!s0) { fail(`moved line: no session for ${name}`); continue }
    const held = analyzeDetailed({ ...s0.raw, imu: undefined }, core, { key: s0.key, name: s0.name, bytes: s0.bytes }, { gpsLagS: s0.gpsLagS ?? 0, kept: { imu: s0.kept, g: s0.g, thetaB: s0.thetaB } })
    statsSeen.set(name, s0)   // the scan's, for what is compared below
    for (const { what, line, confirmed, sectors, want, playhead } of steps_) {
      const { session: s, analysis } = held.analysis.recut(line, confirmed), at = `${name}, ${what}`
      const t = sectors.length ? analysis.sectors(sectors) : null
      const x = t ? { ...s, sectorLines: sectors, stats: { ...s.stats, lapS: t.lapS, sectors: t.sectors ?? undefined, splits: t.splits ?? undefined } } : s, input = R.reportInput(x, false)
      hold(at, want, x, input && { ...input, chapters: htmlFx.sessions[name].chapters }, cutBy(x, t))
      for (const [when, n] of playhead) { heads++; same(`playhead, ${at}, ${when} s`, P.lapAt(s, P.mediaAt(s, when)), n) }
    }
  }
  if (!realFiles.length) {
    const all = Object.values(parityFx.sessions).map((w) => w?.csv ?? '').join('')
    for (const what of ['Theoretical best,', 'excluded-stopped', 'excluded-band', 'excluded-open', 'S2_s', ',gps-dropout,', 'summary: quality [p]', 'quality [e]', 'quality [u]', 'quality [b]', 'break in series', 'summary: corners_interpolated'])
      if (!all.includes(what)) fail(`lap times file: no case writes "${what}"`)
    if (marks.size !== 5) fail(`lap corners: only the marks ${JSON.stringify([...marks])} are drawn by any case`)
  }
  console.log(`desktop parity: ${files} lap times files byte-equal (${rows} lines); ${cells} cells of the lap corners table equal; ${steps} steps of the corner walk equal, ${said.size} sentences; ${heads} places of the playhead in the desktop's lap`)
}

// WEB-223: "Inspect this number" (provenance.ts): every lap's time, and every corner's quickest, derived again from the rows it shows.
if (oi < 0) {
  const P = await import(pathToFileURL(join(here, 'provenance.ts')).href), { lapTime } = await import('../app/format.ts')
  let laps = 0, corners = 0, bare = 0, worst = 0
  for (const [name, [s]] of htmlSeen) {
    for (const l of s.laps.filter((x) => x.valid)) {
      const p = P.lapTimeOf(s, l, lapTime)
      if (!p) { bare++; continue }
      laps++
      if (p.again === null || Math.abs(p.again - l.timeS) > P.NEAR) fail(`inspect ${name} lap ${l.n}: ${p.again} from its fixes, ${l.timeS} shown`)
      else worst = Math.max(worst, Math.abs(p.again - l.timeS))
      if (P.toCsv(p).split('\n').length < p.n) fail(`inspect ${name} lap ${l.n}: the CSV is short of fixes`)
    }
    for (const c of s.corners?.list ?? []) {
      const p = P.cornerBestOf(s, c.n)
      if (!p) { bare++; continue }
      corners++
      if (Math.abs(p.again - p.value) > 1e-6) fail(`inspect ${name} C${c.n}: ${p.again} from its fixes, ${p.value} shown`)
      else worst = Math.max(worst, Math.abs(p.again - p.value))
    }
  }
  console.log(`inspect: ${laps} lap times and ${corners} corner bests derived again from their own fixes, within ${worst.toExponential(1)} s (${bare} with nothing to show)`)
}

// WEB-161: the Laps table's sort, Δbest bar and hovers, tied ★ and the strip of the laps left out (fixtures/lap_table.json,
// dump_lap_table.py: the real LapTable, clicked and read offscreen over the same sessions).
const tableFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'lap_table.json'), 'utf8')) : null
if (tableFx) {
  const T = await import(pathToFileURL(join(here, 'lapTable.ts')).href), { gapTo } = await import('../app/format.ts')
  let cells = 0, sorts = 0, strips = 0
  const near = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9)
  const eq = (what, g, w) => { if (JSON.stringify(g) !== JSON.stringify(w)) fail(`lap table, ${what}: web ${JSON.stringify(g)} ≠ desktop ${JSON.stringify(w)}`) }
  const table = (name, s, want) => {
    const laps = s.laps.filter((l) => l.valid), d = T.deltaCells(s), best = laps.find((l) => l.n === s.summary.fastestN)
    eq(`${name}: the laps`, laps.map((l) => l.n), want.delta.map((r) => r[0]))
    for (const [n, text, bar, tip, star] of want.delta) {
      const l = laps.find((x) => x.n === n), c = d.get(n), at = `${name} lap ${n}`
      cells++
      eq(`${at} Δbest`, s.track.provisional || !best || l === best ? '—' : gapTo(l.timeS, best.timeS), text)
      if (!!c.bar !== !!bar || (bar && !(near(c.bar[0], bar[0]) && c.bar[1] === bar[1] && c.bar[2] === bar[2]))) eq(`${at} bar`, c.bar, bar)
      eq(`${at} hover`, c.tip, tip)
      eq(`${at} ★`, T.starTip(s, l).split('\n')[0], star)
    }
    eq(`${name}: header hovers`, [...T.HEAD_TIPS.slice(1), ...want.tips.slice(2).map((_, i) => T.splitTip(i + 1))], want.tips)
    let rows = laps
    for (const [col, down, order] of want.sort) { rows = T.sorted(s, rows, col, down); sorts++; eq(`${name}: by column ${col}${down ? ', down' : ''}`, rows.map((l) => l.n), order) }
    const x = T.excludedStrip(s)
    if (x) strips++
    eq(`${name}: the strip`, x && [x.head, x.warn, x.note, x.tip, x.laps], want.strip)
  }
  for (const [name, want] of Object.entries(tableFx.sessions)) {
    const s = htmlSeen.get(name)?.[0]
    if (s) table(name, s, want)
    else fail(`lap table: no session for ${name}`)
  }
  const known = statsSeen.get('known'), ids = known.laps.filter((l) => l.valid).map((l) => l.n)
  tableFx.seeded.forEach(([w, want], k) => {
    const more = (i, over) => ({ ...known.laps[0], n: 101 + i, valid: false, clean: false, ...over })
    table(`seeded ${k + 1}`, { ...known, summary: { ...known.summary, fastestN: ids[w.best] }, stats: { ...known.stats, tiles: { ...known.stats.tiles, tip: undefined }, cellTip: undefined, lapsTbl: { interp: [], excl: Array.from({ length: w.left }, (_, i) => [101 + i, 20.0004 + i, 300.5 + 7 * i, 'off the session median']) } },
      laps: [...ids.map((n, i) => ({ ...known.laps[0], n, valid: true, clean: !w.flagged.includes(i), timeS: w.times[i], distanceM: 960.5 + i })),
        ...Array.from({ length: w.left }, (_, i) => more(i, { timeS: 20 })), ...Array.from({ length: w.brief }, (_, i) => more(50 + i, { timeS: 1 }))] }, want)
  })
  for (const [list, want] of tableFx.scales) if (!near(T.barScale(list.map((g) => g ?? NaN)), want)) eq(`the bar's scale of ${JSON.stringify(list)}`, T.barScale(list.map((g) => g ?? NaN)), want)
  for (const [gap, clipped, want] of tableFx.tips) eq(`the hover of ${gap}`, T.deltaTip(gap, clipped), want)
  // The shortcut card: every row a desktop row, word for word, or one that says which it stands for; in the desktop's order.
  const { ROWS } = await import('../app/shortcutRows.ts')
  let rowsN = 0, last = -1
  for (const [group, rows] of ROWS) for (const [keys, what, as] of rows) {
    rowsN++
    if (as === '') continue
    const k = tableFx.card.findIndex((c) => c[0] === group && c[2] === (as ?? what))
    if (k < 0) { fail(`shortcut card: the desktop has no "${as ?? what}" under ${group}`); continue }
    if (as === undefined && tableFx.card[k][1] !== keys && !(keys === '?' && tableFx.card[k][1].endsWith('?'))) fail(`shortcut card, "${what}": ${JSON.stringify(keys)} ≠ desktop ${JSON.stringify(tableFx.card[k][1])}`)
    if (k < last) fail(`shortcut card: "${what}" is out of the desktop's order`)
    last = k
  }
  console.log(`shortcut card: ${rowsN} rows in the desktop's groups, order and words`)
  // WEB-176. ⌘K: the order of what it finds is the desktop's (dump_commands.py), and it runs the rows the desktop's runs.
  const cmds = JSON.parse(readFileSync(join(here, 'fixtures', 'commands.json'), 'utf8')), { matches } = await import('../app/paletteRank.ts'), { runs } = await import('../app/shortcutRows.ts')
  const named = cmds.entries.map(([title, group]) => ({ title, group }))
  for (const [q, want] of cmds.asked) eq(`⌘K "${q}"`, matches(named, q).map((e) => named.indexOf(e)), want)
  eq('⌘K with no slow lap to walk to', (await import('../app/paletteRank.ts')).FINDER_NONE, cmds.noSlow)
  const theirs = new Map(cmds.runs)
  for (const [, rows] of ROWS) for (const [keys, what, as] of rows) if (as !== '' && runs(keys) !== (theirs.get(as ?? what) || cmds.menu.includes(as ?? what))) fail(`⌘K ${runs(keys) ? 'runs' : 'does not run'} "${what}", the desktop's does otherwise`)
  console.log(`⌘K: ${cmds.asked.length} searches of ${named.length} commands in the desktop's order, and the same rows run`)
  console.log(`lap table: ${cells} Δbest cells with their bars, hovers and ★; ${sorts} header clicks leave the laps in the same order; ${strips} strips of laps left out; ${tableFx.scales.length} bar scales, ${tableFx.tips.length} hovers`)
}

// WEB-181: the lap race (fixtures/race.json, dump_race.py): who is raced and why the others are not, every dot, interval and pack at each
// tick of the desktop's own race, and the card's words, on a confirmed line, an unconfirmed one and an estimated clock.
if (oi < 0) {
  const R = await import(pathToFileURL(join(here, 'race.ts')).href), { lapTime } = await import('../app/format.ts')
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'race.json'), 'utf8')), same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  let ticks = 0, words = 0, worst = 0, place = 0
  const eq = (what, a, b) => { words++; if (!same(a, b)) fail(`race ${what}: web ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`) }
  const near = (what, a, b, tol) => { const d = Math.abs(a - b); worst = Math.max(worst, d); if (!(d <= tol)) fail(`race ${what}: ${a} ≠ ${b}`) }
  eq('caption', R.CAPTION, fx.words.caption); eq('no race', R.NO_RACE, fx.words.noRace); eq('unranked', R.UNRANKED, fx.words.unranked)
  for (const [a, b, text] of fx.words.halves) eq(`gap of ${a} and ${b}`, R.signed(R.printedGap(a, b), 2), text)
  const why = ['dropout', 'unclean', 'unclean', 'unclean', 'unclean', 'unmatched', 'off-line', 'missing-chapter', 'unclean', 'unclean'], at = [2, 3, 4, 5, 7, 8, 9, 10, 12, 13]
  eq('the laps left out', R.outLine({ out: at.map((n, i) => [n, why[i]]) }, new Set(Array.from({ length: 11 }, (_, i) => i + 1))), fx.words.excluded)
  for (const [name, want] of Object.entries(fx.sessions)) {
    const s = statsSeen.get(name), ways = { asIs: s, ranked_: { ...s, track: { ...s.track, provisional: false }, timing: { ...s.timing, media: false } } }
    ways.estimated = { ...ways.ranked_, timing: { ...s.timing, media: true } }
    for (const [way, on] of Object.entries(ways)) {
      const f = R.fieldOf(on)
      if (!f || !want) { if (!!f !== !!want) fail(`race ${name}: ${f ? 'a race' : 'none'}, the desktop does otherwise`); continue }
      eq(`${name} field`, f.laps.map((l) => l.n), want.ids); eq(`${name} best`, f.best.n, want.best); eq(`${name} left out`, R.outLine(f, R.listedOf(s)), want.out)
      if (way === 'asIs') eq(`${name} ranked`, f.ranked, want.ranked)
      for (const w of want[way]) {
        const st = R.raceState(f, w.t), id = `${name} ${way} t=${w.t.toFixed(2)}`, [rows, hidden] = R.rowsOf(f, st, w.sel), [few, rest] = R.rowsOf(f, st, w.sel, 1)
        ticks++
        w.x.forEach((v, k) => { place = Math.max(place, Math.hypot(st.x[k] - v, st.y[k] - w.y[k])); if (w.toBest) near(`${id} to best ${k}`, st.toBest[k], w.toBest[k], 1e-6) })
        eq(`${id} packs`, st.packs.map((p) => [p.laps, p.position]), w.packs.map((p) => p.slice(0, 2)))
        w.packs.forEach((p, k) => { near(`${id} interval ${k}`, st.packs[k]?.intervalS, p[2], 1e-6); near(`${id} spread ${k}`, st.packs[k]?.spreadS, p[3], 1e-6) })
        eq(`${id} rows`, rows.map((r) => [r.position, r.chips, r.more, R.intervalText(f, r, st.over, lapTime), R.spreadText(r), r.selected]), w.rows)
        eq(`${id} the rest`, [st.over, hidden, [few.map((r) => r.position), rest], R.readout(f, st, w.sel)?.[0] ?? null], [w.over, w.hidden, w.short, w.readout])
      }
    }
  }
  // WEB-193: the marker dragged on the map (Timeline.drag_time)
  const { dragger } = await import(pathToFileURL(join(here, 'dragMarker.ts')).href)
  let drags = 0, late = 0, away = 0
  for (const [name, want] of Object.entries(fx.sessions)) {
    if (!want) continue
    const s = statsSeen.get(name), ask = dragger(s), on = (xs, t) => { let k = 1; while (k < s.t.length - 1 && s.t[k] < t) k++; const f = Math.min(1, Math.max(0, (t - s.t[k - 1]) / (s.t[k] - s.t[k - 1]))); return xs[k - 1] + f * (xs[k] - xs[k - 1]) }
    const lapOf = (t) => s.laps.find((l) => l.valid && t >= l.startT && t <= l.endT)?.n
    for (const [at, dx, dy, from, lands] of want.drag) {
      const got = ask(on(s.x, at) + dx, on(s.y, at) + dy, from)
      drags++
      if (lapOf(got) !== lapOf(from)) away++
      late = Math.max(late, Math.abs(got - lands))
      if (!(Math.abs(got - lands) < 5e-3)) fail(`marker drag ${name} to ${at} (${dx}, ${dy}) from ${from}: ${got} ≠ ${lands}`)
    }
  }
  if (!away) fail('marker drag: none passed a line')
  console.log(`marker drag: ${drags} drags land within ${(1000 * late).toFixed(2)} ms of the desktop's, ${away} of them in another lap`)
  const { FollowCam } = await import(pathToFileURL(join(here, 'follow.ts')).href)
  let steps = 0, off = 0
  for (const c of fx.follow) {
    const cam = new FollowCam()
    for (const [t, x, y, held, ...want] of c.steps) {
      cam.step(t, x.map((v) => v ?? NaN), y, c.vw, c.vh, c.moves, held, c.sel)
      steps++
      want.forEach((v, k) => { const d = Math.abs([cam.cx, cam.cy, cam.w][k] - v); off = Math.max(off, d); if (!(d < 1e-6)) fail(`race follow at ${t}, ${c.steps[0][1].length} laps: ${[cam.cx, cam.cy, cam.w]} ≠ ${want}`) })
    }
  }
  console.log(`lap race, Follow: ${steps} steps of ${fx.follow.length} fields, max|Δ| ${off.toExponential(1)} m`)
  // a lap's first and last point are laid on the chord between two fixes (mapLine.ts), so a few millimetres from the core's own
  if (!(place < 5e-3)) fail(`race: a dot is ${place} m from the desktop's`)
  console.log(`lap race: ${ticks} ticks of ${Object.keys(fx.sessions).length} sessions on 3 clocks, dots within ${(1000 * place).toFixed(2)} mm, max|Δ| ${worst.toExponential(1)} s; ${words} lists and lines equal`)
}

// WEB-169: the readout under the charts, the datum's interval, the curves' names, colours and the cap on several laps
// (fixtures/chart_hands.json, dump_chart_hands.py: the real PlotsView over the same sessions), word for word.
const handsFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'chart_hands.json'), 'utf8')) : null
if (handsFx) {
  const H = await import(pathToFileURL(join(here, 'chartHands.ts')).href), { deltaBetween } = await import('./compare.ts'), { pyFixed } = await import('./ideal.ts'), { GAIN_ON_TIME } = await import('./chartInk.ts')
  const eq = (what, g, w) => { if (JSON.stringify(g) !== JSON.stringify(w)) fail(`chart hands, ${what}: web ${JSON.stringify(g)} ≠ desktop ${JSON.stringify(w)}`) }
  const say = { unit: 'km/h', base: 'Δ to best' }
  let slip = 0, corner = 0, corners = 0, lines = 0, spans = 0, refused = 0, worst = 0
  for (const [name, want] of Object.entries(handsFx.sessions)) {
    const s = htmlSeen.get(name)?.[0]
    if (!s) { fail(`chart hands: no session for ${name}`); continue }
    const best = s.corners?.refLapN ?? s.summary.fastestN, laps = s.laps.filter((l) => l.valid)
    eq(`${name}: the names`, laps.map((l) => [l.n, l.n === best, H.curveName(l, best, s.track.provisional)]), want.names)
    const of = new Map(), get = (n) => { if (!of.has(n)) of.set(n, H.curves(s, laps.find((l) => l.n === n), 3.6)); return of.get(n) }
    // the speed the desktop prints at an instant: the nearest fix's
    const speedAt = (l, t) => { let k = l.startIdx; for (let i = l.startIdx; i <= l.endIdx; i++) if (Math.abs(s.t[i] - l.startT - t) < Math.abs(s.t[k] - l.startT - t)) k = i; return s.speed[k] * 3.6 }
    for (const time of [false, true]) {
    const from = time ? want.time : want, on = time ? H.onClock : (k) => k, m = time ? H.fmtClock : (x) => `${pyFixed(x, 0)} m`
    for (const [n, win, t, stat, text] of from.window) {
      const k = on(get(n)), l = laps.find((x) => x.n === n), [lo, hi] = win ?? [0, k.x[399]], now = stat === 'current'
      const v = now ? speedAt(l, t) : H.windowStat(k.x, k.speed, lo, hi, stat), d = now ? (n === best ? 0 : deltaBetween(s, n, best, t)) : H.windowStat(k.x, k.delta, lo, hi, stat)
      eq(`${name} lap ${n} ${stat} over ${win}`, H.windowLine(n, win && [m(lo), m(hi)], stat, v, d, say), text)
      lines++
    }
    for (const [n, ta, tb, xa, xb, born, text] of from.datum) {
      const g = get(n), k = on(g), l = laps.find((x) => x.n === n), x = (t) => (time ? t : H.place(g, H.ownAt(g, t))), a = x(ta), b = x(tb), road = (x) => (time ? H.clockAt({ x: g.elapsed, elapsed: g.x }, x) : x), far = Math.abs(road(b) - road(a)) /* the desktop's: along the best lap */
      worst = Math.max(worst, Math.abs(a - xa), Math.abs(b - xb))
      const iv = H.interval(k.x, k.speed, a, b, Math.abs(H.clockAt(k, b) - H.clockAt(k, a)), far, speedAt(l, ta), speedAt(l, tb))
      const [one, two, three] = H.datumLines(iv, H.deltaOn(k, k.delta, a, b), `${pyFixed(iv.dd, 1)} m`, say)
      eq(`${name} lap ${n} from ${ta} to ${tb}`, `${one}\n${two}   ·   ${three}`, text)
      eq(`${name} lap ${n}: dropped`, H.datumBorn(m(a)), born)
      spans++
      if (iv.slope === null) refused++
    }
    }
    // the axis under the web's own drawing: a lap's metres to its seconds and back, a datum that stays at its place, the corners of the fastest lap
    // (drawn from its first fix, as on the distance axis, so up to a fix's way off the desktop's, which starts at the line)
    for (const [n, t, x] of want.time.flip) {
      const l = laps.find((q) => q.n === n), c = H.clockOf(s, l, s.lapEdges?.[4 * s.laps.indexOf(l)] ?? 0), there = H.secsAt(c, H.metresAt(c, t))
      slip = Math.max(slip, Math.abs(t - x), Math.abs(there - t))
    }
    const top = laps.find((l) => l.n === best), tc = top && H.clockOf(s, top, s.lapEdges?.[4 * s.laps.indexOf(top)] ?? 0)
    for (const [label, x] of want.time.corners) {
      const c = s.corners.list.find((q) => `C${q.n}` === label)
      corner = Math.max(corner, Math.abs(H.secsAt(tc, (c.apexDist * tc.d.at(-1)) / s.corners.refDistM) - x))
      corners++
    }
    eq(`${name}: no datum`, H.NO_DATUM, want.no)
  }
  if (!(worst < 1e-6)) fail(`chart hands: a cursor is ${worst} m from the desktop's`)
  if (!(slip < 0.02) || !(corner < 0.2) || !corners) fail(`the time axis: a datum ${slip} s off its place, a corner ${corner} s off the desktop's (${corners})`)
  eq('the axes', [H.AXES, H.AXIS_TIP, GAIN_ON_TIME], handsFx.axes)
  if (!refused || refused === spans) fail(`chart hands: ${refused} of ${spans} slopes refused: one road is not tried`)
  for (const [times, ids, kept, notice] of handsFx.caps) {
    const laps = ids.map((n) => ({ n, timeS: times[n - 1] }))
    eq(`the cap on ${ids}`, H.capped(laps, null), kept)
    if (ids.length > handsFx.max) {
      eq('its notice', H.capNotice(laps, kept), notice)
      const slow = [...laps].sort((a, b) => b.timeS - a.timeS || b.n - a.n)[0].n, with_ = H.capped(laps, slow)
      if (with_.length !== handsFx.max || !with_.includes(slow) || with_.filter((n) => kept.includes(n)).length !== handsFx.max - 1) fail(`the cap on ${ids} with lap ${slow} selected: ${with_}`)
      if (!H.capNotice(laps, with_).includes('showing the selected lap and the 5 fastest of')) fail(H.capNotice(laps, with_))
    }
  }
  eq('the cap', H.MAX_LAPS, handsFx.max)
  eq('the colours after the selected lap\'s, which is the page\'s accent', H.SERIES.slice(1).map((c) => c.toUpperCase()), handsFx.series.slice(1).map((c) => c.toUpperCase()))
  eq('the dashes', H.DASH, handsFx.dash)
  eq('the statistics', H.STATS.map((k) => [k, H.STAT_SHORT[k]]), handsFx.stats)
  eq('their hover', H.STAT_TIP, handsFx.statTip)
  for (const [unit, k, tip] of handsFx.tips) eq(`the readout's hover in ${unit}`, H.readoutTip(unit, k), tip)
  // the window: never past the lap's ends, never closer than its least, and what is under the pointer stays there
  let seed = 7, wide = 0, near = 0
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  for (let i = 0; i < 4000; i++) {
    const whole = 60 + rnd() * 3000, a = H.held(rnd() * whole, rnd() * whole, whole) ?? [0, whole], about = a[0] + rnd() * (a[1] - a[0]), f = Math.exp((rnd() - 0.5) * 4), z = H.zoomed(a, f, about, whole)
    if (!z) { wide++; continue }
    const span = z[1] - z[0], inside = z[0] > 0 && z[1] < whole
    if (z[0] < -1e-9 || z[1] > whole + 1e-9 || span < H.MIN_SPAN_M - 1e-9) fail(`window ${z} of ${whole}`)
    if (inside) { near++; if (Math.abs((about - z[0]) / span - (about - a[0]) / (a[1] - a[0])) > 1e-9) fail(`zooming by ${f} about ${about}: ${a} → ${z}`) }
  }
  if (!wide || near < 500) fail(`windows: ${wide} whole, ${near} inside`)
  console.log(`chart hands: ${lines} window lines and ${spans} datum intervals word for word (${refused} slopes refused), cursors within ${worst.toExponential(1)} m; ${handsFx.caps.length} selections capped; 4000 windows; the time axis: ${corners} corners within ${corner.toFixed(3)} s, a datum within ${slip.toFixed(3)} s`)
}

// WEB-154: the start/finish line moved (fixtures/timing_line.json, dump_timing_line.py: the real CentralView's edits, undos and
// reverts over the same sessions). The web's side is what the page has: the STORED Session's GPS and the few results it keeps of
// the IMU, held and cut anew, with the undo stack and the words the map's controls use. After every step: the lines, the trust, what is
// offered, kept and said, every lap, why there is none, the table's rule, the rotation cross-check and the HTML report line by line.
const lineFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'timing_line.json'), 'utf8')) : null
if (lineFx) {
  const { crc32 } = await import('node:zlib')
  const T = await import(pathToFileURL(join(here, 'retime.ts')).href)
  const R = await import(pathToFileURL(join(here, 'report.ts')).href)
  const { unpackYaw, packYaw } = T
  const plain = (v) => JSON.stringify(v, (_k, x) => (ArrayBuffer.isView(x) ? [...x] : x))
  let steps = 0, lines = 0, lapsN = 0, rots = 0, worst = 0
  const seen = new Set(), took = []
  for (const [name, wants] of Object.entries(lineFx.sessions)) {
    const s0 = statsSeen.get(name)
    if (!s0) { fail(`timing line: no session for ${name}`); continue }
    const { kept, ...bare } = s0, home = s0.track.line
    const hold = () => analyzeDetailed({ ...s0.raw, imu: undefined }, core, { key: s0.key, name: s0.name, bytes: s0.bytes },
      { gpsLagS: s0.gpsLagS ?? 0, kept: { imu: kept, g: s0.g, thetaB: s0.thetaB } })
    const held = hold(), cut = (line, ok) => { const t0 = performance.now(), r = held.analysis.recut(line, ok); took.push(performance.now() - t0); return r }
    // held, and cut again by its own line, it is the scan's Session to the last bit
    const back = held.analysis.recut(home, false).session, { fitted: _f, confirmed: _c, ...track } = back.track
    for (const [what, x] of [['held', hold().session], ['cut by its own line', { ...back, track }]])
      for (const k of new Set([...Object.keys(bare), ...Object.keys(x)])) if (plain(x[k]) !== plain(bare[k])) fail(`timing line ${name}: ${what}, Session.${k} is not the scan's`)
    const stack = []
    let cur = { line: home, confirmed: false, sectors: [] }, now = { ...held, session: { ...held.session } }, saved = null
    const has = (r) => r.session.laps.some((l) => l.valid)
    const go = (to, guard) => { const r = cut(to.line, to.confirmed); if (guard && !has(r)) return false; cur = to; now = r; if (has(r)) saved = to; return true }
    for (const [k, w] of wants.entries()) {
      const at = `timing line ${name} step ${k} (${w.do} ${w.what ?? ''})`
      let say = null, ok
      if (w.do === 'edit') {
        T.pushState(stack, cur, has(now))
        const line = w.line.map((v, e) => (Math.abs(v - cur.line[e]) < 1e-7 ? cur.line[e] : v))
        go({ line, confirmed: cur.confirmed || T.startMoved(cur.line, line), sectors: w.sectors }, false)
      } else if (w.do === 'undo') {
        const to = stack.at(-1), was = cur
        if ((ok = !!to && go(to, true))) { stack.pop(); say = T.undoLine(T.spread(to.line, was.line) > 0.05, to.sectors.length - was.sectors.length) }
        else if (to) cut(cur.line, cur.confirmed)
      } else if (w.do === 'revert') {
        ok = !T.near(cur.line, home)
        if (ok) { T.pushState(stack, cur, true); if (!(ok = go({ line: home, confirmed: false, sectors: cur.sectors }, true))) stack.pop() }
      }
      steps++
      if (w.ok !== undefined) same(`${at} done`, ok, w.ok)
      if (w.do !== 'revert') same(`${at} said`, say, w.say ?? null)
      if (say) seen.add(say.replace(/\d+/, '#'))
      const s = now.session, off = (a, b) => (a.length === b.length ? Math.max(0, ...a.map((v, e) => Math.abs(v - b[e]))) : Infinity)
      if (!(off(cur.line, w.line) <= 1e-4) || !(off(cur.sectors.flat(), w.sectors.flat()) <= 1e-4)) fail(`${at}: lines ${cur.line} | ${cur.sectors} ≠ desktop ${w.line} | ${w.sectors}`)
      same(`${at} confirmed`, cur.confirmed, w.confirmed)
      same(`${at} provisional`, s.track.provisional, !w.verified)
      same(`${at} undo offered`, stack.length, w.undo)
      same(`${at} revert offered`, !T.near(cur.line, home), w.revert)
      if (!saved !== !w.kept || (saved && (!(off(saved.line, w.kept[0]) <= 1e-4) || !(off(saved.sectors.flat(), w.kept[1].flat()) <= 1e-4) || saved.confirmed !== w.kept[2]))) fail(`${at}: kept ${JSON.stringify(saved)} ≠ desktop ${JSON.stringify(w.kept)}`)
      same(`${at} laps`, s.laps.length, w.laps.length)
      w.laps.forEach(([n, a, b, valid], i) => {
        const l = s.laps[i]
        lapsN++
        if (!l || l.n !== n || l.valid !== valid) return fail(`${at} lap ${n}: ${l?.n} valid ${l?.valid}, desktop ${valid}`)
        worst = Math.max(worst, Math.abs(l.startT - a), Math.abs(l.endT - b))
      })
      same(`${at} best`, s.summary.fastestN, w.best)
      same(`${at} no laps`, s.noLaps ?? null, w.none)
      // the Laps table's rule (app/LapTable.tsx): provisional, no star, no gap, all of it muted; else the best lap starred
      for (const [n, [, gap, star, muted, tip, lapMuted]] of Object.entries(w.table)) {
        if (lapMuted) fail(`${at} lap ${n}: the desktop mutes the Lap cell`)
        if (!w.verified && (gap !== '—' || star || !muted || !tip)) fail(`${at} lap ${n}: provisional, the desktop prints ${gap}${star} (${muted}) "${tip}"`)
        if (w.verified && Number(n) === s.summary.fastestN && !star) fail(`${at} lap ${n}: no star on the desktop's best lap`)
        if (tip.startsWith('Provisional')) seen.add(tip)
      }
      const r = now.analysis.rotation()
      if (kept?.yaw) {
        rots++
        const got = r && [r.n, r.loopN, r.loopRatioGyro, r.loopRatioPath, r.cornerCorr, r.ok, r.gpsLagS]
        if (!got !== !w.rotation || got?.some((v, e) => (typeof v === 'number' ? !(Math.abs(v - w.rotation[e]) <= 1e-6) : v !== w.rotation[e]))) fail(`${at} rotation: ${got} ≠ desktop ${w.rotation}`)
      }
      const t = cur.sectors.length ? now.analysis.sectors(cur.sectors) : null, x = t ? { ...s, sectorLines: cur.sectors, stats: { ...s.stats, lapS: t.lapS } } : s
      const input = R.reportInput(x, false), page = htmlDoc(x, input && { ...input, chapters: htmlFx.sessions[name].chapters })?.split('\n') ?? null
      if (!page !== !w.page) fail(`${at}: the report is ${page ? 'written' : 'not written'}`)
      else if (page) {
        const bad = w.page.findIndex((c, i) => page[i] === undefined || crc32(page[i]) !== c)
        lines += page.length
        if (bad >= 0 || page.length !== w.page.length) fail(`${at}: the report's line ${bad + 1} of ${page.length} (desktop ${w.page.length}) is not the desktop's: ${page[bad]?.slice(0, 300)}`)
      }
    }
  }
  if (!(worst <= 1e-6)) fail(`timing line: a crossing is off by ${worst} s`)
  for (const what of ['Reverted the last start/finish-line edit.', 'Reverted the last timing-line edit.', 'Removed # sector lines.', 'Provisional timing — see the map to set the start/finish line.'])
    if (!seen.has(what)) fail(`timing line: no step says "${what}"`)
  // the yaw rate as it is kept: stamps that bend at every payload come back
  const t = Float64Array.from({ length: 2000 }, (_, i) => i * 0.005 + Math.floor(i / 200) * 0.0004), y = t.map((v) => Math.sin(v))
  const u = unpackYaw(packYaw({ t, yaw: y }))
  if (t.some((v, i) => Math.abs(v - u.t[i]) > 2e-6 || Math.abs(y[i] - u.yaw[i]) > 1e-7)) fail('timing line: the kept yaw rate does not come back')
  took.sort((a, b) => a - b)
  console.log(`timing line: ${steps} steps over ${Object.keys(lineFx.sessions).length} sessions equal, ${lapsN} laps (worst crossing ${worst.toExponential(1)} s), ${rots} rotation cross-checks, ${lines} report lines; ` +
    `${took.length} cuts, median ${took[took.length >> 1].toFixed(1)} ms, worst ${took.at(-1).toFixed(1)} ms`)
}

// WEB-92: the report's lap card and lap strip (fixtures/report_figures.json, dump_report_figures.py:
// the desktop's real share_card._paint / share_lapstrip._paint run through a QPainter / QFontMetrics
// recording shim). Per session the cards' DATA (card_data / lapstrip_data) is compared field for
// field, and the web's layout (analysis/reportFigures.ts) is run on the desktop's data with the
// desktop's recorded text advances as its metrics: every draw call compared in order — strings,
// fonts and colours equal, every coordinate within 0.5 px. Seeded data reaches the branches no
// synthetic session does (stamp, PB, tie, ⚠ best, excluded / dropout / quicker / clipped bars, 30 laps).
const figFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'report_figures.json'), 'utf8')) : realExtra?.reportFigures
if (figFx) {
  const R = await import(pathToFileURL(join(here, 'report.ts')).href)
  const F = await import(pathToFileURL(join(here, 'reportFigures.ts')).href)
  const metrics = {
    adv(t, px, w) {
      const v = figFx.measure[`${px}|${w}|${t}`]
      if (v === undefined) { fail(`report figures: no desktop advance for ${px}|${w}|${JSON.stringify(t)}`); return 0 }
      return v
    },
    elide(t, px, w, width) {
      const v = figFx.elide[`${px}|${w}|${width}|${t}`]
      if (v === undefined) { fail(`report figures: no desktop elision for ${px}|${w}|${width}|${JSON.stringify(t)}`); return t }
      return v
    },
    ascent: (px, w) => figFx.measure[`${px}|${w}|^ascent`] ?? (fail(`report figures: no desktop ascent for ${px}|${w}`), 0),
    height: (px, w) => figFx.measure[`${px}|${w}|^height`] ?? (fail(`report figures: no desktop height for ${px}|${w}`), 0),
  }
  let opsN = 0, strings = 0, fields = 0, cases = 0
  const near = (a, b) => (a === null && b === null) || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5)
  const colourEq = (a, b) => (a === null && b === null) || (a && b && a[0].toLowerCase() === b[0].toLowerCase() && Math.abs(a[1] - b[1]) <= 0.005
    && a.slice(2).every((v, k) => (typeof v === 'number' ? Math.abs(v - b[k + 2]) <= 1e-6 : v === b[k + 2])))
  /** Every call compared: -1, or the index of the first difference (reported unless `dry`). */
  const cmpOps = (where, got, want, dry = false) => {
    if (!dry) cases++
    const n = Math.max(got.length, want.length)
    for (let k = 0; k < n; k++) {
      const g = got[k], w = want[k]
      const say = (why) => { if (!dry) fail(`report figures ${where} op ${k} (${w?.op ?? 'none'}): ${why}: web ${JSON.stringify(g)} ≠ desktop ${JSON.stringify(w)}`); return k }
      if (!g || !w || g.op !== w.op) return say('a different call')
      if (w.op === 'text' || w.op === 'textbox') {
        if (g.text !== w.text || g.font !== w.font || g.color.toLowerCase() !== w.color.toLowerCase() || (g.right ?? null) !== (w.right ?? null)) return say('text, font, colour or alignment')
        if (w.op === 'text' ? !near(g.x, w.x) || !near(g.y, w.y) : g.g.some((v, j) => !near(v, w.g[j]))) return say('position')
        if (!dry) strings++
      } else {
        if (g.g.length !== w.g.length || g.g.some((v, j) => !near(v, w.g[j]))) return say('geometry')
        if ('pen' in w && !colourEq(g.pen, w.pen)) return say('pen')
        if ('brush' in w && !colourEq(g.brush, w.brush)) return say('brush')
      }
      if (!dry) opsN++
    }
    return -1
  }
  let ties = 0, plates = 0
  // The card map's calls against the desktop's. Two of its picks rest on rounding noise, and only those
  // are tried the other way, each only where it is the first difference; the whole list must then
  // match, call for call:
  //  - the start/finish mark's direction is taken at the crossing nearest the crossings' median, and a
  //    lap's two crossings tie on that (WEB-92.4): the other crossing;
  //  - a corner's name goes to the first of the equally cheap sides (WEB-94.1): the next equal side.
  const cmpThumb = (where, s, card, want, from = () => 0) => {
    const first = F.thumbOps(s, card, metrics)
    if (!first) { fail(`report figures ${where}: web draws no card map`); return null }
    const pass = new Map()
    let last = false, th = first
    for (;;) {
      const at = from(th.ops), k = cmpOps('', th.ops.slice(at), want, true), g = th.ops[at + k]
      if (k < 0) {
        if (last) ties++
        plates += pass.size
        cmpOps(where, th.ops.slice(at), want)
        return first
      }
      const name = g?.op === 'textbox' ? g : g?.op === 'rrect' && th.ops[at + k + 1]?.op === 'textbox' ? th.ops[at + k + 1] : null
      const cid = name && Number(name.text.slice(1)), tried = pass.get(cid) ?? 0
      if (g?.op === 'polygon' && !last) last = true
      else if (name && tried < 7) pass.set(cid, tried + 1)
      else { cmpOps(where, first.ops.slice(from(first.ops)), want); return first }
      th = F.thumbOps(s, card, metrics, last, pass)
    }
  }
  const cmpData = (where, got, want) => {
    for (const [k, v] of Object.entries(want)) {
      if (k === 'unit') continue
      const g = got[k]
      const eq = (a, b) => (typeof b === 'number' && typeof a === 'number') ? Math.abs(a - b) < 1e-9
        : Array.isArray(b) ? Array.isArray(a) && a.length === b.length && b.every((x, j) => eq(a[j], x))
          : b && typeof b === 'object' ? a && typeof a === 'object' && Object.keys(b).every((j) => eq(a[j], b[j])) : a === b
      if (!eq(g, v)) fail(`report figures ${where} data ${k}: web ${JSON.stringify(g)} ≠ desktop ${JSON.stringify(v)}`)
      else fields++
    }
  }
  for (const [name, c] of Object.entries(figFx.sessions)) {
    const s = statsSeen.get(name), i = s && R.reportInput(s, false)
    if (!i) { fail(`report figures: no session for ${name}`); continue }
    const card = F.cardData(s, i), strip = F.stripData(s, card)
    cmpData(`${name} card`, card, c.card.data)
    cmpData(`${name} strip`, strip, c.strip.data)
    if (F.stripOffered(strip) !== c.strip.offered) fail(`report figures ${name}: strip offered web ${F.stripOffered(strip)} ≠ desktop ${c.strip.offered}`)
    // the layouts on the desktop's own data (the oracle's floats), so a data difference is reported once, above
    if (c.card.ops) cmpOps(`${name} card`, F.cardOps(c.card.data, c.card.map ?? null, metrics), c.card.ops)
    // the card's map off the web Session: its trace, mark, key and corner names, data and layout at once
    if (c.card.mapOps) {
      const th = cmpThumb(`${name} card map`, s, card, c.card.mapOps)
      if (th && (th.w !== c.card.map[0] || th.h !== c.card.map[1])) fail(`report figures ${name} card map: ${th.w}×${th.h} ≠ desktop ${c.card.map.join('×')}`)
    }
    // WEB-94: each corner ringed in turn, compared from the first ring on (the trace is the map's above)
    for (const f of c.focus) cmpThumb(`${name} card map, C${f.cid} ringed`, s, { ...card, top_opp: { cids: [f.cid] } }, f.ops, (ops) => ops.findIndex((o) => o.op === 'ellipse'))
    if (c.strip.ops) cmpOps(`${name} strip`, F.stripOps({ ...c.strip.data, median_ms: strip.median_ms }, metrics), c.strip.ops)
  }
  for (const c of figFx.seeded.cards) cmpOps(`seeded card "${c.name}"`, F.cardOps(c.data, null, metrics), c.ops)
  for (const c of figFx.seeded.strips) cmpOps(`seeded strip "${c.name}"`, F.stripOps({ ...c.data, median_ms: true }, metrics), c.ops)
  // the fixture must keep reaching the desktop's noise pick of a label's side, or WEB-94.1 is untested
  if (oi < 0 && !plates) fail('report figures: no fixture label sits on the desktop\'s other equal side')
  console.log(`report figures: ${cases} renders, ${opsN} draw calls equal (${strings} strings), ${fields} data fields equal; ${ties} start/finish tie(s) broken the desktop's other way, ${plates} corner name(s) on its other equal side`)
}

// WEB-93: the HTML report WITH its figures (fixtures/report_doc.json, dump_report_doc.py: the real
// StudioWindow._grab_report_map / _grab_report_chart and export_data.write_report_html). First the
// Δ-to-ideal curve the chart draws (idealCurve.ts): the composite's edges, donors and donor spans,
// the ideal's elapsed curve at all 400 grid points and every valid lap's Δ to it (every 7th sample),
// within 1e-6 s / 1e-6 m; then composites no synthetic session has (a point segment nobody donates,
// a donor span or a segment with no length, one donor for all).
const docFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'report_doc.json'), 'utf8')) : realExtra?.reportDoc
if (docFx) {
  const I = await import(pathToFileURL(join(here, 'idealCurve.ts')).href)
  const { lapColumnsOf } = await import(pathToFileURL(join(here, 'delta.ts')).href)
  let samples = 0, worst = 0, curves = 0
  const near = (where, got, want) => {
    if (!got || got.length !== want.length) { fail(`report doc ${where}: web ${got?.length ?? 'none'} values, desktop ${want.length}`); return }
    let w = 0, at = 0
    want.forEach((v, k) => { const d = Math.abs(got[k] - v); if (!(d <= w)) { w = d; at = k } })
    samples += want.length; worst = Math.max(worst, w)
    if (!(w <= 1e-6)) fail(`report doc ${where} [${at}]: web ${got[at]} ≠ desktop ${want[at]}`)
  }
  for (const [name, c] of Object.entries(docFx.sessions)) {
    const s = statsSeen.get(name)
    if (!s || !c) { if (!s) fail(`report doc: no session for ${name}`); continue }
    const segs = s.stats?.idealSegs ?? []
    near(`${name} partition edges`, I.idealEdges(s), c.ideal.edges)
    near(`${name} segment bests`, segs.map((g) => g[0]), c.ideal.bests)
    near(`${name} donor spans`, segs.flatMap((g) => [g[2], g[3]]), c.ideal.spans.flat())
    if (JSON.stringify(segs.map((g) => g[1])) !== JSON.stringify(c.ideal.donors)) fail(`report doc ${name}: donors ${segs.map((g) => g[1])} ≠ ${c.ideal.donors}`)
    near(`${name} ideal elapsed`, I.idealLapElapsed(s), c.ideal.elapsed)
    curves++
    for (const [id, l] of Object.entries(c.ideal.laps)) {
      const d = I.deltaToIdeal(s, Number(id) + 1), every = (a) => a && Array.from(a).filter((_, k) => k % 7 === 0)
      near(`${name} lap ${Number(id) + 1} Δ-to-ideal x`, every(d?.x), l.x)
      near(`${name} lap ${Number(id) + 1} Δ to ideal`, every(d?.dy), l.dy)
      curves++
    }
    for (const k of c.seededCurves) {
      near(`${name} seeded "${k.name}"`, I.idealElapsed(k.edges, k.bests.map((b, j) => [b, k.donors[j], ...k.spans[j]]), (id) => lapColumnsOf(s, s.laps[id])), k.elapsed)
      curves++
    }
  }
  console.log(`report doc: ${curves} ideal curves, ${samples} samples within 1e-6 (worst ${worst.toExponential(1)})`)
  // The two pinned figures' models (reportDoc.ts) against what the desktop's copies drew: subject
  // laps, the Δ baseline, titles, legends, captions, axis titles and view ranges; then its other
  // subjects (one donor: the two fastest laps; one lap; a coasting span). Two of the desktop's
  // ranges are its layout's, not its data's, and are not compared: speed_y's lower end where
  // place_legend widened it for a legend inside the plot (the web's sits above it; its upper end is
  // then held to 0.07 km/h, one case being 0.062 off), and delta_y's px, held to 1.1 ms (WEB-93.2).
  const D = await import(pathToFileURL(join(here, 'reportDoc.ts')).href)
  const R = await import(pathToFileURL(join(here, 'report.ts')).href), H = await import(pathToFileURL(join(here, 'reportHtml.ts')).href)
  const F = await import(pathToFileURL(join(here, 'reportFigures.ts')).href)
  const PM = await import(pathToFileURL(join(here, 'reportPaint.ts')).href)
  let marks = 0, strings = 0, ranges = 0, widened = 0, pages = 0, tags = 0
  const is = (where, got, want) => { strings++; if (JSON.stringify(got) !== JSON.stringify(want)) fail(`report doc ${where}: web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want)}`) }
  const range = (where, got, want, tol) => { ranges++; if (!got || !want || Math.abs(got[0] - want[0]) > tol || Math.abs(got[1] - want[1]) > tol) fail(`report doc ${where}: web ${got} ≠ desktop ${want}`) }
  const chart = (where, m, w, title, caption) => {
    if (!m) { fail(`report doc ${where}: no chart`); return }
    is(`${where} title`, m.title, title)
    is(`${where} caption`, m.caption, caption)
    is(`${where} subject laps`, m.laps.map((n) => n - 1), w.ids)
    is(`${where} Δ`, [m.delta, m.delta ? m.kind : null], [w.delta_shown, w.delta_shown ? w.kind : null])
    is(`${where} speed legend`, m.speedLegend, w.speed_legend)
    if (m.kind === 'ideal' && m.delta) is(`${where} Δ legend`, m.deltaLegend, w.delta_legend)
    is(`${where} axes`, [m.axes.speed, ...(m.delta ? [m.axes.delta] : []), m.axes.x], [w.axes[0], ...(m.delta ? [w.axes[1]] : []), w.axes[2]])
    is(`${where} corner labels`, m.corners.map((c) => c[0]), w.corners.map((c) => c[0]))
    near(`${where} corner positions`, m.corners.map((c) => +c[1].toFixed(3)), w.corners.map((c) => +c[1].toFixed(3)))
    is(`${where} gain signs`, m.gain && [...m.gain.sign], w.gain ?? null)
    is(`${where} coasting bands`, m.coasts.length, w.coasts.flat().length)
    const gap = m.brakes.flatMap((b, k) => b.x.map((x, q) => Math.abs(x - (w.brakes[k]?.[0][q] ?? NaN))))
    if (m.brakes.length !== w.brakes.length || gap.length !== w.brakes.flatMap((b) => b[0]).length || gap.some((v) => !(v < 0.05))) fail(`report doc ${where}: brake onsets off by ${gap}`)
    range(`${where} x range`, m.xr, w.speed_x, 0.05)
    const legendRoom = w.speed_y[0] < m.yr[0] - 0.05
    if (legendRoom) widened++
    range(`${where} speed range`, legendRoom ? [w.speed_y[0], m.yr[1]] : m.yr, w.speed_y, legendRoom ? 0.07 : 0.05)
    if (m.dr) range(`${where} Δ range`, m.dr, w.delta_y, 0.0011)
  }
  // the page's skeleton: its tags in order with their classes, widths and alt texts, then its text
  const bones = (h) => h.slice(h.indexOf('<body')).match(/<[^>]+>/g).map((t) => t.replace(/ src="[^"]*"/, ''))
  const words = (h) => h.slice(h.indexOf('<body')).replace(/<[^>]+>/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean)
  for (const [name, c] of Object.entries(docFx.sessions)) {
    const s = statsSeen.get(name)
    if (!s || !c) continue
    const cm = D.chartModel(s), mm = D.mapModel(s)
    chart(name, cm, c.state.chart, c.figures[1].title, c.figures[1].caption)
    is(`${name} map`, [mm.lap - 1, mm.lo, mm.hi, mm.brakes.length, mm.key, mm.caption], [c.state.map.lap, c.state.map.lo, c.state.map.hi, c.state.map.brakes, c.state.map.key, c.figures[0].caption])
    range(`${name} map x`, mm.box.slice(0, 2), c.state.map.box.slice(0, 2), 0.01)
    range(`${name} map y`, mm.box.slice(2), c.state.map.box.slice(2), 0.01)
    // WEB-113.15: the start/finish mark: its place, direction and geometry, and what paintMap draws of it
    const wf = c.state.map.finish, tie = (w) => [false, true].some((last) => { const f = D.mapModel(s, last).finish; return f && f.every((v, k) => Math.abs(v - w.at[k]) < 1e-6) })
    if (!wf !== !mm.finish || (wf && !tie(wf))) fail(`report doc ${name}: start/finish mark at ${mm.finish}, the desktop's at ${wf?.at}`)
    if (wf) {
      const g = F.finishGeometry(wf.at[2], wf.at[3]), quads = [wf.backing, ...wf.squares, wf.arrow]
      near(`${name} finish mark`, [g.backing, ...g.squares, g.arrow].flat(2).concat(g.reach), quads.flat(2).concat(wf.reach))
      const fills = []
      let path = []
      const pen = new Proxy({ measureText: (t) => ({ width: 7 * t.length }), createLinearGradient: () => ({ addColorStop() {} }),
        beginPath() { path = [] }, lineTo(x, y) { path.push([x, y]) }, fill() { fills.push([pen.fillStyle, path]) } }, { get: (o, k) => (k in o ? o[k] : () => {}) })
      PM.paintMap(pen, { ...mm, finish: wf.at }, s)
      const k = fills.findIndex(([, q], j) => q.length === 4 && fills[j + 1]?.[1].length === 4), seen = fills.slice(k, k + quads.length)
      const [ox, oy] = [0, 1].map((a) => (seen[0][1][0][a] + seen[0][1][2][a]) / 2)
      near(`${name} finish mark as painted`, seen.flatMap(([, q]) => q.flatMap(([x, y]) => [x - ox, y - oy])), quads.flat(2))
      is(`${name} finish mark's colours`, seen.map(([c]) => c), [F.FIGURE_COLOURS.canvas, ...Array(7).fill(F.FIGURE_COLOURS.text)])
      const m = mm.box, scale = Math.min((960 - 24) / ((m[1] - m[0]) * 1.04), (600 - 64) / ((m[3] - m[2]) * 1.04))
      near(`${name} finish mark's place`, [ox, oy], [480 + (wf.at[0] - (m[0] + m[1]) / 2) * scale, 280 - (wf.at[1] - (m[2] + m[3]) / 2) * scale])
      marks++
    }
    const [pair, one, coast] = c.seededCharts, valid = s.laps.map((l) => l.valid), keep = { ideal: s.ideal, coast: s.coast }
    s.ideal = undefined
    chart(`${name} "${pair.name}"`, D.chartModel(s), pair.state, pair.title, pair.caption)
    s.laps.forEach((l) => { l.valid = l.n === s.summary.fastestN })
    chart(`${name} "${one.name}"`, D.chartModel(s), one.state, one.title, one.caption)
    s.laps.forEach((l, k) => { l.valid = valid[k] })
    s.ideal = keep.ideal
    const best = s.laps.find((l) => l.n === s.summary.fastestN)
    s.coast = new Uint8Array(s.x.length).fill(1, best.startIdx + 20, best.startIdx + 40)
    chart(`${name} "${coast.name}"`, D.chartModel(s), coast.state, coast.title, coast.caption)
    s.coast = keep.coast
    const i = R.reportInput(s, false)
    i.chapters = c.chapters
    const card = F.cardData(s, i), strip = F.stripOffered(F.stripData(s, card))
    const px = (w, h) => `&lt;${w}x${h}&gt;`
    const page = D.reportPage(H.reportHtmlInput(s, i), s.track.provisional ? null : px(1080, 1350),
      [{ title: 'Track map', caption: mm.caption, width: 960, png: px(960, 600) }, { title: cm.title, caption: cm.caption, width: 960, png: px(960, 480) }], strip ? px(1080, 1350) : null)
    const gb = bones(page), wb = bones(c.want), gw = words(page), ww = words(c.want)
    const kb = wb.findIndex((t, k) => t !== gb[k]), kw = ww.findIndex((t, k) => t !== gw[k])
    if (kb >= 0 || gb.length !== wb.length) fail(`report doc ${name} tag ${kb}: web ${gb[kb]} ≠ desktop ${wb[kb]} (${gb.length}/${wb.length})`)
    if (kw >= 0 || gw.length !== ww.length) fail(`report doc ${name} text ${kw}: web ${JSON.stringify(gw[kw])} ≠ desktop ${JSON.stringify(ww[kw])} (${gw.length}/${ww.length})`)
    // the whole file, but for the generator (WEB-91.4)
    const gen = (h) => h.replace(/(<meta name="generator" content=")[^"]*/, '$1')
    if (gen(page) !== gen(c.want)) { const a = gen(page), b = gen(c.want); let k = 0; while (a[k] === b[k]) k++; fail(`report doc ${name} at ${k}: web ${JSON.stringify(a.slice(k - 30, k + 60))} ≠ desktop ${JSON.stringify(b.slice(k - 30, k + 60))}`) }
    if (/(?:src|href)="(?!data:)|url\((?!data:)|@import|https?:\/\//.test(page)) fail(`report doc ${name}: the page names something outside itself`)
    strings += ww.length; tags += wb.length; pages++
  }
  console.log(`report doc: ${pages} whole pages equal (${tags} tags), ${strings} strings and ${ranges} view ranges equal (${widened} speed ranges widened by the desktop's own legend); ${marks} start/finish marks equal, as drawn`)
}

// WEB-97: the comparison video's plan (export/comparePlan.ts) against the desktop's own renderer's
// (dump_compare_export.py): the frame count, and per sampled output frame pane A's media time, pane
// B's frame, the track fraction and every burned string and Δ colour; the two-pane frame and its
// bitrate; the save panel's default name.
if (!realFiles.length) {
  const P = await import(pathToFileURL(join(web, 'src', 'export', 'comparePlan.ts')).href)
  const { compareName } = await import(pathToFileURL(join(web, 'src', 'export', 'saveTo.ts')).href)
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'compare_export.json'), 'utf8'))
  let pairs = 0, rows = 0, strings = 0, dT = 0, dF = 0
  const tones = {}
  for (const [name, cases] of Object.entries(fx.sessions)) {
    const s = statsSeen.get(name)
    if (!s) { fail(`compare export: no session for ${name}`); continue }
    for (const c of cases) {
      const where = `compare export ${name} lap ${c.a} vs ${c.b} at ${c.fps.toFixed(2)}`
      const p = P.comparePlan(s, c.a, c.b, c.fps)
      pairs++
      same(`${where} frames`, p.frames.length, c.n)
      same(`${where} prefix`, p.prefix, c.prefix)
      for (const [i, tA, kB, frac, capA, capB, spA, spB, delta, tone] of c.rows) {
        const f = p.frames[i]
        if (!f) { fail(`${where} frame ${i} missing`); break }
        dT = Math.max(dT, Math.abs(p.t0 + i / c.fps - tA)); dF = Math.max(dF, Math.abs(f.fraction - frac))
        same(`${where} frame ${i} pane B frame`, p.kB[i], kB)
        same(`${where} frame ${i} strings`, [f.captionA, f.captionB, f.speedA, f.speedB, f.delta, f.tone].join('|'), [capA, capB, spA, spB, delta, tone].join('|'))
        rows++; strings += 5
        tones[tone] = (tones[tone] ?? 0) + 1
      }
    }
  }
  if (!(dT <= 1e-6)) fail(`compare export: pane A's times off by ${dT} s`)
  if (!(dF <= 1e-6)) fail(`compare export: the track fraction off by ${dF}`)
  for (const g of fx.geometry) {
    const got = P.compareGeometry(...g.src, { layout: g.layout, short: g.short }), where = `${g.src} ${g.layout} ${g.short}`
    same(`compare export frame of ${where}`, [got.outW, got.outH, got.paneW, got.paneH, got.side].join(), [...g.out, ...g.pane, g.layout === 'side'].join())
    for (const [q, want] of Object.entries(g.bitrate)) same(`compare export bitrate of ${where} ${q}`, [30000 / 1001, 60000 / 1001].map((r) => P.compareBitrate(got.outW, got.outH, r, q)).join(), want.join())
  }
  // WEB-113.10: where the painter puts everything, and the choices' words, order and first answers
  let dBox = 0
  for (const b of fx.boxes) {
    const got = P.compareBoxes(P.compareGeometry(...b.src, { layout: b.layout, short: 1080 }), ...b.widths)
    const [x, y, w, h] = got.seam, halo = b.layout === 'side' ? [x - w, y, w * 3, h] : [x, y - h, w, h * 3]
    const pairs = [[got.captions, b.captions], [got.speeds, b.speeds], [got.delta, b.delta], [got.seam, b.seam], [halo, b.halo], [got.bar, b.bar]]
    for (const [g, w] of pairs) { const f = w.flat(); g.flat().forEach((v, i) => { dBox = Math.max(dBox, Math.abs(v - f[i])) }) }
  }
  if (!(dBox <= 1e-6)) fail(`compare export: a box is ${dBox} px off the desktop's`)
  const O = await import(pathToFileURL(join(web, 'src', 'export', 'compareOptions.ts')).href)
  same('compare export choices', JSON.stringify(O.KEYS.map((k) => { const c = O.CHOICES[k]; return [c.label, c.options.map((o) => o[0]), c.first, c.options.map((o) => o[1])] })), JSON.stringify(fx.choices))
  same('compare export defaults', JSON.stringify(O.configOf(O.parseChoices(null))), JSON.stringify(P.COMPARE_DEFAULTS))
  for (const [kept, want] of [['1 3 1', '1,3,1'], ['1 9 0', '1,1,0'], ['x', '0,1,0'], ['', '0,1,0']]) same(`compare export kept "${kept}"`, O.parseChoices(kept).join(), want)
  // the H.264 level covers the frame and its rate (Table A-1: MaxFS, MaxMBPS), 1080p's levels as they were
  const LEVELS = { 28: [8192, 245760], '2a': [8704, 522240], 33: [36864, 983040], 34: [36864, 2073600] }
  for (const [w, h] of fx.geometry.map((g) => g.out)) for (const src of [24, 30000 / 1001, 50, 60000 / 1001, 120000 / 1001, 240000 / 1001]) {
    const r = P.compareFps(src), mb = Math.ceil(w / 16) * Math.ceil(h / 16), [fs, mbps] = LEVELS[P.avcCodec(w, h, r).slice(-2)]
    if (mb > fs || mb * r > mbps) fail(`compare export: ${P.avcCodec(w, h, r)} cannot hold ${w}×${h} at ${r.toFixed(2)}`)
  }
  same('single-lap codecs', [30000 / 1001, 60000 / 1001].map((r) => P.avcCodec(1920, 1080, r)).join(), 'avc1.640028,avc1.64002a')
  for (const n of fx.names) same('compare export name', compareName(n.file, n.a, n.b), n.want)
  console.log(`compare export: ${pairs} pairs, ${rows} frames (${strings} strings, ${JSON.stringify(tones)}) equal; pane A |Δt| ${dT.toExponential(1)} s, fraction |Δ| ${dF.toExponential(1)}; ${fx.geometry.length} frames' sizes and bitrates, ${fx.boxes.length} layouts' boxes |Δ| ${dBox.toExponential(1)} px, the choices, ${fx.names.length} names`)
}

// WEB-170: the export's scopes, the comparison at one pass and the lap channels file (dump_export_scopes.py, the real desktop code).
// Windows within 1 µs; strings equal; the channels file's header, rows and text cells equal, each number within TOL of its column.
if (oi < 0) {
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'export_scopes.json'), 'utf8'))
  const load = (...p) => import(pathToFileURL(join(web, 'src', ...p)).href)
  const X = await load('export', 'scopes.ts'), { roomLine } = await load('export', 'estimate.ts'), P = await load('export', 'comparePlan.ts'), O = await load('export', 'compareOptions.ts')
  const { makeTelemetry } = await load('export', 'telemetry.ts'), { fmtLapTime, fmtDelta } = await load('export', 'overlay.ts')
  const { overlayName } = await load('export', 'saveTo.ts'), { channelsCsv } = await load('analysis', 'channelsCsv.ts')
  const FPS = 30000 / 1001, plain = { bar: true, g: false }
  // seconds, degrees (1e-9° is 0.1 mm), metres, m/s, km/h, g
  const TOL = { t_telemetry_s: 1e-9, t_video_s: 1e-6, elapsed_s: 1e-9, lat_deg: 1e-9, lon_deg: 1e-9, x_m: 1e-6, y_m: 1e-6, dist_m: 1e-6, speed_mps: 1e-9, speed_kmh: 1e-9, g_long: 1e-6, g_lat: 1e-6 }
  const worst = {}
  let win = 0, frames = 0, cells = 0, pairs = 0, passes = 0, files = 0
  const near = (at, got, want) => { const d = Math.max(...want.map((v, k) => Math.abs(v - got[k]))); win = Math.max(win, d); if (!(d < 1e-6)) fail(`export ${at}: ${got} ≠ desktop ${want}`) }
  /** The desktop's strip of a web frame: label, tail, tone. */
  const strip = (f) => {
    if (f.lapN === null) return null
    const text = f.pass ? f.pass.text : fmtLapTime(f.lapElapsedS), d = f.deltaS == null ? null : Math.round(f.deltaS * 100) / 100
    return [`LAP ${f.lapN}${f.tag ? ' · ⚠ not counted' : ''}   ${text}`, f.isBest ? '★ BEST' : d === null ? '' : `Δbest ${fmtDelta(f.deltaS)}`, f.isBest || d === null ? '' : f.flagged || Math.abs(d) < 0.07 ? 'level' : d < 0 ? 'ahead' : 'behind']
  }
  // The Δ is read between the lap's samples here and at the frame there: within 3 ms, so a printed hundredth may round the other way.
  let dD = 0, turned = 0
  const hold = (at, tel, rows) => { for (const [t, want, d] of rows) { const f = tel(t), got = strip(f); frames++
    if (d !== null) { const off = Math.abs(f.deltaS - d); dD = Math.max(dD, off); if (!(off < 0.003)) fail(`export ${at} at ${t}: Δ ${f.deltaS} ≠ desktop ${d}`); else if (got[1] !== want[1]) { turned++; got[1] = want[1]; got[2] = want[2] } }
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`export ${at} at ${t}: web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want)}`)
  } }
  for (const [name, c] of Object.entries(fx.sessions)) {
    const s = statsSeen.get(name), [, input] = htmlSeen.get(name) ?? []
    if (!s) { fail(`export scopes: no session for ${name}`); continue }
    const job = X.telemetryOf(s, null, plain)
    near(`${name} session`, [job.cut.from, job.cut.to], c.session.window)
    hold(`${name} session`, makeTelemetry(job, FPS), c.session.rows)
    const tel = makeTelemetry(job, FPS)
    for (const l of job.laps) { const f = tel((l.startMediaT + l.endMediaT) / 2); if (!l.isBest) same(`export ${name} lap ${l.n} Δ bar's scale`, f.bar, c.session.scales[l.n]) }
    same(`export ${name} all laps`, X.lapsOf(s, 'laps', null).map((l) => l.n).join(), c.laps.map((l) => l[0]).join())
    for (const [n, t0, t1, rows] of c.laps) {
      const lap = s.laps.find((l) => l.n === n)
      near(`${name} lap ${n}`, [lap.startMediaT, lap.endMediaT], [t0, t1])
      hold(`${name} lap ${n}`, makeTelemetry(X.telemetryOf(s, lap, plain), FPS), rows)
    }
    for (const [lapN, key, want, says] of c.passes) {
      const p = X.passOf(s, { lapN, key })
      passes++
      if (!p !== !want) { fail(`export ${name} lap ${lapN} C${key}: ${p ? 'a pass' : 'none'}, the desktop ${want ? 'has one' : 'none'}`); continue }
      if (!p) continue
      near(`${name} lap ${lapN} C${key}`, [p.cut.from, p.pass.entry, p.pass.exit, p.cut.to], want)
      const say = makeTelemetry(X.telemetryOf(s, { lapN, key }, plain), FPS)
      same(`export ${name} lap ${lapN} C${key} strip`, [p.cut.from, p.pass.exit - 0.01, p.pass.exit].map((t) => strip(say(t))[0]).join('|'), says.join('|'))
    }
    for (const w of c.compare) {
      const pair = O.passPair(s, w), at = `${name} ${w.a} vs ${w.b} at C${w.key}`
      if (!pair) { fail(`export ${at}: no pair`); continue }
      near(at, pair.clips.flat(), w.clips.flat())
      const plan = P.passPlan(s, w.a, w.b, pair, FPS)
      pairs++
      same(`export ${at} frames`, plan.frames.length, w.n)
      for (const [i, kB, ...text] of w.rows) {
        const f = plan.frames[i]
        frames++
        same(`export ${at} frame ${i}`, [plan.kB[i], f.captionA, f.captionB, f.speedA, f.speedB, f.delta, f.tone].join('|'), [kB, ...text].join('|'))
      }
    }
    for (const w of c.channels) {
      const at = `lap channels, ${name} lap ${w.lap}`, lines = (channelsCsv(s, input?.demo ?? false, w.lap) ?? '').split('\r\n')
      files++
      same(`${at}: rows`, lines.length - 1, w.lines)
      const head = w.rows[0][1].split(',')
      for (const [i, want] of w.rows) {
        if (!i) { same(`${at}: header`, lines[0], want); continue }
        const g = (lines[i] ?? '').split(','), d = want.split(',')
        same(`${at} row ${i} text`, g.slice(-3).join(), d.slice(-3).join())
        for (let k = 0; k < head.length - 3; k++) {
          const off = Math.abs(Number(g[k]) - Number(d[k]))
          cells++
          worst[head[k]] = Math.max(worst[head[k]] ?? 0, off)
          if (!(off <= TOL[head[k]])) fail(`${at} row ${i} ${head[k]}: web ${g[k]} ≠ desktop ${d[k]}`)
          if (!/^-?\d+\.\d+(e-\d\d+)?$/.test(g[k])) fail(`${at} row ${i} ${head[k]}: ${g[k]} is not how the desktop writes a number`)
        }
      }
    }
  }
  for (const [n, corner, want] of fx.names) same('export name', overlayName('GX010067.MP4', n, corner ?? undefined), want)
  same('export scopes', X.SCOPES.map((x) => x[1]).join('|'), fx.words.join('|'))
  for (const [kept, want] of [['3 1 0', '3,1,0'], ['9 1 1', '0,1,1'], [null, '0,0,0'], ['x', '0,0,0']]) same(`export kept "${kept}"`, X.parseKept(kept).join(), want)
  for (const [bytes, room, want] of [[6.9e9, 1.2e9, ' This browser has room for about 1.2 GB more, so it may not fit: free some, or export fewer laps.'], [6.9e9, 1e10, ''], [6.9e9, Infinity, ''],
    [6.9e9, null, ' Pick a disk with that much free: the browser cannot see how full it is.'], [1e8, null, '']]) same(`room ${room} for ${bytes}`, roomLine(bytes, room), want)
  if (pairs < 4 || files < 4 || passes < 20) fail(`export scopes: only ${pairs} pairs, ${files} files, ${passes} passes`)
  console.log(`export scopes (WEB-170): ${passes} passes, ${frames} frames' strings and every lap's Δ bar scale equal (the Δ within ${(dD * 1000).toFixed(1)} ms: ${turned} hundredths round the other way), windows within ${win.toExponential(1)} s, ${pairs} pairs at a pass; ${files} lap channels files: header, rows and text equal, ${cells} numbers within ${Object.entries(worst).map(([k, v]) => `${k} ${v.toExponential(0)}`).join(', ')}`)
}

// ---- WEB-180: a long export's file (export/longMp4.ts) against mediabunny's own ordinary MP4 of the same made-up packets, read back
// by mediabunny: every packet's time, length, kind, bytes and place in the order equal, in five shapes. Then an hour of them: what is
// held may grow by 10 MB from the 10th minute to the 60th (measured 3; the ordinary file's 50), 45 at the end (20; 138).
if (oi < 0) {
  const { longMp4 } = await import(pathToFileURL(join(web, 'src', 'export', 'longMp4.ts')).href)
  const { setFlagsFromString } = await import('node:v8'), { runInNewContext } = await import('node:vm')
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc'), used = () => { const m = process.memoryUsage(); return m.heapUsed + m.arrayBuffers }
  const FPS = 60000 / 1001, SR = 48000, AAC = 1024 / SR, MB = 1048576
  const avcC = Uint8Array.from(atob('AWQAKP/hABtnZAAorNlAeAIn5cBEAAADAAQAAAMA8DxgxlgBAARo7jyA'), (c) => c.charCodeAt(0))
  const make = async (long, { min, sound = true, late = 0, gap = 0, b = false, before = 0, tight = false, at }) => {
    const n = Math.round(min * 60 * FPS), an = sound ? Math.floor(min * 60 / AAC) : 0
    const room = { v: Math.ceil((min * 60 + 10) * FPS * 1.2) + 64, a: Math.ceil((min * 60 + 10) / AAC * 1.33) + 64 }
    let file = new Uint8Array(at ? 0 : MB), size = 0
    const put = (d, p) => {
      size = Math.max(size, p + d.length)
      if (at) return
      while (p + d.length > file.length) { const g = new Uint8Array(file.length * 2); g.set(file); file = g }
      file.set(d, p)
    }
    const l = long ? longMp4(tight ? { v: -5400, a: 0 } : room, put) : null
    const ws = new WritableStream({ write: async (c) => { await (l ? l.write(c.data, c.position) : put(c.data, c.position)) }, close: () => l?.finish() })
    const out = new MP.Output({ format: l ? l.format : new MP.Mp4OutputFormat({ fastStart: 'reserve' }), target: new MP.StreamTarget(ws, { chunked: true, chunkSize: at ? 65536 : 4 * MB }) })
    const v = new MP.EncodedVideoPacketSource('avc'), a = new MP.EncodedAudioPacketSource('aac')
    out.addVideoTrack(v, { frameRate: FPS, maximumPacketCount: room.v })
    if (sound) out.addAudioTrack(a, { maximumPacketCount: room.a })
    await out.start()
    let k = 0
    for (let i = 0; i < n; i++) {
      const g = i % 120, x = b && g && g < 118 ? i + [2, -1, -1][(g - 1) % 3] : i
      for (; k < an && k * AAC <= i / FPS + 0.25; k++) {
        await a.add(new MP.EncodedPacket(new Uint8Array(20 + k % 90).fill(k), 'key', late + k * AAC + (k > 500 ? gap : 0), AAC), k ? undefined : { decoderConfig: { codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: 2, description: new Uint8Array([0x11, 0x90]) } })
      }
      await v.add(new MP.EncodedPacket(new Uint8Array(g ? 40 + (i * 7919) % 120 : 500).fill(i), g ? 'delta' : 'key', x / FPS - before, 1 / FPS), i ? undefined : { decoderConfig: { codec: 'avc1.640028', codedWidth: 1920, codedHeight: 1080, description: avcC } })
      const wait = at?.(i / FPS / 60)
      if (wait) await wait
    }
    await at?.(min)
    await out.finalize()
    await at?.(Infinity)
    return file.subarray(0, size)
  }
  const MP = await import('mediabunny')
  const read = async (file) => {
    const input = new MP.Input({ source: new MP.BufferSource(file), formats: [MP.MP4] }), out = []
    for (const t of await input.getTracks()) {
      out.push([t.type, await t.getCodec(), await t.computeDuration(), await t.getFirstTimestamp()].join(' '))
      for await (const p of new MP.EncodedPacketSink(t).packets()) {
        let h = 0
        for (const x of p.data) h = (h * 31 + x) | 0
        out.push([p.timestamp.toFixed(6), p.duration.toFixed(6), p.type, p.data.length, h].join(' '))
      }
    }
    return out
  }
  const top = (f) => { const d = new DataView(f.buffer, f.byteOffset, f.byteLength), k = []; for (let p = 0; p + 8 <= f.length;) { k.push(String.fromCharCode(...f.subarray(p + 4, p + 8))); p += d.getUint32(p) === 1 ? Number(d.getBigUint64(p + 8)) : d.getUint32(p) } return k.join(' ') }
  let packets = 0
  const SHAPES = { 'an export': { min: 0.4 }, 'no sound': { min: 0.2, sound: false }, 'sound late, with a hole': { min: 0.4, late: 0.013, gap: 0.03 }, 'frames out of order': { min: 0.4, b: true, late: 0.005 }, 'frames before 0': { min: 0.2, before: 4 / FPS }, 'no room at the head': { min: 0.2, tight: true } }
  for (const [what, shape] of Object.entries(SHAPES)) {
    const mine = await make(true, shape), got = await read(mine), want = await read(await make(false, shape))
    const boxes = shape.tight ? 'ftyp free mdat moov' : 'ftyp moov free mdat'
    if (top(mine) !== boxes) fail(`WEB-180, ${what}: the file is ${top(mine)}, not ${boxes}`)
    const i = want.findIndex((x, k) => x !== got[k])
    if (i >= 0 || got.length !== want.length) fail(`WEB-180, ${what}: ${got.length} lines of ${want.length}; the first other: ${got[i]}, not ${want[i]}`)
    packets += want.length
  }
  // What is let go of is counted out some time after a collection, so each figure is the least of a few.
  const settled = async () => { let least = Infinity; for (let i = 0; i < 6; i++) { gc(); await new Promise((r) => setTimeout(r, 15)); least = Math.min(least, used()) } return least }
  const zero = await settled()
  let ten = NaN, held = NaN, most = NaN
  await make(true, { min: 60, async at(m) {
    if (m === Infinity) most = used() - zero
    else if (m === 60) held = (await settled()) - zero
    else if (m >= 10 && Number.isNaN(ten)) ten = (await settled()) - zero
  } })
  // (The writer's own blocks, 4 MB in the page, are small here: what is left is what grows.)
  const grew = (held - ten) / MB
  if (grew > 10) fail(`WEB-180: ${grew.toFixed(1)} MB more held at 60 min than at 10`)
  if (most / MB > 45) fail(`WEB-180: the index of an hour took ${(most / MB).toFixed(1)} MB`)
  console.log(`long export (WEB-180): ${packets} packets in ${Object.keys(SHAPES).length} shapes equal to an ordinary MP4's; an hour at 60 fps holds ${(held / MB).toFixed(1)} MB (${grew.toFixed(1)} more than 10 min), ${(most / MB).toFixed(1)} at the end`)
}

// ---- WEB-113.17: the lap card's "NEW PB" (store/pbMark.ts) against LibraryController._decide_card and
// share_card.pb_mark on seeded libraries (dump_pb_mark.py), then the web's own refusals (WEB-113.18).
{
  const { judge } = await import(pathToFileURL(join(web, 'src', 'store', 'pbMark.ts')).href)
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'pb_mark.json'), 'utf8'))
  const of = ([key, timeS, startMs, way]) => ({ key, timeS, startMs, way, laps: 10 })
  let marks = 0
  fx.cases.forEach((c, k) => { const rows = c.rows.map(of); marks += !!c.want; same(`PB mark of library ${k}`, judge(rows, rows[c.me]), c.want) })
  const noon = (d) => Date.UTC(2026, 7, d, 12), me = of(['GX0009', 44, noon(30), 1]), was = of(['GX0001', 44.1, noon(2), 1])
  const said = (...rows) => judge([me, ...rows], me)
  same('PB mark', said(was), 'NEW PB · −0.10 s vs 2 Aug')
  same('PB mark, a row with no clock', said(was, of(['GX0002', 45, 0, 0])), '')
  same('PB mark, no clock here', judge([was], { ...me, startMs: 0 }), '')
  same('PB mark, another chapter of this recording', said(was, { ...of(['GX0009', 44.5, noon(30) + 9e5, 1]), laps: 4 }), 'NEW PB · −0.10 s vs 2 Aug')
  same('PB mark, part of a fuller recording', said(was, { ...of(['GX0009', 44.5, noon(30) - 9e5, 1]), laps: 14 }), '')
  same('PB mark, the same number on another day', said(of(['GX0009', 44.2, noon(3), 1])), 'NEW PB · −0.20 s vs 3 Aug')
  // WEB-165: the kept best is what the laps say now (library.upsert): cut anew without a clean lap the recording has none, one chapter alone does
  // not displace all of them, and the others' best stands again.
  const { decide } = await import(pathToFileURL(join(web, 'src', 'store', 'pbs.ts')).href)
  const day = (key, times, files, startMs, timing = {}) => ({ key, track: { name: 'Loop', provisional: false }, timing: { media: false, droppedFraction: 0, lapDropouts: [0, 2], ...timing }, raw: { chapterNames: files }, stats: { report: { wall: startMs } }, corners: { list: [] },
    laps: times.map((timeS, i) => ({ n: i + 1, timeS, valid: true, clean: timeS < 60 })) })
  const bestOf = (r) => r && [r.timeS, r.sessionId, r.rows.map((x) => `${x.key} ${x.timeS}`).join()]
  const both = ['GX010009.MP4', 'GX020009.MP4'], other = decide(day('GX0001', [45], ['GX010001.MP4'], noon(2)), 'other', 2, undefined, [], [])[1]
  const [v1, first] = decide(day('GX0009', [44, 46], both, noon(3)), 'mine', 3, other, other.rows, [])
  same('PB kept', JSON.stringify([v1.kind, ...bestOf(first)]), JSON.stringify(['pb', 44, 'mine', 'GX0001 45,GX0009 44']))
  const [v2, slower] = decide(day('GX0009', [44.5, 46], both, noon(3)), 'mine', 3, first, first.rows, [])
  same('PB kept, a slower cut', JSON.stringify([v2.kind, ...bestOf(slower)]), JSON.stringify(['pb', 44.5, 'mine', 'GX0001 45,GX0009 44.5']))
  const [v3, none] = decide(day('GX0009', [70, 71], both, noon(3)), 'mine', 3, first, first.rows, [{ id: 'other', key: 'GX0001', track: 'Loop', fastestS: 45, date: 2 }])
  same('PB kept, a cut without a clean lap', JSON.stringify([v3, ...bestOf(none)]), JSON.stringify([null, 45, 'other', 'GX0001 45']))
  const [v5, guess] = decide(day('GX0009', [40], both, noon(3), { media: true }), 'mine', 3, first, first.rows, [])
  same('PB kept, estimated timing', JSON.stringify([v5, ...bestOf(guess)]), JSON.stringify([null, 45, 'GX0001:', 'GX0001 45']))
  same('PB kept, the only recording cut so', decide(day('GX0009', [70], both, noon(3)), 'mine', 3, { ...first, rows: [] }, [], [])[1], undefined)
  const [v4, part] = decide(day('GX0009', [46], both.slice(0, 1), noon(3)), 'mine', 3, first, first.rows, [])
  same('PB kept, one chapter alone', JSON.stringify([v4.kind, ...bestOf(part)]), JSON.stringify(['behind', 44, 'mine', 'GX0001 45,GX0009 44']))
  console.log(`PB mark: ${fx.cases.length} seeded libraries, ${marks} marks and ${fx.cases.length - marks} refusals equal`)
}

// ---- WEB-210: the focus corners (focus.ts) against studio/focus.py and Session.focus_samples (dump_focus.py)
if (oi < 0) {
  const F = await import(pathToFileURL(join(here, 'focus.ts')).href), fx = JSON.parse(readFileSync(join(here, 'fixtures', 'focus.json'), 'utf8'))
  let measured = 0, worst = 0, said = 0
  const near = (at, got, want) => {
    if ((got === null) !== (want === null) || (want && (got.n !== want[2] || got.of !== want[3]))) return fail(`focus ${at}: web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want)}`)
    if (!want) return
    const off = Math.max(Math.abs(got.median - want[0]), Math.abs(got.iqr - want[1]))
    measured++
    worst = Math.max(worst, off)
    if (!(off < 1e-6)) fail(`focus ${at}: ${off} s off`)
  }
  for (const [name, w] of Object.entries(fx.sessions)) {
    const s = statsSeen.get(name)
    if (!s) { fail(`focus: no session for ${name}`); continue }
    const x = { ...F.contextOf(s, 'me', 'T'), track: 'T', verified: true, degraded: false }, items = (s.corners?.list ?? []).flatMap((c) => F.itemsOf(s, [c.n], x))
    if (x.rotation !== w.rotation || Math.abs(x.lapTotal - w.lapTotal) > 1e-6 || x.corners?.length !== w.corners?.length || items.length !== w.items.length) fail(`focus ${name}: ${items.length} items, rotation ${x.rotation} ≠ ${w.items.length}, ${w.rotation}`)
    items.forEach((i, k) => {
      const d = w.items[k]
      near(`${name} C${i.cid}`, i, d && [d.median, d.iqr, d.n, d.of])
      if (d && (i.cid !== d.cid || i.direction !== d.direction || Math.abs(i.enter - d.enter) + Math.abs(i.exit - d.exit) > 1e-9)) fail(`focus ${name} C${i.cid}: another stretch than the desktop's C${d.cid}`)
    })
    F.samples(s, w.windows).forEach((g, k) => near(`${name} window ${w.windows[k]}`, g, w.samples[k]))
  }
  fx.cases.forEach((c, k) => {
    const now = c.samples.map((v) => v && { median: v[0], iqr: v[1], n: v[2], of: v[3] }), r = F.verdict(c.items, c.ctx, now, c.records, fx.today, c.kept), w = c.want, offer = F.replaceOffer(r, c.top)
    const got = { outcomes: r.outcomes.map((o) => [o.kind, o.block, o.delta, o.label]), lines: F.reportLines(r), headline: w.headline === null ? null : F.headline(r), unrecorded: r.unrecorded, dry: F.dryPrompt(r),
      offer, offerLabel: offer && F.replaceLabel(offer, r.day), refusal: r.refusal, ids: F.todayIds(c.items, c.ctx).map((i) => i.cid), covered: [...F.covered(c.items, c.ctx.corners)].sort((a, b) => a - b) }
    for (const f of Object.keys(w)) { said++; if (JSON.stringify(got[f]) !== JSON.stringify(w[f])) fail(`focus case ${k} ${f}: web ${JSON.stringify(got[f])} ≠ desktop ${JSON.stringify(w[f])}`) }
  })
  if (measured < 50) fail(`focus: only ${measured} samples compared`)
  console.log(`  focus corners (WEB-210): ${measured} samples within ${worst.toExponential(1)} s of the desktop's; ${said} verdicts, lines and offers of ${fx.cases.length} lists equal to its own`)
}

// ---- WEB-172: the logbook (diary.ts, pbChart.ts, track.ts) against session_record, LibraryDialog and track_db (dump_diary.py)
const diaryFx = oi < 0 ? JSON.parse(readFileSync(join(here, 'fixtures', 'diary.json'), 'utf8')) : null
if (diaryFx) {
  const D = await import(pathToFileURL(join(here, 'diary.ts')).href), P = await import(pathToFileURL(join(here, 'pbChart.ts')).href), T = await import(pathToFileURL(join(here, 'track.ts')).href)
  const flat = (v) => JSON.stringify(v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v)
  const eq = (what, g, w) => { if (flat(g) !== flat(w)) fail(`logbook, ${what}: web ${flat(g)} ≠ desktop ${flat(w)}`) }
  const { all, pairs } = diaryFx.records, held = all.map((r) => D.tidy(r.raw, 1))
  all.forEach((r, k) => {
    const d = held[k], { updated: _, ...rest } = d ?? {}
    eq(`record ${k} is empty`, d === null, r.empty)
    if (d) eq(`record ${k}`, rest, r.norm)
    eq(`record ${k} says`, [D.conditionsText(d), D.kartNoText(d), D.tyreText(d), D.pressureText(d), D.kartText(d)], r.says)
    eq(`record ${k} in a line`, D.summaryLine(d), r.line)
    eq(`record ${k}, own kart`, D.OWN_KART.some((f) => d?.[f] !== undefined), r.own)
  })
  const seen = new Set()
  pairs.forEach((p, k) => {
    const a = held[p.a], b = held[p.b], pre = D.prefill(a, p.laps)
    eq(`pair ${k}`, D.comparable(a, b), p.diff)
    eq(`pair ${k}, karts`, D.kartPair(a, b), p.karts)
    eq(`pair ${k}, like for like`, D.likeForLike(a, b, p.when), p.like)
    eq(`form ${k}`, { pressure_unit: 'psi', ...pre }, p.pre)
    eq(`form ${k}, carried over`, D.carriedLine(pre), p.carried)
    for (const d of p.diff) seen.add(d.split(' ')[0])
  })
  if (seen.size < 10) fail(`logbook: only ${[...seen]} differ in any pair`)
  let charts = 0, rings = 0, wet = 0, days = 0, none = 0
  const close = (what, g, w, tol) => { if (g.length !== w.length || g.some((v, i) => !(Math.abs(v - w[i]) <= tol))) fail(`logbook, ${what}: web ${g} ≠ desktop ${w}`) }
  diaryFx.libraries.forEach((l, k) => {
    const rows = l.rows.map(([id, track, date, startMs, way, best, trust, w]) => ({ id, track, date, startMs, way, best, trust, wet: w }))
    rows.forEach((r, i) => {
      const w = l.charts[i], [some, name] = P.oneWay(rows, r.track, r.way), c = P.pbChart(some, name), at = `library ${k}, row ${i}`
      charts++
      eq(`${at}: the line`, c.summary, w.summary)
      eq(`${at}: the title`, c.title, w.title)
      eq(`${at}: nothing to draw`, c.empty, w.empty)
      eq(`${at}: the best`, P.bestOne(some)?.id ?? null, w.best)
      close(`${at}: x`, c.points.map((p) => p.x), w.pts[0], 1e-6)
      close(`${at}: y`, c.points.map((p) => p.y), w.pts[1], 0)
      close(`${at}: rings`, c.points.filter((p) => p.pb).map((p) => p.x), w.rings, 1e-6)
      close(`${at}: wet`, c.points.filter((p) => p.wet).map((p) => p.x), w.wet, 1e-6)
      rings += w.rings.length; wet += w.wet.length
      if (!w.x) { none++; return }
      close(`${at}: x range`, c.x, w.x, 1e-6)
      close(`${at}: y range`, c.y, w.y, 1e-9)
      eq(`${at}: days`, P.byDay(c), w.byDay)
      if (w.days) { days++; eq(`${at}: the days named`, P.dayTicks(c, w.size, w.label), w.days) }
    })
  })
  if (!(rings && wet && days && none)) fail(`logbook: ${rings} rings, ${wet} wet, ${days} axes of days, ${none} empty charts: one kind is in no library`)
  let saved = 0
  for (const [name, w] of Object.entries(diaryFx.tracks)) {
    const s = statsSeen.get(name)
    if (!w) continue
    if (!s) { fail(`saved track: no session for ${name}`); continue }
    const raw = { ...s.raw, imu: undefined }, meta = { key: 'saved', name: s.name, bytes: s.bytes }, near = (what, a, b, tol) => close(`saved track ${name}, ${what}`, a.flat(3), b.flat(3), tol)
    const e = analyzeDetailed(raw, core, meta, { gpsLagS: 0 }).analysis.asTrack(w.line, w.sectors)
    near('its middle', e.centroid, w.entry.centroid, 1e-12); near('its extent', e.bbox, w.entry.bbox, 1e-12); near('its line', e.start, w.entry.start, 1e-11); near('its sector lines', e.sectors, w.entry.sectors, 1e-11)
    const again = analyzeDetailed(raw, core, meta, { gpsLagS: 0, tracks: [{ name: 'Mine', ...e }] }).session, t = again.track
    eq(`saved track ${name}, opened again`, [t.name, !t.provisional], [w.again.name, w.again.verified])
    near('the line it is timed by', t.line, w.again.line, 1e-5); near('the sector lines it opens with', t.sectors ?? [], w.again.sectors, 1e-5)
    near('its laps', again.laps.map((l) => l.timeS), w.again.laps.map((l) => l[0]), 1e-6); eq(`saved track ${name}, laps that count`, again.laps.map((l) => l.valid), w.again.laps.map((l) => l[1]))
    // told where its line was put, it needs no track to be known by
    const told = analyzeDetailed(raw, core, meta, { gpsLagS: 0, home: { name: 'Mine', line: t.line } }).session
    eq(`saved track ${name}, held again`, told.laps, again.laps)
    statsSeen.delete('saved'); analysisSeen.delete('saved')
    saved++
  }
  eq('no saved track', T.withSaved([]).map((t) => t.name), T.SEED.map((t) => t.name))
  eq('one over a built-in', T.withSaved([{ ...T.SEED[1], bbox: [1, 2, 3, 4] }]).map((t) => [t.name, !!t.bbox]), T.SEED.map((t, i) => [t.name, i === 1]))
  if (T.detectTrack(...T.SEED[1].centroid, T.withSaved([{ name: 'Far', centroid: [T.SEED[1].centroid[0] + 0.0136, T.SEED[1].centroid[1]], start: T.SEED[1].start }])).name !== 'Sandown Park') fail('saved track: the nearer one is not taken')
  console.log(`logbook: ${all.length} records and ${pairs.length} pairs in the desktop's words, ${charts} charts of best laps with ${rings} rings, ${saved} saved tracks known again`)
}

// ---- WEB-98: the social app's sample world and its arithmetic ------------------------------------
// The generator is a pure function of its seed (the digest is the content's: a change to it is a
// decision, re-typed here), its laps are lap-like, nothing in it says where or by whom; the thirds,
// the Δ and the leaderboard are held on hand-made cases and on every sample track.
{
  const W = await import('../social/synthetic.ts'), Q = await import('../social/maths.ts'), RT = await import('../social/routes.ts')
  const C = await import('../social/contracts.ts')
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`social ${what}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`) }
  const plain = (w) => JSON.stringify({ ...w, followers: [...w.followers], saves: [...w.saves] })
  const w = W.makeWorld()
  eq('same seed, same world', plain(W.makeWorld()) === plain(w), true)
  eq('another seed, another world', plain(W.makeWorld(7)) === plain(w), false)
  // WEB-114: `?social-scale=`: a longer world is the same one going on into the past; an empty one has its tracks and drivers
  const said = (p) => [p.id, p.author.id, p.track.id, p.lapTimeS, p.createdAt, p.caption].join()
  const big = W.makeWorld(W.SEED, 500), none = W.makeWorld(W.SEED, 0)
  eq('500 laps, twice the same', big.posts.length === 500 && plain(W.makeWorld(W.SEED, 500)) === plain(big), true)
  eq('its first 60 are the sample world\'s', big.posts.slice(0, 60).map(said).join('|'), w.posts.slice(0, 60).map(said).join('|'))
  eq('newest first to the last of them', big.posts.every((p, i) => !i || p.createdAt < big.posts[i - 1].createdAt), true)
  eq('nobody has shared', [none.posts.length, none.comments.length, none.tracks.length, none.users.length].join(), [0, 0, w.tracks.length, w.users.length].join())
  eq('sizes', [w.users.length, w.tracks.length, w.posts.length], [24, 10, 210])
  eq('ids and handles unique', [new Set(w.posts.map((p) => p.id)).size, new Set(w.users.map((u) => u.handle)).size, w.users.every((u) => C.HANDLE_RE.test(u.handle))], [210, 24, true])
  for (const t of w.tracks) {
    const o = t.outline, side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
    let cross = 0
    for (let i = 0; i < o.length; i++) for (let j = i + 2; j < o.length; j++) {
      if (i === 0 && j === o.length - 1) continue
      const [a, b, c, d] = [o[i], o[i + 1], o[j], o[(j + 1) % o.length]]
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) cross++
    }
    eq(`${t.name}'s outline crosses itself`, cross, 0)
  }
  for (const p of w.posts) {
    const { t, speed, x, y } = p.trace, n = t.length
    if (n !== Q.TRACE_N || [speed, x, y].some((a) => a.length !== n)) fail(`social ${p.id}: columns differ in length`)
    if (t[0] !== 0 || Math.abs(t[n - 1] - p.lapTimeS) > 1e-9 || t.some((v, i) => i && v <= t[i - 1])) fail(`social ${p.id}: elapsed time is not the lap's`)
    if (Math.round(1000 * p.sectorsS.reduce((a, b) => a + b, 0)) !== Math.round(1000 * p.lapTimeS)) fail(`social ${p.id}: the thirds do not sum to the lap`)
    if (p.lapTimeS < 20 || p.lapTimeS > 90 || p.trace.minSpeed < 5 || p.trace.maxSpeed > 45) fail(`social ${p.id}: not lap-like (${p.lapTimeS} s, ${p.trace.minSpeed}-${p.trace.maxSpeed} m/s)`)
    const v = p.trace.lengthM / p.lapTimeS
    if (v < p.trace.minSpeed || v > p.trace.maxSpeed) fail(`social ${p.id}: its length and time disagree with its speeds`)
  }
  eq('comment counts', w.posts.map((p) => p.commentCount), w.posts.map((p) => w.comments.filter((c) => c.postId === p.id).length))
  eq('newest first', w.posts.every((p, i) => !i || p.createdAt < w.posts[i - 1].createdAt), true)
  // a leaderboard by hand: best per driver, equal times share a rank, the class filter re-bases the gaps
  const lap = (who, s, cls, at) => ({ id: `${who}${at}`, author: { id: who }, lapTimeS: s, vehicleClass: cls, createdAt: at, visibility: 'public' })
  const made = [lap('a', 41.5, 'Junior', 1), lap('b', 40.25, 'Senior', 2), lap('a', 40.75, 'Junior', 3), lap('c', 40.75, 'Junior', 4), lap('d', 42.001, 'Junior', 5)]
  const show = (r) => r.map((e) => [e.rank, e.post.author.id, e.gapS])
  eq('leaderboard', show(Q.rankLaps(made)), [[1, 'b', 0], [2, 'a', 0.5], [2, 'c', 0.5], [4, 'd', 1.751]])
  eq('leaderboard by class', show(Q.rankLaps(made, 'Junior')), [[1, 'a', 0], [1, 'c', 0], [3, 'd', 1.251]])
  eq('leaderboard of nothing', Q.rankLaps([]), [])
  // Δ and thirds on a lap at 10 m/s against one at 8 m/s
  const flat = (v) => Q.makeTrace({ dist: [0, 50, 400], t: [0, 50 / v, 400 / v], speed: [v, v, v], x: [0, 50, 400], y: [0, 0, 0] }, 400 / v)
  const d = Q.deltaTo(flat(10), flat(8))
  eq('Δ', [d[0], d[100], d[200]].map((q) => +q.toFixed(6)), [0, -5, -10])
  eq('thirds', Q.sectorsOf(flat(10)), [13.333, 13.334, 13.333])
  // WEB-100: a clip's clock along the lap and back again, on a lap that slows; both ends clamped
  const clock = Array.from(Q.alongLap([10, 20, 30, 50], [2, 3, 5, 8], 5))
  eq('the clip\'s clock', clock, [2, 3, 5, 6.5, 8])
  eq('time to place and back', [0, 0.1, 0.25, 0.6, 1].map((f) => +Q.fractionAt(clock, Q.atFraction(clock, f)).toFixed(9)), [0, 0.1, 0.25, 0.6, 1])
  eq('places off the clip', [Q.fractionAt(clock, -1), Q.fractionAt(clock, 99), Q.fractionAt([0, 0, 1], 0)], [0, 1, 0])
  eq('no trace from a parked lap', Q.makeTrace({ dist: [0, 0], t: [0, 9], speed: [0, 0], x: [0, 0], y: [0, 0] }, 9), null)
  eq('routes', ['', '#/', '#/analyse', '#/lap/a%2Fb', '#/lap/a/vs/b', '#/track/q', '#/u/x', '#/me', '#/lap', '#/%', '#/following', '#/tracks', '#/tracks/x', '#/records', '#/lap/a/analysis', '#/lap/a/analysis/vs/b', '#/lap/a/analysis/b'].map((h) => RT.parseRoute(h)),
    [{ page: 'home', scope: 'everyone' }, { page: 'home', scope: 'everyone' }, { page: 'analyse' }, { page: 'lap', id: 'a/b', vs: null }, { page: 'lap', id: 'a', vs: 'b' },
      { page: 'track', id: 'q' }, { page: 'user', handle: 'x' }, { page: 'me' }, { page: 'lost' }, { page: 'lost' },
      { page: 'home', scope: 'following' }, { page: 'tracks' }, { page: 'lost' },
      { page: 'records' }, { page: 'study', id: 'a', vs: null }, { page: 'study', id: 'a', vs: 'b' }, { page: 'lost' }])
  // WEB-102: the records by hand, given out of order. a sets it, b ties (nothing), a betters its own (a record), c
  // starts behind (nothing), c betters itself (a best), b takes it; another class and another track are their own.
  const at = (id, who, s, when, cls = 'Junior', track = 'T') => ({ id, author: { id: who }, lapTimeS: s, vehicleClass: cls, createdAt: when, track: { id: track, name: track }, visibility: 'public' })
  const laps = [at('6', 'b', 39.9, 6), at('1', 'a', 41, 1), at('2', 'b', 41, 2), at('3', 'a', 40.5, 3), at('4', 'c', 42, 4), at('5', 'c', 41.75, 5), at('7', 'a', 45, 7, 'Senior'), at('8', 'a', 50, 8, 'Junior', 'S')]
  const told = (l) => [...Q.honoursOf(l).honours].map(([id, h]) => `${id} ${h.kind} ${h.byS} ${h.stands}`).sort()
  eq('honours', told(laps), ['1 record null false', '3 record 0.5 false', '5 best 0.25 true', '6 record 0.6 true', '7 record null true', '8 record null true'])
  eq('honours, the holder deleted', told(laps.filter((p) => p.id !== '6')), ['1 record null false', '3 record 0.5 true', '5 best 0.25 true', '7 record null true', '8 record null true'])
  const steps = (h) => h.map((s) => [s.lap.id, s.byS, s.until])
  const bk = Q.recordBook(laps)
  eq('record book', bk.map((t) => [t.track.id, t.classes.map((c) => [c.vehicleClass, c.lap.id, c.marginS, c.second?.id ?? null, steps(c.history)])]),
    [['S', [['Junior', '8', null, null, [['8', null, null]]]]],
      ['T', [['Junior', '6', 0.6, 'a', [['6', 0.6, null], ['3', 0.5, 6], ['1', null, 3]]], ['Senior', '7', null, null, [['7', null, null]]]]]])
  eq('a tie is no margin', Q.recordBook(laps.slice(1, 3))[0].classes.map((c) => [c.lap.id, c.marginS, c.second.id]), [['1', 0, 'b']])
  // WEB-111: a lap that not everyone sees ranks nowhere, though it is the quickest; by pace it has its place, or the last where nothing is ranked
  const shut = [{ ...at('9', 'd', 30, 9), visibility: 'private' }, { ...at('10', 'd', 31, 10), visibility: 'followers' }, { ...at('11', 'd', 30, 11, 'KZ', 'S'), visibility: 'private' }]
  eq('private laps in the honours, the book and a leaderboard', [told([...shut, ...laps]), JSON.stringify(Q.recordBook([...shut, ...laps])), Q.rankLaps(shut)], [told(laps), JSON.stringify(bk), []])
  const paced = Q.feedOf([...shut, ...laps], { sort: 'pace' }), inFours = []
  let next = null
  do { const p = Q.pageOf(paced, next, 4); inFours.push(...p.items); next = p.next } while (next)
  eq('private laps by pace', [paced.map((p) => p.id).filter((i) => +i > 8), paced[0].offRecord < 0, paced.at(-1).id, 'offRecord' in paced.at(-1), inFours.map((p) => p.id)], [['9', '10', '11'], true, '11', false, paced.map((p) => p.id)])
  for (const t of Q.recordBook(w.posts)) for (const c of t.classes) {
    eq(`${t.track.name} ${c.vehicleClass}: the holder leads the leaderboard`, Q.rankLaps(w.posts.filter((p) => p.track.id === t.track.id), c.vehicleClass)[0].post.id, c.lap.id)
  }
  // ...a sample lap in full: the trace's own samples are among it, and the analysis app's Δ on the Session made
  // of two of them is the lap page's, to the millisecond, at every sample; as is the last to the lap table's.
  const full = new Map(), it = W.worldInSteps(W.SEED, full)
  while (!it.next().done);
  const TS = await import('../social/toSession.ts'), CMP = await import('./compare.ts')
  let gs = 0
  for (const [id, f] of full) {
    const p = w.posts.find((q) => q.id === id), tele = f(), rec = Q.rankLaps(w.posts.filter((q) => q.track.id === p.track.id))[0].post
    if (tele.t.length !== Q.TELEMETRY_N || p.trace.t.some((v, i) => tele.t[4 * i] !== v || tele.speed[4 * i] !== p.trace.speed[i])) fail(`social ${id}: its telemetry is not its trace`)
    if (tele.g.across.length !== Q.TELEMETRY_N || !tele.g.across.every((v) => Math.abs(v) < 4) || !tele.g.along.every((v) => Math.abs(v) < 3)) fail(`social ${id}: g out of a kart's reach`)
    gs = Math.max(gs, ...tele.g.across.map(Math.abs))
    const s = TS.toSession(id, 'x', 'y', [{ tele, label: 'a' }, { tele: full.get(rec.id)(), label: 'b' }])
    const want = Q.deltaTo(p.trace, rec.trace)
    want.forEach((d, i) => { if (Math.abs(CMP.deltaBetween(s, 1, 2, s.t[4 * i]) - d) > 1e-6) fail(`social ${id}: Δ at sample ${i}: ${CMP.deltaBetween(s, 1, 2, s.t[4 * i])} ≠ ${d}`) })
  }
  // WEB-105: the feed's filters, its order and its pages, over the sample laps against a plain count of them
  const ids = (l) => l.map((p) => p.id).join()
  for (const q of [{}, { trackId: 'marrow-bay' }, { vehicleClass: 'Junior', conditions: 'Dry' }, { since: w.posts[20].createdAt }, { video: true }]) {
    const want = w.posts.filter((p) => (!q.trackId || p.track.id === q.trackId) && (!q.vehicleClass || p.vehicleClass === q.vehicleClass) && (!q.conditions || p.conditions === q.conditions) && !(p.createdAt < q.since) && !q.video)
    eq(`feed ${JSON.stringify(q)}`, ids(Q.feedOf(w.posts, q)), ids(want))
    for (const sort of ['newest', 'pace']) {
      const all = Q.feedOf(w.posts, { ...q, sort }), got = []
      let c = null, pages = 0
      do { const p = Q.pageOf(all, c, 7); got.push(...p.items); c = p.next; pages++ } while (c && pages < 99)
      eq(`feed ${JSON.stringify(q)} by ${sort}, in pages of 7`, ids(got), ids(all))
    }
  }
  const pace = Q.feedOf(w.posts, { sort: 'pace' }), stand = Q.recordBook(w.posts).flatMap((t) => t.classes.map((c) => c.lap.id))
  eq('by pace: the records first', pace.slice(0, stand.length).map((p) => p.id).sort(), stand.sort())
  if (!pace.every((p, i) => !i || p.offRecord >= pace[i - 1].offRecord)) fail('social: by pace, not in order')
  // a lap shared while the list is open moves nothing on the next page
  const fresh = { ...w.posts[0], id: 'zz', createdAt: w.posts[0].createdAt + 1 }
  eq('a new lap shifts no page', ids(Q.pageOf(Q.feedOf([fresh, ...w.posts], {}), Q.pageOf(Q.feedOf(w.posts, {}), null, 8).next, 8).items), ids(w.posts.slice(8, 16)))
  eq('search', [['Björn Åke', 'bjorn'], ['Björn Åke', ' AKE '], ['Björn Åke', 'orn'], ['Björn Åke', 'x'], ['a', '']].map(([a, b]) => Q.matches(a, b)), [2, 2, 1, 0, 2])
  const F = await import('../social/filters.ts')
  eq('filters', ['', 'track=q&class=Junior&cond=Wet&when=7d&video=1&sort=pace', 'sort=pace&class=Junior', 'class=Rocket&when=9y&video=2&sort=x&x=1'].map((s) => F.writeFilters(F.readFilters(s))), ['', 'track=q&class=Junior&cond=Wet&when=7d&video=1&sort=pace', 'class=Junior&sort=pace', ''])
  eq('my page\'s tabs', ['#/me?saved', '#/me?privacy', '#/me?x', '#/me?progress', '#/me?goals', '#/u/a?progress', '#/u/a?goals'].map((h) => RT.parseRoute(h)), [{ page: 'me', tab: 'saved' }, { page: 'me', tab: 'privacy' }, { page: 'me' }, { page: 'me', tab: 'progress' }, { page: 'me', tab: 'goals' }, { page: 'user', handle: 'a', tab: 'progress' }, { page: 'user', handle: 'a' }])
  // WEB-119: what is counted of a driver's laps, and a time as typed.
  {
    const ST = await import('../social/strive.ts'), lap = (id, lapTimeS, d) => ({ id, lapTimeS, createdAt: new Date(2026, 5, d, 12).getTime(), conditions: 'Dry', timed: 3 })
    eq('a lap time typed', ['47.2', '47,2', ' 1:02.345 ', '47', '0:47.200', '1:75', '1:5', '47.2345', 'x', '', '0', '-4', '1:'].map(ST.readTime), [47.2, 47.2, 62.345, 47, 47.2, null, null, null, null, null, null, null, null])
    const l = [lap('a', 50, 1), lap('b', 51, 1), lap('c', 49, 3), lap('d', 49, 4), lap('e', 48.5, 9)], c = ST.climbOf(l)
    eq('the steps of a driver', [c.steps.map((s) => s.id), c.gainedMs, c.days, c.timed], [['a', 'c', 'e'], 1500, 4, 15])
    eq('a slower lap is no step', [ST.climbOf(l.slice(0, 2)).best.id, ST.climbOf(l.slice(0, 2)).gainedMs], ['a', 0])
    eq('the best when each lap was shared', [...ST.bestThen(l, c)].map((r) => r.map((x) => x.id)), [['e', 'e'], ['d', 'c'], ['c', 'c'], ['b', 'a'], ['a', 'a']])
    // WEB-134: once over the laps, however many: each is looked at a fixed number of times.
    const many = Array.from({ length: 5000 }, (_, i) => lap(`l${i}`, 60 - i / 1000, 1 + i / 500)), at = { n: 0 }
    const told = new Proxy(many, { get: (t, k) => { at.n++; return Reflect.get(t, k) } }), climb = ST.climbOf(many), seen = [...ST.bestThen(told, climb)]
    eq('5000 laps, each a step', [seen.length, seen.every(([a, b]) => a === b), at.n <= 3 * many.length], [5000, true, true])
    const cmp = { rows: [100, -300, 69, -70, 5].map((dMs, i) => ({ n: i + 1, dMs })), straightsMs: -500, lapMs: -696 }
    eq('the parts of two laps', ST.partsBetween(cmp), [{ name: 'Straights', ms: -500 }, { name: 'C2', ms: -300 }, { name: 'C1', ms: 100 }, { name: 'C4', ms: -70 }, { name: 'The rest', ms: 74 }])
    eq('level laps name no part', ST.partsBetween({ rows: [{ n: 1, dMs: 40 }], straightsMs: -20, lapMs: 20 }), [{ name: 'All of the lap', ms: 20 }])
    eq('the corners a best loses in', ST.cornersLost(cmp), [{ n: 1, ms: 100 }])
  }
  // WEB-131: what the share sheet starts from, and the caption it offers: this lap beside the best of the last recording shared there.
  {
    const P = await import('../social/prefill.ts'), lap = (id, lapTimeS, d, more = {}) => ({ id, lapTimeS, createdAt: d, vehicleClass: 'Rental', conditions: 'Dry', visibility: 'public', ...more })
    eq('who sees the next lap', [['public'], ['public', 'private'], ['followers', 'public'], ['private', 'followers'], ['followers', 'private']].map((a) => P.audience(...a)), ['public', 'private', 'followers', 'private', 'private'])
    const mine = [lap('a', 47.2, 1), lap('b', 47.6, 2), lap('c', 46, 0), lap('now', 40, 9)], from = new Map([['a', 'r1'], ['b', 'r1'], ['c', 'r0'], ['now', 'r2']])
    const say = (more = {}, l = mine) => P.captionOf({ lapTimeS: 46.812, maxSpeed: 20, laps: 0, vehicleClass: 'Rental', conditions: 'Dry', visibility: 'public', ...more }, l, from, 'r2')
    eq('the caption offered', [say(), say({ laps: 12 }), say({ lapTimeS: 47.25 }), say({ lapTimeS: 47.8 }), say({}, []), say({}, [mine[3]])],
      ['0:46.812, 0.4 s quicker than last time here', '12 laps, the best 0:46.812, 0.4 s quicker than last time here', '0:47.250, level with last time here', '0:47.800, 0.6 s slower than last time here', '0:46.812, top speed 72 km/h', '0:46.812, top speed 72 km/h'])
    // In the wet, in another class, or to people who may not see the lap it is held to: nothing is compared.
    eq('a caption with nothing to hold it to', [say({ conditions: 'Wet' }), say({ vehicleClass: 'Car' }), say({}, [lap('a', 47.2, 1, { visibility: 'private' })]), say({ visibility: 'private' }, [lap('a', 47.2, 1, { visibility: 'private' })])].map((t) => /last time/.test(t)), [false, false, false, true])
    for (const p of w.posts.slice(0, 40)) if (P.trackOfLine(p.trace, w.tracks)?.id !== p.track.id) fail(`social: ${p.id} is not known by its line`)
  }
  eq('routes with a question', ['#/?class=Junior', '#/following?sort=pace', '#/search?q=a%20b', '#/search', '#/activity', '#/activity/x', '#/track/q?x=1'].map((h) => RT.parseRoute(h)),
    [{ page: 'home', scope: 'everyone', q: 'class=Junior' }, { page: 'home', scope: 'following', q: 'sort=pace' }, { page: 'search', q: 'a b' }, { page: 'search', q: '' }, { page: 'activity' }, { page: 'lost' }, { page: 'track', id: 'q', q: 'x=1' }])
  eq('routes of WEB-112', ['#/explore', '#/explore/x', '#/vs/a/b%2Fc', '#/vs/a', '#/vs/a/b/c', '#/track/q'].map((h) => RT.parseRoute(h)), [{ page: 'explore' }, { page: 'lost' }, { page: 'vs', a: 'a', b: 'b/c' }, { page: 'lost' }, { page: 'lost' }, { page: 'track', id: 'q' }])
  // ...and what others did about a lap of one's own: each reaction once, at its time, the same whenever it is asked
  const reactions = await import('../social/reactions.ts'), R = { ...reactions, trickle: (...a) => { const g = reactions.trickle(...a); for (;;) { const s = g.next(); if (s.done) return s.value } } }, t0 = Date.UTC(2026, 11, 22), base = w.posts.find((p) => p.track.id === 'quillmere' && p.vehicleClass === 'Rental') ?? w.posts[0]
  const own = { ...base, id: 'u-1', author: { id: 'me' }, lapTimeS: 20, createdAt: t0, likeCount: 0 }
  const by = (min) => R.trickle([own], w.posts, w.users, t0 + min * 6e4), count = (r) => [r.likes.length, r.comments.filter((c) => c.postId === 'u-1').length, r.follows.length, r.laps.length]
  const later = by(1e5)
  eq('nothing before its time', count(by(1.9)), [0, 0, 2, 0])
  if (!(later.likes.length >= 3 && count(later).slice(1).join() === '1,3,1' && new Set(later.likes.map((l) => l.user.id)).size === later.likes.length)) fail(`social reactions: ${count(later)}`)
  if (![by(1.9), later].every((r, i) => r.comments.every((c) => c.createdAt <= t0 + [1.9, 1e5][i] * 6e4))) fail('social: a comment before its time')   // WEB-219: those on the sample laps are among them
  eq('the same again', JSON.stringify(by(1e5)), JSON.stringify(later))
  for (const m of [3, 9, 13, 60]) if (!by(m).likes.every((l) => later.likes.some((k) => k.at === l.at && k.user.id === l.user.id && l.at <= t0 + m * 6e4))) fail(`social reactions at ${m} min`)
  const acts = R.itemsOf('me', [own, ...later.laps, ...w.posts], [...w.comments, ...later.comments], later.likes, later.follows, () => true, [], () => false)
  const beat = acts.filter((i) => i.kind === 'beaten')
  if (!(beat.length === 1 && beat[0].by.id === later.laps[0].id && beat[0].by.lapTimeS < 20 && beat[0].lap.id === 'u-1' && acts.length === count(later).reduce((a, b) => a + b) && acts.every((a, i) => !i || a.at <= acts[i - 1].at))) fail(`social activity: ${JSON.stringify(beat)}, ${acts.length} items`)
  // WEB-111: closed after 9 minutes, it is answered by nobody later on
  const ended = R.trickle([own], w.posts, w.users, t0 + 1e5 * 6e4, new Map([['u-1', t0 + 9 * 6e4]]))
  eq('nothing after it was closed', [ended.likes, ended.comments, ended.laps].map((l) => JSON.stringify(l)), [by(9).likes, by(9).comments, by(9).laps].map((l) => JSON.stringify(l)))
  // WEB-148: a lap is answered only where it was the quickest of its class there when the answer came: held to the plain count, over
  // many laps of one's own among the sample's; and `next` is the first moment at which anything more is said.
  {
    const mine = Array.from({ length: 300 }, (_, i) => { const q = w.posts[(7 * i) % w.posts.length]; return { ...q, id: `u-${i}`, author: { id: 'me' }, createdAt: w.posts.at(-1).createdAt + ((i * 7919) % 300) * 5 * 6e4, lapTimeS: Math.round(q.lapTimeS * (1.02 - (((i * 31) % 97) / 97) * 0.08) * 1000) / 1000 } })
    const end = Math.max(...mine.map((p) => p.createdAt)) + 1e9, all = R.trickle(mine, w.posts, w.users, end), laps = [...mine, ...w.posts, ...all.laps], answered = new Set(all.laps.map((l) => l.id))
    for (const p of mine) {
      const at = p.createdAt + 12 * 6e4, there = laps.filter((q) => q.track.id === p.track.id && q.vehicleClass === p.vehicleClass)
      const due = there.some((q) => w.posts.includes(q)) && there.every((q) => q === p || q.createdAt >= at || q.lapTimeS > p.lapTimeS)
      if (due !== answered.has(`s-${p.id}`)) fail(`social: ${p.id} is ${due ? 'not ' : ''}answered`)
    }
    if (answered.size < 5) fail(`social: ${answered.size} laps answered`)
    let now = t0 - 1, steps = 0
    for (let r = by((now - t0) / 6e4); Number.isFinite(r.next); steps++) {
      const before = by((r.next - 1 - t0) / 6e4)
      eq('nothing more is said before `next`', count(before), count(r))
      now = r.next
      r = by((now - t0) / 6e4)
      if (steps > 40) fail('social: `next` has no end')
    }
    eq('all has been said after the last `next`', count(by((now - t0) / 6e4)), count(later))
  }
  const CK = await import('../social/checks.ts')
  for (const p of w.posts) if (!CK.traceHolds(p.trace, p.lapTimeS) || !CK.traceHolds(full.get(p.id)(), p.lapTimeS, true) || CK.traceHolds(p.trace, p.lapTimeS - 0.001) || CK.traceHolds({ ...p.trace, lat: 1 }, p.lapTimeS)) fail(`social ${p.id}: held to its own trace`)
  eq('a slower lap is not answered', R.trickle([{ ...own, lapTimeS: 999 }], w.posts, w.users, t0 + 1e10).laps.length, 0)
  eq('nor one on a track of one\'s own', R.trickle([{ ...own, track: { ...own.track, id: 'u-t' } }], w.posts, w.users, t0 + 1e10).laps.length, 0)
  // WEB-105: speeds as the desktop prints them in either unit (units.format_speed), and burnt into a video
  const FM = await import('../app/format.ts'), OV = await import('../export/overlay.ts')
  const speeds = JSON.parse(readFileSync(join(here, 'fixtures', 'mapline.json'), 'utf8')).units
  const burnt = () => {
    const said = [], ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 10 }) : k === 'fillText' ? (s) => said.push(s) : () => {}), set: (o, k, v) => ((o[k] = v), true) })
    OV.drawOverlay(ctx, 1280, 720, { lapN: 2, lapElapsedS: 1, lapTimeS: 40, speedMs: 27.5, isBest: true, trackX: [], trackY: [], markerX: 0, markerY: 0 })
    return said.join('')
  }
  for (const mph of [false, true]) {
    FM.setUnits(mph)
    for (const [v, km, mi, mi1] of speeds) {
      eq(`${v} km/h`, `${FM.kmh(v / 3.6)} ${FM.U.speed}`, mph ? mi : km)
      if (mph) eq(`${v} km/h, one decimal`, `${FM.kmh(v / 3.6, 1)} ${FM.U.speed}`, mi1)
    }
    eq('a length', FM.metres(697), mph ? '2287 ft' : '697 m')
    if (!burnt().includes(mph ? '62mph' : '99km/h')) fail(`units: the overlay prints ${burnt()}`)
  }
  FM.setUnits(false)
  console.log(`social: filters, order and pages as counted; ${acts.length} reactions to one lap, each at its time; ${speeds.length} speeds string-equal to the desktop's in km/h and mph`)
  // WEB-107: every sample lap against its track's record, corner by corner. The rows and the straights are the lap's
  // Δ to the millisecond; a row is what the page's own Δ moves by across the corner; and a lap's corners are its own,
  // whatever it is compared with. WEB-109: found on the track's outline, so every lap of a track has the same, in place.
  const WK = await import('../compare/work.ts'), CW = await import('../social/cornerWork.ts'), LN = await import('../social/learn.ts'), found = {}
  let nRows = 0, nBrakes = 0, apart = 0, near = 0, stray = 0
  for (const [id, f] of full) {
    const p = w.posts.find((q) => q.id === id), rec = Q.rankLaps(w.posts.filter((q) => q.track.id === p.track.id))[0].post, a = f(), b = full.get(rec.id)(), line = w.tracks.find((t) => t.id === p.track.id).outline
    const { corners, compared: c } = CW.compareLaps(a, b, line)
    eq(`${id}: its corners alone`, CW.cornersOf(a, line), corners)
    eq(`${id}: rows + straights`, c.rows.reduce((s, r) => s + r.dMs, 0) + c.straightsMs, Math.round(1000 * p.lapTimeS) - Math.round(1000 * rec.lapTimeS))
    // WEB-205: matched by place, so each lap has them where it was there, a little further on or back than another
    const first = (found[p.track.id] ??= corners)
    eq(`${id}: the track's corners`, corners.map((k) => k.n), first.map((k) => k.n))
    corners.forEach((k, i) => { for (const at of ['enter', 'apex', 'exit']) if (Math.abs(k[at] - first[i][at]) * p.trace.lengthM > 4) fail(`social ${id}: C${k.n}'s ${at} is at ${k[at]}, on another lap ${first[i][at]}`) })
    // ...and they are where this lap itself turns: its own corners, found on its line alone, have their apexes there
    for (const k of CW.cornersOf(a)) { const off = Math.min(...corners.map((q) => Math.abs(q.apex - k.apex))) * p.trace.lengthM; if (off < 12) near = Math.max(near, off); else stray++ }
    const delta = Q.deltaTo(a, WK.compareMany({ laps: [a, b], ref: 0, outline: line }).laps[1].lap)
    c.rows.forEach((r, i) => {
      if (!(r.n === i + 1 && r.enter < r.apex && r.apex < r.exit && r.enter >= (i ? c.rows[i - 1].exit : 0) && r.exit <= 1)) fail(`social ${id}: C${r.n} is at ${r.enter} ${r.apex} ${r.exit}`)
      apart = Math.max(apart, Math.abs(r.dMs / 1000 - (Q.atFraction(delta, r.exit) - Q.atFraction(delta, r.enter))))
      for (const v of [r.a, r.b]) {
        if (!(v.min <= v.entry + 1e-9 && v.min <= v.exit + 1e-9 && v.min > 4)) fail(`social ${id}: C${r.n}'s speeds: ${JSON.stringify(v)}`)
        if (v.brakeM !== null) { nBrakes++; if (!(v.brakeM > 0 && v.brakeM < 120)) fail(`social ${id}: C${r.n}: brakes ${v.brakeM} m before the apex`) }
      }
      nRows++
    })
  }
  if (apart > 0.012) fail(`social: a corner's row is ${apart} s from the Δ strip`)
  if (nBrakes < nRows) fail(`social: ${nBrakes} brake points in ${nRows} corners of two laps`)
  eq('the corners of each track', Object.entries(found).map(([t, n]) => `${t} ${n.length}`).sort(), ['cinder-point 11', 'corrie-pass 8', 'dustbowl-nine 9', 'gantry-harbour 10', 'hangar-six 7', 'lantern-yard 6', 'marrow-bay 8', 'quillmere 8', 'sallow-fen 11', 'tinder-hollow 9'])
  // WEB-207: the laps are driven wide, in and wide again, so a lap's own line has fewer corners than its track: its corners are always looked for on the track's.
  // a track the user added has a lap's trace for its outline, whose ends are a few metres apart: that adds no corner
  for (const t of w.tracks) for (const gapM of [1, 2, 3]) for (const p of w.posts.slice(0, W.POSTS).filter((q) => q.track.id === t.id)) {
    const o = p.trace.x.slice(0, -1).map((x, i) => [x + (gapM * i) / 200, p.trace.y[i] - (gapM * i) / 200]), n = CW.cornersOf(full.get(p.id)(), o).length, shut = CW.cornersOf(full.get(p.id)(), p.trace.x.slice(0, -1).map((x, i) => [x, p.trace.y[i]])).length
    if (Math.abs(n - shut) > 1) fail(`social: ${p.id}'s line, ${gapM} m open, has ${n} corners, shut ${shut}`)
  }
  // WEB-109: a session's figures are the analysis app's own; the sample ones hold together
  const SL = await import('../social/sessionLaps.ts'), NP = await import('./np.ts')
  const daysOf = w.posts.filter((p) => p.session)
  eq('sample sessions', daysOf.map((p) => p.id), ['s2', 's6', 's11', 's18'])
  for (const p of daysOf) {
    const { laps, bestN } = p.session, clean = laps.filter((l) => !l.off).map((l) => l.timeS), c = SL.countLaps(p.session), off = (a, b) => Math.abs(a - b) > 1e-9
    if (laps.some((l, i) => l.n !== i + 1 || Math.round(1000 * l.sectorsS.reduce((a, b) => a + b, 0)) !== Math.round(1000 * l.timeS))) fail(`social ${p.id}: its laps ${JSON.stringify(laps)}`)
    if (laps[bestN - 1].timeS !== p.lapTimeS || Math.min(...clean) !== p.lapTimeS) fail(`social ${p.id}: lap ${bestN} is not its best`)
    if (off(c.medianS, NP.median(clean)) || off(c.spreadS, NP.median(clean) - p.lapTimeS) || off(c.sigmaS, NP.sigma(clean)) || c.of !== clean.length) fail(`social ${p.id}: ${JSON.stringify(c)}`)
    const [lo, hi] = SL.rangeOf(p.session)
    if (lo !== p.lapTimeS || hi < c.medianS || hi > Math.max(...laps.map((l) => l.timeS))) fail(`social ${p.id}: the chart from ${lo} to ${hi}`)
  }
  eq('two laps have no spread', SL.countLaps({ bestN: 1, laps: [{ n: 1, timeS: 40 }, { n: 2, timeS: 41 }] }), { bestS: 40, medianS: 40.5, spreadS: null, sigmaS: null, of: 2 })
  eq('laps that all left the line count, as in the app', SL.countLaps({ bestN: 2, laps: [{ n: 1, timeS: 41, off: true }, { n: 2, timeS: 40, off: true }] }).medianS, 40.5)
  eq('a session\'s address', ['#/session/a%2Fb', '#/session', '#/session/a/b'].map((h) => RT.parseRoute(h)), [{ page: 'session', id: 'a/b' }, { page: 'lost' }, { page: 'lost' }])
  const straight = { lengthM: 400, ...flat(10), x: flat(10).t.map((_, i) => 2 * i), y: flat(10).t.map(() => 0) }
  eq('no corner on a straight', CW.compareLaps(straight, straight), { corners: [], compared: { rows: [], straightsMs: 0, lapMs: 0 } })
  // ...and the sentence, on rows typed by hand: n, Δ ms (this lap - yours), then min km/h and brake metres of each
  const row = (n, dMs, ka, kb, ba, bb) => ({ n, dMs, a: { entry: 20, min: ka / 3.6, exit: 15, brakeM: ba }, b: { entry: 20, min: kb / 3.6, exit: 15, brakeM: bb } })
  const you = { is: 'b', name: 'your lap', other: 'this lap' }, me = { is: 'a', name: 'this lap', other: 'the record' }
  const say = (rows, straightsMs, who = you) => LN.takeaway({ rows, straightsMs, lapMs: straightsMs + rows.reduce((s, r) => s + r.dMs, 0) }, who)
  const two = [row(1, -30, 60, 60, 20, 20), row(4, -220, 62, 56, 20, 26), row(9, -200, 48, 42, 15, 20)]
  eq('the sentence', say(two, -160), '0.42 s of the 0.61 s your lap loses is in two corners, C4 and C9: there this lap brakes 5–6 m later and is 6 km/h quicker at the apex.')
  FM.setUnits(true)
  eq('the sentence in mph', say(two, -160), '0.42 s of the 0.61 s your lap loses is in two corners, C4 and C9: there this lap brakes 17–19 ft later and is 4 mph quicker at the apex.')
  FM.setUnits(false)
  eq('more lost than the lap', say([row(2, 300, 50, 50, null, 9)], -100, me), 'This lap loses 0.30 s in one corner, C2, and wins 0.10 s back elsewhere.')
  eq('fewer seconds on the straights than in the corners', say([row(2, 300, 50, 50, null, 9), row(3, 250, 50, 50, 9, 9)], 400, me), '0.55 s of the 0.95 s this lap loses is in two corners, C2 and C3.')
  eq('on the straights', say([row(2, 50, 50, 51, 9, 9)], 400, me), '0.40 s of the 0.45 s this lap loses is on the straights, the braking for the corners included.')
  eq('quicker, and still', say([row(2, 100, 50, 52, 9, 9)], -300, me), 'This lap is 0.20 s quicker, but still loses 0.10 s in one corner, C2: there the record is 2 km/h quicker at the apex.')
  eq('equal', say([row(2, 0, 50, 50, 9, 9)], 0), 'The two laps are equally quick, corner by corner.')
  eq('no corners', say([], -300), 'No corner stands out on this line, so there is nothing to split the lap by.')
  eq('the biggest loss first', LN.byLoss(two, you).map((r) => r.n), [4, 9, 1])
  const pinned = w.comments.filter((c) => c.atM !== undefined)
  if (!(pinned.length === 20 && pinned.every((c) => { const p = w.posts.find((q) => q.id === c.postId); return c.atM >= 0 && c.atM <= p.trace.lengthM && c.author.id !== p.author.id && c.createdAt > p.createdAt }))) fail(`social: pinned comments ${JSON.stringify(pinned)}`)
  console.log(`social: ${nRows} corners on ${full.size} laps against the records, the same on every lap of a track (within ${near.toFixed(1)} m of the lap's own, ${stray} apart), each lap's rows and straights its Δ to the ms, a row within ${(1000 * apart).toFixed(0)} ms of the Δ strip; ${nBrakes} brake points; ${pinned.length} pinned comments`)
  // WEB-120: "Learn this lap". No sample lap is said to have lost its GPS, or to go the other way round; one with a second
  // or more taken out of a corner is, and one turned about is; and every stretch holds its corner and both brakings.
  const LW = await import('../social/lessonWork.ts'), LE = await import('../social/lesson.ts')
  let nSteps = 0, nHoles = 0, nCut = 0
  const flip = (l) => { const end = l.t.at(-1), r = (v) => [...v].reverse(); return { ...l, t: r(l.t).map((v) => end - v), speed: r(l.speed), x: r(l.x), y: r(l.y) } }
  for (const [id, f] of full) {
    const p = w.posts.find((q) => q.id === id), rec = Q.rankLaps(w.posts.filter((q) => q.track.id === p.track.id))[0].post, a = f(), b = full.get(rec.id)(), line = w.tracks.find((t) => t.id === p.track.id).outline
    const k = LW.walkOf(b, a, line)
    if (k.lapTurned || k.mineTurned || k.holes.a.length || k.holes.b.length) fail(`learn ${id}: ${JSON.stringify([k.lapTurned, k.mineTurned, k.holes])}`)
    if (!LW.walkOf(b, flip(a), line).mineTurned || !LW.walkOf(flip(b), null, line).lapTurned) fail(`learn ${id}: turned about, it is not noticed`)
    for (const r of k.compared.rows) {
      const [from, to] = LE.stretchOf(r, b.lengthM), cut = LE.sliceOf(b, [from, to]); nSteps++
      if (!(from >= 0 && to <= 1 && from <= r.enter && to >= r.exit && (from === 0 || [r.a, r.b].every((v) => v.brakeM === null || r.apex - v.brakeM / b.lengthM > from)))) fail(`learn ${id}: C${r.n}'s stretch ${from} to ${to}`)
      const want = Q.atFraction(b.t, to) - Q.atFraction(b.t, from)
      if (cut.t[0] !== 0 || Math.abs(cut.t.at(-1) - want) > 1e-9 || Math.abs(cut.lengthM - (to - from) * b.lengthM) > 1e-9 || cut.minSpeed > r.a.min + 0.15) fail(`learn ${id}: C${r.n} cut to ${cut.lengthM} m, ${cut.t.at(-1)} s, from ${cut.minSpeed} m/s`)
      // the GPS away for 1.5 s from where the corner starts
      const l = structuredClone(b), i = Math.round(r.enter * 800); let j = i
      while (j < 800 && l.t[j] - l.t[i] < 1.5) j++
      for (const c of ['t', 'x', 'y', 'speed']) for (let q = i + 1; q < j; q++) l[c][q] = +(l[c][i] + ((l[c][j] - l[c][i]) * (q - i)) / (j - i)).toFixed({ t: 3, speed: 2 }[c] ?? 1)
      nCut++
      if (LE.blindIn([from, to], LW.holesOf(l))) nHoles++
    }
  }
  if (nHoles < 0.95 * nCut) fail(`learn: ${nHoles} of ${nCut} gaps of 1.5 s in a corner are noticed`)
  const lr = { n: 4, enter: 0.4, apex: 0.45, exit: 0.5, left: true, turnDeg: 90, dMs: -120, a: { entry: 20, min: 15, exit: 18, brakeM: 30 }, b: { entry: 20, min: 13.6, exit: 18.3, brakeM: 37 } }
  const words = (r, me) => LE.factsOf(r, 2.5, me).map((x) => `${x.what}: ${x.text}`)
  eq('a step\'s stretch', LE.stretchOf(lr, 1000).map((v) => +v.toFixed(6)), [0.388, 0.512])
  eq('...from before the braking', +LE.stretchOf({ ...lr, enter: 0.44 }, 1000)[0].toFixed(6), 0.401)
  eq('its facts', words(lr, 'you'), ['Brakes: from 30 m before the apex; you from 37 m, 7 m earlier', 'Entry: 72 km/h; you 72, the same', 'Slowest: 54 km/h; you 49, 5 slower', 'Exit: 65 km/h; you 66, 1 quicker', 'Time: 2.500 s; you 2.620 s'])
  eq('...of one lap', words(lr, null), ['Brakes: from 30 m before the apex', 'Entry: 72 km/h', 'Slowest: 54 km/h', 'Exit: 65 km/h', 'Time: 2.500 s'])
  const brk = (a, b) => LE.factsOf({ ...lr, a: { ...lr.a, brakeM: a }, b: { ...lr.b, brakeM: b } }, 2.5, 'you')[0].text
  eq('its braking', [brk(30, 32), brk(30, 22), brk(null, 20), brk(20, null), brk(null, null)], ['from 30 m before the apex; you from 32 m, about the same place', 'from 30 m before the apex; you from 22 m, 8 m later', 'none found; you: from 20 m before it', 'from 20 m before the apex; you: none found', 'none found; you: none found'])
  eq('its first line', [-120, 80, -45, 45, 4, -4].map((dMs) => LE.leadOf({ ...lr, dMs }, 2.5, 'you')), ['You lose 0.12 s here.', 'You are 0.08 s quicker here.', ...Array(2).fill('The two laps are level here, 0.05 s apart.'), ...Array(2).fill('The two laps are level here.')])
  eq('...of one lap', LE.leadOf(lr, 2.5, null), '2.50 s from entry to exit.')
  eq('...of one\'s own two', LE.leadOf(lr, 2.5, 'your other lap'), 'Your other lap loses 0.12 s here.')
  FM.setUnits(true)
  eq('its facts in mph', words(lr, 'you').slice(0, 3), ['Brakes: from 98 ft before the apex; you from 121 ft, 23 ft earlier', 'Entry: 45 mph; you 45, the same', 'Slowest: 34 mph; you 30, 4 slower'])
  FM.setUnits(false)
  eq('the library\'s addresses', ['#/library', '#/library/compare', '#/library/compare/1f.3', '#/library/compare/1f.3/2a.7', '#/library/x', '#/library/compare/a/b/c'].map((h) => RT.parseRoute(h)),
    [{ page: 'library' }, { page: 'mine', a: null, b: null }, { page: 'mine', a: '1f.3', b: null }, { page: 'mine', a: '1f.3', b: '2a.7' }, { page: 'lost' }, { page: 'lost' }])
  eq('its address', ['#/learn/a%2Fb', '#/learn/a/vs/open-2?c=4', '#/learn', '#/learn/a/vs', '#/learn/a/vs/b/c'].map((h) => RT.parseRoute(h)), [{ page: 'learn', id: 'a/b', vs: null, q: '' }, { page: 'learn', id: 'a', vs: 'open-2', q: 'c=4' }, { page: 'lost' }, { page: 'lost' }, { page: 'lost' }])
  console.log(`social: ${nSteps} steps of ${full.size} laps to learn from, each holding its corner and the braking for it; no GPS gap where there is none, ${nHoles} of ${nCut} gaps of 1.5 s noticed; a lap turned about noticed on every one`)
  // WEB-112: the best of everyone. By hand: three laps, two drivers, one corner; b is the reader. Then every class at every
  // track: whole milliseconds, each lap's parts its time, the best's parts the total, and no lap quicker anywhere.
  const SG = await import('../social/segments.ts'), TF = await import('../social/trackFilters.ts'), DC = await import('../social/discover.ts')
  const clk = (id, who, s, when) => ({ id, author: { id: who, name: who.toUpperCase() }, lapTimeS: s, createdAt: when, t: [0, s] })
  const three = [clk('1', 'a', 10, 1), clk('2', 'b', 10.5, 2), clk('3', 'b', 10.4, 3)], parts = [[3000, 4000, 3000], [2900, 4300, 3300], [3100, 4000, 3300]]
  const b3 = SG.bestOf(three, [{ n: 1 }], parts, 'b')
  eq('best of everyone', [b3.totalMs, b3.held.id, b3.segments.map((s) => [s.name, s.bestMs, s.lap.id, s.recordMs, s.mineMs, s.hiddenMs, s.mineLap.id])],
    [9900, '1', [['Line – C1', 2900, '2', 100, 0, 200, '2'], ['C1', 4000, '1', 0, 0, 0, '3'], ['C1 – line', 3000, '1', 0, 300, 0, '2']]])
  eq('my best parts', [b3.mine.lap.id, b3.mine.totalMs, b3.mine.laps], ['3', 10200, 2])
  eq('where it hides', [SG.hiding(b3), SG.hiding(SG.bestOf(three.slice(0, 2), [{ n: 1 }], parts, 'b')), SG.hiding(SG.bestOf(three, [{ n: 1 }], parts, null)), SG.hiding(SG.bestOf([three[0], three[1], clk('4', 'b', 11, 4)], [{ n: 1 }], [parts[0], parts[1], [3000, 4500, 3500]], 'b'))],
    ['Your best parts add up to a lap 0.200 s quicker than your best one: all of that is in Line – C1.', 'You have one lap in this class here. With a second one, this shows where your own best lap is hiding.', '', 'Your best lap already has your best time through every part of the track.'])
  eq('nothing to put together', [SG.bestOf([], [{ n: 1 }], [], null), SG.bestOf(three, [], [], null)], [null, null])
  // WEB-195: a lap's clock kept apart gives back every digit, or is not taken for one.
  const LC = await import('../social/clocks.ts')
  for (let k = 0; k < 200; k++) {
    const n = 2 + ((k * 37) % 1000), t = [0]
    for (let i = 1, ms = 0; i < n; i++) t.push((ms += (i * 7919 + k * 104729) % (k % 9 ? 140 : 65536)) / 1000)
    const lap = t[n - 1], c = LC.pack(t, lap)
    if (!c || JSON.stringify(LC.unpack(c, lap)) !== JSON.stringify(t)) fail(`a clock of ${n} samples does not come back as it was`)
    if (LC.unpack(c, lap + 0.001) || LC.unpack(c.slice(0, -1), lap + 1) || LC.unpack([...c], lap)) fail('a clock of another lap is taken')
  }
  eq('no clock made of it', [[0, 0.0005, 1], [0, 2, 1], [0, 70, 71], [0], [0, NaN, 1]].map((t) => LC.pack(t, t.at(-1))), [null, null, null, null, null])
  eq('nor one of another time', [LC.pack([0, 1, 2], 2.5), LC.unpack(undefined, 1) ?? null], [null, null])
  let nParts = 0, gained = 0
  for (const t of w.tracks) for (const cls of new Set(w.posts.filter((p) => p.track.id === t.id).map((p) => p.vehicleClass))) {
    const of = w.posts.filter((p) => p.track.id === t.id && p.vehicleClass === cls).reverse(), clocks = of.map((p) => ({ ...p, t: full.get(p.id)().t }))
    const { corners, ms } = CW.partsOf(t.outline, clocks.map((c) => c.t)), best = SG.bestOf(clocks, corners, ms, of[0].author.id), at = (l) => l.map((k) => k.n)
    eq(`${t.name}: the parts' corners`, at(corners), at(found[t.id]))
    ms.forEach((m, i) => { if (m.length !== 2 * corners.length + 1 || !m.every(Number.isInteger) || m.reduce((a, b) => a + b) !== Math.round(1000 * of[i].lapTimeS)) fail(`social ${of[i].id}: its parts ${m}`) })
    if (best.segments.reduce((a, s) => a + s.bestMs, 0) !== best.totalMs || best.segments.some((s, k) => ms.some((m) => m[k] < s.bestMs))) fail(`social ${t.id} ${cls}: the best of everyone is not`)
    if (best.segments.reduce((a, s) => a + s.recordMs, 0) !== Math.round(1000 * best.held.lapTimeS) - best.totalMs || best.held.id !== Q.rankLaps(of)[0].post.id) fail(`social ${t.id} ${cls}: the record's losses`)
    if (best.segments.reduce((a, s) => a + s.hiddenMs, 0) !== Math.round(1000 * best.mine.lap.lapTimeS) - best.mine.totalMs || best.segments.some((s) => s.hiddenMs < 0 || s.mineMs < 0)) fail(`social ${t.id} ${cls}: what hides`)
    // (by the clocks alone, so by distance: a lap's page, which has the lines, matches by corner and may differ by some hundredths)
    nParts += best.segments.length
    gained = Math.max(gained, Math.round(1000 * best.held.lapTimeS) - best.totalMs)
  }
  eq('no parts without a corner', CW.partsOf([[0, 0], [100, 0]], [[0, 1]]), { corners: [], ms: [] })
  eq('a leaderboard\'s address', ['class=Senior&cond=Dry&when=month', 'when=year&class=Junior', 'when=7d&class=Rocket&cond=x', ''].map((s) => TF.writeBoard(TF.readBoard(s))), ['class=Senior&cond=Dry&when=month', 'class=Junior&when=year', '', ''])
  const noon = new Date(2026, 11, 22, 12).getTime()
  eq('its periods', ['month', 'year', undefined].map((when) => TF.boardQuery({ when }, noon).since), [new Date(2026, 11, 1).getTime(), new Date(2026, 0, 1).getTime(), undefined])
  const duel = [at('1', 'a', 41, 1), at('2', 'b', 40, 2), at('3', 'a', 39, 3), at('4', 'a', 30, 4, 'Senior', 'S'), at('5', 'b', 35, 5, 'Junior', 'S'), at('6', 'c', 1, 6), at('7', 'a', 9, 7, 'Car', 'R')]
  eq('two drivers', DC.sharedTracks(duel, 'a', 'b').map((s) => [s.track.id, s.vehicleClass, s.a.id, s.b.id]), [['S', null, '4', '5'], ['T', 'Junior', '3', '2']])
  eq('who drives there', DC.regularsOf(duel.filter((p) => p.track.id === 'T')).map((r) => [r.user.id, r.laps, r.bestS]), [['a', 2, 39], ['c', 1, 1], ['b', 1, 40]])
  // WEB-111: only public laps count, no copy out of a file does, and whom the reader muted is offered nowhere, but holds what they hold
  const some = [...duel.filter((p) => p.track.id === 'T'), { ...at('8', 'b', 38, 8), visibility: 'private' }, { ...at('9', 'b', 37, 9), visibility: 'followers' }, { ...at('10', 'f', 0.5, 10), source: 'file' }]
  eq('who drives there, public laps alone', DC.regularsOf(some).map((r) => [r.user.id, r.laps]), [['a', 2], ['c', 1], ['b', 1]])
  const explored = (hides) => { const x = DC.exploreOf({ posts: some, comments: [], now: 11, saves: () => 5, tracks: [], drivers: [], hides }); return [x.records.map((r) => r.lap.id), x.near.map((p) => p.id), x.studied.map((s) => s.post.id)] }
  eq('Explore, public laps alone', explored(() => false), [['6'], ['3', '2'], ['6', '3', '2', '1']])
  eq('Explore, with c and a muted', explored((id) => id !== 'b'), [['6'], ['2'], ['2']])
  console.log(`social: ${nParts} parts of 16 best laps of everyone, each lap's and each best's sum to the ms, up to ${gained} ms under the record`)
  const digest = createHash('sha256').update(plain(w)).digest('hex').slice(0, 16)
  eq('digest', digest, 'f99d1c0219961ff8')
  // WEB-115: which track here a lap from a file belongs to. Every circuit is like itself, under any name and as another lap's outline of
  // it has it (each lap's own line, some metres off), and like no other; of two alike the one of its name.
  const LF = await import('../social/sameTrack.ts'), turned = (t) => ({ ...t, name: 'x', outline: [...t.outline].reverse() })
  let worst = 0, nearest = Infinity
  for (const t of w.tracks) {
    if (LF.trackLike({ ...t, name: 'My track' }, w.tracks) !== t || LF.trackLike(t, w.tracks.filter((k) => k !== t)) || LF.trackLike(turned(t), w.tracks)) fail(`social: ${t.id} is not like itself alone`)
    const twin = { ...t, id: 'twin', name: 'Twin' }
    if (LF.trackLike({ ...t, name: 'TWIN' }, [t, twin]) !== twin) fail(`social: two of ${t.id}, and not the one of the name`)
    for (const k of w.tracks) if (k !== t) nearest = Math.min(nearest, LF.apart(t, k) / (10 + 0.003 * t.lengthM))
  }
  for (const p of w.posts) {
    const line = { name: '', lengthM: p.trace.lengthM, outline: p.trace.x.map((x, i) => [x, p.trace.y[i]]) }
    worst = Math.max(worst, LF.apart(line, w.tracks.find((t) => t.id === p.track.id)) / (10 + 0.003 * line.lengthM))
    if (LF.trackLike(line, w.tracks)?.id !== p.track.id) fail(`social: ${p.id}'s own line is not taken for ${p.track.id}`)
  }
  // WEB-127: two laps of one's own, by the same measure: one layout, the same turned about, the same from another line, and any two tracks apart.
  const LY = await import('../social/layouts.ts'), kinds = { same: 0, turned: 0, line: 0, other: 0 }
  const says = (what, a, b, want) => { const got = LY.layouts(a, b); kinds[got]++; if (got !== want || LY.layouts(b, a) !== want) fail(`social: ${what}: ${got}, not ${want}`) }
  for (const t of w.tracks) {
    const laps = w.posts.filter((p) => p.track.id === t.id).map((p) => p.trace), [a, b] = [LY.shapeOf(laps[0]), LY.shapeOf(laps[1])], cut = Math.round(laps[1].x.length / 3)
    const from = (v) => [...v.slice(cut), ...v.slice(1, cut + 1)], l = laps[1]
    says(`two laps of ${t.id}`, a, b, 'same')
    says(`${t.id} the other way round`, a, LY.shapeOf({ ...l, x: [...l.x].reverse(), y: [...l.y].reverse() }), 'turned')
    says(`${t.id} from another line`, a, LY.shapeOf({ ...l, x: from(l.x), y: from(l.y) }), 'line')
    says(`${t.id} made longer`, a, LY.shapeOf({ ...l, lengthM: 1.2 * l.lengthM }), 'other')
    for (const k of w.tracks) if (k !== t) says(`${t.id} and ${k.id}`, a, LY.shapeOf(w.posts.find((p) => p.track.id === k.id).trace), 'other')
  }
  console.log(`social: two laps of one's own, told apart by shape: ${JSON.stringify(kinds)}`)
  console.log(`social: a lap from a file finds its track by shape: ${w.posts.length} laps' own lines, at most ${worst.toFixed(2)} of the limit from theirs; the nearest other circuit ${nearest.toFixed(1)} times it`)
  console.log(`social: seed ${W.SEED} gives the same ${w.posts.length} laps, ${w.users.length} people and ${w.tracks.length} tracks (${digest}); leaderboard, records, Δ, thirds and routes as worked by hand; ${full.size} laps in full, the analysis views' Δ equal to the lap page's (lateral to ${gs} g)`)
}

// WEB-106: the page and the report in mph (fixtures/units_mph.json, dump_mph.py: the desktop's real page, summary,
// report and figures, View ▸ Units on km/h and on mph). The km/h texts are held to the desktop's by every block
// above; here the web's own change from km/h to mph (./mph.ts laid over the same Session) must be the desktop's
// change exactly: every text that moves, to the same text, and no other.
if (oi < 0) {
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'units_mph.json'), 'utf8'))
  const { inMph, hasMph } = await import('./mph.ts')
  const T = await import('./statsHoverTiles.ts'), M = await import('./statsHoverMore.ts'), V = await import('./statsHovers.ts')
  const B = await import('./statsCharts.ts'), R = await import('./report.ts'), H = await import('./reportHtml.ts')
  const D = await import('./reportDoc.ts'), F = await import('./reportFigures.ts')
  const { stintTable } = await import('./statsStints.ts'), { statsTiles } = await import('./statsTiles.ts')
  const { straightsNote } = await import('./statsTables.ts'), C = await import('./coaching.ts')
  const load = (f) => JSON.parse(readFileSync(join(here, 'fixtures', f), 'utf8'))
  let texts = 0, nums = 0
  const diff = (a, b) => Object.fromEntries(Object.entries(b).filter(([k, v]) => a[k] !== v))
  const is = (where, got, want) => {
    const g = got ?? {}, w = want ?? {}
    texts += Object.keys(w).length
    for (const k of new Set([...Object.keys(g), ...Object.keys(w)])) {
      if (g[k] !== w[k]) { fail(`mph ${where} ${k}: web ${JSON.stringify(g[k])} ≠ desktop ${JSON.stringify(w[k])}`); return }
    }
  }
  const byLine = (a, b) => (a === null ? null : Object.fromEntries(b.split('\n').flatMap((l, i) => (a.split('\n')[i] === l ? [] : [[i, l]]))))
  const wantLines = (w) => w && Object.fromEntries(w)
  const cells = (key, rows) => Object.fromEntries((rows ?? []).flatMap((r, i) => r.cells.map((c, k) => [`${key}.${i}.${k}`, c])))
  const groups = (t) => Object.fromEntries(['session', 'speed', 'driving'].flatMap((g) => (t?.[g]?.tiles ?? []).flatMap((x, i) => [[`tile.${g}.${i}.caption`, x.caption], [`tile.${g}.${i}.value`, x.value]])))
  const straightTips = (s, key) => Object.fromEntries((s.stats.straights?.rows ?? []).flatMap((r, i) => r.cells.map((_, k) => [`${key}${i}.${k}`, M.cellHover('straights', i, k, s) ?? ''])))
  const heading = (s, what) => `${what} · speeds in ${s.mph ? 'mph' : 'km/h'}`   // Stats.tsx's own, which the edge case reads
  const page = (s) => {
    const st = s.stats
    return { ...cells('corners', st.corners), ...cells('straights', st.straights?.rows), ...cells('stints', st.stints?.rows), ...cells('perLap', st.perLap), ...groups(st.tiles),
      'corners.heading': heading(s, 'CORNERS') + ' · grip %', 'perLap.heading': heading(s, 'PER LAP'), 'straights.heading': st.straights?.heading,
      'stints.heading': st.stints?.heading, 'corners.note': st.cornersNote, 'straights.note': st.straights?.note,
      ...Object.fromEntries(Object.keys(V.TABLE_TIP).map((k) => [`tip.${k}`, V.tableHover(k, s)])), 'tip.slowest': T.tileHover('slowest point · typical lap', s),
      ...straightTips(s, 'cell.straights.') }
  }
  const metrics = { adv: (t, px) => t.length * px * 0.55, elide: (t) => t, ascent: (px) => px, height: (px) => px * 1.2 }
  const drawn = (ops) => Object.fromEntries((ops ?? []).filter((o) => o.op === 'text' || o.op === 'textbox').map((o, i) => [i, o.text]))
  const doc = (s) => {
    const i = R.reportInput(s, false), h = H.reportHtmlInput(s, i), cm = D.chartModel(s), mm = D.mapModel(s), card = F.cardData(s, i)
    return D.reportPage(h, s.track.provisional ? null : 'x', [{ title: 'Track map', caption: mm.caption, width: 960, png: 'x' }, { title: cm.title, caption: cm.caption, width: 960, png: 'x' }],
      F.stripOffered(F.stripData(s, card)) ? 'x' : null)
  }
  const bandsAre = (where, b, w) => {
    if (!b || !w) { if (!!b !== !!w) fail(`mph bands ${where}: web ${b ? 'shown' : 'hidden'}, desktop ${w ? 'shown' : 'hidden'}`); return }
    const flat = (x) => JSON.stringify(x, (_, v) => (typeof v === 'number' ? Number(v.toFixed(7)) + 0 : v))
    const got = { centres: b.edges.slice(1).map((e, i) => 0.5 * (b.edges[i] + e)), heights: b.all.seconds, xTicks: b.xTicks, yTicks: b.yTicks, xLabel: b.xLabel, range: [b.x, b.y],
      fast: b.fast?.seconds ?? null, slow: b.slow?.seconds ?? null }
    const want = { ...w, fast: w.fast?.seconds ?? null, slow: w.slow?.seconds ?? null }
    for (const k of Object.keys(got)) { nums += JSON.stringify(got[k]).split(',').length; if (flat(got[k]) !== flat(want[k])) fail(`mph bands ${where} ${k}: web ${flat(got[k])} ≠ desktop ${flat(want[k])}`) }
    if (/km\/h/.test(b.label) || !/ mph/.test(b.label)) fail(`mph bands ${where}: its words are "${b.label}"`)
  }
  for (const [name, w] of Object.entries(fx.sessions)) {
    const s = statsSeen.get(name), v = inMph(s)
    if (!s || v === s || !v.mph || s.mph) { fail(`mph ${name}: no session in mph`); continue }
    is(name, diff(page(s), page(v)), w.view)
    const left = JSON.stringify([v.stats, v.coaching]).match(/.{0,40}km\/h.{0,20}/)
    if (left) fail(`mph ${name}: "${left[0]}" is left`)
    bandsAre(name, B.bandsChart(B.chartsInput(s), true)?.speed, w.bands)
    is(`${name} coaching`, diff({}, Object.fromEntries((v.coaching?.rows ?? []).flatMap((r, i) => (r.reason === s.coaching.rows[i].reason ? [] : [[`shortlist.${i}`, r.reason]])))), w.coaching)
    is(`${name} summary`, byLine(R.summaryText(R.reportInput(s, false)), R.summaryText(R.reportInput(v, false))), wantLines(w.summary))
    is(`${name} report`, byLine(doc(s), doc(v)), wantLines(w.page))
    const m = D.chartModel(v), map = D.mapModel(v), y = w.chart.speed_y, wide = y[0] < m.yr[0] - 0.05
    is(`${name} report chart`, { axis: m.axes.speed, gain: JSON.stringify(m.gain && [...m.gain.sign]) }, { axis: w.chart.axes[0], gain: JSON.stringify(w.chart.gain ?? null) })
    if (Math.abs(m.yr[1] - y[1]) > 0.05 || (!wide && Math.abs(m.yr[0] - y[0]) > 0.05)) fail(`mph ${name} report chart: its speeds ${m.yr} ≠ ${y}`)
    is(`${name} report map`, [map.lo, map.hi], w.map)
    const cards = [s, v].map((q) => { const i = R.reportInput(q, false), d = F.cardData(q, i); return [drawn(F.cardOps(d, null, metrics)), drawn(d.blocked ? [] : F.thumbOps(q, d, metrics)?.ops)] })
    is(`${name} lap card`, diff(cards[0][0], cards[1][0]), w.card)
    is(`${name} lap card map`, diff(cards[0][1], cards[1][1]), w.thumb)
    // a Session cached before WEB-106 has no mph texts: it opens as it is, in km/h throughout
    const old = JSON.parse(JSON.stringify(s.stats, (k, x) => (k === 'mph' ? undefined : x))), was = { ...s, stats: old }
    if (hasMph(was) || inMph(was) !== was) fail(`mph ${name}: an older cached session is half in mph`)
  }
  const F64 = (a) => Float64Array.from(a), tilesIn = new Map(load('tiles.json').seeded.map((c) => [c.name, c.input]))
  for (const [name, c] of Object.entries(fx.seeded.tiles)) {
    const p = c.input ?? tilesIn.get(name), by = new Map(p.laps.map((l) => [l.id, l]))
    const t = statsTiles({ valid: p.valid, clean: p.clean, excluded: p.excluded, warned: new Set(p.warned), best: null, wallMs: p.wallMs,
      trace: { t: F64(p.trace.t), x: F64(p.trace.x), y: F64(p.trace.y), speed: F64(p.trace.speed) }, lapTime: (i) => by.get(i).time, start: (i) => by.get(i).window[0],
      arrays: (i) => ({ d: F64(by.get(i).d), v: F64(by.get(i).v), elapsed: F64(by.get(i).elapsed) }), channel: () => undefined, brakeTime: () => 0, g: null })
    const s = { stats: { corners: [], perLap: [{ n: 1, cells: [], mph: {} }], tiles: t } }
    is(`tiles "${name}"`, diff(groups(t), groups(inMph(s).stats.tiles)), c.want)
  }
  const stintsOf = (v) => v && { heading: v.heading, ...Object.fromEntries(v.rows.flatMap((r, i) => r.cells.map((x, k) => [`${i}.${k}`, x]))) }
  const lay = (stats) => inMph({ stats: { perLap: [{ n: 1, cells: [], mph: {} }], ...stats } }).stats
  for (const c of [...load('stats_more.json').seeded.stints, { name: 'past the band in km/h only', input: fx.seeded.stints.own }]) {
    const t = stintTable(c.input)
    is(`stints "${c.name}"`, t && diff(stintsOf(t), stintsOf(lay({ stints: t }).stints)), fx.seeded.stints.want[c.name])
  }
  for (const c of load('stats.json').straightsNoteCases) {
    const i = c.input, note = (mph) => straightsNote(i.report, i.sb, i.best, i.opps, i.estimated, mph)
    is(`STRAIGHTS note "${c.name}"`, { note: note(true) === note(false) ? null : note(true) }, { note: fx.seeded.straights.notes[c.name] })
  }
  for (const c of load('hovers.json').cells.cases.filter((c) => c.name in fx.seeded.straights.tips)) {
    const s = { stats: { corners: [], straights: { rows: c.input.straights }, cellTip: { str: c.input.str } } }
    is(`STRAIGHTS hovers "${c.name}"`, diff(straightTips(s, ''), straightTips({ ...s, mph: true }, '')), fx.seeded.straights.tips[c.name])
  }
  for (const c of load('charts.json').seeded) {
    const p = c.input, by = new Map(p.laps.map((l) => [l.id, l]))
    bandsAre(`"${c.name}"`, B.bandsChart({ valid: p.valid, clean: p.clean, lapTime: (i) => by.get(i).time, window: (i) => by.get(i).window,
      speed: (i) => ({ v: F64(by.get(i).v), elapsed: F64(by.get(i).elapsed) }), g: null, env: null }, true)?.speed ?? null, fx.seeded.bands[c.name])
  }
  for (const c of load('report_html.json').coaching) {
    const cids = c.enter.map((_, k) => k + 1), zero = cids.map(() => 0), row = (n) => ({ brake: c.cells[0][n], coast: c.cells[1][n], apex: c.cells[2][n], exit: c.cells[3][n] })
    const opps = C.summarize(cids.map((cid, k) => ({ cid, enter: c.enter[k] })), c.times.length, c.times, c.on, c.best, cids.map(() => true),
      C.MIN_LAPS, { byLap: c.times.map((_, n) => row(n)), best: { brake: zero, coast: zero, apex: zero, exit: zero },
        sigmas: new Map(cids.map((cid, k) => [cid, c.sigmas[k]])), phases: new Map(cids.map((cid, k) => [cid, c.phases[k]])) })
    const directions = new Map(c.rhos.map(([cid, rho]) => [cid, { cid, nLaps: 8, rho, p: 0.001, family: 4, pHolm: 0.004 }]))
    const s = { ...statsSeen.get('known'), coaching: C.coachingField(opps, 8, 0, directions) }, v = inMph(s), want = fx.seeded.coaching[c.name]
    const block = (q) => { const l = H.coachingBlock(H.reportHtmlInput(q, R.reportInput(q, false))); return l.slice(l.indexOf('<h2>COACHING</h2>')).join('\n') }
    is(`coaching "${c.name}"`, byLine(block(s), block(v)), wantLines(want.page))
    is(`coaching "${c.name}" on the lap card`, { reason: v.coaching.card?.[4] ?? null }, { reason: want.card })
    v.coaching.rows.forEach((r, i) => {   // "Where the time is" reads the rows' own `mph`
      if (r.reason !== (s.coaching.rows[i].mph ?? r).reason || (r.reason && !v.coaching.page.rows.find((x) => x[0] === r.n)[3].startsWith(r.reason))) fail(`mph coaching "${c.name}" C${r.n}: "${r.reason}"`)
    })
  }
  console.log(`mph: ${Object.keys(fx.sessions).length} sessions and the seeded cases: ${texts} texts change from km/h and ${nums} figures of the speed distribution, each to the desktop's; no other text moves`)
}

// WEB-155: the readout and the g dial over a video that fills the screen (fixtures/fullscreen.json, dump_fullscreen.py: the
// real _update_diff_box, _push_live_lap, _live_pass_line, Session.g_at_time and DialFilter). Every text is string-equal.
if (oi < 0) {
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'fullscreen.json'), 'utf8'))
  const { convexHull, Dial, dialGeom, dialSize, gapRun, gAt, linesAt, onDial, passLine } = await import(pathToFileURL(join(here, 'readout.ts')).href)
  const { mediaAt } = await import(pathToFileURL(join(here, 'pass.ts')).href)
  const same = (where, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${where}: web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want)}`) }
  const near = (where, got, want, tol = 2e-9) => { const a = [got].flat(9), b = [want].flat(9); if (a.length !== b.length || a.some((v, i) => !(Math.abs(v - b[i]) <= tol))) fail(`${where}: web ${JSON.stringify(got)} ≠ desktop ${JSON.stringify(want)}`) }
  const TONE = { ahead: -1, '': 0, behind: 1 }
  const heads = new Set()
  let places = 0, passes = 0, gs = 0
  for (const [name, w] of Object.entries(fx.sessions)) {
    if (!w) continue
    const s0 = htmlSeen.get(name)?.[0]
    if (!s0) { fail(`fullscreen: no session for ${name}`); continue }
    const lines = htmlFx.sectors.find((c) => name === `sectors "${c.name}"`)
    const cut = lines ? analysisSeen.get(lines.base).sectors(lines.lines) : null
    const s = cut ? { ...s0, stats: { ...s0.stats, lapS: cut.lapS, splits: cut.splits ?? undefined } } : { ...s0 }
    const seed = htmlFx.seeded.find((c) => name === `seeded "${c.name}"`)?.extra   // the dim lap line reads its timing
    if (seed) { s.timing = seed.timing; s.track = { ...s.track, provisional: !seed.verified } }
    const segs = s.stats?.idealSegs?.map(([b, donor, ...x]) => [b, donor === null ? null : 0, ...x])   // one lap donates it all
    const flat = { ...s, stats: { ...s.stats, idealSegs: segs } }
    const said = (m, rest) => { const k = linesAt(s, m, false, rest), mi = linesAt(s, m, true, rest); same(`readout, ${name}: the lap is dim`, k.dim, w.dim); return [k.lap, k.delta, TONE[k.tone], k.tail, mi.tail] }
    for (const [n, off, want, g, best] of w.rows) {
      const m = mediaAt(s, s.laps.find((l) => l.n === n).startT + off)
      same(`readout, ${name} lap ${n} at ${off} s`, said(m), want)
      const b = linesAt(flat, m, false)
      same(`readout against the best lap, ${name} lap ${n} at ${off} s`, [b.delta, TONE[b.tone]], best)
      heads.add(want[1].split(' ')[0] + want[2]).add(best[0].split(' ')[0] + best[1])
      places++
      if (s.g && g) { near(`dial g, ${name} lap ${n} at ${off} s`, gAt(s, m), g, 1e-6); gs++ }
    }
    if (w.rest) same(`readout at rest, ${name}`, said(mediaAt(s, s.laps.find((l) => l.n === w.rest[0]).startT + 0.01), true), w.rest[1])
    if (w.rest) same(`readout of a lone lap, ${name}`, linesAt({ ...flat, laps: s.laps.filter((l) => l.n === w.rest[0]) }, s.laps.find((l) => l.n === w.rest[0]).startMediaT + 0.01, false).delta, w.rest[2])
    if (w.none) same(`readout between laps, ${name}`, said(mediaAt(s, s.laps.find((l) => l.valid).startT - 1)), w.none)
    for (const [lapN, key, loop, want] of w.passes) { same(`pass line, ${name}`, passLine(s, { lapN, key, loop }), want); passes++ }
  }
  for (const [ideal, v, ms, flagged, text, tone] of fx.runs) { const r = gapRun(!!ideal, v, ms, flagged); same(`gap run ${v} ${ms ?? ''} ${flagged}`, [r.delta, TONE[r.tone]], [text, tone]) }
  const d = new Dial(), wants = new Map(fx.dial.want.map((x) => [x[0], x]))
  fx.dial.feed.forEach(([lap, g, settle], k) => {
    d.setLap(lap)
    d.feed(g, settle)
    const w = wants.get(k)
    if (!w) return
    near(`dial dot at tick ${k}`, [d.x, d.y], [w[1], w[2]])
    same(`dial at tick ${k}`, [d.have, d.text], [w[3], w[4]])
    near(`dial trail at tick ${k}`, d.trail, w[5])
    near(`dial peaks at tick ${k}`, d.peaks, w[6])
    near(`dial hull at tick ${k}`, convexHull(d.hull), w[7])
  })
  for (const [w, cw, ch, cx, cy, r, pts] of fx.dial.sizes) {
    same(`dial size over ${w} px`, dialSize(w), [cw, ch])
    near(`dial geometry over ${w} px`, dialGeom(cw, ch).slice(0, 3), [cx, cy, r])
    for (const [x, y, dx, dy] of pts) near(`dial point over ${w} px`, onDial(r, [x, y]), [dx, dy])
  }
  for (const h of ['Δideal0', 'Δideal1', 'Δbest0', 'Δbest1']) if (!heads.has(h)) fail(`readout: no place says ${h}`)
  if (!gs || !passes) fail('readout: no g or no pass compared')
  console.log(`full screen: ${places} places of the readout and ${passes} pass lines string-equal in km/h and mph, ${fx.runs.length} gaps, ${gs} g samples, ${wants.size} states of the dial over ${fx.dial.feed.length} ticks and ${fx.dial.sizes.length} sizes`)
}

// WEB-155: comparing with a lap of another recording (fixtures/cross.json, dump_cross.py: the desktop's real
// Session.set_reference_session and its reference half, over pairs of the recordings above, their fixes edited by the
// `ops` the fixture names): every refusal and caption EQUAL, every Δ, place, curve and ghost within the bounds below.
if (!realFiles.length) {
  const X = await import(pathToFileURL(join(here, 'crossRef.ts')).href)
  const fx = JSON.parse(readFileSync(join(here, 'fixtures', 'cross.json'), 'utf8'))
  const { lapCorners } = await import(pathToFileURL(join(here, 'lapCorners.ts')).href)
  const { inMph } = await import(pathToFileURL(join(here, 'mph.ts')).href)
  const { badge, seam, seamTip, sinceEntry } = await import(pathToFileURL(join(here, 'badge.ts')).href)
  const { hasIdeal, LEAD_TIP, leadTip, linesAt } = await import(pathToFileURL(join(here, 'readout.ts')).href)
  const { mediaAt } = await import(pathToFileURL(join(here, 'pass.ts')).href)
  const { pairFlagged } = await import(pathToFileURL(join(here, 'compare.ts')).href)
  const TONE = { ahead: -1, '': 0, behind: 1 }
  const Ink = await import(pathToFileURL(join(here, 'chartInk.ts')).href)
  const lead = { runs: 0, cells: 0, hero: 0, tones: new Set(), leads: new Set() }
  const edit = (raw, ops) => {
    const r = { ...raw }
    for (const [op, a, b, y0, x0] of ops) {
      if (op === 'reverse') for (const k of ['lat', 'lon', 'alt', 'speed3d', 'speed']) r[k] = r[k].slice().reverse()
      else if (op === 'day') r.gpsMs = r.gpsMs.map((t) => t + a)
      else if (op === 'wander') {
        r.lat = r.lat.map((v, i) => v + a / 111200 * Math.sin(i / 97))
        r.lon = r.lon.map((v, i) => v + a / 77000 * Math.sin(i / 61))
      } else if (op === 'scale') {
        r.lat = r.lat.map((v) => y0 + a * (v - y0))
        r.lon = r.lon.map((v) => x0 + a * b * (v - x0))
      } else if (op === 'move') { r.lat = r.lat.map((v) => v + a); r.lon = r.lon.map((v) => v + b) }
      else if (op === 'cut') for (const k of ['t', 'mediaT', 'lat', 'lon', 'alt', 'speed', 'speed3d', 'gpsMs', 'dop', 'fix']) r[k] = r[k].slice(0, a)
      else throw new Error(`cross.json: no op ${op}`)
    }
    return r
  }
  // A recording with no GPS never becomes a Session here (analyze refuses it), so its sentence is asked of an empty one.
  const none = { t: new Float64Array(0), laps: [], x: new Float64Array(0), y: new Float64Array(0), track: { name: null }, summary: {}, raw: {} }
  const made = new Map()
  for (const [name, { base, ops }] of Object.entries(fx.recordings)) {
    if (ops[0]?.[0] === 'none') { made.set(name, none); continue }
    const { session } = analyzeDetailed(edit(rawOf(fixture.cases.find((c) => c.name === base).raw), ops), core, { key: `cross ${name}`, name, bytes: 0 }, { gpsLagS: 0 })
    made.set(name, session)
    statsSeen.delete(`cross ${name}`); analysisSeen.delete(`cross ${name}`)
  }
  const max = { d: 0, shown: 0, place: 0, back: 0, x: 0, speed: 0, ghost: 0, knot: 0 }
  const near = (k, got, want) => { max[k] = Math.max(max[k], got === null || !Number.isFinite(got) ? Infinity : Math.abs(got - want)) }
  let refused = 0, ok = 0, says = 0, ghosts = 0, undrawn = 0, ms = 0
  for (const P of fx.pairs) {
    const w = `cross ${P.primary} <- ${P.ref}`, s = made.get(P.primary), ref = made.get(P.ref)
    const t0 = performance.now(), got = X.crossRef(s, ref, { keptLabel: P.kept })
    same(`${w}: the answer`, got.ok ? null : got.reason, P.refused)
    if (!got.ok || P.refused !== null) { refused++; continue }
    ok++; ms = Math.max(ms, performance.now() - t0)
    const c = got.cross
    for (const k of ['label', 'geometric']) same(`${w} ${k}`, c[k], P[k])
    same(`${w} label before the late message`, X.referenceName({ ...ref, stats: { corners: [] } }), P.label)
    same(`${w} adopted`, c.adopted.n, P.adopted)
    same(`${w} choices`, c.lapChoices.join(), P.choices.join())
    same(`${w} drawn`, X.refLine(c) !== null, P.drawn)
    same(`${w} chip`, X.refChip(c), `▶ reference: ${P.label}${P.geometric ? ' · matched by location — unverified' : ''}`)
    same(`${w} knots`, c.toRef?.best.length, P.knots?.[0].length)
    P.knots?.[0].forEach((v, i) => { near('knot', c.toRef.best[i], v); near('knot', c.toRef.lap[i], P.knots[1][i]) })
    const shownB = [...new Set(P.b.map((r) => r[1]))]
    for (const [a, rows] of P.a) for (const [t, run, shown, places] of rows) {
      near('d', X.deltaToRef(c, a, t), run)
      near('shown', X.deltaToRefShown(c, a, t), shown)
      places.forEach((v, i) => near('place', X.refElapsedAtPlace(c, a, shownB[i], t), v))
    }
    for (const [a, b, rows] of P.b) for (const [t, run, shown] of rows) {
      near('d', X.refDelta(c, a, b, t), run)
      near('shown', X.refDeltaShown(c, a, b, t), shown)
      // pane A's time at pane B's place is the same number the badge subtracts
      const T = ref.laps.find((l) => l.n === b).timeS
      near('back', X.elapsedAtRef(c, a, b, t), Math.min(Math.max(t, 0), T) - run)
    }
    for (const [a, x, d, v] of P.curves) {
      const q = X.refCurves(c, a), W = [f64(x), f64(d), f64(v)]
      same(`${w} curve of lap ${a}`, q.dist.length, W[0].length)
      W[0].forEach((_, i) => { near('x', q.dist[i], W[0][i]); near('d', q.deltaS[i], W[1][i]); near('speed', q.speed[i] * 3.6, W[2][i]) })
    }
    if (P.refSpeed) {
      const rv = X.refCurves(c, P.curves[0][0]).refSpeed
      f64(P.refSpeed).forEach((v, i) => near('speed', rv[i] * 3.6, v))
    }
    for (const [a, b, said] of P.says) {
      says++
      // WEB-171: the desktop's caption names the lap table; of its two views only the corners follow a reference (`same.laps` below)
      same(`${w} pane B caption`, X.paneBCaption(c, b), said.b.replace('the Δ charts and lap table still', "the Δ chart and the corners' Δ still"))
      same(`${w} seam's hover`, seamTip(a, 'the reference lap', X.gapNeutral(c, a)), said.tip)
      same(`${w} picker item`, X.refChoiceLabel(c, b), said.item)
      same(`${w} seam`, X.seamCaption(c, a, b), said.seam)
      same(`${w} lap ${a} vs ${b} neutral`, `${X.gapNeutral(c, a)},${X.gapNeutral(c, a, b)}`, said.neutral.join())
    }
    // WEB-171: the corners' Δ against that lap, the readout's, and what the reference leaves alone
    same(`${w}: what a reference changes in the Laps table, Stats and coaching`, Object.entries(P.same).filter(([, v]) => !v).join(), '')
    const ref1 = { label: c.label, corners: X.refCorners(c), gap: (n, t) => X.deltaToRefShown(c, n, t) }
    for (const [unit, t] of Object.entries(P.corners)) for (const [n, [self, want]] of Object.entries(t.laps ?? {})) {
      const v = lapCorners(unit === 'mph' ? inMph(s) : s, Number(n), ref1), at = `${w} lap corners ${n} (${unit})`
      if (!v) { if (want.length) fail(`${at}: no table`); continue }
      same(`${at}: the head`, v.heads[2], P.corners.head)
      same(`${at}: caption`, JSON.stringify([v.caption, v.self]), JSON.stringify([t.caption, self]))
      v.tips.forEach((tip, k) => same(`${at}: the hover of ${v.heads[k]}`, tip, t.tips[k]))
      same(`${at}: rows`, v.rows.length, want.length)
      want.forEach((r, i) => r.forEach((q, k) => {
        if (k === 7) return   // Grip reads no reference, and these recordings have no g on this side (held above)
        const g = v.rows[i]?.cells[k], mark = !g ? '' : g.best ? 'b' : g.muted ? 'm' : g.tone ? (g.tone > 0 ? '-' : '+') : ''
        lead.cells++
        if (k === 2 || k === 4) lead.tones.add(mark)
        same(`${at} C${i + 1} ${v.heads[k]}`, JSON.stringify(g && (mark || g.tip ? [g.text, mark, g.tip ?? ''] : g.text)), JSON.stringify(q))
      }))
    }
    for (const [n, want, rows] of P.shading) {
      const q = X.refCurves(c, n), g = q && Ink.gainToRef(q), at = `${w} shading of lap ${n}`
      same(at, JSON.stringify(!g ? [] : [1, -1].flatMap((way) => Ink.runsOf(g.sign, way).map(([i, j]) => [way, i, g.sign[j] === way ? j : j - 1])).sort((x, y) => x[1] - y[1])), JSON.stringify(want))
      same(`${at}, the legend`, [1, -1].filter((way) => want.some((r) => r[0] === way)).map((way) => Ink.gainWords(Ink.lapName(s, n), way)).join(), rows.join())
      lead.runs += want.length
    }
    for (const [n, t, on, off] of P.hero) {
      const m = mediaAt(s, s.laps.find((l) => l.n === n).startT + t)
      for (const [best, want] of [[false, on], [true, off]]) {
        const l = linesAt(s, m, false, false, { best, ref: ref1 })
        lead.hero++
        lead.leads.add(want[0].split(' ')[0])
        same(`${w} readout of lap ${n} at ${t} s, "vs ideal" ${best ? 'off' : 'on'}`, JSON.stringify([l.delta, TONE[l.tone]]), JSON.stringify(want))
      }
    }
    for (const [b, rows] of P.ghosts) for (const [t, want] of rows) {
      const g = X.refGhost(c, b, t)
      same(`${w} ghost of lap ${b} drawn`, g !== null, want !== null)
      if (!want) undrawn++
      else if (g) { ghosts++; near('ghost', g[0], want[0]); near('ghost', g[1], want[1]) }
    }
  }
  // WEB-192: the exports with a lap of another recording (fixtures/cross_export.json, dump_cross_export.py: the desktop's real build_compare_spec
  // with session_b, and its strip with the reference loaded): every burned string and pane B's every frame EQUAL.
  {
    const E = JSON.parse(readFileSync(join(here, 'fixtures', 'cross_export.json'), 'utf8')), load = (n) => import(pathToFileURL(join(web, 'src', 'export', n)).href)
    const P = await load('comparePlan.ts'), O = await load('compareOptions.ts'), S = await load('scopes.ts'), { makeTelemetry } = await load('telemetry.ts'), { deltaName, fmtDelta, fmtLapTime } = await load('overlay.ts')
    // each on its own film: with the lag the desktop measured
    const film = new Map(Object.entries(E.lags).map(([name, gpsLagS]) => {
      const { base, ops } = fx.recordings[name], key = `cross film ${name}`
      const { session } = analyzeDetailed(edit(rawOf(fixture.cases.find((c) => c.name === base).raw), ops), core, { key, name, bytes: 0 }, { gpsLagS })
      statsSeen.delete(key); analysisSeen.delete(key)
      return [name, session]
    }))
    const FPS = 30000 / 1001, seen = { pairs: 0, frames: 0, tones: new Set(), warned: 0, strips: 0, turned: 0, dT: 0, dF: 0, dD: 0 }
    for (const c of E.cases) {
      const s = film.get(c.primary), x = X.crossRef(s, film.get(c.ref)).cross, file = [{ name: 'GX010001.MP4', file: { size: 1 } }]
      for (const w of c.pairs) {
        const at = `cross export ${c.primary} lap ${w.a} vs ${c.ref} lap ${w.b}`
        const { job, name } = O.pairExport({ session: s, files: file, a: w.a, b: w.b, other: { n: w.b, session: x.ref, files: file, place: (a) => X.crossPlace(x, a, w.b) } }, O.configOf([0, 1, 0]))
        const { other } = structuredClone({ other: { session: job.other.session, place: job.other.place } }), p = P.comparePlan(job.session, w.a, w.b, w.fps, other)
        seen.pairs++
        same(`${at} name`, name, `GX010001_lap${w.a}_vs_lap${w.b}_compare.mp4`)
        same(`${at} frames`, p.frames.length, w.n)
        same(`${at} prefix`, p.prefix, w.prefix)
        for (const [i, tA, kB, frac, ...said] of w.rows) {
          const f = p.frames[i]
          if (!f) { fail(`${at} frame ${i} missing`); break }
          seen.dT = Math.max(seen.dT, Math.abs(p.t0 + i / w.fps - tA)); seen.dF = Math.max(seen.dF, Math.abs(f.fraction - frac))
          same(`${at} frame ${i} pane B's frame`, p.kB[i], kB)
          same(`${at} frame ${i} strings`, [f.captionA, f.captionB, f.speedA, f.speedB, f.delta, f.tone].join('|'), said.join('|'))
          seen.frames++; seen.tones.add(f.tone); if (/REF LAP.*not counted/.test(f.captionB)) seen.warned++
        }
      }
      const ref = { gap: (n, t) => X.deltaToRefShown(x, n, t) }
      for (const [n, rows, scale] of c.strips) {
        const at = `cross export ${c.primary} <- ${c.ref} lap ${n}`, tel = makeTelemetry(S.telemetryOf(s, s.laps.find((l) => l.n === n), { bar: true, g: false, ref }), FPS)
        for (const [t, want, d] of rows) {
          const f = tel(t), v = f.deltaS == null ? null : Math.round(f.deltaS * 100) / 100
          const got = [`LAP ${f.lapN}${f.tag ? ' · ⚠ not counted' : ''}   ${fmtLapTime(f.lapElapsedS)}`, f.isBest ? '★ BEST' : `${deltaName(f)} ${fmtDelta(f.deltaS)}`, f.isBest ? '' : f.flagged || Math.abs(v) < 0.07 ? 'level' : v < 0 ? 'ahead' : 'behind']
          if (d !== null) { const off = Math.abs(f.deltaS - d); seen.dD = Math.max(seen.dD, off); if (off < 0.003 && got[1] !== want[1]) { seen.turned++; got[1] = want[1]; got[2] = want[2] } }
          same(`${at} at ${t}`, JSON.stringify(got), JSON.stringify(want))
          seen.strips++
          if (!f.isBest) same(`${at}: the Δ bar's scale`, f.bar, scale)
        }
      }
    }
    if (!(seen.dT <= 1e-6 && seen.dF <= 1e-6 && seen.dD < 0.003)) fail(`cross export: pane A's time off by ${seen.dT} s, the place by ${seen.dF}, a Δ by ${seen.dD} s`)
    if (!(seen.tones.size === 3 && seen.warned && seen.pairs >= 30)) fail(`cross export: a branch is not reached: ${[...seen.tones]}, ${seen.warned} not counted, ${seen.pairs} pairs`)
    // What a comparison is said to be before it is made: its frame, and the bits asked for at the rate the encoder gives (WEB-186)
    const s = film.get('known'), v = [{ width: 3840, height: 2160, fps: 59.94 }, { width: 3840, height: 2160, fps: 59.94 }], big = [{ name: 'a.MP4', file: { size: 1e10 } }], n = s.summary.fastestN
    const [line, bytes] = O.expectPair({ session: s, files: big, a: n, b: 1 }, O.configOf([1, 3, 1]), v), lap = s.laps.find((l) => l.n === n)
    const g = P.compareGeometry(3840, 2160, O.configOf([1, 3, 1])), want = (lap.endMediaT - lap.startMediaT + 1 / 59.94) * P.compareBitrate(g.outW, g.outH, 59.94, 'standard') / 8 * 15.7 / 15
    same('a comparison, said before', line.slice(0, line.indexOf('.')), `${g.outW} × ${g.outH}: two panes of ${g.paneW} × ${g.paneH}, side by side, held to one 4K frame`)
    if (Math.abs(bytes / want - 1) > 1e-9) fail(`a comparison's size: ${bytes}, not ${want}`)
    console.log(`cross-recording exports: ${seen.pairs} pairs, ${seen.frames} frames' strings and pane B's frames equal (${seen.warned} with a reference lap not counted), ${seen.strips} strips against the reference equal (${seen.turned} hundredths rounded the other way); max|Δ| time ${seen.dT.toExponential(1)}, place ${seen.dF.toExponential(1)}, Δ ${seen.dD.toExponential(1)} s`)
  }
  fx.rows.forEach(([row, open, want], i) => same(`cross row ${i}`, X.rowRefusal(row, open), want))
  for (const [rms, scale, want] of fx.drawable) same(`cross: a fit ${rms} m off at ${scale} times the size drawn`, X.drawable({ rms, scale }), want)
  for (const [d, neutral, text, tone] of fx.seam) { const r = seam(d, neutral); same(`seam ${d} ${neutral}`, `${r.text}|${TONE[r.cls]}`, `${text}|${tone}`) }
  for (const [name, a, b, caption, tip, flagged] of fx.own) {
    const s = made.get(name)
    same(`seam of laps ${a} and ${b} of ${name}`, `lap ${a} vs lap ${b}|${seamTip(a, `lap ${b}`, pairFlagged(s, a, b))}|${pairFlagged(s, a, b)}`, `${caption}|${tip}|${flagged}`)
  }
  for (const [stretch, d, neutral, typical, text, tone, tail] of fx.atPass) {
    const r = seam(d, neutral, typical ? 'Δtyp' : 'Δbest')
    same(`the big gap at a pass, ${stretch} ${d} ${neutral}`, `${r.text}|${TONE[r.cls]}|${sinceEntry(stretch)}`, `${text}|${tone}|${tail}`)
  }
  same('seam: a dash on both', seam(null, false).text, badge(null, false).text)
  {
    const s = [...made.values()].find((x) => x !== none && hasIdeal(x)), [tip, one, no] = fx.leadTips, bare = (x) => ({ ...x, stats: { ...x.stats, idealSegs: undefined } })
    same('"vs ideal": the hover', `${LEAD_TIP}. The other number is always in the readout's tooltip.`, tip)
    same('"vs ideal": the hover with an ideal', leadTip(s, false), LEAD_TIP)
    same('"vs ideal": one lap gave every piece', leadTip({ ...s, stats: { ...s.stats, idealSegs: s.stats.idealSegs.map(([b, , ...x]) => [b, 0, ...x]) } }, false), `${LEAD_TIP}\n\n${one}`)
    same('"vs ideal": no corners', leadTip(bare(s), false), `${LEAD_TIP}\n\n${no}`)
    if (/your best (single )?lap/.test(leadTip(bare(s), true).replace(/so your ideal lap IS that lap/, ''))) fail(`"vs ideal" with a reference: ${leadTip(bare(s), true)}`)
  }
  if (!['+', '-', ''].every((t) => lead.tones.has(t)) || !['Δideal', 'Δref'].every((t) => lead.leads.has(t))) fail(`cross: a tone or a gap is not reached: ${[...lead.tones, ...lead.leads]}`)
  same('cross: no GPS here', X.NO_GPS_NO_REFERENCE, fx.noGps)
  if (!(ok >= 6 && refused >= 12 && ghosts && undrawn)) fail(`cross: ${ok} accepted, ${refused} refused, ${ghosts} ghosts, ${undrawn} undrawn: a branch is not reached`)
  const bound = { d: 1e-7, shown: 1e-7, place: 1e-7, back: 1e-7, x: 1e-7, speed: 1e-5, ghost: 1e-5, knot: 1e-6 }
  for (const k in bound) if (!(max[k] <= bound[k])) fail(`cross ${k}: max |Δ| ${max[k]}`)
  console.log(`cross-recording compare: ${ok} pairs accepted, ${refused} refused, ${says} lap pairs' words and ${fx.rows.length} rows equal; `
    + `${lead.cells} cells of the corners against that lap, ${lead.runs} shaded runs, ${lead.hero} readouts and ${fx.seam.length + fx.atPass.length} big gaps equal; max|Δ| `
    + `${Object.entries(max).map(([k, v]) => `${k} ${v.toExponential(2)}`).join(', ')}; ${ghosts} ghosts, ${undrawn} not drawn; ≤ ${ms.toFixed(0)} ms to load one`)
}

console.log(failures ? `${failures} FAILURES` : 'PASS')
process.exit(failures ? 1 : 0)
