// The demo's telemetry file (WEB-22), demo.bin beside this file: the RawTelemetry the real demuxer read
// from the desktop's synthetic GoPro (web/scripts/make_demo.py), stored as integer columns at the
// GPS9 stream's own resolution, so decoding gives back the demuxer's arrays and `analyze` runs on
// them exactly as on a dropped file. Pure TypeScript, no DOM: the scan worker and Node both use it.
//
//   "PCDM" · u32 version · u32 header bytes · header JSON · pad to 4 · one Int32 column per entry
//   of header.cols, n values each; a `delta` column stores differences (gzip-friendly).
//
// gpsMs is stored RELATIVE to the first stamp (+1 s, since 0 means "unstamped"): the pipeline reads
// only its spacing, and the demo then carries no date at all.

import type { RawTelemetry } from '../contracts'

export type DemoRaw = RawTelemetry & { speed3d: Float64Array; gpsMs: Float64Array }

/** [name, scale, delta]: value = int / scale. */
type Col = [string, number, boolean]
export const COLS: Col[] = [
  ['lat', 1e7, true], ['lon', 1e7, true], ['alt', 1e3, true],
  ['speed', 1e3, false], ['speed3d', 1e2, false], ['dop', 1e2, false], ['fix', 1, false],
  ['gpsMs', 1, true], ['mediaT', 1e6, true],
]

interface Header {
  n: number; camera: string; gps: RawTelemetry['gps']
  chapterFirstIdx: number[]; chapterMediaStartS: number[]; chapterDurationS: number[]
  cols: Col[]
}

const MAGIC = 0x4d444350 // "PCDM" little-endian
export const GPS_MS_BASE = 1000

export function encodeDemo(raw: DemoRaw): Uint8Array {
  const n = raw.lat.length
  const t0 = raw.gpsMs.find((v) => v > 0) ?? 0
  const src: Record<string, ArrayLike<number>> = {
    lat: raw.lat, lon: raw.lon, alt: raw.alt, speed: raw.speed, speed3d: raw.speed3d,
    dop: raw.dop, fix: raw.fix, mediaT: raw.mediaT,
    gpsMs: Float64Array.from(raw.gpsMs, (v) => (v > 0 ? v - t0 + GPS_MS_BASE : 0)),
  }
  const head: Header = {
    n, camera: raw.camera, gps: raw.gps,
    chapterFirstIdx: [...raw.chapterFirstIdx], chapterMediaStartS: [...raw.chapterMediaStartS],
    chapterDurationS: [...raw.chapterDurationS], cols: COLS,
  }
  const json = new TextEncoder().encode(JSON.stringify(head))
  const off = (12 + json.length + 3) & ~3
  const out = new Uint8Array(off + COLS.length * n * 4)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, MAGIC, true)
  dv.setUint32(4, 1, true)
  dv.setUint32(8, json.length, true)
  out.set(json, 12)
  COLS.forEach(([name, scale, delta], c) => {
    const col = new Int32Array(out.buffer, off + c * n * 4, n)
    const s = src[name]!
    let prev = 0
    for (let i = 0; i < n; i++) {
      const v = Math.round(s[i]! * scale)
      col[i] = delta ? v - prev : v
      prev = v
    }
  })
  return out
}

export function decodeDemo(buf: ArrayBuffer): DemoRaw {
  const dv = new DataView(buf)
  if (dv.getUint32(0, true) !== MAGIC || dv.getUint32(4, true) !== 1) throw new Error('not a demo file')
  const len = dv.getUint32(8, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, len))) as Header
  const off = (12 + len + 3) & ~3
  const n = head.n
  const cols: Record<string, Float64Array> = {}
  head.cols.forEach(([name, scale, delta], c) => {
    const col = new Int32Array(buf, off + c * n * 4, n)
    const out = new Float64Array(n)
    let acc = 0
    for (let i = 0; i < n; i++) {
      acc = delta ? acc + col[i]! : col[i]!
      out[i] = acc / scale
    }
    cols[name] = out
  })
  const gpsMs = cols.gpsMs!
  const t = new Float64Array(n)
  let t0 = NaN
  for (let i = 0; i < n; i++) if (gpsMs[i]! > 0) { t0 = gpsMs[i]!; break }
  for (let i = 0; i < n; i++) t[i] = gpsMs[i]! > 0 ? (gpsMs[i]! - t0) / 1000 : NaN
  return {
    t, mediaT: cols.mediaT!, lat: cols.lat!, lon: cols.lon!, alt: cols.alt!, speed: cols.speed!,
    speed3d: cols.speed3d!, gpsMs, dop: Float32Array.from(cols.dop!), fix: Uint8Array.from(cols.fix!),
    chapterFirstIdx: Uint32Array.from(head.chapterFirstIdx),
    chapterMediaStartS: Float64Array.from(head.chapterMediaStartS),
    chapterDurationS: Float64Array.from(head.chapterDurationS),
    camera: head.camera, gps: head.gps,
  }
}
