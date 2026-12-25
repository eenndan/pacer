// The MP4 side of the demux: find `moov` with Blob.slice() (never the video payload) and turn it
// into the GPMF track's payload table and the video track's facts.
//
// The timing deliberately follows gpmf-parser's `GPMF_mp4reader.c` (what `pacer.GPMFSource` opens
// with), NOT a textbook reading of stts: a payload's span is `index * base / timescale`, where
// `base` is the metadata track's AVERAGE sample duration, clamped to the track length, plus the
// edit-list offset; and a chapter's video duration is `frames * first stts delta / timescale`
// (`GPMFSource::GetVideoDuration`). Both are what the desktop chains chapters on, so the media
// clock here is the desktop's to the tick.

export const fourcc = (dv: DataView, o: number): string =>
  String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));

export async function readRange(blob: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await blob.slice(start, end).arrayBuffer());
}

export interface Box { type: string; start: number; end: number }   // start = payload start (after header)

export function* children(dv: DataView, start: number, end: number): Generator<Box> {
  let p = start;
  while (p + 8 <= end) {
    let size = dv.getUint32(p);
    let hdr = 8;
    const type = fourcc(dv, p + 4);
    if (size === 1) { size = Number(dv.getBigUint64(p + 8)); hdr = 16 }
    else if (size === 0) size = end - p;
    if (size < hdr || p + size > end) return;
    yield { type, start: p + hdr, end: p + size };
    p += size;
  }
}
export const child = (dv: DataView, box: Box | null, type: string): Box | null => {
  if (!box) return null;
  for (const c of children(dv, box.start, box.end)) if (c.type === type) return c;
  return null;
};

/** The whole `moov` box, found by walking the top-level boxes (a GoPro writes it last). */
export async function readMoov(blob: Blob): Promise<DataView> {
  let pos = 0;
  let first = true;
  for (let k = 0; k < 64 && pos + 8 <= blob.size; k++) {   // as refusalOf's: a damaged file can be boxes of 8 bytes to its end
    const h = await readRange(blob, pos, Math.min(pos + 16, blob.size));
    let size = h.getUint32(0);
    const type = fourcc(h, 4);
    let hdr = 8;
    if (first && !/^[a-z0-9 ]{4}$/i.test(type)) throw new Error('not an MP4 container');
    first = false;
    if (size === 1) { size = Number(h.getBigUint64(8)); hdr = 16 }
    else if (size === 0) size = blob.size - pos;
    if (size < hdr) throw new Error(`bad box ${type} at ${pos}`);
    if (type === 'moov') {
      if (pos + size > blob.size) throw new Error('moov is cut short (incomplete copy?)');
      return readRange(blob, pos, pos + size);
    }
    pos += size;
  }
  // Boxes ran to the end (or past it) with no moov: a GoPro writes it last, so the tail is gone (refusalOf says which).
  throw new Error('no moov box (incomplete copy?)');
}

// WEB-74: why a chapter cannot be chained — studio/chapters.py SKIP_* codes. Asked only of a chapter
// whose moov failed or carries no gpmd track, so a healthy recording never reads a byte more.
export type SkipReason = 'not_video' | 'incomplete' | 'no_telemetry' | 'no_permission' | 'gone' | 'unreadable';
const ISO_BOX = new Set(['ftyp', 'moov', 'mdat', 'free', 'skip', 'junk', 'wide', 'pnot', 'uuid']);

/** ingest.chapter_refusal after chapters.split_non_mp4: not a container (probe_mp4's 8 bytes), the
 *  bytes not arriving (a File the browser can no longer read), else chapters.mp4_shape's walk —
 *  complete: a video with no GoPro telemetry; cut: an incomplete copy; anything else: unreadable. */
export async function refusalOf(blob: Blob): Promise<SkipReason> {
  // One the page could not get at all: main.ts lost().
  if ((blob as File).lastModified === -1) return 'gone';
  try {
    // A file that is gone can read as one of no bytes: asked for all of itself, it says so (WEB-151).
    const head = blob.size ? await readRange(blob, 0, Math.min(8, blob.size)) : new DataView(await blob.arrayBuffer());
    if (head.byteLength < 8 || !ISO_BOX.has(fourcc(head, 4))) return 'not_video';
    const end = blob.size;
    let at = 0, moov = false;
    for (let k = 0; k < 64; k++) {
      if (at === end) return moov ? 'no_telemetry' : 'incomplete';
      if (at + 8 > end) return 'incomplete';
      const h = await readRange(blob, at, Math.min(at + 16, end));
      let size = h.getUint32(0);
      if (size === 1) {
        if (h.byteLength < 16) return 'incomplete';
        size = Number(h.getBigUint64(8));
      } else if (size === 0) size = end - at;
      if (size < 8) return 'unreadable';
      if (at + size > end) return 'incomplete';
      moov ||= fourcc(h, 4) === 'moov';
      at += size;
    }
    return 'unreadable';
  } catch (e) {
    return whyNot(e);
  }
}

/** What a read that failed says of the file: moved or deleted, no permission, or only that the bytes did not come. */
export function whyNot(e: unknown): SkipReason {
  const name = (e as { name?: string })?.name;
  return name === 'NotFoundError' ? 'gone' : name === 'NotAllowedError' ? 'no_permission' : 'unreadable';
}

export interface Trak {
  handler: string           // hdlr handler type of the mdia: 'vide' | 'soun' | 'meta' | 'tmcd' ...
  timescale: number; duration: number   // mdhd
  format: string            // the first stsd entry's fourcc
  width: number; height: number         // from the visual sample entry (0 if not video)
  sttsCount: Uint32Array; sttsDelta: Uint32Array
  /** Frames from one key frame to the next, where that is the same all through (every GoPro); else 0. */
  keyEvery: number
  sizes: Uint32Array        // stsz, per sample; empty but on a metadata track, the one that is read
  offsets: Float64Array     // per-sample file offsets (stsc + stco/co64); likewise
  /** Edit-list offset in movie-timescale units, as gpmf-parser accumulates it for this trak. */
  editOffset: number
}

export interface Moov { movieTimescale: number; traks: Trak[] }

function parseTrak(dv: DataView, trak: Box, movieTimescale: number): Trak {
  const mdia = child(dv, trak, 'mdia');
  const hdlr = child(dv, mdia, 'hdlr');
  const handler = hdlr ? fourcc(dv, hdlr.start + 8) : '';
  const mdhd = child(dv, mdia, 'mdhd');
  let timescale = 0, duration = 0;
  if (mdhd) {
    const v1 = dv.getUint8(mdhd.start) === 1;
    timescale = dv.getUint32(mdhd.start + (v1 ? 20 : 12));
    duration = v1 ? Number(dv.getBigUint64(mdhd.start + 24)) : dv.getUint32(mdhd.start + 16);
  }
  const stbl = child(dv, child(dv, mdia, 'minf'), 'stbl');
  /** WEB-151: a table's entries as counted, but never more than its box holds: a damaged count allocated gigabytes. */
  const count = (box: Box, at: number, size: number): number =>
    Math.min(dv.getUint32(box.start + at), Math.max(0, Math.floor((box.end - box.start - at - 4) / size)));
  const stsd = child(dv, stbl, 'stsd');
  let format = '', width = 0, height = 0;
  if (stsd && dv.getUint32(stsd.start + 4) > 0) {
    const e = stsd.start + 8;            // first sample entry (size, type, ...)
    format = fourcc(dv, e + 4);
    if (handler === 'vide' && e + 36 <= stsd.end) { width = dv.getUint16(e + 32); height = dv.getUint16(e + 34) }
  }
  // stts
  const stts = child(dv, stbl, 'stts');
  const nt = stts ? count(stts, 4, 8) : 0;
  const sttsCount = new Uint32Array(nt), sttsDelta = new Uint32Array(nt);
  for (let e = 0; e < nt; e++) {
    sttsCount[e] = dv.getUint32(stts!.start + 8 + 8 * e);
    sttsDelta[e] = dv.getUint32(stts!.start + 12 + 8 * e);
  }
  // stss: 1-based numbers of the key frames; the last one tells whether the first step held.
  const stss = handler === 'vide' ? child(dv, stbl, 'stss') : null, keys = stss ? count(stss, 4, 4) : 0;
  const key = (i: number): number => dv.getUint32(stss!.start + 8 + 4 * i);
  const step = keys > 1 ? key(1) - key(0) : 0;
  const keyEvery = step > 0 && key(0) === 1 && key(keys - 1) === 1 + (keys - 1) * step ? step : 0;
  // stsz
  // WEB-151: only the metadata track's samples are read: plain sound (PCM) has one per moment, 29 million in ten minutes.
  const stsz = handler === 'meta' ? child(dv, stbl, 'stsz') : null;
  const fixed = stsz ? dv.getUint32(stsz.start + 4) : 0;
  const n = !stsz ? 0 : fixed ? Math.min(dv.getUint32(stsz.start + 8), 1e6) : count(stsz, 8, 4);
  const sizes = new Uint32Array(n);
  for (let i = 0; i < n; i++) sizes[i] = fixed || dv.getUint32(stsz!.start + 12 + 4 * i);
  // stco / co64
  let co = child(dv, stbl, 'co64');
  const wide = !!co;
  if (!co) co = child(dv, stbl, 'stco');
  const nc = co && n ? count(co, 4, wide ? 8 : 4) : 0;
  const chunkOff = new Float64Array(nc);
  for (let i = 0; i < nc; i++) {
    chunkOff[i] = wide ? Number(dv.getBigUint64(co!.start + 8 + 8 * i)) : dv.getUint32(co!.start + 8 + 4 * i);
  }
  // stsc -> per-sample offsets
  const offsets = new Float64Array(n);
  const stsc = child(dv, stbl, 'stsc');
  if (stsc && n) {
    const ne = count(stsc, 4, 12);
    // Each chunk once: entries that go back, or past the last chunk, with no samples in them went round without end (WEB-152).
    let s = 0, at = 0;
    for (let e = 0; e < ne; e++) {
      const first = dv.getUint32(stsc.start + 8 + 12 * e) - 1;
      const per = dv.getUint32(stsc.start + 12 + 12 * e);
      const last = Math.min(nc, e + 1 < ne ? dv.getUint32(stsc.start + 8 + 12 * (e + 1)) - 1 : nc);
      for (let c = Math.max(at, first); c < last && s < n; c++) {
        at = c + 1;
        let o = chunkOff[c];
        for (let k = 0; k < per && s < n; k++) { offsets[s] = o; o += sizes[s]; s++ }
      }
    }
  }
  // edts/elst, accumulated the way GPMF_mp4reader.c does (version 0 only; blank edits delay the
  // track, a first edit starting inside the media advances it, in movie-timescale units, int32).
  let editOffset = 0;
  const elst = child(dv, child(dv, trak, 'edts'), 'elst');
  if (elst && dv.getUint32(elst.start) === 0 && timescale) {
    const cnt = dv.getUint32(elst.start + 4);
    for (let i = 0; i < cnt && elst.start + 8 + 12 * (i + 1) <= elst.end; i++) {
      const segDur = dv.getUint32(elst.start + 8 + 12 * i);
      const segMediaTime = dv.getUint32(elst.start + 12 + 12 * i);
      if (segMediaTime === 0xffffffff) editOffset = (editOffset + segDur) | 0;
      else if (i === 0) editOffset = (editOffset - Math.trunc(segMediaTime / timescale * movieTimescale)) | 0;
    }
  }
  return { handler, timescale, duration, format, width, height, sttsCount, sttsDelta, keyEvery, sizes, offsets, editOffset };
}

export function parseMoov(dv: DataView): Moov {
  const root: Box = { type: 'moov', start: 8, end: dv.byteLength };
  const mvhd = child(dv, root, 'mvhd');
  let movieTimescale = 0;
  if (mvhd) movieTimescale = dv.getUint32(mvhd.start + (dv.getUint8(mvhd.start) === 1 ? 20 : 12));
  const traks: Trak[] = [];
  for (const b of children(dv, root.start, root.end)) if (b.type === 'trak') traks.push(parseTrak(dv, b, movieTimescale));
  return { movieTimescale, traks };
}

/** The GPMF payload table: per payload its file range and its media-time span (seconds). */
export interface GpmfTable {
  n: number                 // payloads walked (the native cursor stops at the first empty span)
  offsets: Float64Array; sizes: Uint32Array
  spanIn: Float64Array; spanOut: Float64Array
  durationS: number         // the metadata track's length (GPMFSource::GetTotalDuration)
}

export interface VideoInfo {
  durationS: number         // frames * first stts delta / timescale (GPMFSource::GetVideoDuration)
  fps: number; codec: string; width: number; height: number
  hasAudio: boolean
  /** Seconds between key frames; absent where they come unevenly. */
  keyS?: number
}

export function gpmfTable(moov: Moov): GpmfTable | null {
  const tr = moov.traks.find(t => t.handler === 'meta' && t.format === 'gpmd');
  if (!tr || !tr.timescale || !tr.duration) return null;
  // metadatalength / basemetadataduration, as GPMF_mp4reader.c accumulates them over stts.
  let length = 0, base = 0, samples = 0;
  const ne = tr.sttsCount.length;
  for (let e = 0; e < ne; e++) {
    const c = tr.sttsCount[e], d = tr.sttsDelta[e];
    samples += c;
    length += c * d / tr.timescale;
    if (c > 1 || ne === 1 || base === 0) base = length * tr.timescale / samples;
  }
  const count = tr.sizes.length;
  if (!count || !base) return null;
  // Its edit offset: gpmf-parser takes the meta trak's elst; on the movie clock.
  const shift = moov.movieTimescale ? tr.editOffset / moov.movieTimescale : 0;
  const spanIn = new Float64Array(count), spanOut = new Float64Array(count);
  let n = 0;
  for (let i = 0; i < count; i++) {
    const a = i * base / tr.timescale;
    let b = (i + 1) * base / tr.timescale;
    if (b > length) b = length;
    if (a + 1e-9 >= b) break;       // GPMFSource::IsEnd
    spanIn[i] = a + shift; spanOut[i] = b + shift;
    n++;
  }
  return { n, offsets: tr.offsets, sizes: tr.sizes, spanIn, spanOut, durationS: length };
}

export function videoInfo(moov: Moov, fallbackS: number): VideoInfo {
  const v = moov.traks.find(t => t.handler === 'vide');
  const hasAudio = moov.traks.some(t => t.handler === 'soun');
  if (!v || !v.timescale || !v.sttsDelta.length) {
    return { durationS: fallbackS, fps: 0, codec: '', width: 0, height: 0, hasAudio };
  }
  let frames = 0;
  for (const c of v.sttsCount) frames += c;
  const delta = v.sttsDelta[0];
  if (!frames || !delta) return { durationS: fallbackS, fps: 0, codec: v.format, width: v.width, height: v.height, hasAudio };
  return {
    durationS: frames * delta / v.timescale,
    fps: v.timescale / delta,
    codec: v.format, width: v.width, height: v.height, hasAudio,
    ...(v.keyEvery && v.sttsDelta.length === 1 ? { keyS: v.keyEvery * delta / v.timescale } : {}),
  };
}
