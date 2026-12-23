/// <reference types="node" />
// The g-meter's parity gate (WEB-36): web/src/analysis/gmeter.ts against the desktop's
// studio/gmeter.py on the committed synthetic two-chapter GoPro (web/src/demux/fixtures), read
// through the web's own demux (ACCL, GRAV and the CORI quaternion) and analyze(); the desktop's
// answers are fixtures/gmeter.json (dump_gmeter.py, which says what each of the five cases is).
//
//   cd web && npx tsx src/analysis/gmeter_check.ts      exit 0 = pass, 1 = a mismatch, 2 = could not run
//
// IDENTICAL: the source ('accl' | 'gps'), the refusal clause and the GPS note (string-equal), the
// axis check's sample count and verdicts, the cross-check's sample count, handedness and verdict,
// the grid's length and ends. Within SERIES_TOL (g): every stored sample of the lateral g and the
// dial's longitudinal g, and the brake threshold measured on the meter's grid. Within FIG_TOL: the
// tilt and the cross-check's correlations, RMS figures and mount yaw (degrees for those two).
// The port is not bit-exact (gmeter.ts says why), so these are tolerances, and the run prints
// the max |Δ| it actually reached.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { ChapterFile } from '../contracts'
import { groupRecordings, readRecording } from '../demux/index'
import { loadCore } from '../core/index'
import { analyzeDetailed, gmeterOf } from './index'
import { axisRefusal, checkedOver, computeGMeter, coverageRefusal, coverageSummary, notChecked, sourceNote, type GMeter } from './gmeter'
import { mediaAt } from './pass'
import { gAt } from './readout'
import { buildStrip, noFixShare } from './quality'
import { sessionTheta } from './channels'

const SERIES_TOL = 1e-9
const FIG_TOL = 1e-9

const here = import.meta.dirname
const web = join(here, '..', '..')
const f64 = (b64: string) => { const b = Buffer.from(b64, 'base64'); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }

interface Case {
  source: string; refusal: string | null; note: string | null; theta_b: number
  axis: { n: number; tilt_deg: number | null; measurable: boolean; ok: boolean; has_direction: boolean } | null
  cross: Record<string, number | boolean> | null
  coverage?: { footage_s: number; no_fix_share: number; moving_s: number; judged: boolean; explains_source: boolean
    checked_over: string; not_checked: string; refusal: string | null; summary: string } | null
  n: number; t0: number; t1: number; t: string; lat: string; long: string; sums: number[]
}

let code = 0
try {
  const ref = JSON.parse(readFileSync(join(here, 'fixtures', 'gmeter.json'), 'utf8')) as
    { stride: number; files: string[]; cases: Record<string, Case>; stats?: { coasting: unknown; grip: string[] }
      partial?: { no_fix_share: number; footage_s: number; short_n: number; shorter_n: number }
      strip?: { cell_s: number; cls: number[]; n: number[]; reports: boolean; no_fix_share: number; span_s: number } }
  const dir = join(web, 'src', 'demux', 'fixtures')
  const names = readdirSync(dir).filter((f) => /\.mp4$/i.test(f)).sort()
  if (names.join() !== ref.files.join()) throw new Error(`fixtures ${names} ≠ the dump's ${ref.files}`)
  const files: ChapterFile[] = names.map((n) => ({ file: new File([readFileSync(join(dir, n))], n), name: n }))
  const raw = await readRecording(groupRecordings(files)[0], undefined, { imu: true })
  const core = await loadCore(readFileSync(join(web, 'public', 'core.wasm')))
  const t0 = performance.now()
  const { session, analysis } = analyzeDetailed(raw, core, { key: 'k', name: 'gmeter', bytes: 0 })
  const tAll = performance.now() - t0
  const { t, x, y, speed } = session
  const imu = raw.imu!
  const v = Float64Array.from(speed, (s) => (s * 3.6) / 3.6)
  const st = raw.chapterMediaStartS
  const bounds = Array.from(st, (o, i) => [o, i + 1 < st.length ? st[i + 1] : o + 1e9] as [number, number])
  const gravBad = { ...imu.grav, x: imu.grav.z, y: imu.grav.x, z: imu.grav.y }   // elements (2, 0, 1)
  const rev = (a: Float64Array) => a.slice().reverse()
  const acclRev = { t: imu.accl.t, x: rev(imu.accl.x), y: rev(imu.accl.y), z: rev(imu.accl.z) }
  const tg = performance.now()
  const onespan = computeGMeter(imu.accl, imu.grav, imu.cori, t, x, y, v, undefined)
  const msOne = performance.now() - tg
  const ours: Record<string, GMeter> = {
    loaded: analysis.gmeter!,
    onespan,
    axis: computeGMeter(imu.accl, gravBad, imu.cori, t, x, y, v, bounds),
    cross: computeGMeter(acclRev, imu.grav, imu.cori, t, x, y, v, bounds),
    noimu: computeGMeter(undefined, undefined, undefined, t, x, y, v, bounds),
  }
  // WEB-71: the partial-GPS path, as dump_gmeter forces it (the share, a trace cut to its first 40 / 30 s)
  if (ref.partial) {
    const { no_fix_share: nf, footage_s: fs, short_n: k, shorter_n: k2 } = ref.partial
    const cut = (a: Float64Array) => a.slice(0, k), cut2 = (a: Float64Array) => a.slice(0, k2)
    ours.partial = computeGMeter(imu.accl, imu.grav, imu.cori, t, x, y, v, bounds, nf, fs)
    ours['partial-short'] = computeGMeter(imu.accl, imu.grav, imu.cori, cut(t), cut(x), cut(y), cut(v), bounds, nf, fs)
    ours['partial-cross'] = computeGMeter(acclRev, imu.grav, imu.cori, t, x, y, v, bounds, nf, fs)
    ours['partial-cross-short'] = computeGMeter(acclRev, imu.grav, imu.cori, cut2(t), cut2(x), cut2(y), cut2(v), bounds, nf, fs)
    ours['partial-trace'] = computeGMeter(imu.accl, imu.grav, imu.cori, cut2(t), cut2(x), cut2(y), cut2(v), bounds)
  }
  // WEB-71: the loader's quality strip, cell for cell, off the web's own read of the same files
  if (ref.strip) {
    const w = ref.strip
    let dur = 0
    for (const d of raw.chapterDurationS) dur += d
    const sp = buildStrip({ ms: raw.t, naive: raw.mediaT, lat: raw.lat, lon: raw.lon, alt: raw.alt, speed3d: raw.speed3d ?? raw.speed,
      speed2d: raw.speed, dop: raw.dop, fix: raw.fix }, dur)
    const nf = noFixShare(sp)
    const same = sp.cellS === w.cell_s && sp.reports === w.reports && Array.from(sp.cls).join() === w.cls.join() &&
      Array.from(sp.n).join() === w.n.join() && nf?.share === w.no_fix_share && nf?.spanS === w.span_s
    console.log(`${same ? 'ok  ' : 'FAIL'} quality strip: ${w.cls.length} cells × class and fix count, the no-fix share ${w.no_fix_share} and span ${w.span_s} s` +
      (same ? ' identical' : ` — web ${sp.cls.length} cells, share ${nf?.share}, span ${nf?.spanS}`))
    if (!same) code = 1
  }
  // The Session field carries the loaded meter as the view reads it.
  const sg = session.g!
  if (!sg || sg.source !== ours.loaded.source || sg.lat !== ours.loaded.lat) { console.log('Session.g does not carry the loaded meter'); code = 1 }
  if (gmeterOf(raw, t, x, y, speed)?.lat.length !== ours.loaded.lat.length) { console.log('gmeterOf differs'); code = 1 }
  // WEB-155: what the full screen's dial reads, on both of the accelerometer's clocks (dump_fullscreen.py: Session.g_at_time)
  const places = (JSON.parse(readFileSync(join(here, 'fixtures', 'fullscreen.json'), 'utf8')) as { accl: [number, number, number][] }).accl
  const off = places.filter(([o, lat, long]) => { const g = gAt(session, mediaAt(session, t[0] + o)); return !g || Math.abs(g[0] - lat) > 1e-8 || Math.abs(g[1] - long) > 1e-8 })
  console.log(`${off.length ? 'FAIL' : 'ok  '} g at ${places.length} places of the accelerometer's recording${off.length ? `: ${off.length} are not the desktop's, the first at ${off[0][0]} s` : ' is the desktop\'s'}`)
  if (off.length) code = 1
  const kmh = Float64Array.from(speed, (s) => s * 3.6)
  for (const [name, c] of Object.entries(ref.cases)) {
    const g = ours[name]
    const bad: string[] = []
    const eq = (what: string, a: unknown, b: unknown) => { if (a !== b) bad.push(`${what}: web ${JSON.stringify(a)} ≠ desktop ${JSON.stringify(b)}`) }
    let maxSeries = 0, maxFig = 0
    const near = (what: string, a: number, b: number, tol: number, series = false) => {
      const d = Math.abs(a - b)
      if (series) maxSeries = Math.max(maxSeries, d); else maxFig = Math.max(maxFig, d)
      if (!(d <= tol)) bad.push(`${what}: |Δ| ${d.toExponential(2)} (web ${a}, desktop ${b})`)
    }
    const refusal = axisRefusal(g.axis)
    eq('source', g.source, c.source)
    eq('refusal', refusal, c.refusal)
    eq('note', sourceNote(g.source, refusal), c.note)
    eq('axis', g.axis === null, c.axis === null)
    if (g.axis && c.axis) {
      eq('axis.n', g.axis.n, c.axis.n); eq('axis.ok', g.axis.ok, c.axis.ok)
      eq('axis.measurable', g.axis.measurable, c.axis.measurable); eq('axis.has_direction', g.axis.hasDirection, c.axis.has_direction)
      if (c.axis.tilt_deg !== null) near('axis.tilt_deg', g.axis.tiltDeg, c.axis.tilt_deg, FIG_TOL)
    }
    eq('cross', g.cross === null, c.cross === null)
    if (g.cross && c.cross) {
      eq('cross.n', g.cross.n, c.cross.n); eq('cross.ok', g.cross.ok, c.cross.ok); eq('cross.reflect', g.cross.alignReflect, c.cross.align_reflect)
      for (const [k, kk] of [['latCorr', 'lat_corr'], ['longCorr', 'long_corr'], ['latRmsAccl', 'lat_rms_accl'], ['latRmsGps', 'lat_rms_gps'],
        ['longRmsAccl', 'long_rms_accl'], ['longRmsGps', 'long_rms_gps'], ['alignYawDeg', 'align_yaw_deg']] as const) {
        near(`cross.${k}`, g.cross[k], c.cross[kk] as number, FIG_TOL)
      }
    }
    // WEB-71: the coverage, its figures exactly (a sample count over the IMU rate) and every clause
    const cv = g.coverage ?? null, cw = c.coverage ?? null
    eq('coverage', cv === null, cw === null)
    if (cv && cw) {
      eq('coverage.footage_s', cv.footageS, cw.footage_s); eq('coverage.no_fix_share', cv.noFixShare, cw.no_fix_share)
      eq('coverage.moving_s', cv.movingS, cw.moving_s); eq('coverage.judged', cv.judged, cw.judged)
      eq('coverage.explains_source', cv.explainsSource, cw.explains_source)
      eq('checked_over', checkedOver(cv), cw.checked_over); eq('not_checked', notChecked(cv), cw.not_checked)
      eq('coverage.refusal', coverageRefusal(cv), cw.refusal); eq('coverage.summary', coverageSummary(cv), cw.summary)
    }
    eq('n', g.times.length, c.n); eq('t0', g.times[0], c.t0); eq('t1', g.times[g.times.length - 1], c.t1)
    const long = g.longGps ?? g.long
    const rt = f64(c.t), rl = f64(c.lat), rg = f64(c.long)
    if (g.times.length === c.n) {
      for (let k = 0; k < rt.length; k++) {
        const i = k * ref.stride
        if (g.times[i] !== rt[k]) { bad.push(`t[${i}] ${g.times[i]} ≠ ${rt[k]}`); break }
        near(`lat[${i}]`, g.lat[i], rl[k], SERIES_TOL, true)
        near(`long[${i}]`, long[i], rg[k], SERIES_TOL, true)
      }
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0
      for (let i = 0; i < g.lat.length; i++) { s0 += g.lat[i]; s1 += g.lat[i] ** 2; s2 += long[i]; s3 += long[i] ** 2 }
      // every sample, through its sums: |Δsum| ≤ n·tol bounds what the stride skipped
      ;[s0, s1, s2, s3].forEach((s, j) => near(`sum${j}`, s, c.sums[j], c.n * SERIES_TOL * (j % 2 ? 4 : 1)))
    }
    const theta = sessionTheta(t, kmh, g.source === 'accl' ? [imu.accl.t[0], imu.accl.t[imu.accl.t.length - 1]] : undefined)
    near('theta_b', theta ?? NaN, c.theta_b, SERIES_TOL)
    const head = `${name.padEnd(8)} ${g.source} ${String(g.times.length).padStart(6)} samples  series max|Δ| ${maxSeries.toExponential(2)} g  figures max|Δ| ${maxFig.toExponential(2)}`
    console.log(bad.length ? `FAIL ${head}\n  ${bad.slice(0, 8).join('\n  ')}` : `ok   ${head}${refusal ? `\n     refusal: ${refusal}` : ''}` +
      (cv ? `\n     coverage: ${cv.judged ? 'judged' : 'not judged'}, ${coverageRefusal(cv) ? 'explains the source' : 'not the source'}; ${cw!.summary}` : ''))
    if (bad.length) code = 1
  }
  // The deferred path (the worker's: Session posted first, analysis.late() after) ends in the SAME
  // Session as the direct one — the loaded recording, an axis-refused and a cross-refused IMU.
  for (const [name, imuX] of [['loaded', imu], ['axis', { ...imu, grav: gravBad }], ['cross', { ...imu, accl: acclRev }]] as const) {
    const r = { ...raw, imu: imuX }
    const a = analyzeDetailed(r, core, { key: 'k', name, bytes: 0 }).session
    const d = analyzeDetailed(r, core, { key: 'k', name, bytes: 0 }, { deferG: true })
    const early = JSON.stringify([d.session.brake && Array.from(d.session.brake), d.session.coaching])
    const patch = d.analysis.late!()
    const b = d.session as unknown as Record<string, unknown>
    for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete b[k]; else b[k] = v }
    const ser = (x: typeof a) => JSON.stringify([x.g?.source, x.g?.refusal, x.g?.note, x.g && Array.from(x.g.lat), x.g && Array.from(x.g.long),
      x.brake && Array.from(x.brake), x.coast && Array.from(x.coast), x.coaching, x.stats, x.ideal])
    const same = ser(a) === ser(d.session)
    const moved = early !== JSON.stringify([d.session.brake && Array.from(d.session.brake), d.session.coaching])
    console.log(`${same ? 'ok  ' : 'FAIL'} deferred = direct (${name}: ${Object.keys(patch).join(', ')}${moved ? '; channels re-derived late' : ''})`)
    if (!same) code = 1
  }
  // WEB-39: the g-dependent Stats table on the accelerometer's grid — COASTING, heading, note and
  // cells, against the desktop's loaded Session (the synthetic gate compares the GPS-grid path).
  if (ref.stats) {
    const got = JSON.stringify(session.stats?.coasting ?? null), want = JSON.stringify(ref.stats.coasting)
    console.log(got === want ? `ok   COASTING on the ACCL grid string-equal: ${want.slice(0, 120)}` : `FAIL COASTING on the ACCL grid: web ${got} ≠ ${want}`)
    if (got !== want) code = 1
    const grip = (session.stats?.corners ?? []).map((r) => r.cells[7]).join(' '), wantG = ref.stats.grip.join(' ')
    console.log(grip === wantG ? `ok   CORNERS Grip (est) on the ACCL meter string-equal: ${wantG}` : `FAIL CORNERS Grip (est) on the ACCL meter: web ${grip} ≠ ${wantG}`)
    if (grip !== wantG) code = 1
  }
  // The brake threshold analyze() used is the one on the loaded meter's grid.
  if (analysis.channels && Math.abs(analysis.channels.thetaB - ref.cases.loaded.theta_b) > SERIES_TOL) { console.log('analyze() theta_b differs'); code = 1 }
  console.log(`cost: analyze() ${tAll.toFixed(0)} ms in all; one g-meter (one-span fit, ${imu.accl.t.length} ACCL samples) ${msOne.toFixed(0)} ms`)
} catch (e) {
  console.log(`could not run: ${(e as Error).stack}`)
  code = 2
}
console.log(code === 0 ? 'g-meter: PASS' : code === 1 ? 'g-meter: FAIL' : 'g-meter: COULD NOT RUN')
process.exit(code)
