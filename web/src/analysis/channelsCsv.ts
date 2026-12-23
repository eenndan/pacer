// WEB-170: the desktop's File ▸ Export ▸ "Lap channels (CSV)…" (export_data.write_channels_csv over Session.lap_channels): one row per
// sample of one lap, the interpolated crossings first and last, always in s, m, m/s and km/h. The columns, the rows and the text cells are
// the desktop's; a number is the shortest that reads back as itself, as there, and agrees within check.mjs's stated tolerances (the
// two cores differ in the last bits, WEB-150). The Session keeps no smoothed latitude and longitude, so they are made again from the raw
// fixes by the load's own steps. DOM-free.

import type { Core } from '../core'
import type { Lap, Session } from '../contracts'
import { interp } from './lag'
import { lapColumnsOf } from './delta'
import type { RawExtras } from './index'
import { kindOf, line } from './lapsCsv'
import { reportInput } from './report'
import { FLAGS, lapMarks, reportHtmlInput } from './reportHtml'
import { dropEmpty, saveFile } from './saveFile'
import { clean, gateQuality, gps9Times, smoothTrack } from './signal'

/** pacer/geometry CoordinateSystem::Local, which the load's outlier step measures with: metres about `o`. */
const csLocal = (o: Parameters<Core['csLocal']>[0], lat: Float64Array, lon: Float64Array, alt?: Float64Array) => {
  const E = 6378000, P = 6357000, rad = Math.PI / 180
  const ecef = (la: number, lo: number, h: number): [number, number, number] => {
    const k = 1 + h / E, c = E * Math.cos(la * rad)
    return [c * Math.cos(lo * rad) * k, c * Math.sin(lo * rad) * k, P * Math.sin(la * rad) * k]
  }
  const at = ecef(o.lat, o.lon, o.alt), sa = Math.sin(o.lat * rad), ca = Math.cos(o.lat * rad), so = Math.sin(o.lon * rad), co = Math.cos(o.lon * rad)
  const north = [-E * sa * co, -E * sa * so, P * ca], n = Math.hypot(...north)
  const x = new Float64Array(lat.length), y = new Float64Array(lat.length)
  for (let i = 0; i < lat.length; i++) {
    const p = ecef(lat[i]!, lon[i]!, alt?.[i] ?? 0), d = p.map((v, k) => v - at[k]!)
    x[i] = -so * d[0]! + co * d[1]!
    y[i] = (north[0]! * d[0]! + north[1]! * d[1]! + north[2]! * d[2]!) / n
  }
  return { x, y }
}

/** The trace's smoothed positions, one per sample of `s.t`; null if they are not the ones the session was made of. */
function positions(s: Session): { lat: Float64Array; lon: Float64Array } | null {
  const r = s.raw as Session['raw'] & RawExtras
  const ms = Float64Array.from(r.lat, (_, i) => (r.gpsMs ? (r.gpsMs[i]! > 0 ? r.gpsMs[i]! : NaN) : Number.isFinite(r.t[i]!) ? r.t[i]! * 1000 : NaN))
  const f = clean(gateQuality({ ms, naive: r.mediaT, lat: r.lat, lon: r.lon, alt: r.alt, speed3d: r.speed3d ?? r.speed, speed2d: r.speed, dop: r.dop, fix: r.fix }), { csLocal } as unknown as Core)
  const t = gps9Times(f.ms, f.naive)
  return t.length === s.t.length && t.every((v, i) => v === s.t[i]) ? smoothTrack(f, t) : null
}

/** Session.lap_channels: [name, values] in the file's order. */
export function lapChannels(s: Session, lap: Lap): [string, Float64Array][] | null {
  const c = lapColumnsOf(s, lap), p = c && positions(s)
  if (!c || !p) return null
  const { startIdx: a, endIdx: b } = lap, n = c.dist.length
  // A crossing lies on the chord between two samples, at its time's share of it.
  const col = (v: Float64Array | Float32Array): Float64Array => {
    const at = (i: number, t: number): number => { const k = (t - s.t[i - 1]!) / (s.t[i]! - s.t[i - 1]!); return v[i - 1]! + (v[i]! - v[i - 1]!) * k }
    const out = new Float64Array(n)
    out.set(v.subarray(a, b), 1)
    out[0] = at(a, lap.startT)
    out[n - 1] = at(b, lap.endT)
    return out
  }
  const t = new Float64Array(n)
  t.set(s.t.subarray(a, b), 1)
  t[0] = lap.startT
  t[n - 1] = lap.endT
  return [['t_telemetry_s', t], ['t_video_s', col(s.mediaT)], ['elapsed_s', t.map((v) => v - t[0]!)], ['lat_deg', col(p.lat)], ['lon_deg', col(p.lon)],
    ['x_m', col(s.x)], ['y_m', col(s.y)], ['dist_m', c.dist], ['speed_mps', c.speed], ['speed_kmh', c.speed.map((v) => v * 3.6)],
    ...(s.g ? [['g_long', interp(t, s.g.t, s.g.long)], ['g_lat', interp(t, s.g.t, s.g.lat)]] as [string, Float64Array][] : [])]
}

/** Python's repr of a float. */
export function pyRepr(v: number): string {
  if (Number.isNaN(v)) return 'nan'
  if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf'
  if (Object.is(v, -0)) return '-0.0'
  const a = Math.abs(v)
  if (a !== 0 && (a < 1e-4 || a >= 1e16)) return v.toExponential().replace(/e([+-])(\d)$/, 'e$10$2')
  return Number.isInteger(v) ? `${v}.0` : String(v)
}

/** The file's text; null where there is no such lap to write. `s`: the session itself, not its copy in mph. */
export function channelsCsv(s: Session, demo: boolean, lapN: number): string | null {
  const i = reportInput(s, demo), h = reportHtmlInput(s, i), lap = s.laps.find((l) => l.n === lapN), cols = lap && lapChannels(s, lap)
  if (!h || !cols) return null
  const kind = h.laps.find((l) => l.n === lapN)?.kind, out = h.excl.find((e) => e[0] === lapN)
  const tail = [String(lapN), out ? `excluded-${kindOf(out[3])}` : FLAGS.find((f) => f[0] === kind)?.[1] ?? '', lapMarks(h, kind).join(' ')]
  const rows = [line([...cols.map((c) => c[0]), 'lap', 'flag', 'quality'])]
  for (let k = 0; k < cols[0]![1].length; k++) rows.push(line([...cols.map((c) => pyRepr(c[1][k]!)), ...tail]))
  return rows.join('')
}

/** export_controller.export_channels_csv: written where the picker (or the browser's downloads) puts it; the line it says. */
export async function saveChannelsCsv(s: Session, demo: boolean, lapN: number, name: string, to: FileSystemFileHandle | null): Promise<string> {
  const text = channelsCsv(s, demo, lapN)
  if (text === null) { await dropEmpty(to); return 'no valid lap to export channels for' }
  return saveFile(new Blob([text], { type: 'text/csv' }), name, to)
}
