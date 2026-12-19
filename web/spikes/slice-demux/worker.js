// Spike (b): GPMF telemetry out of a GoPro MP4 with File.slice() only — never the video payload.
// One worker per chapter. Messages to the page: {type:'moov'}, {type:'chunk', ...typed arrays},
// {type:'done', stats}. Chunks are posted IN SAMPLE ORDER (a reorder buffer under parallel reads),
// each covering CHUNK_S payloads (~seconds), so lap detection could consume them as they arrive.

const CHUNK_S = 10;
let bytesRead = 0, slices = 0;

async function readRange(file, start, end) {
  slices++;
  bytesRead += end - start;
  return new DataView(await file.slice(start, end).arrayBuffer());
}

const fourcc = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));

// ---------------------------------------------------------------- top-level scan for moov
async function findMoov(file) {
  let pos = 0;
  while (pos + 8 <= file.size) {
    const h = await readRange(file, pos, Math.min(pos + 16, file.size));
    let size = h.getUint32(0);
    const type = fourcc(h, 4);
    let hdr = 8;
    if (size === 1) { size = Number(h.getBigUint64(8)); hdr = 16; }
    else if (size === 0) size = file.size - pos;
    if (size < hdr) throw new Error(`bad box ${type} at ${pos}`);
    if (type === 'moov') return readRange(file, pos, pos + size);
    pos += size;
  }
  throw new Error('no moov');
}

function* children(dv, start, end) {
  let p = start;
  while (p + 8 <= end) {
    let size = dv.getUint32(p), hdr = 8;
    const type = fourcc(dv, p + 4);
    if (size === 1) { size = Number(dv.getBigUint64(p + 8)); hdr = 16; }
    else if (size === 0) size = end - p;
    if (size < hdr || p + size > end) return;
    yield { type, start: p + hdr, end: p + size };
    p += size;
  }
}
const child = (dv, box, type) => { for (const c of children(dv, box.start, box.end)) if (c.type === type) return c; return null; };
const path = (dv, box, ...types) => types.reduce((b, t) => b && child(dv, b, t), box);

// ---------------------------------------------------------------- the GPMF track's sample table
function gpmfTrack(moov) {
  const root = { start: 8, end: moov.byteLength };
  for (const trak of children(moov, root.start, root.end)) {
    if (trak.type !== 'trak') continue;
    const mdia = child(moov, trak, 'mdia');
    const hdlr = mdia && child(moov, mdia, 'hdlr');
    if (!hdlr || fourcc(moov, hdlr.start + 8) !== 'meta') continue;
    const stbl = path(moov, mdia, 'minf', 'stbl');
    const stsd = child(moov, stbl, 'stsd');
    if (fourcc(moov, stsd.start + 8 + 4) !== 'gpmd') continue;   // first entry's format
    const mdhd = child(moov, mdia, 'mdhd');
    const v1 = moov.getUint8(mdhd.start) === 1;
    const timescale = moov.getUint32(mdhd.start + (v1 ? 20 : 12));
    // stsz
    const stsz = child(moov, stbl, 'stsz');
    const fixed = moov.getUint32(stsz.start + 4), n = moov.getUint32(stsz.start + 8);
    const sizes = new Uint32Array(n);
    for (let i = 0; i < n; i++) sizes[i] = fixed || moov.getUint32(stsz.start + 12 + 4 * i);
    // chunk offsets
    let co = child(moov, stbl, 'co64'), wide = true;
    if (!co) { co = child(moov, stbl, 'stco'); wide = false; }
    const nc = moov.getUint32(co.start + 4);
    const chunkOff = new Float64Array(nc);
    for (let i = 0; i < nc; i++) chunkOff[i] = wide ? Number(moov.getBigUint64(co.start + 8 + 8 * i)) : moov.getUint32(co.start + 8 + 4 * i);
    // stsc -> per-sample offsets
    const stsc = child(moov, stbl, 'stsc');
    const ne = moov.getUint32(stsc.start + 4);
    const offsets = new Float64Array(n);
    let s = 0;
    for (let e = 0; e < ne; e++) {
      const first = moov.getUint32(stsc.start + 8 + 12 * e) - 1;
      const per = moov.getUint32(stsc.start + 12 + 12 * e);
      const last = e + 1 < ne ? moov.getUint32(stsc.start + 8 + 12 * (e + 1)) - 1 : nc;
      for (let c = first; c < last && s < n; c++) {
        let o = chunkOff[c];
        for (let k = 0; k < per && s < n; k++) { offsets[s] = o; o += sizes[s]; s++; }
      }
    }
    // stts -> per-sample media start time (s)
    const stts = child(moov, stbl, 'stts');
    const nt = moov.getUint32(stts.start + 4);
    const t0 = new Float64Array(n + 1);
    let t = 0; s = 0;
    for (let e = 0; e < nt; e++) {
      const cnt = moov.getUint32(stts.start + 8 + 8 * e), d = moov.getUint32(stts.start + 12 + 8 * e);
      for (let k = 0; k < cnt && s < n; k++) { t0[s++] = t / timescale; t += d; }
    }
    t0[n] = t / timescale;
    return { n, sizes, offsets, t0 };
  }
  throw new Error('no GPMF (meta/gpmd) track');
}

// ---------------------------------------------------------------- GPMF KLV decode (GPS5 / GPS9)
const TYPE_SIZE = { b: 1, B: 1, c: 1, s: 2, S: 2, l: 4, L: 4, f: 4, d: 8, j: 8, J: 8, F: 4, q: 4, Q: 8 };
function readElem(dv, o, t) {
  switch (t) {
    case 'b': return dv.getInt8(o); case 'B': return dv.getUint8(o);
    case 's': return dv.getInt16(o); case 'S': return dv.getUint16(o);
    case 'l': return dv.getInt32(o); case 'L': return dv.getUint32(o);
    case 'f': return dv.getFloat32(o); case 'd': return dv.getFloat64(o);
    case 'j': return Number(dv.getBigInt64(o)); case 'J': return Number(dv.getBigUint64(o));
    default: return NaN;
  }
}
const GPS5_UNIT = 'lllll';

// Output columns, grown as needed.
class Cols {
  constructor() { this.n = 0; this.cap = 0; this.grow(4096); }
  grow(cap) {
    const k = ['lat', 'lon', 'alt', 'v2d', 'v3d', 'tms', 'dop', 'fix', 'tmedia'];
    for (const name of k) { const old = this[name]; this[name] = new Float64Array(cap); if (old) this[name].set(old.subarray(0, this.n)); }
    this.cap = cap;
  }
  push(r, tms, dop, fix, tmedia) {
    if (this.n === this.cap) this.grow(this.cap * 2);
    const i = this.n++;
    this.lat[i] = r[0]; this.lon[i] = r[1]; this.alt[i] = r[2]; this.v2d[i] = r[3]; this.v3d[i] = r[4];
    this.tms[i] = tms; this.dop[i] = dop; this.fix[i] = fix; this.tmedia[i] = tmedia;
  }
}

function decodePayload(dv, base, len, span0, span1, out) {
  // walk DEVC -> STRM; remember SCAL / TYPE / GPSU seen in the STRM before the data
  const walk = (start, end, st) => {
    let p = start;
    while (p + 8 <= end) {
      const key = fourcc(dv, p), type = String.fromCharCode(dv.getUint8(p + 4));
      const ssize = dv.getUint8(p + 5), rep = dv.getUint16(p + 6);
      const dlen = ssize * rep, d = p + 8;
      if (d + dlen > end) return;
      if (type === '\0') {
        if (key === 'DEVC' || key === 'STRM') walk(d, d + dlen, { scal: null, typ: null, gpsu: 0 });
      } else if (key === 'SCAL') {
        const ts = TYPE_SIZE[type], cnt = dlen / ts; st.scal = [];
        for (let i = 0; i < cnt; i++) st.scal.push(readElem(dv, d + i * ts, type));
      } else if (key === 'TYPE') {
        st.typ = ''; for (let i = 0; i < dlen; i++) st.typ += String.fromCharCode(dv.getUint8(d + i));
      } else if (key === 'GPSU') {
        const s = String.fromCharCode(...new Uint8Array(dv.buffer, dv.byteOffset + d, 16));
        st.gpsu = Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12)) + +s.slice(13, 16);
      } else if (key === 'GPS9' || key === 'GPS5') {
        const typ = type === '?' ? st.typ : type.repeat(ssize / TYPE_SIZE[type]);
        const offs = []; let o = 0;
        for (const c of typ) { offs.push(o); o += TYPE_SIZE[c]; }
        const ne = typ.length, scal = st.scal || [1];
        const r = new Array(ne);
        for (let i = 0; i < rep; i++) {
          const row = d + i * ssize;
          for (let e = 0; e < ne; e++) r[e] = readElem(dv, row + offs[e], typ[e]) / (scal.length > 1 ? scal[e] : scal[0]);
          const tmedia = span0 + (span1 - span0) * (i / rep);
          if (key === 'GPS9') {
            const tms = 946684800000 + Math.trunc(r[5] * 86400000 + r[6] * 1000);
            out.push(r, tms, ne > 7 ? r[7] : -1, ne > 8 ? Math.trunc(r[8]) : -1, tmedia);
          } else {
            out.push(r, st.gpsu, -1, -1, tmedia);
          }
        }
      }
      p = d + ((dlen + 3) & ~3);
    }
  };
  walk(base, base + len, { scal: null, typ: null, gpsu: 0 });
}

// ---------------------------------------------------------------- read plans
// A plan is a list of ranges {start, end, samples:[i...]} in file order.
function plan(tr, maxGap) {
  const ranges = [];
  for (let i = 0; i < tr.n; i++) {
    const s = tr.offsets[i], e = s + tr.sizes[i];
    const last = ranges[ranges.length - 1];
    if (last && maxGap >= 0 && s >= last.end && s - last.end <= maxGap) { last.end = e; last.samples.push(i); }
    else ranges.push({ start: s, end: e, samples: [i] });
  }
  return ranges;
}

self.onmessage = async (ev) => {
  const { file, strategy, parallel, maxGap, keep } = ev.data;
  const tStart = performance.now();
  bytesRead = 0; slices = 0;
  try {
    const moov = await findMoov(file);
    const tr = gpmfTrack(moov);
    self.postMessage({ type: 'moov', samples: tr.n, moovBytes: moov.byteLength, slices, bytesRead });
    const ranges = plan(tr, strategy.startsWith('per-sample') ? -1 : maxGap);
    const out = new Cols();
    let posted = 0, postedFixes = 0, nextRange = 0, nextSample = 0;
    const done = new Map();                      // range index -> DataView (reorder buffer)
    const flush = (final) => {
      // decode every in-order range that has arrived, post CHUNK_S-payload chunks
      while (done.has(nextRange)) {
        const r = ranges[nextRange], dv = done.get(nextRange);
        done.delete(nextRange);
        for (const i of r.samples) decodePayload(dv, tr.offsets[i] - r.start, tr.sizes[i], tr.t0[i], tr.t0[i + 1], out);
        nextSample = r.samples[r.samples.length - 1] + 1;
        nextRange++;
        if (nextSample - posted >= CHUNK_S || (final && nextRange === ranges.length)) {
          // what lap detection would get: the new fixes' columns, transferred
          const a = postedFixes, b = out.n, msg = { type: 'chunk', upTo: nextSample, fixes: b, tLast: out.tmedia[b - 1] };
          const xfer = [];
          for (const k of ['lat', 'lon', 'v2d', 'tmedia']) { msg[k] = out[k].slice(a, b); xfer.push(msg[k].buffer); }
          self.postMessage(msg, xfer);
          posted = nextSample; postedFixes = b;
        }
      }
    };
    const par = strategy === 'per-sample' ? 1 : parallel;
    let issue = 0;
    const lane = async () => {
      while (issue < ranges.length) {
        const k = issue++;
        done.set(k, await readRange(file, ranges[k].start, ranges[k].end));
        flush(false);
      }
    };
    await Promise.all(Array.from({ length: Math.min(par, ranges.length) }, lane));
    flush(true);
    const cols = {};
    if (keep) for (const k of ['lat', 'lon', 'alt', 'v2d', 'v3d', 'tms', 'dop', 'fix', 'tmedia']) cols[k] = out[k].slice(0, out.n);
    self.postMessage({ type: 'done', fixes: out.n, slices, bytesRead, ranges: ranges.length, workerMs: performance.now() - tStart, cols });
  } catch (e) {
    self.postMessage({ type: 'error', message: String(e && e.stack || e) });
  }
};
