/// <reference types="node" />
// Files of other loggers made of a recording whose truth is known (WEB-285): for the checks, the edge cases and the smoke walk. Not on any page.
//
//   npx tsx src/demux/logger_synth.ts <out.vbo | out.csv | out.gpx> [racechrono | racechrono2 | aim | plain | sample <its id>]
//   npx tsx src/demux/logger_synth.ts <out.mp4> [no]: the demo's drawn film as a camera without GPS would have it, stamped when it began ('no': not)      of the demo's session, or of laps of a sample track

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
  /** When its own timer saw the kart cross its line, seconds of `t`: the laps of that timer (SRV-41). */
  marks?: number[];
  /** GPX: its speeds are in it, and in which way. */
  speed?: 'none' | '1.0' | 'garmin';
}
const lapAt = (marks: number[] | undefined, t: number): string => (marks ? String(marks.filter((m) => m <= t).length || '') : '');
const mss = (s: number, d = 3) => `${Math.floor(s / 60)}:${(s % 60).toFixed(d).padStart(d + 3, '0')}`;
const PER = { 'km/h': 3.6, mph: 1 / 0.44704, knots: 3600 / 1852, 'm/s': 1 }, two = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0');
const headingOf = (r: Track, i: number): number => {
  const a = Math.max(0, i - 1), b = Math.min(r.t.length - 1, i + 1);
  return ((Math.atan2((r.lon[b]! - r.lon[a]!) * Math.cos((r.lat[i]! * Math.PI) / 180), r.lat[b]! - r.lat[a]!) * 180) / Math.PI + 360) % 360;
};
const signed = (v: number, w: number, d: number) => (v < 0 ? '-' : '+') + Math.abs(v).toFixed(d).padStart(w, '0');

/** Racelogic's page: minutes, west positive, hhmmss.ss, one space between the columns. */
export function vboOf(r: Track, { at = 36_000, day = '24/12/2026', unit = 'km/h', heading = true, eol = '\r\n', g, marks }: Look = {}): string {
  const each = marks?.slice(1).map((m, i) => m - marks[i]!), quick = each?.length ? Math.min(...each) : 0;
  const name = { 'km/h': 'velocity kmh', mph: 'velocity mph', knots: 'velocity knots', 'm/s': 'velocity m/s' }[unit];
  const rows = Array.from(r.t, (t, i) => {
    const s = (((at + t) % 86400) + 86400) % 86400, ms = Math.round(s * 1000) % 86_400_000, clock = `${two(ms / 3_600_000)}${two((ms / 60_000) % 60)}${two((ms / 1000) % 60)}.${two(ms % 1000, 3)}`;
    return ['012', clock, signed(60 * r.lat[i]!, 11, 5), signed(-60 * r.lon[i]!, 11, 5), (r.speed[i]! * PER[unit]).toFixed(3).padStart(7, '0'), ...(heading ? [headingOf(r, i).toFixed(2).padStart(6, '0')] : []), signed(r.alt[i]!, 8, 2), ...(g ? [signed(g(i), 6, 3)] : [])].join(' ');
  });
  return [`File created on ${day} at 10:00:00`, '', '[header]', 'satellites', 'time', 'latitude', 'longitude', name, ...(heading ? ['heading'] : []), 'height', ...(g ? ['lat accel g'] : []), '',
    '[comments]', 'Synthetic', '', ...(quick ? ['[session data]', `laps ${each!.length}`, `fastest ${Math.floor(quick / 60)}m ${(quick % 60).toFixed(2)}s`, ''] : []), '[column names]', `sats time lat long velocity${heading ? ' heading' : ''} height${g ? ' latacc' : ''}`, '', '[data]', ...rows, ''].join(eol);
}

const cell = (v: number, d: number, point: string) => v.toFixed(d).replace('.', point);
/** As RaceChrono's third table is told of: a row of units and one of sources under the names, times since 1970, rows of other instruments between. */
export function raceChronoOf(r: Track, { at = 36_000, eol = '\r\n', sep = ',', point = '.', g, marks }: Look = {}): string {
  const day = Date.UTC(2026, 11, 24) / 1000 + at, none = (n: number) => Array<string>(n).fill('');
  const rows = Array.from(r.t).flatMap((t, i) => [
    [cell(day + t, 3, point), '0', lapAt(marks, t), cell(t, 3, point), '', '4', cell(r.alt[i]!, 2, point), cell(headingOf(r, i), 2, point), cell(r.lat[i]!, 7, point), cell(r.lon[i]!, 7, point), '12', cell(r.speed[i]!, 3, point), cell(r.speed[i]! * 1.4, 3, point), ''],
    ...(g ? [[cell(day + t + 0.013, 3, point), '0', lapAt(marks, t + 0.013), cell(t + 0.013, 3, point), ...none(9), cell(g(i), 3, point)]] : []),
  ].map((c) => c.join(sep)));
  return ['This file is created using RaceChrono', 'https://racechrono.com/', '', 'Format,3', 'Session title,"Synthetic, one"', 'Session type,Lap timing', '',
    ['timestamp', 'fragment_id', 'lap_number', 'elapsed_time', 'distance_traveled', 'accuracy', 'altitude', 'bearing', 'latitude', 'longitude', 'satellites', 'speed', 'speed', 'lateral_acc'].join(sep),
    ['unix time', '', '', 's', 'm', 'm', 'm', 'deg', 'deg', 'deg', 'sats', 'm/s', 'm/s', 'G'].join(sep),
    ['', '', '', '', '', '100: gps', '100: gps', '100: gps', '100: gps', '100: gps', '100: gps', '100: gps', 'calc', '101: acc'].join(sep), ...rows, ''].join(eol);
}
/** As its second table is told of: what the numbers are in the names, one speed in three units, and the lap's number first. */
export function raceChrono2Of(r: Track, { at = 36_000, eol = '\r\n', sep = ',', point = '.', marks }: Look = {}): string {
  const day = Date.UTC(2026, 11, 24) / 1000 + at;
  return ['This file is created using RaceChrono', '', 'Session title,Synthetic', 'Session type,Lap timing', 'Export scope,Session', '',
    ['Lap #', 'Timestamp (s)', 'Distance (m)', 'Distance (km)', 'Locked satellites', 'Latitude (deg)', 'Longitude (deg)', 'Speed (m/s)', 'Speed (kph)', 'Speed (mph)', 'Altitude (m)', 'Bearing (deg)'].join(sep),
    ...Array.from(r.t, (t, i) => [lapAt(marks, t), cell(day + t, 3, point), '0', '0', '12', cell(r.lat[i]!, 7, point), cell(r.lon[i]!, 7, point), cell(r.speed[i]!, 3, point), cell(3.6 * r.speed[i]!, 3, point), cell(r.speed[i]! / 0.44704, 3, point), cell(r.alt[i]!, 2, point), cell(headingOf(r, i), 2, point)].join(sep)), ''].join(eol);
}
/** A table somebody made: a day and a time, a place, a speed. */
export function plainOf(r: Track, { at = 36_000, eol = '\n', sep = ',', point = '.', unit = 'km/h' }: Look = {}): string {
  const from = Date.UTC(2026, 11, 24) + 1000 * at;
  return [['time', 'lat', 'lon', `speed (${unit})`].join(sep), ...Array.from(r.t, (t, i) => [new Date(from + Math.round(1000 * t)).toISOString(), cell(r.lat[i]!, 7, point), cell(r.lon[i]!, 7, point), cell(r.speed[i]! * PER[unit], 3, point)].join(sep)), ''].join(eol);
}
/** By the schema's page; the speed as GPX 1.0 has it, as watches put it into 1.1, or not at all. */
export function gpxOf(r: Track, { at = 36_000, eol = '\n', speed = 'garmin' }: Look = {}): string {
  const from = Date.UTC(2026, 11, 24) + 1000 * at;
  const how = (v: number) => (speed === '1.0' ? `<speed>${v.toFixed(3)}</speed>` : speed === 'garmin' ? `<extensions><gpxtpx:TrackPointExtension><gpxtpx:speed>${v.toFixed(3)}</gpxtpx:speed></gpxtpx:TrackPointExtension></extensions>` : '');
  return ['<?xml version="1.0" encoding="UTF-8"?>', `<gpx version="${speed === '1.0' ? '1.0' : '1.1'}" creator="Synthetic" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v2">`, `<metadata><time>${new Date(from).toISOString()}</time></metadata>`, '<trk><name>Synthetic &amp; made up</name><trkseg>',
    ...Array.from(r.t, (t, i) => `<trkpt lat="${r.lat[i]!.toFixed(8)}" lon="${r.lon[i]!.toFixed(8)}"><ele>${r.alt[i]!.toFixed(2)}</ele><time>${new Date(from + Math.round(1000 * t)).toISOString()}</time>${how(r.speed[i]!)}</trkpt>`), '</trkseg></trk>', '</gpx>', ''].join(eol);
}
/** As AiM Race Studio's table is told of: every cell quoted, the time from nought, a row of units. */
export function aimOf(r: Track, { unit = 'km/h', eol = '\r\n', sep = ',', point = '.', g, marks }: Look = {}): string {
  const q = (c: string[]) => c.map((v) => `"${v}"`).join(sep);
  return [q(['Format', 'AiM CSV File']), q(['Session', 'Synthetic']), q(['Date', 'Thursday, December 24, 2026']), q(['Sample Rate', '10']), ...(marks ? [q(['Time', '10:12 AM']), q(['Beacon Markers', ...marks.map((m) => m.toFixed(3))]), q(['Segment Times', ...marks.map((m, i) => mss(m - (marks[i - 1] ?? 0)))])] : [q(['Beacon Markers', '61.2', '121.9'])]), '',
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

/** The demo's film (scripts/make_demo_video.py) by a camera whose clock says `at` seconds of the day when it begins; null: it has none. Its first picture is
 *  the demo's media second 0, which is `r.t[0]` before the log's first line. */
export function filmOf(at: number | null = 36_000): Buffer {
  const b = Buffer.from(readFileSync(new URL('../demo/demo.mp4', import.meta.url))), i = b.indexOf('mvhd'), s = at === null ? 0 : Date.UTC(2026, 11, 24) / 1000 + at + 2_082_844_800;
  if (i < 0 || b[i + 4] !== 0) throw new Error('not the film it was');
  b.writeUInt32BE(s, i + 8);
  b.writeUInt32BE(s, i + 12);
  return b;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { decodeDemo } = await import('../demo/format'), b = readFileSync(new URL('../demo/demo.bin', import.meta.url)), [out, kind, which] = process.argv.slice(2);
  const raw = decodeDemo(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer), keep = Array.from(raw.t.keys()).filter((i) => Number.isFinite(raw.t[i]) && raw.fix[i] === 3);
  const pick = (a: Float64Array) => Float64Array.from(keep, (i) => a[i]!), r = kind === 'sample' ? await drivenOnSample(which!) : { t: pick(raw.t), lat: pick(raw.lat), lon: pick(raw.lon), alt: pick(raw.alt), speed: pick(raw.speed) };
  if (/\.mp4$/i.test(out!)) { writeFileSync(out!, filmOf(kind === 'no' ? null : undefined)); process.exit(0) }
  // Its own timer's line is 30 m or so after ours.
  const { loadCore } = await import('../core/index'), { analyzeDetailed } = await import('../analysis/index'), { telemetryOf } = await import('./logger'), n = r.t.length, none = new Float64Array(0);
  const s = analyzeDetailed(telemetryOf({ format: 'CSV', t: r.t, clock: false, lat: r.lat, lon: r.lon, speed: r.speed, alt: r.alt, heading: new Float64Array(n).fill(NaN), unitSaid: true, g: { t: none, across: none }, day: null, utc: true, own: null, bad: 0 }), await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), { key: 'k', name: 'n', bytes: 1 }, { gpsLagS: 0 }).session;
  const laps = s.laps.filter((l) => l.valid), look: Look = { marks: laps.length ? [laps[0]!.startT, ...laps.map((l) => l.endT)].map((t) => t + r.t[0]! + 1.5) : [] };
  writeFileSync(out!, /\.vbo$/i.test(out!) ? vboOf(r, look) : /\.gpx$/i.test(out!) ? gpxOf(r) : kind === 'aim' ? aimOf(r, look) : kind === 'racechrono2' ? raceChrono2Of(r, look) : kind === 'plain' ? plainOf(r) : raceChronoOf(r, look));
}
