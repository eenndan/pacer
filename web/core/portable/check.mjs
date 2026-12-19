// Part 1 of the golden gate (WEB-25, WEB-PLAN §3.3): core.wasm against its portable native twin
// (build.sh: the same sources, -ffp-contract=off, musl trig) on the traces of
// web/core/fixtures/laps.json. Every output double must be BIT-identical: max|Δ| = 0, no tolerance.
// (Part 2, web/core/check.mjs, holds the wasm to the DESKTOP core within 1e-9 s.)
//
//   node web/core/portable/check.mjs DRIVER [core.wasm]   exit 0 = equal, 1 = differs, 2 = could not run
//
// replay() below and driver.cpp's main() are the same program, one per target: keep them in step.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const [driver, wasmPath = join(here, '..', '..', 'public', 'core.wasm')] = process.argv.slice(2)
if (!driver) { console.log('usage: check.mjs DRIVER [core.wasm]'); process.exit(2) }

const f64 = (b64) => {
  const buf = Buffer.from(b64, 'base64')
  return new Float64Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
}
const fixture = JSON.parse(readFileSync(join(here, '..', 'fixtures', 'laps.json'), 'utf8'))

// ---- the input, as driver.cpp reads it
const input = []
const cases = fixture.cases.map((c) => {
  const k = {
    lat: f64(c.lat), lon: f64(c.lon), alt: f64(c.alt), fs: f64(c.full_speed), t: f64(c.t),
    origin: c.origin, runs: c.runs.map((r) => ({ start: r.start_line, sectors: r.sector_lines })),
  }
  return k
})
input.push(cases.length)
for (const c of cases) {
  input.push(c.lat.length, ...c.lat, ...c.lon, ...c.alt, ...c.fs, ...c.t, ...c.origin, c.runs.length)
  for (const r of c.runs) input.push(r.sectors.length, ...r.start, ...r.sectors.flat())
}

// ---- core.wasm, through its raw C ABI
const fail = (what) => () => { throw new Error(`core.wasm called ${what}`) }
const { instance } = await WebAssembly.instantiate(readFileSync(wasmPath), {
  env: { emscripten_notify_memory_growth: () => {} },
  wasi_snapshot_preview1: { proc_exit: fail('proc_exit'), fd_write: fail('fd_write') },
})
const ex = instance.exports
ex._initialize()
const heap = () => new Float64Array(ex.memory.buffer)
const put = (vals) => {
  const p = ex.pc_alloc(Math.max(1, vals.length) * 8)
  heap().set(vals, p / 8)
  return p
}
const get = (p, k) => heap().slice(p / 8, p / 8 + k)

function replay() {
  const out = []
  const emit = (a) => { for (const v of a) out.push(v) }
  const buf = ex.pc_alloc(64)
  for (const c of cases) {
    const n = c.lat.length
    const [lat, lon, alt, fs, t] = [c.lat, c.lon, c.alt, c.fs, c.t].map(put)
    const [o0, o1, o2] = c.origin
    const l = ex.pc_laps_new()
    ex.pc_laps_set_points(l, lat, lon, alt, fs, 0, 0, t, n)
    ex.pc_laps_set_origin(l, o0, o1, o2)
    ex.pc_laps_min_max(l, buf); emit(get(buf, 4))
    for (const r of c.runs) {
      const start = put(r.start), sec = r.sectors.length ? put(r.sectors.flat()) : 0
      const m = ex.pc_laps_set_lines(l, start, sec, r.sectors.length)
      out.push(m)
      for (let i = 0; i < m; i++) {
        ex.pc_lap_info(l, i, buf); emit(get(buf, 7))
        const sc = ex.pc_laps_sample_count(l, i)
        out.push(sc)
        const cols = ex.pc_alloc(5 * sc * 8)
        ex.pc_lap_columns(l, i, cols); emit(get(cols, 5 * sc)); ex.pc_free(cols)
      }
      const ns = ex.pc_sectors_recorded(l)
      out.push(ns)
      for (let k = 0; k < ns; k++) { ex.pc_sector_info(l, k, buf); emit(get(buf, 3)) }
      const pc = ex.pc_laps_point_count(l)
      out.push(pc)
      const tcp = ex.pc_alloc(5 * pc * 8)
      ex.pc_track_columns(l, tcp)
      const tc = get(tcp, 5 * pc); ex.pc_free(tcp)
      emit(tc)
      ex.pc_laps_pick_random_start(l, buf); emit(get(buf, 4))
      for (let i = 0; i + 1 < pc; i++)
        out.push(ex.pc_segment_ratio(start, tc[pc + i], tc[2 * pc + i], tc[pc + i + 1], tc[2 * pc + i + 1]))
      ex.pc_free(start); if (sec) ex.pc_free(sec)
    }
    ex.pc_laps_free(l)
    const xyz = [0, 1, 2].map(() => ex.pc_alloc(n * 8)), g = [0, 1, 2].map(() => ex.pc_alloc(n * 8))
    ex.pc_cs_local(o0, o1, o2, lat, lon, alt, n, ...xyz)
    for (const p of xyz) emit(get(p, n))
    ex.pc_cs_global(o0, o1, o2, ...xyz, n, ...g)
    for (const p of g) emit(get(p, n))
    for (const p of [lat, lon, alt, fs, t, ...xyz, ...g]) ex.pc_free(p)
  }
  ex.pc_free(buf)
  return Float64Array.from(out)
}

// ---- the native twin
const tmp = mkdtempSync(join(tmpdir(), 'pacer-portable-'))
let nat
try {
  writeFileSync(join(tmp, 'in.f64'), new Uint8Array(Float64Array.from(input).buffer))
  execFileSync(resolve(driver), [join(tmp, 'in.f64'), join(tmp, 'out.f64')], { stdio: 'inherit' })
  const b = readFileSync(join(tmp, 'out.f64'))
  nat = new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
} catch (e) {
  console.log(`could not run the native driver: ${e.message}`)
  process.exit(2)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
const wasm = replay()

// ---- bit for bit (as uint64, so -0/+0 and NaN payloads count too)
const wb = new BigUint64Array(wasm.buffer), nb = new BigUint64Array(nat.buffer)
let differ = 0, maxD = 0, first = -1
for (let i = 0; i < Math.min(wb.length, nb.length); i++) {
  if (wb[i] === nb[i]) continue
  differ++
  if (first < 0) first = i
  const d = Math.abs(wasm[i] - nat[i])
  if (d > maxD || Number.isNaN(d)) maxD = d
}
const sameLen = wb.length === nb.length
if (first >= 0) console.log(`first difference at output #${first}: wasm ${wasm[first]} native ${nat[first]}`)
console.log(`${cases.length} traces (${cases.map((c) => c.lat.length).join('+')} fixes), ` +
  `${wb.length} wasm / ${nb.length} native output doubles: ${differ} differ, max|Δ| = ${maxD}` +
  `${sameLen ? '' : ' (LENGTHS DIFFER)'} — ${!differ && sameLen ? 'PASS: bit-identical' : 'FAIL'}`)
process.exit(!differ && sameLen ? 0 : 1)
