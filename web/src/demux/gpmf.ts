// The GPMF side of the demux: read each payload with its own Blob.slice() (16 in flight; spike (b)
// measured that payloads are never adjacent, so coalescing gains nothing) and decode the GPS fixes
// the way `pacer/gps-source/gps-source.cpp` + gpmf-parser do:
//   * every STRM's sample key is its LAST entry (GPMF_SeekToSamples); a GPS9 or GPS5 one is decoded
//     with the SCAL / TYPE / GPSU seen before it in the same STRM;
//   * values are `raw / SCAL` in double (GPMF_ScaledData), one SCAL per element or one for all;
//   * GPS9: [lat, lon, alt, 2D, 3D, days since 2000, secs since midnight, DOP, fix], the fix time
//     `946684800000 + trunc(days*86400000 + secs*1000)` ms; DOP/fix only when present;
//   * GPS5: [lat, lon, alt, 2D, 3D], every fix of the payload stamped with the payload's LAST GPSU,
//     and NO DOP / fix — the desktop keeps the GPSSample sentinels (dop -1, fix -1 → here 255),
//     so its quality gate keeps every GPS5 fix. GPSF/GPSP are deliberately not read (parity);
//   * a fix's media time is its payload's span laid evenly: `in + (out - in) * i / n`
//     (studio/ingest.py `_read_gps_over`).

import { fourcc, readRange, type GpmfTable } from './mp4';

export const FIX_UNKNOWN = 255;   // the GPSSample fix sentinel (-1) in a Uint8Array

const TYPE_SIZE: Record<string, number> = {
  b: 1, B: 1, c: 1, s: 2, S: 2, l: 4, L: 4, f: 4, d: 8, j: 8, J: 8, F: 4, q: 4, Q: 8, G: 16, U: 16,
};

function readElem(dv: DataView, o: number, t: string): number {
  switch (t) {
    case 'b': return dv.getInt8(o);
    case 'B': return dv.getUint8(o);
    case 's': return dv.getInt16(o);
    case 'S': return dv.getUint16(o);
    case 'l': return dv.getInt32(o);
    case 'L': return dv.getUint32(o);
    case 'f': return dv.getFloat32(o);
    case 'd': return dv.getFloat64(o);
    case 'j': return Number(dv.getBigInt64(o));
    case 'J': return Number(dv.getBigUint64(o));
    case 'q': return dv.getInt32(o) / 65536;             // Q15.16
    case 'Q': return Number(dv.getBigInt64(o)) / 4294967296;
    default: return NaN;
  }
}

/** Growable per-fix columns of one chapter. */
export class Fixes {
  n = 0
  private cap = 0
  lat = new Float64Array(0); lon = new Float64Array(0); alt = new Float64Array(0)
  speed2d = new Float64Array(0); speed3d = new Float64Array(0)
  gpsMs = new Float64Array(0)      // GPS fix time, ms since the Unix epoch (0 = none)
  dop = new Float32Array(0); fix = new Uint8Array(0)
  mediaT = new Float64Array(0)     // on the chained media clock (spans shifted by the caller)
  constructor() { this.grow(4096) }
  private grow(cap: number) {
    const g = <T extends Float64Array | Float32Array | Uint8Array>(old: T, mk: (n: number) => T): T => {
      const a = mk(cap); a.set(old.subarray(0, this.n) as never); return a;
    };
    const f64 = (n: number) => new Float64Array(n);
    this.lat = g(this.lat, f64); this.lon = g(this.lon, f64); this.alt = g(this.alt, f64);
    this.speed2d = g(this.speed2d, f64); this.speed3d = g(this.speed3d, f64);
    this.gpsMs = g(this.gpsMs, f64); this.mediaT = g(this.mediaT, f64);
    this.dop = g(this.dop, n => new Float32Array(n)); this.fix = g(this.fix, n => new Uint8Array(n));
    this.cap = cap;
  }
  push(r: number[], gpsMs: number, dop: number, fix: number, mediaT: number) {
    if (this.n === this.cap) this.grow(this.cap * 2);
    const i = this.n++;
    this.lat[i] = r[0]; this.lon[i] = r[1]; this.alt[i] = r[2];
    this.speed2d[i] = r[3]; this.speed3d[i] = r[4];
    this.gpsMs[i] = gpsMs; this.dop[i] = dop; this.fix[i] = fix; this.mediaT[i] = mediaT;
  }
}

interface Strm { scal: number[] | null; typ: string | null; gpsu: number }

// ---- IMU (WEB-28): GYRO and GRAV, the two streams the desktop's GPS-lag measurement reads
// (studio/rotation.py `yaw_rate_series`). Decoded as `GPMFSource::ReadStream` does through
// gpmf-parser: the FIRST key of that name in the payload (GPMF_FindNext, recursive), its rows
// `GPMF_ScaledData`-scaled to double (`raw / SCAL`, the SCAL / MTRX / ORIN / ORIO seen before it in
// the same STRM: a calibration MTRX — any entry other than 0/±1 — is applied, else an ORIN+ORIO pair
// of equal length becomes a ±1 permutation; a HERO13 writes ORIN with no ORIO, so nothing is
// applied there), elements clamped to x/y/z, and row s of n stamped
// `spanIn + (spanOut - spanIn) * (s / n)` on the chapter's own clock, the chapter's start added
// AFTER (SequentialGPSSource::ReadShifted) — the
// stamp FUSED (`fma`), because that is how the native reader's expression compiles on arm64. Compressed ('#') streams are not decoded.

// WEB-33: ACCL too — only its first and last stamps are read (the g-meter's 50 Hz grid, which
// the brake threshold is measured on: studio/driving_channels.py `thresholds`).
// WEB-36: CORI too (the camera-orientation quaternion, w x y z): the g-meter rotates ACCL by it
// (studio/gmeter.py `_horizontal_accel`). Four elements a row, so it lands in a `Quats`.
export type ImuKey = 'GYRO' | 'GRAV' | 'ACCL' | 'CORI';

/** Growable [t, x, y, z] columns of one IMU stream, in double like the desktop's (N,4) array. */
export class Vec3s {
  n = 0
  t = new Float64Array(0); x = new Float64Array(0); y = new Float64Array(0); z = new Float64Array(0)
  constructor(cap = 0) { if (cap) this.grow(cap) }
  private grow(cap: number) {
    const g = (old: Float64Array) => { const a = new Float64Array(cap); a.set(old.subarray(0, this.n)); return a };
    this.t = g(this.t); this.x = g(this.x); this.y = g(this.y); this.z = g(this.z);
  }
  push(t: number, x: number, y: number, z: number) {
    if (this.n === this.t.length) this.grow(Math.max(1024, this.t.length * 2));
    const i = this.n++;
    this.t[i] = t; this.x[i] = x; this.y[i] = y; this.z[i] = z;
  }
  /** Append `o` with `offset` added to its times (the chained clock). */
  append(o: Vec3s, offset: number) {
    for (let i = 0; i < o.n; i++) this.push(o.t[i] + offset, o.x[i], o.y[i], o.z[i]);
  }
  trimmed(): { t: Float64Array; x: Float64Array; y: Float64Array; z: Float64Array } {
    return { t: this.t.slice(0, this.n), x: this.x.slice(0, this.n), y: this.y.slice(0, this.n), z: this.z.slice(0, this.n) };
  }
}

/** CORI's columns: the desktop's (N,5) [t, w, x, y, z] array, w kept beside the x/y/z of Vec3s. */
export class Quats extends Vec3s {
  w = new Float64Array(0)
  push4(t: number, w: number, x: number, y: number, z: number) {
    if (this.n === this.w.length) { const a = new Float64Array(Math.max(1024, this.w.length * 2)); a.set(this.w.subarray(0, this.n)); this.w = a }
    this.w[this.n] = w;
    this.push(t, x, y, z);
  }
  appendQ(o: Quats, offset: number) {
    for (let i = 0; i < o.n; i++) this.push4(o.t[i] + offset, o.w[i], o.x[i], o.y[i], o.z[i]);
  }
  trimmedQ(): { t: Float64Array; w: Float64Array; x: Float64Array; y: Float64Array; z: Float64Array } {
    return { ...this.trimmed(), w: this.w.slice(0, this.n) };
  }
}

export type ImuSink = Partial<Record<ImuKey, Vec3s>>;

const SCAL_TYPES = 'bBsSlLf';
const MTRX_TYPES = 'bBsSlLfd';

interface ImuCtx { scal: number[] | null; mtrx: number[] | null; orin: string | null; orio: string | null; typ: string | null }

/** GPMF_ScaledData(GPMF_TYPE_DOUBLE) of one stream entry -> rows of `elements` doubles, or null
 *  where gpmf-parser returns an error (the desktop then emits nothing for the payload). */
function scaledRows(dv: DataView, d: number, type: string, ssize: number, rep: number, c: ImuCtx):
  { rows: Float64Array; elements: number } | null {
  let typ: string, elements: number, simple: boolean;
  if (type === '?') {
    typ = c.typ ?? '';
    elements = typ.length;
    if (!elements || weightOf(typ) !== ssize) return null;
    simple = false;
  } else {
    const ts = TYPE_SIZE[type];
    if (!ts || type === '#' || !'bBsSlLfdjJ'.includes(type)) return null;
    elements = Math.floor(ssize / ts);
    typ = type.repeat(elements);
    simple = true;
  }
  let scal = c.scal ?? [1];
  if (scal.length > 1 && scal.length !== elements) return null;
  // The calibration matrix: MTRX when it is one, else ORIN/ORIO as a signed permutation.
  let m: number[] | null = null;
  if (c.mtrx) {
    if (c.mtrx.length !== elements * elements) return null;           // GPMF_ERROR_SCALE_COUNT
    if (c.mtrx.some(v => v !== 0 && v !== 1 && v !== -1)) m = c.mtrx;  // a calibration, applied
  }
  if (!m && c.orin && c.orio && c.orin.length === c.orio.length && c.orin.length > 1
      && c.orio.length === elements) {
    m = [];
    for (let yy = 0; yy < elements; yy++) for (let xx = 0; xx < elements; xx++) {
      const a = c.orio.charCodeAt(yy), b = c.orin.charCodeAt(xx);   // MACRO_SET_MATRIX(orio[y], orin[x])
      m.push(a === b ? 1 : (a - 97 === b - 65 || a - 65 === b - 97) ? -1 : 0);
    }
  }
  const offs: number[] = [];
  let o = 0;
  for (const ch of typ) { offs.push(o); o += TYPE_SIZE[ch] ?? 0 }
  const rows = new Float64Array(rep * elements);
  const tmp = new Float64Array(elements);
  for (let s = 0; s < rep; s++) {
    const row = d + s * ssize;
    for (let e = 0; e < elements; e++) {
      const v = readElem(dv, row + offs[e], typ[e]);
      rows[s * elements + e] = v / (scal.length > 1 ? scal[e] : scal[0]);
    }
    if (m && simple) {
      for (let yy = 0; yy < elements; yy++) {
        let acc = 0;
        for (let xx = 0; xx < elements; xx++) acc += rows[s * elements + xx] * m[yy * elements + xx];
        tmp[yy] = acc;
      }
      rows.set(tmp, s * elements);
    }
  }
  return { rows, elements };
}

/** a * b + c with ONE rounding, as the C++ reader's `span_in + (span_out - span_in) * (s / n)`
 *  compiles on arm64 (clang contracts it to an fmadd). Dekker's exact product + a two-sum; the
 *  last addition can double-round only on an exact tie, which a span sum does not produce. */
export function fma(a: number, b: number, c: number): number {
  const p = a * b;
  const ca = 134217729 * a, cb = 134217729 * b;         // Veltkamp: 2^27 + 1
  const ah = ca - (ca - a), al = a - ah, bh = cb - (cb - b), bl = b - bh;
  const e = ((ah * bh - p) + ah * bl + al * bh) + al * bl;   // p + e === a * b exactly
  const s = p + c;
  const bb = s - p;
  const t = (p - (s - bb)) + (c - bb);                       // s + t === p + c exactly
  return s + (t + e);
}

/** Decode the requested IMU streams of one payload into `sink`, stamped on [spanIn, spanOut]. */
export function decodeImu(dv: DataView, spanIn: number, spanOut: number, sink: ImuSink): void {
  const want = new Set(Object.keys(sink) as ImuKey[]);
  const strm = (start: number, end: number) => {
    const c: ImuCtx = { scal: null, mtrx: null, orin: null, orio: null, typ: null };
    let p = start;
    while (p + 8 <= end && want.size) {
      const key = fourcc(dv, p), type = String.fromCharCode(dv.getUint8(p + 4));
      const ssize = dv.getUint8(p + 5), rep = dv.getUint16(p + 6);
      const dlen = ssize * rep, d = p + 8;
      if (d + dlen > end) return;
      const ts = TYPE_SIZE[type] ?? 0;
      const text = () => { let s = ''; for (let i = 0; i < dlen; i++) s += String.fromCharCode(dv.getUint8(d + i)); return s };
      if (key === 'SCAL' && SCAL_TYPES.includes(type)) {
        c.scal = []; for (let i = 0; i < rep; i++) c.scal.push(readElem(dv, d + i * ts, type));
      } else if (key === 'MTRX' && MTRX_TYPES.includes(type)) {
        c.mtrx = []; for (let i = 0; i < dlen / ts; i++) c.mtrx.push(readElem(dv, d + i * ts, type));
      } else if (key === 'ORIN') c.orin = text();
      else if (key === 'ORIO') c.orio = text();
      else if (key === 'TYPE') {
        let s = '';
        for (let i = 0; i < dlen; i++) { const ch = dv.getUint8(d + i); if (ch) s += String.fromCharCode(ch) }
        c.typ = expandType(s);
      } else if (want.has(key as ImuKey)) {
        want.delete(key as ImuKey);       // FindNext stops at the first one, decoded or not
        const out0 = sink[key as ImuKey]!;
        if (rep && type === 's' && ssize === 6 && !c.mtrx && !(c.orin && c.orio)
            && (!c.scal || c.scal.length === 1 || c.scal.length === 3)) {
          // The common case (every GoPro's GYRO, GRAV and ACCL): three int16 per row, no matrix.
          const sc = c.scal ?? [1];
          const s0 = sc[0], s1 = sc.length > 1 ? sc[1] : s0, s2 = sc.length > 1 ? sc[2] : s0;
          const span = spanOut - spanIn;
          for (let s = 0; s < rep; s++) {
            const row = d + s * 6;
            out0.push(fma(span, s / rep, spanIn), dv.getInt16(row) / s0, dv.getInt16(row + 2) / s1,
              dv.getInt16(row + 4) / s2);
          }
        } else if (rep && ssize) {
          const r = scaledRows(dv, d, type, ssize, rep, c);
          if (r) {
            const out = sink[key as ImuKey]!;
            const e = r.elements;
            for (let s = 0; s < rep; s++) {
              const t = fma(spanOut - spanIn, s / rep, spanIn);
              if (out instanceof Quats) { out.push4(t, r.rows[s * e], e > 1 ? r.rows[s * e + 1] : 0, e > 2 ? r.rows[s * e + 2] : 0, e > 3 ? r.rows[s * e + 3] : 0); continue }
              out.push(t, r.rows[s * e], e > 1 ? r.rows[s * e + 1] : 0, e > 2 ? r.rows[s * e + 2] : 0);
            }
          }
        }
      }
      p = d + ((dlen + 3) & ~3);
    }
  };
  const walk = (start: number, end: number) => {
    let p = start;
    while (p + 8 <= end && want.size) {
      const key = fourcc(dv, p), type = dv.getUint8(p + 4);
      const dlen = dv.getUint8(p + 5) * dv.getUint16(p + 6), d = p + 8;
      if (d + dlen > end) return;
      if (type === 0) {
        if (key === 'STRM') strm(d, d + dlen);
        else walk(d, d + dlen);
      }
      p = d + ((dlen + 3) & ~3);
    }
  };
  walk(0, dv.byteLength);
}

function gpsuMs(dv: DataView, d: number): number {
  let s = '';
  for (let i = 0; i < 16; i++) s += String.fromCharCode(dv.getUint8(d + i));
  return Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(6, 8),
    +s.slice(8, 10), +s.slice(10, 12)) + +s.slice(13, 16);
}

/** Expand a TYPE string ("lllllllSS", or with "[n]" repeats) to one char per element. A row's size is one byte, so no type has
 *  more than 255: a longer one, or one that says so in a repeat, is none (WEB-152). */
function expandType(t: string): string {
  return t.length > 255 ? '' : t.replace(/(.)\[(\d+)\]/g, (_m, c: string, k: string) => c.repeat(Math.min(+k, 256)));
}
/** What a row of `typ` weighs; NaN where it has an element of no known size, which would cost the file nothing (WEB-152). */
const weightOf = (typ: string): number => { let n = 0; for (const c of typ) n += TYPE_SIZE[c] ?? NaN; return n };

export type GpsKind = 'GPS9' | 'GPS5' | 'none';

/** Decode the GPS fixes of one payload into `out`. Returns the GPS stream kind it met, if any. */
export function decodePayload(dv: DataView, spanIn: number, spanOut: number, out: Fixes): GpsKind {
  let kind: GpsKind = 'none';
  const strm = (start: number, end: number) => {
    const st: Strm = { scal: null, typ: null, gpsu: 0 };
    // Find the STRM's last entry first: that is its sample key (GPMF_SeekToSamples).
    let p = start, lastP = -1;
    while (p + 8 <= end) {
      const dlen = dv.getUint8(p + 5) * dv.getUint16(p + 6);
      if (p + 8 + dlen > end) break;
      lastP = p;
      p += 8 + ((dlen + 3) & ~3);
    }
    p = start;
    while (p + 8 <= end) {
      const key = fourcc(dv, p), type = String.fromCharCode(dv.getUint8(p + 4));
      const ssize = dv.getUint8(p + 5), rep = dv.getUint16(p + 6);
      const dlen = ssize * rep, d = p + 8;
      if (d + dlen > end) return;
      if (key === 'SCAL' && TYPE_SIZE[type]) {
        const ts = TYPE_SIZE[type], cnt = dlen / ts;
        st.scal = [];
        for (let i = 0; i < cnt; i++) st.scal.push(readElem(dv, d + i * ts, type));
      } else if (key === 'TYPE') {
        let s = '';
        for (let i = 0; i < dlen; i++) { const c = dv.getUint8(d + i); if (c) s += String.fromCharCode(c) }
        st.typ = expandType(s);
      } else if (key === 'GPSU' && dlen >= 16) {
        // gps-source.cpp keeps the LAST 16-byte stamp of the entry
        st.gpsu = gpsuMs(dv, d + 16 * (Math.floor(dlen / 16) - 1));
      } else if (p === lastP && (key === 'GPS9' || key === 'GPS5')) {
        const typ = type === '?' ? (st.typ ?? '') : type.repeat(ssize / (TYPE_SIZE[type] ?? ssize));
        const offs: number[] = [];
        let o = 0;
        for (const c of typ) { offs.push(o); o += TYPE_SIZE[c] ?? 0 }
        const ne = typ.length, scal = st.scal ?? [1];
        // A row no longer than its elements would be read out of the next, and one of no bytes 65 535 times (WEB-152).
        if (rep === 0 || ne < (key === 'GPS9' ? 7 : 5) || !(weightOf(typ) <= ssize)) return;
        kind = key;
        const r: number[] = new Array(ne);
        for (let i = 0; i < rep; i++) {
          const row = d + i * ssize;
          for (let e = 0; e < ne; e++) {
            r[e] = readElem(dv, row + offs[e], typ[e]) / (scal.length === ne ? scal[e] : scal[0]);
          }
          const mediaT = spanIn + (spanOut - spanIn) * (i / rep);
          if (key === 'GPS9') {
            const ms = 946684800000 + Math.trunc(r[5] * 86400000 + r[6] * 1000);
            out.push(r, ms, ne > 7 ? r[7] : -1, ne > 8 ? Math.trunc(r[8]) & 0xff : FIX_UNKNOWN, mediaT);
          } else {
            out.push(r, st.gpsu, -1, FIX_UNKNOWN, mediaT);
          }
        }
      }
      p = d + ((dlen + 3) & ~3);
    }
  };
  const walk = (start: number, end: number) => {
    let p = start;
    while (p + 8 <= end) {
      const key = fourcc(dv, p), type = dv.getUint8(p + 4);
      const dlen = dv.getUint8(p + 5) * dv.getUint16(p + 6), d = p + 8;
      if (d + dlen > end) return;
      if (type === 0) {
        if (key === 'STRM') strm(d, d + dlen);
        else walk(d, d + dlen);          // DEVC (or any other nest): recurse, as FindNext does
      }
      p = d + ((dlen + 3) & ~3);
    }
  };
  walk(0, dv.byteLength);
  return kind;
}

/** The camera's own name (DVNM) in one payload, trimmed as gps-source.cpp's FieldText does. */
export function deviceName(dv: DataView): string {
  const find = (start: number, end: number): string | null => {
    let p = start;
    while (p + 8 <= end) {
      const key = fourcc(dv, p), type = dv.getUint8(p + 4);
      const dlen = dv.getUint8(p + 5) * dv.getUint16(p + 6), d = p + 8;
      if (d + dlen > end) return null;
      if (key === 'DVNM') {
        let s = '';
        for (let i = 0; i < dlen; i++) s += String.fromCharCode(dv.getUint8(d + i));
        s = s.replace(/[\0 \t\r\n]+$/, '').replace(/[^\x20-\x7e]/g, '?');
        return s;
      }
      if (type === 0) { const r = find(d, d + dlen); if (r !== null) return r }
      p = d + ((dlen + 3) & ~3);
    }
    return null;
  };
  return find(0, dv.byteLength) ?? '';
}

export interface ChapterGps {
  fixes: Fixes
  kind: GpsKind
  camera: string
  /** SRV-100: the payloads the index names and the file does not have: past its end, or nothing but noughts. */
  hollow: number
  /** GPSF 0, payload by payload joined: from when to when, on the clock of the fixes. */
  unlocked: [number, number][]
  /** The requested IMU streams, on the CHAPTER's own clock (the caller adds its start). */
  imu?: ImuSink
}

/** The payload's GPSF, the lock of a GPS5 stream: 0 none, 2, 3; null: it has none. */
function lockOf(dv: DataView, start = 0, end = dv.byteLength): number | null {
  for (let p = start; p + 8 <= end;) {
    const key = fourcc(dv, p), type = dv.getUint8(p + 4), len = dv.getUint8(p + 5) * dv.getUint16(p + 6), d = p + 8;
    if (d + len > end) return null;
    if (key === 'GPSF' && len >= 4) return dv.getUint32(d);
    const inside = type === 0 ? lockOf(dv, d, d + len) : null;
    if (inside !== null) return inside;
    p = d + ((len + 3) & ~3);
  }
  return null;
}

/** Read every payload of one chapter (`parallel` slices in flight) and decode it in order. */
export async function readGpmf(
  blob: Blob, table: GpmfTable,
  onProgress?: (done: number, total: number) => void, parallel = 16,
  /** Added to every span BEFORE the fixes are spread across it, as SequentialGPSSource does. */
  mediaOffsetS = 0,
  /** IMU streams to decode from the same payloads (no extra reads). */
  imuKeys: readonly ImuKey[] = [],
): Promise<ChapterGps> {
  const n = table.n;
  const views: (DataView | null)[] = new Array(n).fill(null);
  let next = 0, done = 0;
  const lane = async () => {
    while (next < n) {
      const i = next++;
      const off = table.offsets[i], size = table.sizes[i];
      views[i] = size ? await readRange(blob, off, off + size) : new DataView(new ArrayBuffer(0));
      done++;
      onProgress?.(done, n);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, n) }, lane));
  const fixes = new Fixes();
  let kind: GpsKind = 'none', camera = '';
  let imu: ImuSink | undefined, hollow = 0;
  const unlocked: [number, number][] = [];
  if (imuKeys.length) { imu = {}; for (const k of imuKeys) imu[k] = k === 'CORI' ? new Quats() : new Vec3s() }
  for (let i = 0; i < n; i++) {
    const dv = views[i]!;
    if (table.sizes[i] && (dv.byteLength < table.sizes[i] || (dv.byteLength >= 4 && !dv.getUint32(0)))) hollow++;
    // The table's spans carry `mediaOffsetS` for the GPS; the IMU is stamped on the chapter's own
    // span and shifted afterwards, in the desktop's order of operations.
    if (imu) decodeImu(dv, table.spanIn[i], table.spanOut[i], imu);
    if (i < 8 && !camera) camera = deviceName(dv);   // DeviceName probes the first 8 payloads
    const k = decodePayload(dv, table.spanIn[i] + mediaOffsetS, table.spanOut[i] + mediaOffsetS, fixes);
    if (k === 'GPS9' || (k === 'GPS5' && kind === 'none')) kind = k;
    if (k === 'GPS5' && lockOf(dv) === 0) {
      const from = table.spanIn[i] + mediaOffsetS, to = table.spanOut[i] + mediaOffsetS, was = unlocked.at(-1);
      if (was && from - was[1] < 0.5) was[1] = to; else unlocked.push([from, to]);
    }
    views[i] = null;
  }
  return { fixes, kind, camera, hollow, unlocked, imu };
}
