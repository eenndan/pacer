/// <reference types="node" />
// Files of other loggers made of a recording whose truth is known (WEB-285): for the checks, the edge cases and the smoke walk. Not on any page.
//
//   npx tsx src/demux/logger_synth.ts <out.vbo | out.csv> [racechrono | aim | sample <its id>]      of the demo's session, or of laps of a sample track

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { RawTelemetry } from '../contracts';
import type { LapTrace } from '../social/contracts';

export type Track = Pick<RawTelemetry, 't' | 'lat' | 'lon' | 'alt' | 'speed'>;
export interface Look {
  /** Seconds since midnight, UTC, of the first fix, and that day. */
  at?: number; day?: string;
  unit?: 'km/h' | 'mph' | 'knots' | 'm/s';
  heading?: boolean; eol?: string;
  /** Cells a line: how the CSV parts them, and what stands for the point. */
  sep?: string; point?: string;
  /** Sideways g of its own at each fix. */
  g?: (i: number) => number;
}
const PER = { 'km/h': 3.6, mph: 1 / 0.44704, knots: 3600 / 1852, 'm/s': 1 }, two = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0');
const headingOf = (r: Track, i: number): number => {
  const a = Math.max(0, i - 1), b = Math.min(r.t.length - 1, i + 1);
  return ((Math.atan2((r.lon[b]! - r.lon[a]!) * Math.cos((r.lat[i]! * Math.PI) / 180), r.lat[b]! - r.lat[a]!) * 180) / Math.PI + 360) % 360;
};
const signed = (v: number, w: number, d: number) => (v < 0 ? '-' : '+') + Math.abs(v).toFixed(d).padStart(w, '0');

/** Racelogic's page: minutes, west positive, hhmmss.ss, one space between the columns. */
export function vboOf(r: Track, { at = 36_000, day = '24/12/2026', unit = 'km/h', heading = true, eol = '\r\n', g }: Look = {}): string {
  const name = { 'km/h': 'velocity kmh', mph: 'velocity mph', knots: 'velocity knots', 'm/s': 'velocity m/s' }[unit];
  const rows = Array.from(r.t, (t, i) => {
    const s = (((at + t) % 86400) + 86400) % 86400, ms = Math.round(s * 1000) % 86_400_000, clock = `${two(ms / 3_600_000)}${two((ms / 60_000) % 60)}${two((ms / 1000) % 60)}.${two(ms % 1000, 3)}`;
    return ['012', clock, signed(60 * r.lat[i]!, 11, 5), signed(-60 * r.lon[i]!, 11, 5), (r.speed[i]! * PER[unit]).toFixed(3).padStart(7, '0'), ...(heading ? [headingOf(r, i).toFixed(2).padStart(6, '0')] : []), signed(r.alt[i]!, 8, 2), ...(g ? [signed(g(i), 6, 3)] : [])].join(' ');
  });
  return [`File created on ${day} at 10:00:00`, '', '[header]', 'satellites', 'time', 'latitude', 'longitude', name, ...(heading ? ['heading'] : []), 'height', ...(g ? ['lat accel g'] : []), '',
    '[comments]', 'Synthetic', '', '[column names]', `sats time lat long velocity${heading ? ' heading' : ''} height${g ? ' latacc' : ''}`, '', '[data]', ...rows, ''].join(eol);
}

const cell = (v: number, d: number, point: string) => v.toFixed(d).replace('.', point);
/** As RaceChrono's third table is told of: a row of units and one of sources under the names, times since 1970, rows of other instruments between. */
export function raceChronoOf(r: Track, { at = 36_000, eol = '\r\n', sep = ',', point = '.', g }: Look = {}): string {
  const day = Date.UTC(2026, 11, 24) / 1000 + at, none = (n: number) => Array<string>(n).fill('');
  const rows = Array.from(r.t).flatMap((t, i) => [
    [cell(day + t, 3, point), '0', '', cell(t, 3, point), '', '4', cell(r.alt[i]!, 2, point), cell(headingOf(r, i), 2, point), cell(r.lat[i]!, 7, point), cell(r.lon[i]!, 7, point), '12', cell(r.speed[i]!, 3, point), cell(r.speed[i]! * 1.4, 3, point), ''],
    ...(g ? [[cell(day + t + 0.013, 3, point), '0', '', cell(t + 0.013, 3, point), ...none(9), cell(g(i), 3, point)]] : []),
  ].map((c) => c.join(sep)));
  return ['This file is created using RaceChrono', 'https://racechrono.com/', '', 'Format,3', 'Session title,"Synthetic, one"', 'Session type,Lap timing', '',
    ['timestamp', 'fragment_id', 'lap_number', 'elapsed_time', 'distance_traveled', 'accuracy', 'altitude', 'bearing', 'latitude', 'longitude', 'satellites', 'speed', 'speed', 'lateral_acc'].join(sep),
    ['unix time', '', '', 's', 'm', 'm', 'm', 'deg', 'deg', 'deg', 'sats', 'm/s', 'm/s', 'G'].join(sep),
    ['', '', '', '', '', '100: gps', '100: gps', '100: gps', '100: gps', '100: gps', '100: gps', '100: gps', 'calc', '101: acc'].join(sep), ...rows, ''].join(eol);
}
/** As AiM Race Studio's table is told of: every cell quoted, the time from nought, a row of units. */
export function aimOf(r: Track, { unit = 'km/h', eol = '\r\n', sep = ',', point = '.', g }: Look = {}): string {
  const q = (c: string[]) => c.map((v) => `"${v}"`).join(sep);
  return [q(['Format', 'AiM CSV File']), q(['Session', 'Synthetic']), q(['Date', 'Thursday, December 24, 2026']), q(['Sample Rate', '10']), q(['Beacon Markers', '61.2', '121.9']), '',
    q(['Time', 'GPS Speed', 'GPS Nsat', 'GPS LatAcc', 'GPS Heading', 'GPS Altitude', 'RPM', 'GPS Latitude', 'GPS Longitude', ...(g ? ['LateralAcc'] : [])]),
    q(['s', unit, '#', 'g', 'deg', 'm', 'rpm', 'deg', 'deg', ...(g ? ['g'] : [])]), '',
    ...Array.from(r.t, (t, i) => q([cell(t, 3, point), cell(r.speed[i]! * PER[unit], 3, point), '12', '0', cell(headingOf(r, i), 2, point), cell(r.alt[i]!, 1, point), '9000', cell(r.lat[i]!, 7, point), cell(r.lon[i]!, 7, point), ...(g ? [cell(g(i), 3, point)] : [])])), ''].join(eol);
}

/** A made-up driver's laps of a sample track, a little slower each time: a lap of it can be laid beside the sample's own. */
export async function drivenOnSample(id: string, laps = 5): Promise<Track> {
  const { NEWEST, POSTS, SEED, worldInSteps } = await import('../social/synthetic'), full = new Map<string, () => LapTrace>(), g = worldInSteps(SEED, full as never, POSTS, NEWEST);
  let w; do w = g.next(); while (!w.done);
  const l = full.get(id)!(), n = l.t.length, T: number[] = [], X: number[] = [], Y: number[] = [], V: number[] = [];
  // Quickest at the sample's own line: that is where Pacer puts a line it was not told of, and a track is known by its shape from its line on.
  const long = l.lengthM, fast = (i: number) => { const d = Math.min(i, n - 1 - i) * (long / (n - 1)); return 1 + 0.35 * Math.exp(-((d / 60) ** 2)) };
  let from = 0;
  for (let k = 0; k <= laps + 1; k++) {
    const by = [1.03, 1.02, 1.01, 1.005, 1.015, 1.012][k % 6]!;
    for (let i = k ? 1 : 0; i < n; i++) { if (i) from += ((l.t[i]! - l.t[i - 1]!) * by) / ((fast(i) + fast(i - 1)) / 2); T.push(from); X.push(l.x[i]!); Y.push(l.y[i]!); V.push((l.speed[i]! * fast(i)) / by) }
  }
  const at = (a: number[], t: number, j: number) => a[j]! + ((a[j + 1]! - a[j]!) * (t - T[j]!)) / (T[j + 1]! - T[j]!), m = Math.floor(from * 10) - 1, col = () => new Float64Array(m), out = { t: col(), lat: col(), lon: col(), alt: col(), speed: col() };
  for (let i = 0, j = 0; i < m; i++) {
    const t = i / 10;
    while (T[j + 1]! < t) j++;
    out.t[i] = t; out.lat[i] = 47 + at(Y, t, j) / 111_170; out.lon[i] = -32 + at(X, t, j) / 76_050; out.speed[i] = at(V, t, j);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { decodeDemo } = await import('../demo/format'), b = readFileSync(new URL('../demo/demo.bin', import.meta.url)), [out, kind, which] = process.argv.slice(2);
  const raw = decodeDemo(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer), keep = Array.from(raw.t.keys()).filter((i) => Number.isFinite(raw.t[i]) && raw.fix[i] === 3);
  const pick = (a: Float64Array) => Float64Array.from(keep, (i) => a[i]!), r = kind === 'sample' ? await drivenOnSample(which!) : { t: pick(raw.t), lat: pick(raw.lat), lon: pick(raw.lon), alt: pick(raw.alt), speed: pick(raw.speed) };
  writeFileSync(out!, /\.vbo$/i.test(out!) ? vboOf(r) : kind === 'aim' ? aimOf(r) : raceChronoOf(r));
}
