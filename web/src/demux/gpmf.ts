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

function gpsuMs(dv: DataView, d: number): number {
  let s = '';
  for (let i = 0; i < 16; i++) s += String.fromCharCode(dv.getUint8(d + i));
  return Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(6, 8),
    +s.slice(8, 10), +s.slice(10, 12)) + +s.slice(13, 16);
}

/** Expand a TYPE string ("lllllllSS", or with "[n]" repeats) to one char per element. */
function expandType(t: string): string {
  return t.replace(/(.)\[(\d+)\]/g, (_m, c: string, k: string) => c.repeat(+k));
}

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
        if (rep === 0 || ne < (key === 'GPS9' ? 7 : 5)) return;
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
}

/** Read every payload of one chapter (`parallel` slices in flight) and decode it in order. */
export async function readGpmf(
  blob: Blob, table: GpmfTable,
  onProgress?: (done: number, total: number) => void, parallel = 16,
  /** Added to every span BEFORE the fixes are spread across it, as SequentialGPSSource does. */
  mediaOffsetS = 0,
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
  for (let i = 0; i < n; i++) {
    const dv = views[i]!;
    if (i < 8 && !camera) camera = deviceName(dv);   // DeviceName probes the first 8 payloads
    const k = decodePayload(dv, table.spanIn[i] + mediaOffsetS, table.spanOut[i] + mediaOffsetS, fixes);
    if (k === 'GPS9' || (k === 'GPS5' && kind === 'none')) kind = k;
    views[i] = null;
  }
  return { fixes, kind, camera };
}
