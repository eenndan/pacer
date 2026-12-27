// The demux's public face: group dropped files into recordings, and read one recording's GPS into
// the `RawTelemetry` contract. Runs in a Worker and in Node 22 (Blob.slice only; no DOM).
//
// What is done HERE, exactly as the desktop's ingest does it (studio/ingest.py + the C++ chain):
//   * fixes in payload order, chapters concatenated in chapter order;
//   * `mediaT` = the desktop's "naive" clock: each fix laid evenly across its payload's span, and
//     chapter k shifted by the sum of the earlier chapters' VIDEO durations (SequentialGPSSource);
//   * `t` = the receiver's own fix time (GPS9 per fix; GPS5 the payload's GPSU), in seconds from
//     the recording's first stamped fix. RAW: the desktop's GPS9 "true clock" (`load._gps9_times`:
//     GPS9 spacing re-anchored per run to `mediaT`) and every gate/clean step are the analysis
//     package's, not this one's.
// Nothing is gated, cleaned or smoothed.

import type { ChapterFile, RawTelemetry, Recording } from '../contracts';
import { gapJoins, groupRecordings, missingChapters } from './chapters';
import { readGpmf, Quats, Vec3s, type GpsKind, type ImuKey } from './gpmf';
import { gpmfTable, parseMoov, readMoov, refusalOf, videoInfo, whyNot, type GpmfTable, type SkipReason } from './mp4';

export { gapJoins, groupRecordings, parseGoProName } from './chapters';
export { refusalOf, type SkipReason } from './mp4';
export { FIX_UNKNOWN } from './gpmf';

export interface ChapterVideo {
  codec: string; width: number; height: number; fps: number; hasAudio: boolean
  /** false when the chapter has no GoPro metadata (meta/gpmd) track: the desktop refuses it. */
  hasGpmf: boolean
  /** Seconds between key frames, where they come evenly: what a quick scrub goes by (videoSync.ts). */
  keyS?: number
}

export type DemuxedRecording = RawTelemetry & {
  video: ChapterVideo[]
  /** 3D speed (m/s) per fix — the desktop's `full_speed`, which its moving/start gates read. */
  speed3d: Float64Array
  /** The receiver's fix time, ms since the Unix epoch, 0 where the stream carries none. */
  gpsMs: Float64Array
  /** GYRO (rad/s) and GRAV (unit vector), raw element order, on the chained media clock — only
   *  when `readRecording` was asked for them; a stream the camera does not write is empty. */
  imu?: { gyro: ImuColumns; grav: ImuColumns; accl: ImuColumns; cori: QuatColumns }
}

/** CORI (WEB-36): the desktop's (N,5) [t, w, x, y, z] camera-orientation quaternion array. */
export interface QuatColumns { t: Float64Array; w: Float64Array; x: Float64Array; y: Float64Array; z: Float64Array }

/** One IMU stream as columns: the desktop's (N,4) [t, x, y, z] array (studio/ingest.py). */
export interface ImuColumns { t: Float64Array; x: Float64Array; y: Float64Array; z: Float64Array }

export interface ReadOptions {
  /** WEB-151: the names a chapter is looked for among before it is called missing (the desktop's folder listing: a HERO5's
   *  first chapter is a recording of its own there, and is not gone); default: the recording's own. */
  listed?: string[]
  /** Also decode GYRO + GRAV from the payloads already being read (the GPS-lag measurement's
   *  inputs, WEB-28): no extra I/O, a few ms of decoding. */
  imu?: boolean
}

/** WEB-152: a chapter whose tables say what cannot be. The reader is told that its telemetry could not be read. */
class ClaimError extends Error {}
/** No chapter is as long. */
const DAY_S = 86400;

async function readChapter(c: ChapterFile): Promise<{ video: ChapterVideo; durationS: number; table: GpmfTable | null }> {
  const moov = parseMoov(await readMoov(c.file));
  const table = gpmfTable(moov);
  // WEB-152: a few hundred bytes of tables can say "the whole file" a hundred thousand times over, and all of it would be held.
  if (table && table.sizes.reduce((a, b) => a + b, 0) > c.file.size) throw new ClaimError('its telemetry is larger than the file');
  // GetVideoDuration falls back to GetTotalDuration, a float in gpmf-parser.
  const v = videoInfo(moov, table ? Math.fround(table.durationS) : 0);
  // The g-meter's grid has 50 points to a second of it: a year of it, by a damaged clock, was 12 GB.
  if (table && ![v.durationS, table.spanIn[0] ?? 0, table.spanOut[table.n - 1] ?? 0].every((s) => Math.abs(s) <= DAY_S)) throw new ClaimError('its telemetry says it is days long');
  const video: ChapterVideo = { codec: v.codec, width: v.width, height: v.height, fps: v.fps, hasAudio: v.hasAudio, hasGpmf: !!table, ...(v.keyS ? { keyS: v.keyS } : {}) };
  return { video, durationS: v.durationS, table };
}

/** WEB-41: whether a chapter of the recording carries a GoPro metadata (gpmd) track: moovs only, a few hundred KB at most,
 *  and the first chapter's alone where it does (WEB-151: a first chapter cut short does not hide the good ones after it). */
export async function hasGpmfTrack(rec: Recording): Promise<boolean> {
  for (const c of rec.chapters) {
    try {
      if (gpmfTable(parseMoov(await readMoov(c.file)))) return true;
    } catch { /* not an MP4, cut short, or not readable: ask the next */ }
  }
  return false;
}

/** WEB-151: no chapter of the recording can be read; each one, in chapter order, with why. */
export class UnreadError extends Error {
  readonly chapters: [ChapterFile, SkipReason][]
  constructor(chapters: [ChapterFile, SkipReason][]) { super('no readable chapter'); this.chapters = chapters }
}

export async function readRecording(
  rec: Recording, onProgress?: (done: number, total: number) => void, opts: ReadOptions = {},
  /** WEB-151: chapters whose bytes stopped coming part-way (the card pulled out): read again without them. */
  lost = new Map<ChapterFile, SkipReason>(),
): Promise<DemuxedRecording> {
  const imuKeys: ImuKey[] = opts.imu ? ['GYRO', 'GRAV', 'ACCL', 'CORI'] : [];
  const done = new Array<number>(rec.chapters.length).fill(0);
  const total = new Array<number>(rec.chapters.length).fill(0);
  const report = () => onProgress?.(done.reduce((a, b) => a + b, 0), total.reduce((a, b) => a + b, 0));
  // Every moov first (small, and it fixes each chapter's place on the chained clock: chapter k
  // starts at the sum of the earlier chapters' VIDEO durations), then all payloads in parallel.
  // WEB-74, Session.load: a chapter that cannot be chained (its moov unreadable or cut, or no GoPro
  // metadata track) is SKIPPED with its reason while another carries telemetry; the rest chain as
  // if it were not in the drop. With none chainable, the recording fails (or plays video-only) as
  // before. A healthy recording takes exactly the path it always took.
  const tried = await Promise.all(rec.chapters.map((c) => lost.has(c) ? null : readChapter(c).catch((e: unknown) => { if (e instanceof ClaimError) lost.set(c, 'incomplete'); return null })));
  type Head = Awaited<ReturnType<typeof readChapter>>;
  let chapters = rec.chapters, heads = tried as Head[];
  let unread: [string, SkipReason][] | undefined;
  const some = tried.some((h) => h?.table);
  if (tried.some((h) => some ? !h?.table : !h)) {
    const bad = await Promise.all(rec.chapters.flatMap((c, k) => tried[k]?.table ? []
      : [Promise.resolve(lost.get(c) ?? refusalOf(c.file)).then((w) => [c, w] as [ChapterFile, SkipReason])]));
    if (!some) throw new UnreadError(bad);
    unread = bad.map(([c, w]) => [c.name, w]);
    chapters = rec.chapters.filter((_c, k) => tried[k]?.table);
    heads = heads.filter((h) => h?.table);
  }
  heads.forEach((h, k) => { total[k] = h.table?.n ?? 0 });
  const starts: number[] = [];
  let acc = 0;
  for (const h of heads) { starts.push(acc); acc += h.durationS }
  const gpss = await Promise.all(heads.map((h, k) => h.table
    ? readGpmf(chapters[k].file, h.table, (d, t) => { done[k] = d; total[k] = t; report() }, 16, starts[k], imuKeys)
      .catch((e: unknown) => { if (!(e instanceof DOMException)) throw e; lost.set(chapters[k], whyNot(e)); return null })
    : Promise.resolve(null)));
  if (chapters.some((c) => lost.has(c))) return readRecording(rec, onProgress, opts, lost);
  const reads = heads.map((h, k) => ({ ...h, gps: gpss[k] }));

  let n = 0;
  for (const r of reads) n += r.gps?.fixes.n ?? 0;
  const t = new Float64Array(n), mediaT = new Float64Array(n);
  const lat = new Float64Array(n), lon = new Float64Array(n), alt = new Float64Array(n);
  const speed = new Float64Array(n), speed3d = new Float64Array(n), gpsMs = new Float64Array(n);
  const dop = new Float32Array(n), fix = new Uint8Array(n);
  const k = reads.length;
  const chapterFirstIdx = new Uint32Array(k);
  const chapterMediaStartS = new Float64Array(k), chapterDurationS = new Float64Array(k);
  let kind: GpsKind = 'none', camera = '';
  let at = 0, start = 0;
  reads.forEach((r, c) => {
    chapterFirstIdx[c] = at;
    chapterMediaStartS[c] = start;
    chapterDurationS[c] = r.durationS;
    const g = r.gps;
    if (g) {
      const f = g.fixes;
      lat.set(f.lat.subarray(0, f.n), at); lon.set(f.lon.subarray(0, f.n), at);
      alt.set(f.alt.subarray(0, f.n), at);
      speed.set(f.speed2d.subarray(0, f.n), at); speed3d.set(f.speed3d.subarray(0, f.n), at);
      gpsMs.set(f.gpsMs.subarray(0, f.n), at);
      dop.set(f.dop.subarray(0, f.n), at); fix.set(f.fix.subarray(0, f.n), at);
      mediaT.set(f.mediaT.subarray(0, f.n), at);
      at += f.n;
      if (g.kind === 'GPS9' || (g.kind === 'GPS5' && kind === 'none')) kind = g.kind;
      if (!camera) camera = g.camera;
    }
    start += r.durationS;
  });
  let t0 = NaN;
  for (let i = 0; i < n; i++) if (gpsMs[i] > 0) { t0 = gpsMs[i]; break }
  for (let i = 0; i < n; i++) t[i] = gpsMs[i] > 0 ? (gpsMs[i] - t0) / 1000 : NaN;
  if (n === 0) kind = 'none';
  let imu: DemuxedRecording['imu'];
  if (opts.imu) {
    // Chapter k's samples shifted by the earlier chapters' video durations, AFTER they were laid
    // on the chapter's own span (SequentialGPSSource::ReadShifted).
    const gyro = new Vec3s(), grav = new Vec3s(), accl = new Vec3s(), cori = new Quats();
    reads.forEach((r, c) => {
      if (r.gps?.imu?.GYRO) gyro.append(r.gps.imu.GYRO, c ? starts[c] : 0);
      if (r.gps?.imu?.GRAV) grav.append(r.gps.imu.GRAV, c ? starts[c] : 0);
      if (r.gps?.imu?.ACCL) accl.append(r.gps.imu.ACCL, c ? starts[c] : 0);
      const q = r.gps?.imu?.CORI;
      if (q instanceof Quats) cori.appendQ(q, c ? starts[c] : 0);
    });
    imu = { gyro: gyro.trimmed(), grav: grav.trimmed(), accl: accl.trimmed(), cori: cori.trimmedQ() };
  }
  const dark = reads.flatMap(r => r.gps?.unlocked ?? []);
  const names = chapters.map(c => c.name), cut = names.filter((_, c) => (reads[c].gps?.hollow ?? 0) > HOLLOW);
  const gaps = gapJoins(names);
  // WEB-48: every chapter of the recording that is not among these, the leading ones included (a
  // drop that starts at chapter 2): the notice's input, as studio/chapters.py missing_chapters.
  // WEB-74: over every DROPPED name — a skipped chapter is in the drop, so it is never "missing"
  // (the desktop's folder listing has it too); its gap is a join of the chained names above.
  const all = rec.chapters.map(c => c.name);
  const absent = all.length ? missingChapters(all[0], opts.listed ?? all) : [];
  return {
    t, mediaT, lat, lon, alt, speed, dop, fix, chapterFirstIdx, chapterMediaStartS, chapterDurationS,
    camera, gps: kind, video: reads.map(r => r.video), speed3d, gpsMs,
    ...(imu ? { imu } : {}),
    ...(gaps.length ? { missingChapters: gaps } : {}),
    ...(absent.length ? { absentChapters: absent } : {}),
    // WEB-74: the chained chapters' names and GPMF lengths (GetTotalDuration, a float) for
    // ChapterMap.desynced_chapters, and the skipped ones with their reasons, in chapter order.
    chapterNames: names, chapterMetaS: Float64Array.from(heads, h => h.table ? Math.fround(h.table.durationS) : 0),
    ...(unread ? { unreadChapters: unread } : {}),
    ...(cut.length ? { cutChapters: cut } : {}),
    ...(dark.length ? { unlocked: dark } : {}),
  };
}
/** So many seconds of telemetry a camera itself may leave empty. */
const HOLLOW = 3;

/** WEB-158: whether a fix that would be timed is nowhere on the globe (a scale of nought, a turned bit). Asked only of a recording the
 *  core refused: then its telemetry is what is wrong, not the app. */
export const nowhere = (r: RawTelemetry): boolean => r.lat.some((v, i) => {
  const here = Number.isFinite(v) && Number.isFinite(r.lon[i]!)
  return here && !(Math.abs(v) <= 90 && Math.abs(r.lon[i]!) <= 180 && Number.isFinite(r.alt[i]!) && Number.isFinite(r.mediaT[i]!))
})

/** Convenience for one-off callers: group, then read the newest recording. */
export async function readFiles(files: ChapterFile[], onProgress?: (done: number, total: number) => void) {
  const recs = groupRecordings(files);
  return recs.length ? readRecording(recs[0], onProgress) : null;
}
