// Laps recorded by something other than a GoPro (WEB-285): Racelogic's VBO text, GPX (SRV-41, gpx.ts) and the CSV that RaceChrono, AiM Race Studio
// and others export, read into the same RawTelemetry a GoPro's GPS comes as. Runs in the scan worker and in Node.
//
// Written from public descriptions of the formats, never from anybody's file: VBO, Racelogic's own page of its structure (sections, units,
// "longitude: reversed hemispheres", so west is positive); the CSVs, what is said of their columns in public. So a file is not
// believed where it can be asked: the unit of its speeds and the sign of its longitudes are held against the way its own positions move.
//
// The files are whoever's: sizes, rows, columns and lines have limits, a file is read in pieces, and what cannot be read is a LoggerError
// with one plain sentence. Rpm, pedals and the rest of the columns are not looked at (studio/docs/refused-2026-09.md §11, §12).

import type { LoggerG } from '../analysis/loggerG';
import type { OwnLaps } from '../analysis/ownLaps';
import type { ChapterFile, RawTelemetry } from '../contracts';
import { gpxReader } from './gpx';
import { LOST } from './lost';

export class LoggerError extends Error { override name = 'LoggerError' }
/** What the page says of a file by that name that did not open. */
export const refusal = (file: string, why: string): LoggerError => new LoggerError(`${file} can't be opened: ${why}.`)
const refuse = (line: string): never => { throw new LoggerError(line) };

export const isLogger = (name: string): boolean => /\.(vbo|csv|gpx)$/i.test(name);

const MB = 1e6;
/** Two hours at 100 Hz with forty columns are some 200 MB. */
export const MAX_BYTES = 256 * MB, MAX_ROWS = 1_500_000, MAX_LINE = 32_768, MAX_COLUMNS = 1000;
const PIECE = 4 * MB, HEAD_LINES = 2000, MIN_ROWS = 20, DAY_S = 86400;
const KMH = 1 / 3.6, MPH = 0.44704, KNOT = 1852 / 3600, FOOT = 0.3048;

/** A growing column. */
class Col {
  a = new Float64Array(4096); n = 0;
  push(v: number): void {
    if (this.n === this.a.length) { const b = new Float64Array(2 * this.n); b.set(this.a); this.a = b }
    this.a[this.n++] = v;
  }
  done(): Float64Array { return this.a.slice(0, this.n) }
}

export interface Rows {
  format: 'VBO' | 'CSV' | 'GPX';
  /** Seconds, on whatever clock the file has; `clock`: a time of day, which begins again at midnight. */
  t: Float64Array; clock: boolean;
  /** Degrees, north and east positive; m/s; metres; degrees, NaN: not said. */
  lat: Float64Array; lon: Float64Array; speed: Float64Array; alt: Float64Array; heading: Float64Array;
  /** Whether the file says the unit of its speed. */
  unitSaid: boolean;
  /** Its g sideways as the file has it, on its own times; empty: none. */
  g: LoggerG;
  /** Midnight of its first day, ms since the epoch (0 with `t` since the epoch); null: not said. */
  day: number | null;
  /** That day and `t` are Greenwich's; otherwise whatever the instrument's own clock was set to. */
  utc: boolean;
  /** The laps its own timer had, on the file's own times. */
  own: OwnLaps | null;
  /** It has no speed: worked out of its places. */
  derived?: true;
  /** Lines that were to be a sample and are none. */
  bad: number;
}

// ---- lines ---------------------------------------------------------------------------------------

/** The text of the file by its byte order mark, or by where its zeros are: exports from Windows come in UTF-16. */
function encodingOf(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return 'utf-16le';
  if (b[0] === 0xfe && b[1] === 0xff) return 'utf-16be';
  let odd = 0, even = 0;
  for (let i = 0; i < b.length; i++) if (!b[i]) i & 1 ? odd++ : even++;
  const half = b.length / 2;
  if (odd > 0.8 * half && even < 0.05 * half) return 'utf-16le';
  if (even > 0.8 * half && odd < 0.05 * half) return 'utf-16be';
  if (odd + even) refuse('it is not a text file');
  return 'utf-8';
}

/** The file's text, piece by piece. */
async function eachPiece(file: Blob, on: (text: string) => void, onProgress?: (done: number, total: number) => void): Promise<void> {
  if (file.size > MAX_BYTES) refuse(`it is larger than ${MAX_BYTES / MB} MB. Export one session at a time`);
  const first = new Uint8Array(await file.slice(0, 65536).arrayBuffer()), decoder = new TextDecoder(encodingOf(first));
  for (let at = 0; at < file.size; at += PIECE) {
    on(decoder.decode(await file.slice(at, Math.min(file.size, at + PIECE)).arrayBuffer(), { stream: true }));
    onProgress?.(Math.min(file.size, at + PIECE), file.size);
  }
}
/** Every line, without its end. A last one with no end is left out: the number it stops in may be half of one. */
async function eachLine(file: Blob, on: (line: string) => void, onProgress?: (done: number, total: number) => void): Promise<void> {
  let rest = '';
  await eachPiece(file, (piece) => {
    const text = rest + piece;
    let from = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c !== 10 && c !== 13) { if (i - from > MAX_LINE) refuse('it has a line too long for a log'); continue }
      if (c === 10 && i === from && i > 0 && text.charCodeAt(i - 1) === 13) { from = i + 1; continue }   // the second half of a CR LF
      on(text.slice(from, i));
      from = i + 1;
    }
    rest = text.slice(from);
  }, onProgress);
}

/** A number as people's computers write it: 12.5, 12,5, +012.50, 1.234,5, 1e3; NaN for anything else. */
export function numberOf(s: string | undefined): number {
  if (!s) return NaN;
  let v = s.trim();
  const comma = v.lastIndexOf(',');
  if (comma >= 0) v = comma > v.lastIndexOf('.') ? v.replaceAll('.', '').replace(',', '.') : v.replaceAll(',', '');
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d{1,3})?$/i.test(v) ? Number(v) : NaN;
}

const unitOf = (s: string): number | null => {
  const u = s.toLowerCase().replace(/[\s.()[\]]/g, '');
  return /^(m\/?s|mps|ms-1|m\/sec)$/.test(u) ? 1 : /^(km\/?h|kph|kmph|km\/hr)$/.test(u) ? KMH : /^(mph|mi\/h)$/.test(u) ? MPH : /^(knots?|kn|kts?)$/.test(u) ? KNOT : null;
};

/** One file's lines, taken as they come. */
interface Reader { line(s: string): void; done(): Rows }
class Table {
  t = new Col(); lat = new Col(); lon = new Col(); speed = new Col(); alt = new Col(); heading = new Col();
  gt = new Col(); across = new Col();
  bad = 0;
  row(t: number, lat: number, lon: number, speed: number, alt: number, heading: number): void {
    if (this.t.n >= MAX_ROWS) refuse(`it has more than ${MAX_ROWS.toLocaleString('en')} samples. Export one session at a time`);
    this.t.push(t); this.lat.push(lat); this.lon.push(lon); this.speed.push(speed); this.alt.push(alt); this.heading.push(heading);
  }
  g(t: number, across: number): void {
    if (this.gt.n < MAX_ROWS && Number.isFinite(t) && Number.isFinite(across)) { this.gt.push(t); this.across.push(across) }
  }
  rows(format: Rows['format'], clock: boolean, unitSaid: boolean, day: number | null, utc = true, own: OwnLaps | null = null): Rows {
    return { format, clock, unitSaid, day, utc, own, bad: this.bad, t: this.t.done(), lat: this.lat.done(), lon: this.lon.done(), speed: this.speed.done(), alt: this.alt.done(), heading: this.heading.done(),
      g: { t: this.gt.done(), across: this.across.done() } };
  }
}

// ---- VBO -----------------------------------------------------------------------------------------

/** hhmmss.ss: a number, its leading zeros gone or not. */
function clockOf(v: number): number {
  const h = Math.floor(v / 10000), m = Math.floor(v / 100) % 100, s = v - 10000 * h - 100 * m;
  return v >= 0 && h < 24 && m < 60 && s < 61 ? 3600 * h + 60 * m + s : NaN;
}

const VBO_COLUMNS: Record<string, RegExp> = {
  time: /^(utc )?time$/, lat: /^lat(itude)?$/, lon: /^long?(itude)?$/, speed: /^(velocity|speed)( ?(kmh|km\/h|kph|mph|knots|kts|m\/s))?$/, alt: /^(height|altitude|alt)( ?(m|ft|feet|metres|meters))?$/,
  heading: /^heading$/, sats: /^(satellites|sats)$/, across: /^(lat(eral)?[ -]?acc(el(eration)?)?)( ?-?g)?$/,
};

function vboReader(): Reader {
  const table = new Table(), header: string[] = [];
  let section = '', short: string[] = [], at: Record<string, number> | null = null, day: number | null = null, unit = KMH, high = 1, unitSaid = false, lines = 0, best: number | null = null;
  const begin = (fields: number): void => {
    // The long names, one to a line, are the ones that say a unit; the short ones where a program wrote only those, or left some out.
    const names = (header.length === fields || !short.length ? header : short).map((s) => s.toLowerCase().replaceAll('_', ' ').trim());
    if (!names.length) refuse('it does not say which columns it has. Export it again');
    at = Object.fromEntries(Object.entries(VBO_COLUMNS).map(([k, re]) => [k, names.findIndex((n) => re.test(n))]));
    for (const [k, what] of [['time', 'time'], ['lat', 'latitude'], ['lon', 'longitude'], ['speed', 'speed']] as const) if (at[k]! < 0) refuse(`it has no ${what} in it`);
    const said = unitOf(names[at.speed!]!.replace(/^(velocity|speed)/, ''));
    unitSaid = said !== null;
    unit = said ?? KMH;
    if (at.alt! >= 0 && /f(ee)?t$/.test(names[at.alt!]!)) high = FOOT;
  };
  return {
    line(raw) {
      const s = raw.trim();
      if (!s) return;
      const h = /^\[(.+)\]$/.exec(s);
      if (h) { section = h[1]!.toLowerCase().trim(); return }
      if (section !== 'data') {
        if (++lines > HEAD_LINES) refuse('it has no samples in it');
        const d = /created on (\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(s);
        if (d && !section) { const ms = Date.UTC(+d[3]!, +d[2]! - 1, +d[1]!); if (+d[2]! <= 12 && +d[3]! >= 1990 && +d[3]! < 2100) day = ms }
        // "fastest 1m 50.04s": the one lap time the format has a place for.
        const f = section === 'session data' && /^fastest\s+(?:(\d{1,2})m\s*)?(\d{1,3}(?:[.,]\d{1,3})?)s?$/i.exec(s);
        if (f) best = 60 * +(f[1] ?? 0) + numberOf(f[2]);
        if (section === 'header') { if (header.push(s) > MAX_COLUMNS) refuse('it has too many columns') }
        if (section === 'column names') short = [...short, ...s.split(/\s+/)].slice(0, MAX_COLUMNS);
        return;
      }
      const f = s.split(/\s+/);
      if (!at) begin(f.length);
      const get = (k: string): number => (at![k]! < 0 ? NaN : numberOf(f[at![k]!]));
      const t = clockOf(get('time')), lat = get('lat'), lon = get('lon'), v = get('speed'), sats = get('sats');
      if (![t, lat, lon, v].every(Number.isFinite)) return void table.bad++;
      // The upper bits of the count say other things (the brake trigger, a differential fix). Under four there is no place.
      if (Number.isFinite(sats) && (sats & 63) < 4) return;
      table.row(t, lat / 60, -lon / 60, v * unit, get('alt') * high, get('heading'));
      table.g(t, get('across'));
    },
    done() {
      if (!at) refuse(section === 'data' ? 'it has no samples in it' : header.length ? 'it is cut short before its first sample' : 'it is not a VBO file: it has no list of columns');
      const r = table.rows('VBO', true, unitSaid, day, true, best ? { laps: [], best, dp: 2 } : null);
      // Some programs leave the point out of the minutes: Racelogic's page has them × 100 000.
      // By most of its rows: one damaged number is no reason.
      if (r.lat.map(Math.abs).sort()[r.lat.length >> 1]! > 90) for (let i = 0; i < r.lat.length; i++) { r.lat[i]! /= 1e5; r.lon[i]! /= 1e5 }
      return r;
    },
  };
}

// ---- CSV -----------------------------------------------------------------------------------------

/** Cells of a line; a quote may hold the separator, and two of them are one. */
export function cellsOf(line: string, sep: string): string[] {
  if (!line.includes('"')) return line.split(sep);
  const out: string[] = [];
  let cell = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"') { if (quoted && line[i + 1] === '"') { cell += c; i++ } else quoted = !quoted }
    else if (c === sep && !quoted) { out.push(cell); cell = '' }
    else cell += c;
  }
  out.push(cell);
  return out;
}

/** By name, without its unit, the better one first. */
const CSV_COLUMNS = {
  time: ['timestamp', 'utc timestamp', 'time', 'utc time', 'gps time', 'date time', 'datetime', 'elapsed time', 'session time', 'seconds'],
  lat: ['latitude', 'gps latitude', 'lat', 'gps lat', 'position latitude'],
  lon: ['longitude', 'gps longitude', 'lon', 'lng', 'long', 'gps lon', 'gps long', 'position longitude'],
  speed: ['gps speed', 'speed gps', 'speed', 'velocity', 'gps velocity', 'ground speed'],
  alt: ['altitude', 'gps altitude', 'alt', 'height', 'elevation'],
  heading: ['bearing', 'heading', 'gps heading', 'course'],
  lap: ['lap number', 'lap #', 'lap no', 'lap'],
  // A receiver's own ("GPS LatAcc") is worked out of the places, as ours is: nothing measured is added by it.
  across: ['lateral acceleration', 'lateral acc', 'lateralacc', 'lat acc', 'latacc', 'lateral g', 'acc lateral'],
} as const;
type CsvKey = keyof typeof CSV_COLUMNS;
const NEEDED: [CsvKey, string][] = [['time', 'time'], ['lat', 'latitude'], ['lon', 'longitude'], ['speed', 'speed']];
const nameOf = (cell: string): { name: string; unit: string } => {
  const m = /[([]([^)\]]*)[)\]]/.exec(cell);
  let name = cell.replace(/[([][^)\]]*[)\]]?/g, ' ').toLowerCase().replace(/[_\-.\s\ufeff*]+/g, ' ').trim(), unit = m?.[1] ?? '';
  const tail = /^(.*speed|velocity) (kmh|km\/h|kph|mph|knots|kts|ms|m\/s|mps)$/.exec(name);
  if (tail && !unit) { name = tail[1]!; unit = tail[2] === 'ms' ? 'm/s' : tail[2]! }
  if (!unit && unitOf(name) !== null) { unit = name; name = 'speed' }   // a column called "MPH"
  return { name, unit };
};

const SEPARATORS = [',', ';', '\t', '|'] as const;
type Clock = 'seconds' | 'ms' | 'day' | 'epoch' | 'epoch-ms' | 'date';
const DATE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T ](\d{1,2}):(\d{2}):(\d{2}(?:[.,]\d+)?)(Z|[+-]\d{2}:?\d{2})?$/i, HMS = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$/;
/** 24/12/2026 10:00:00 and 12/24/2026 10:00:00 are written alike: the time of day is taken, and no day said. */
const undated = (s: string): string => s.trim().replace(/^\d{1,2}[./-]\d{1,2}[./-]\d{4}[ T]+/, '');
function timeOf(s: string, how: Clock): number {
  const v = how === 'day' ? undated(s) : s.trim();
  if (how === 'date') {
    const m = DATE.exec(v);
    if (!m) return NaN;
    const z = m[7] && !/^z$/i.test(m[7]) ? (m[7][0] === '-' ? -1 : 1) * (60 * +m[7].slice(1, 3) + +m[7].slice(-2)) : 0;
    return Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!) / 1000 + numberOf(m[6]) - 60 * z;
  }
  if (how === 'day') { const m = HMS.exec(v); return m && (m[1] === undefined || +m[2]! < 60) ? 3600 * +(m[1] ?? 0) + 60 * +m[2]! + numberOf(m[3]) : NaN }
  const n = numberOf(v);
  return how === 'ms' || how === 'epoch-ms' ? n / 1000 : n;
}
const clockIn = (s: string, unit: string): Clock => {
  const v = s.trim();
  if (DATE.test(v)) return 'date';
  if (HMS.test(undated(v))) return 'day';
  const n = numberOf(v);
  return n > 1e11 ? 'epoch-ms' : n > 1e8 ? 'epoch' : /^(ms|msec|milliseconds)$/i.test(unit.trim()) ? 'ms' : 'seconds';
};

/** m:ss.mmm, h:mm:ss.mmm or seconds. */
const lastS = (s: string): number => (HMS.test(s.trim()) ? timeOf(s, 'day') : numberOf(s));
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** AiM's "Thursday, December 24, 2026" and "10:12 AM", by this browser's own zone, as the clock at the track is told; null: written in some other way. */
function startOf(date = '', time = ''): number | null {
  const d = /([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})\s*$/i.exec(date), t = /^\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?\s*$/i.exec(time), month = MONTHS.indexOf(d?.[1]!.toLowerCase() ?? '');
  if (!d || !t || month < 0 || +t[1]! > 23) return null;
  return new Date(+d[3]!, month, +d[2]!, t[4] ? (+t[1]! % 12) + (/p/i.test(t[4]) ? 12 : 0) : +t[1]!, +t[2]!, +(t[3] ?? 0)).getTime();
}
/** The lines above AiM's table that say something of its laps. */
const AIM = /^\W*(date|time|beacon markers|segment times)\b/i, MAX_LAPS = 2000;

function csvReader(): Reader {
  const table = new Table();
  let lines = 0, sep = ',', at: Record<CsvKey, number> | null = null, units: Record<string, string> = {}, cells = 0, how: Clock | null = null, unit = 1, high = 1, unitSaid = false, extra = 0, seen = 0, zoned = true;
  /** Of columns by one name (RaceChrono has a speed of the GPS, and one worked out): all of them until the row that says where each is from. */
  let twins: Partial<Record<CsvKey, number[]>> = {}, missing = '';
  /** What is said above the table; where its column of laps changes. */
  const above: Record<string, string[]> = {}, turns: [number, number][] = [];
  let lapN = NaN, lastT = NaN, step = Infinity;
  const header = (line: string): boolean => {
    for (const s of SEPARATORS) {
      const names = cellsOf(line, s).map(nameOf);
      if (names.length < 4) continue;
      if (names.length > MAX_COLUMNS) refuse('it has too many columns');
      const all = Object.fromEntries((Object.keys(CSV_COLUMNS) as CsvKey[]).map((k) => {
        const name = CSV_COLUMNS[k].find((n) => names.some((x) => x.name === n));
        return [k, name ? names.flatMap((x, i) => (x.name === name ? [i] : [])) : []];
      })) as Record<CsvKey, number[]>;
      if (!all.lat.length || !all.lon.length) continue;
      const none = NEEDED.find(([k]) => !all[k].length);
      if (none) { missing = none[1]; continue }
      // One speed in three units (RaceChrono's older table): metres a second first.
      all.speed.sort((a, b) => Number(unitOf(names[b]!.unit) === 1) - Number(unitOf(names[a]!.unit) === 1));
      twins = all;
      at = Object.fromEntries((Object.keys(all) as CsvKey[]).map((k) => [k, all[k][0] ?? -1])) as Record<CsvKey, number>;
      units = Object.fromEntries((Object.keys(all) as CsvKey[]).map((k) => [k, at![k] < 0 ? '' : names[at![k]]!.unit]));
      sep = s;
      cells = names.length;
      return true;
    }
    return false;
  };
  const own = (): OwnLaps | null => {
    // AiM's: each marker is the end of a lap, in seconds of the table's own time, and under it that lap's time.
    const list = (k: string): string[] => (above[k] ?? []).flatMap((c) => c.trim().split(/\s+/)).filter(Boolean).slice(0, MAX_LAPS), ends = list('beacon markers').map(numberOf), said = list('segment times').map(lastS);
    if (ends.length && ends.every((v, i) => v > (ends[i - 1] ?? 0))) return { laps: ends.map((b, i) => { const a = ends[i - 1] ?? 0, s = said.length === ends.length ? said[i]! : NaN; return [a, b, Math.abs(s - (b - a)) < 0.5 ? s : b - a] }), best: null, dp: 3 };
    // RaceChrono's: every row has the number of its lap, so a lap is known to a row. The last one has no end.
    const laps = turns.flatMap(([n, a], i): OwnLaps['laps'] => (Number.isFinite(n) && turns[i + 1] ? [[a, turns[i + 1]![1], turns[i + 1]![1] - a]] : []));
    return laps.length ? { laps, best: null, dp: step < 0.05 ? 2 : 1 } : null;
  };
  const start = (f: string[]): void => {
    how = clockIn(f[at!.time]!, units.time ?? '');
    zoned = !!DATE.exec(f[at!.time]!.trim())?.[7];
    const said = unitOf(units.speed ?? '');
    unitSaid = said !== null;
    unit = said ?? 1;
    if (/^f(ee)?t$/i.test((units.alt ?? '').trim())) high = FOOT;
  };
  return {
    line(raw) {
      if (!raw.trim()) return;
      if (!at && AIM.test(raw)) for (const s of SEPARATORS) { const c = cellsOf(raw, s); if (c.length > 1) { above[c[0]!.trim().toLowerCase()] ??= c.slice(1); break } }
      if (!at) { if (!header(raw) && ++lines > HEAD_LINES) refuse(missing ? `it has no ${missing} in it` : 'it has no table with latitude, longitude, speed and time'); return }
      const f = cellsOf(raw, sep), lat = numberOf(f[at.lat]);
      if (how === null && !Number.isFinite(lat)) {
        // Under the names: a row of units, then one that says which instrument each column is from; or a sample before the first fix.
        if (++lines > HEAD_LINES + 50_000) refuse('it has no positions in it');
        const word = (f[at.lat] ?? '').trim();
        for (const [k, all] of Object.entries(twins) as [CsvKey, number[]][]) if (all.length > 1) {
          const gps = all.find((i) => /gps|gnss/i.test(f[i] ?? ''));
          if (gps !== undefined && gps !== at[k]) at[k] = gps;
          else if (word) units[k] ||= (f[at[k]] ?? '').trim();
        }
        if (/^(deg|degrees|°|d)/i.test(word)) for (const k of Object.keys(CSV_COLUMNS) as CsvKey[]) if (at[k] >= 0 && !units[k]) units[k] = (f[at[k]] ?? '').trim();
        return;
      }
      seen++;
      // 12,5 in a table whose cells the comma parts: there is no telling which is which.
      if (f.length > cells + 2 && sep === ',') { if (++extra > 20 && extra > seen / 2) refuse('it parts its columns by a comma and its decimals too. Export it with a dot in the numbers'); return void table.bad++ }
      const time = f[at.time] ?? '';
      if (how === null) start(f);
      const t = time.trim() ? timeOf(time, how!) : NaN, get = (k: CsvKey): number => (at![k] < 0 ? NaN : numberOf(f[at![k]]));
      table.g(t, get('across'));
      if (at.lap >= 0 && Number.isFinite(t)) {
        const n = get('lap');
        if (n !== lapN && (Number.isFinite(n) || Number.isFinite(lapN)) && turns.length < MAX_LAPS) { turns.push([n, t]); lapN = n }
        if (t > lastT) step = Math.min(step, t - lastT);
        lastT = t;
      }
      // Rows of other instruments leave the GPS's cells empty: those are no fault.
      const own = [f[at.lat], f[at.lon], f[at.speed]].filter((c) => c?.trim());
      if (!own.length && Number.isFinite(t)) return;
      const lon = get('lon'), v = get('speed');
      if (![t, lat, lon, v].every(Number.isFinite)) return void (own.length === 3 || f.length < cells ? table.bad++ : 0);
      table.row(t, lat, lon, v * unit, get('alt') * high, get('heading'));
    },
    done() {
      if (!at) refuse(missing ? `it has no ${missing} in it` : 'it has no table with latitude, longitude, speed and time');
      const since = how === 'epoch' || how === 'epoch-ms' || how === 'date';
      const begun = since || how === 'day' ? null : startOf(above.date?.join(', '), above.time?.[0]);
      // A date with no zone is the clock's on a wall, as AiM's is: read by this browser's.
      if (how === 'date' && !zoned && table.t.n) { const at = 1000 * table.t.a[0]!, d = new Date(at); return table.rows('CSV', false, unitSaid, new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()).getTime() - at, false, own()) }
      return table.rows('CSV', how === 'day', unitSaid, since ? 0 : begun, since, own());
    },
  };
}

// ---- GPX -----------------------------------------------------------------------------------------

async function gpxRows(file: Blob, onProgress?: (done: number, total: number) => void): Promise<Rows> {
  const table = new Table();
  let untimed = 0;
  const r = gpxReader((p) => {
    const t = timeOf(p.time, 'date'), lat = numberOf(p.lat), lon = numberOf(p.lon);
    if (!p.time) return void untimed++;
    if (![t, lat, lon].every(Number.isFinite)) return void table.bad++;
    table.row(t, lat, lon, numberOf(p.speed), numberOf(p.ele), numberOf(p.course));
  }, () => refuse('it has a tag too long for a log'));
  await eachPiece(file, (s) => r.text(s), onProgress);
  if (!r.seen.gpx) refuse('it is not a GPX file');
  if (!r.seen.point) refuse(r.seen.route ? 'it has places in it and no track that was driven' : 'it has no track in it');
  if (untimed > table.t.n) refuse('its points have no times, so no lap can be timed');
  const rows = table.rows('GPX', false, true, 0);
  let none = 0;
  for (const v of rows.speed) if (!Number.isFinite(v)) none++;
  if (none > rows.speed.length / 2) { rows.speed = speedOf(rows); rows.derived = true }
  return rows;
}
/** Of the places alone: the way over about a second round each; where they are a second apart, along the two steps beside it. */
function speedOf({ t, lat, lon }: Rows): Float64Array {
  const way = (i: number, j: number): number => EARTH * RAD * Math.hypot(lat[j]! - lat[i]!, (lon[j]! - lon[i]!) * Math.cos(lat[i]! * RAD)), n = t.length;
  let a = 0, b = 0;
  return Float64Array.from(t, (at, i) => {
    while (a < i && t[a]! < at - 0.55) a++;
    while (b < n - 1 && (b < i || t[b + 1]! <= at + 0.55)) b++;
    const dense = b - a > 2, lo = dense ? a : Math.max(0, i - 1), hi = dense ? b : Math.min(n - 1, i + 1), dt = t[hi]! - t[lo]!;
    return dt > 0 && dt < 5 ? (dense ? way(lo, hi) : way(lo, i) + way(i, hi)) / dt : 0;
  });
}

// ---- from a file's rows to telemetry ----------------------------------------------------------------

const medianOf = (v: number[]): number => { const s = v.sort((a, b) => a - b); return s.length ? s[s.length >> 1]! : NaN };
const RAD = Math.PI / 180, EARTH = 6_371_000;

/** What the pipeline is given a second: a GoPro's GPS9 has ten, and what its steps do is counted in fixes (signal.ts SMOOTH_WINDOW). A file of
 *  8 to 20 goes as it is; more is averaged down to ten, less is drawn through its own fixes to ten. */
const HZ = 10, AS_IT_IS = [8, 20.5] as const, SLOWEST_HZ = 0.8;
/** Between two fixes further apart than this many of the file's own steps nothing is drawn: a hole stays one. */
const HOLE = 1.5;
/** A kart does not stand where it was while it moves: an instrument's rows between two fixes repeat the last. */
const MOVES = 2;
/** m/s no kart and no car goes. Until the unit is settled a figure may be of km/h. */
const FASTEST = 150;

interface Clean { t: Float64Array; lat: Float64Array; lon: Float64Array; speed: Float64Array; alt: Float64Array; heading: Float64Array }
const only = (c: Clean, keep: readonly number[]): Clean => { const pick = (a: Float64Array): Float64Array => Float64Array.from(keep, (i) => a[i]!); return { t: pick(c.t), lat: pick(c.lat), lon: pick(c.lon), speed: pick(c.speed), alt: pick(c.alt), heading: pick(c.heading) } };
/** In time order, each fix once: no place at 0, 0, no time twice, no row that only repeats the last. `set`: its clock was put to another time as it ran. */
function tidy(r: Rows): Clean & { set: boolean } {
  const n = r.t.length, t = r.t, keep: number[] = [], at = new Float64Array(n);
  let add = 0, back = 0, last = -Infinity, set = false;
  /** The kart goes on from row `k` to `i` as it did from `j` to `k`, as far, the same way and as fast, and the clock says that much more or less time went by, and goes on
   *  from there: the clock was set. Unmended, the lap it falls into is wrong by that much, or quicker than any (SRV-52). */
  const wasSet = (j: number, k: number, i: number, v: number): boolean => {
    const s = at[k]! - at[j]!, on = t[i + 1]! - t[i]!, near = (a: number, b: number, by: number) => a < by * b && b < by * a;
    if (!(s > 0 && s <= 0.5) || !(Math.abs(v - at[k]! - s) > 0.25) || !(on > 0 && on < 1.5 * s + 0.001) || !(r.speed[j]! > MOVES && r.speed[k]! > MOVES) || !near(r.speed[i]!, r.speed[k]!, 1.15)) return false;
    const c = Math.cos(r.lat[k]! * RAD), x0 = (r.lon[k]! - r.lon[j]!) * c, y0 = r.lat[k]! - r.lat[j]!, x = (r.lon[i]! - r.lon[k]!) * c, y = r.lat[i]! - r.lat[k]!, a = Math.hypot(x0, y0), b = Math.hypot(x, y);
    return near(a, b, 1.4) && x * x0 + y * y0 > 0.9 * a * b;
  };
  for (let i = 0; i < n; i++) {
    let v = t[i]! + add;
    if (r.clock && last - v > DAY_S / 2) { add += DAY_S; v += DAY_S }
    // A time that leaps and comes back is one damaged row; so is one that leaps at the very end.
    if (v - last > 1 && Number.isFinite(last)) { const next = i + 1 < n ? t[i + 1]! + add : -Infinity; if (next < v && (next > last || i + 1 === n)) { back++; continue } }
    const k0 = keep[keep.length - 1], j0 = keep[keep.length - 2];
    if (j0 !== undefined && wasSet(j0, k0!, i, v)) { const by = 2 * at[k0!]! - at[j0]! - v; add += by; v += by; set = true }
    at[i] = v;
    if (v <= last) { if (v < last) back++; continue }
    const la = r.lat[i]!, lo = r.lon[i]!, k = keep[keep.length - 1];
    if (!(Math.abs(la) <= 90 && Math.abs(lo) <= 180) || (la === 0 && lo === 0) || !(r.speed[i]! >= 0 && r.speed[i]! < FASTEST / KMH)) continue;
    last = v;
    if (k !== undefined && r.speed[i]! > MOVES && la === r.lat[k] && lo === r.lon[k]) continue;
    keep.push(i);
  }
  if (back > Math.max(5, 0.05 * n)) refuse('its clock runs backwards again and again. Export the whole session, not lap by lap');
  return { ...only({ ...r, t: at }, keep), set };
}

/** Of the steps on which the kart moves: how much further it went than its speed says, and which way its longitudes run against its heading. */
export function asked(c: Clean): { ratio: number; east: number } {
  const ratios: number[] = [], n = c.t.length;
  let dot = 0, all = 0;
  // Over about a second: between two rows at 100 Hz a place's last digit is as large as the way.
  for (let i = 0, j = 0; i < n; i++) {
    while (j < n - 1 && c.t[j]! - c.t[i]! < 0.95) j++;
    const dt = c.t[j]! - c.t[i]!, v = (c.speed[i]! + c.speed[j]!) / 2;
    if (!(dt > 0.5 && dt < 2.5) || !(v > MOVES)) continue;
    const dy = (c.lat[j]! - c.lat[i]!) * RAD * EARTH, dx = (c.lon[j]! - c.lon[i]!) * RAD * EARTH * Math.cos(c.lat[i]! * RAD), d = Math.hypot(dx, dy);
    if (ratios.length < 100_000) ratios.push(d / (v * dt));
    const h = (c.heading[i]! + c.heading[j]!) / 2, turn = Math.abs(c.heading[j]! - c.heading[i]!);
    if (d > 0 && Number.isFinite(h) && turn < 60) { dot += (dx / d) * Math.sin(h * RAD); all += Math.abs((dx / d) * Math.sin(h * RAD)) }
  }
  return { ratio: medianOf(ratios), east: all > 20 ? dot / all : 0 };
}

const UNITS: [number, string][] = [[1, 'm/s'], [KMH, 'km/h'], [MPH, 'mph'], [KNOT, 'knots']];
/** The file's own places say whether its speeds are what it calls them. */
function settle(r: Rows, c: Clean): void {
  const { ratio } = asked(c);
  if (!Number.isFinite(ratio)) return;   // never moved: said further on
  let k = ratio;
  if (r.format === 'VBO' && k > 1 / 240 && k < 1 / 40) {   // degrees where minutes should be (a longitude read near the equator is long)
    for (let i = 0; i < c.t.length; i++) { c.lat[i]! *= 60; c.lon[i]! *= 60 }
    k = asked(c).ratio;
  }
  // The way between two fixes is a little less than was driven: a corner is cut.
  if (!(k > 0.8 && k < 1.12)) {
    // What the file was read as, and what it is if its speeds are in another unit.
    const as = r.format === 'VBO' ? [KMH, 1, MPH, KNOT] : UNITS.map(([u]) => u), from = r.unitSaid || r.format === 'VBO' ? as : [1];
    const best = from.flatMap((u) => UNITS.map(([to]) => ({ by: to / u, off: Math.abs(Math.log(k / (to / u)) + 0.02) }))).sort((a, b) => a.off - b.off)[0]!;
    if (best.off > 0.12) refuse('its speeds and its positions do not belong together');
    for (let i = 0; i < c.t.length; i++) c.speed[i]! *= best.by;
  }
  if (asked(c).east < -0.6) for (let i = 0; i < c.t.length; i++) c.lon[i] = -c.lon[i]!;
}

/** Ten a second, on an even clock from the first fix; none inside a hole. */
function evened(c: Clean, period: number): Clean {
  const n = c.t.length, hz = 1 / period;
  if (hz >= AS_IT_IS[0] && hz <= AS_IT_IS[1]) return c;
  const dense = hz > HZ, step = 1 / HZ, out = Object.fromEntries((['t', 'lat', 'lon', 'speed', 'alt', 'heading'] as const).map((k) => [k, new Col()])) as Record<keyof Clean, Col>;
  const kx = RAD * EARTH * Math.cos(c.lat[0]! * RAD), ky = RAD * EARTH, x = c.lon.map((v) => (v - c.lon[0]!) * kx), y = c.lat.map((v) => (v - c.lat[0]!) * ky);
  const put = (t: number, px: number, py: number, v: number, alt: number): void => { out.t.push(t); out.lon.push(c.lon[0]! + px / kx); out.lat.push(c.lat[0]! + py / ky); out.speed.push(Math.max(0, v)); out.alt.push(alt); out.heading.push(NaN) };
  // Each run between two holes by itself.
  for (let lo = 0; lo < n;) {
    let hi = lo + 1;
    while (hi < n && c.t[hi]! - c.t[hi - 1]! <= HOLE * period) hi++;
    if (dense) {
      // The line through the fixes of a tenth of a second, read in its middle.
      for (let k = Math.ceil((c.t[lo]! - c.t[0]!) / step - 1e-6), a = lo, b = lo; c.t[0]! + k * step <= c.t[hi - 1]! + 1e-6; k++) {
        const t = c.t[0]! + k * step;
        while (a < hi && c.t[a]! < t - step / 2 - 1e-6) a++;
        while (b < hi && c.t[b]! <= t + step / 2 + 1e-6) b++;
        const m = b - a;
        if (m < 1) continue;
        let tm = 0, vt = 0;
        for (let i = a; i < b; i++) tm += (c.t[i]! - t) / m;
        for (let i = a; i < b; i++) vt += (c.t[i]! - t - tm) ** 2;
        const at = (v: Float64Array): number => { let s = 0, xy = 0; for (let i = a; i < b; i++) s += v[i]! / m; if (m > 1 && vt > 0) for (let i = a; i < b; i++) xy += (c.t[i]! - t - tm) * (v[i]! - s); return m > 1 && vt > 0 ? s - (tm * xy) / vt : s };
        put(t, at(x), at(y), at(c.speed), at(c.alt));
      }
    } else if (hi - lo > 1) {
      // Through the fixes themselves (cubic, by the way each is left: its own heading and speed, else the chord of its neighbours).
      const way = (i: number): [number, number] => {
        const h = c.heading[i]!;
        if (Number.isFinite(h)) return [c.speed[i]! * Math.sin(h * RAD), c.speed[i]! * Math.cos(h * RAD)];
        const p = Math.max(lo, i - 1), q = Math.min(hi - 1, i + 1), dt = c.t[q]! - c.t[p]!;
        return [(x[q]! - x[p]!) / dt, (y[q]! - y[p]!) / dt];
      };
      for (let k = Math.ceil((c.t[lo]! - c.t[0]!) / step - 1e-6), i = lo; c.t[0]! + k * step <= c.t[hi - 1]! + 1e-6; k++) {
        const t = c.t[0]! + k * step;
        while (i < hi - 2 && c.t[i + 1]! < t) i++;
        const d = c.t[i + 1]! - c.t[i]!, u = Math.min(1, Math.max(0, (t - c.t[i]!) / d)), p = way(i), q = way(i + 1), u2 = u * u, u3 = u2 * u;
        const on = (a: number, b: number, va: number, vb: number): number => (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * d * va + (3 * u2 - 2 * u3) * b + (u3 - u2) * d * vb;
        put(t, on(x[i]!, x[i + 1]!, p[0], q[0]), on(y[i]!, y[i + 1]!, p[1], q[1]), c.speed[i]! + (c.speed[i + 1]! - c.speed[i]!) * u, c.alt[i]! + (c.alt[i + 1]! - c.alt[i]!) * u);
      }
    }
    lo = hi;
  }
  return { t: out.t.done(), lat: out.lat.done(), lon: out.lon.done(), speed: out.speed.done(), alt: out.alt.done(), heading: out.heading.done() };
}

export type LoggerTelemetry = RawTelemetry & { video: []; speed3d: Float64Array; gpsMs?: Float64Array; loggerG?: LoggerG };

export function telemetryOf(r: Rows): LoggerTelemetry {
  if (r.t.length < MIN_ROWS || r.bad > r.t.length) refuse(r.bad > r.t.length ? 'most of its lines cannot be read' : 'it has too few positions to time a lap');
  const { set, ...tidied } = tidy(r), n0 = tidied.t.length;
  let c: Clean = tidied;
  // A place is worked out with its height: one no road has (millimetres, or nonsense) would make a lap longer.
  c.alt = c.alt.map((v) => (v > -500 && v < 9000 ? v : NaN));
  if (n0 < MIN_ROWS) refuse('it has too few positions to time a lap');
  if (c.t[n0 - 1]! - c.t[0]! > DAY_S) refuse('its clock says it is more than a day long');
  const steps: number[] = [];
  for (let i = 1; i < n0; i++) steps.push(c.t[i]! - c.t[i - 1]!);
  const period = medianOf(steps);
  if (1 / period < SLOWEST_HZ) refuse('it has less than one position a second, too few to time a lap');
  settle(r, c);
  if (c.speed.some((v) => v >= FASTEST)) c = only(c, Array.from(c.speed.keys()).filter((i) => c.speed[i]! < FASTEST));
  const e = evened(c, period), n = e.t.length, from = e.t[0]!, t = e.t.map((v) => v - from);
  if (n < MIN_ROWS) refuse('it has too few positions to time a lap');
  const none = !Number.isFinite(medianOf([...e.alt].filter(Number.isFinite)));
  let high = 0;
  const alt = e.alt.map((v) => (high = none ? 0 : Number.isFinite(v) ? v : high));
  // Whole milliseconds of the epoch are finer than any file's own clock, but not than an even tenth: kept as they are.
  // A day before there were such files, or one nobody has seen yet, is none: the laps stand without it.
  const first = r.day === null ? NaN : r.day + 1000 * from, gpsMs = first > Date.UTC(1990, 0) && first < Date.UTC(2100, 0) ? e.t.map((v) => r.day! + 1000 * v) : undefined;
  // The same clock over the same midnight.
  // Where its clock was set there is no telling which times of its other rows are of before.
  const g = { across: r.g.across, t: r.g.t.map((v) => (r.clock && v < from - DAY_S / 2 ? v + DAY_S : v) - from) };
  const own = r.own && !set && { ...r.own, laps: r.own.laps.map(([a, b, s]): [number, number, number] => { const day = r.clock && a < from - DAY_S / 2 ? DAY_S : 0; return [a + day - from, b + (r.clock && b < from - DAY_S / 2 ? DAY_S : 0) - from, s] }) };
  return {
    t, mediaT: t.slice(), lat: e.lat, lon: e.lon, alt, speed: e.speed, speed3d: e.speed.slice(), ...(gpsMs ? { gpsMs } : {}),
    dop: new Float32Array(n).fill(-1), fix: new Uint8Array(n).fill(255), chapterFirstIdx: Uint32Array.of(0), chapterMediaStartS: Float64Array.of(0), chapterDurationS: Float64Array.of(t[n - 1]!),
    camera: '', gps: 'GPS9', video: [], logger: { format: r.format, hz: Math.round(10 / period) / 10, ...(gpsMs && r.utc ? { at: gpsMs[0]! } : {}), ...(r.derived ? { derived: true } : {}), ...(own ? { own } : {}) }, ...(g.t.length > 100 && !set ? { loggerG: g } : {}),
  };
}

/** The rows of a file, whatever is in it. */
export async function rowsOf(file: Blob, name: string, onProgress?: (done: number, total: number) => void): Promise<Rows> {
  if (/\.gpx$/i.test(name)) return gpxRows(file, onProgress);
  const r = /\.vbo$/i.test(name) ? vboReader() : csvReader();
  await eachLine(file, (s) => r.line(s), onProgress);
  return r.done();
}

export async function readLogger(c: ChapterFile, onProgress?: (done: number, total: number) => void): Promise<LoggerTelemetry> {
  try {
    if (!c.file.size) refuse(c.file.type === LOST ? 'it is not there any more' : 'it is empty (0 bytes)');
    return telemetryOf(await rowsOf(c.file, c.name, onProgress));
  } catch (e) {
    if (e instanceof LoggerError) throw refusal(c.name, e.message);
    if (e instanceof DOMException) throw refusal(c.name, e.name === 'NotFoundError' ? 'it is not where it was any more' : 'it could not be read');
    throw e;
  }
}

/** Whether its head looks like a log: what a folder's other tables are told apart by. */
export async function looksLogged(c: ChapterFile): Promise<boolean> {
  try {
    const b = new Uint8Array(await c.file.slice(0, 65536).arrayBuffer()), s = new TextDecoder(encodingOf(b)).decode(b);
    if (/\.gpx$/i.test(c.name)) return /<(\w+:)?gpx[\s>]/i.test(s);
    return /\.vbo$/i.test(c.name) ? /\[header\]/i.test(s) : s.split(/\r\n?|\n/).some((l) => l.length < MAX_LINE && SEPARATORS.some((sep) => {
      const names = new Set(cellsOf(l, sep).map((x) => nameOf(x).name));
      return NEEDED.every(([k]) => CSV_COLUMNS[k].some((n) => names.has(n)));
    }));
  } catch { return false }
}
