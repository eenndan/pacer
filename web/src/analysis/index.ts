// The lap pipeline (WEB-13): RawTelemetry in, Session out — the TypeScript port of the desktop's
// studio/load.py load_recording + the parts of session.py / bests.py / stats.py the MVP shows.
// Pure TypeScript over typed arrays and the WASM lap core: runs in a Worker and in Node.
//
//   raw fixes ─ quality gate ─ trim/clean ─ GPS9 true-clock axis ─ media-clock fit
//             ─ smoothing ─ core (points, origin, start line) ─ laps, validity, clean ─ summary
//
// THE TIME AXIS. Session.t, every Lap's startT/endT and timeS are on the desktop's telemetry axis:
// the GPS stamps' SPACING (gpsMs, else raw.t) re-anchored to the media clock at the start of each
// contiguous run of sane 0.02-0.40 s steps (load._gps9_times). A GPS5 camera never forms a run and
// stays on raw.mediaT. Session.mediaT and startMediaT/endMediaT map that axis to the picture through
// the fitted affine media clock (media_clock.fit), minus the GPS lag when the caller passes one.

import { bare } from './beside'
import { measuredG, OWN_G, type LoggerG } from './loggerG'
import { desyncedChapters, desyncNotice, skippedNotice } from './unread'
import { brakeTimeOn, sessionChannels, type SessionChannels } from './channels'
import type { Lap, RawTelemetry, Session } from '../contracts'
import type { Core, Line } from '../core/index'
import { fit, toMedia, toTelemetry, withGpsLag, type MediaClock } from './clock'
import { pyFixed, type SegmentBests } from './ideal'
import type { IdealSeg } from './idealCurve'
import { coachingField, idealField, idealOf, opportunitiesOf, type Opportunities } from './coaching'
import { brakeDirections, brakeOnsetRows, brakePairs, type BrakeDetail, type BrakeDirection, type BrakeRows } from './brakePoints'
import { sessionCorners } from './corners'
import { phaseReport } from './levers'
import type { CornerTip } from '../contracts'
import { brakeRowsTable, coastRows, gripCells, coastTable, cornerGrid, cornerMatrix, gridCols, cornerRows, cornersNote, perLapRows, straightsNote, straightsTable, type CornerRow, type StraightStat } from './statsTables'
import { classifyLaps, type Exclusion, hasGap, lapClosure, lapDropoutKinds, lapHasDropout, MAX_LAP_TURN_DEG, missingFixSteps } from './laps'
import { lagOf, pathReference, rotationInputs, yawRateSeries, type Imu, type LagMeasure, type RotationInputs } from './lag'
import { crossCheck, type RotationCheck } from './rotation'
import { RULES } from './rules'
import { near, packYaw, unpackYaw, type Kept } from './retime'
import { axisRefusal, computeGMeter, coverageRefusal, sourceNote, type CrossCheck, type GMeter, type QuatColumns } from './gmeter'
import { buildStrip, lapDropoutSpans, noFixShare, qualityBar, stripRow, type Strip } from './quality'
import { autoMarks } from './marks'
import { clean, gateQuality, gps9Times, smoothTrack, usedGps9, type Fixes } from './signal'
import { censusOf, degraded as timingDegraded, detail as timingDetail, judge, noLapsBody } from './timing'
import { bestRollingLap, exclusionSummary, paceTable, trustRows, trustTips } from './statsPace'
import { statsTiles } from './statsTiles'
import { bestCandidates, summarize } from './stats'
import { steady, type Steady } from './steady'
import { sectorTables, suggestSectors, type SectorLine, type SectorTables } from './sectors'
import { quickestCorners, withClips } from './quickest'
import { stintTable } from './statsStints'
import { momentsView, withScales } from './statsMoments'
import { AFTER_LEFT_OUT, AFTER_TOO_BRIEF, passClip, slowLapNotes, trustLines } from './slowLaps'
import { idealSection } from './statsIdeal'
import { better, dark, held, leaps, open } from './sky'
import { type Shape, offBy, shapeOf } from '../social/layouts'
import { detectTrack, fitStartLine, latLonLines, placeUnknownStartLine, seedLine, tracksAt, withSaved, type TrackSeed } from './track'

export type AnalysisErrorCode = 'no-gps' | 'not-gopro' | 'read-failed' | 'never-moved'

export class AnalysisError extends Error {
  readonly code: AnalysisErrorCode
  constructor(code: AnalysisErrorCode, message: string) {
    super(message)
    this.name = 'AnalysisError'
    this.code = code
  }
}

/** What web/src/demux's readRecording adds to RawTelemetry; both optional here. */
export interface RawExtras {
  speed3d?: Float64Array  // m/s, the 3D speed: the desktop's full_speed (gates, start, speed trace)
  gpsMs?: Float64Array    // the raw fix stamps, ms; 0 = unstamped
  imu?: Imu & { cori?: QuatColumns }   // GYRO + GRAV (the GPS lag), ACCL + GRAV + CORI (the g-meter)
  loggerG?: LoggerG   // WEB-285: what another logger's own sensor measured
}

export interface AnalyzeOptions {
  /** SRV-96: told of the laps as soon as they are cut and nothing changes them any more: the corners' figures, the advice and the rest of the page are as long again in the making. */
  onLaps?: (s: Pick<Session, 'laps' | 'summary' | 'track' | 'timing'>) => void
  /** The GPS stamps' latency behind the picture, s. Omitted: measured from `raw.imu` as the
   *  desktop does (./lag.ts), else 0. */
  gpsLagS?: number
  /** WEB-154: no IMU, but what the session's own scan measured with it: nothing of it is measured again. */
  kept?: { imu?: Kept; g?: Session['g']; thetaB?: number }
  /** WEB-36: leave the g-meter to `analysis.late()`, run after the session is posted. */
  deferG?: boolean
  /** SRV-100: Session.out. */
  out?: readonly number[] | undefined
  /** SRV-103: today, ms: a camera's clock that is past it is wrong, and by it no recording would be driven after this one for a year. */
  now?: number
  /** WEB-172: the tracks the user saved: known as the built-in ones are. */
  tracks?: readonly TrackSeed[]
  /** WEB-172: a Session that was opened before is told where its line was put then, and by which track: the track may have been saved,
   *  renamed or deleted since. */
  home?: { name: string | null; line: Line; /** What was found of the track that lies there (Session.track). */ unlike?: string; unpassed?: string } | undefined
}

/** What `analysis.late()` adds to the posted Session: `g`, and — only when the meter refused the
 *  accelerometer — the brake / coast channels, coaching and BRAKING re-derived on the GPS grid (a key present with `undefined` means the field is now absent). */
export type LatePatch = Partial<Pick<Session, 'g' | 'brake' | 'coast' | 'coaching' | 'stats' | 'thetaB' | 'kept'>>

/** The early path's grid: the ACCL stamps wherever the g-meter could use the IMU at all
 *  (gmeter.compute's have_imu). Either refusal — the axis check, the cross-check — is left to
 *  `late`, which re-derives the channels on the GPS grid then (an axis check here cost ~10 % of the
 *  first lap on a 4 GB chapter, for a verdict almost every recording passes). */
function provisionalAccl(raw: RawTelemetry & RawExtras): boolean {
  const i = raw.imu
  return !!i?.accl && !!i.grav && !!i.cori && i.accl.t.length > 10 && i.grav.t.length > 4 && i.cori.t.length > 4
}

export interface Analysis {
  clock: MediaClock
  /** The gyro measurement behind clock.gpsLag; null when not measured (no IMU, or refused). */
  lag: LagMeasure | null
  reasons: Map<number, Exclusion>  // keyed by Lap.n
  /** WEB-32: the whole coaching ranking behind Session.coaching (which keeps three rows). */
  opportunities: Opportunities | null
  /** WEB-33: the brake threshold and every valid lap's brake / coast channels. */
  channels: SessionChannels | null
  /** WEB-43: the ideal lap's whole partition (per-segment bests and donors) behind Session.ideal. */
  segmentBests: SegmentBests | null
  /** WEB-34: every tested corner's braking direction (Session.coaching_brake_direction), by cid. */
  brakes: Map<number, BrakeDirection>
  /** WEB-34: the onsets it ranked (Session._brake_rows_by_lap), by lap id. */
  brakeRows: BrakeRows
  /** WEB-36: the whole g-meter (axis check, cross-check) behind Session.g; null with no GPS g, or
   *  when deferred (`late`). */
  gmeter: GMeter | null
  /** WEB-36: with `deferG`, the g-meter and what it changes; call once (it frees the lap core). */
  late?: () => LatePatch
  /** WEB-53: sector timing and the SECTORS / SPLITS tables for lines in the session's local metres
   *  (./sectors.ts); it reads only the lap columns already memoized. WEB-54: called by a
   *  sectors-only worker (worker/scan.worker.ts) after an Add sector click, never before a lap. */
  sectors?: (lines: readonly SectorLine[]) => SectorTables
  /** WEB-54: Session.suggest_sectors(count) — the evenly spaced lines Add sector places. */
  suggestSectors?: (count: number) => SectorLine[]
  /** WEB-73: the rotation cross-check behind DATA TRUST's row (null: no gyro channel or no check);
   *  computed with PACE and DATA TRUST, so with the late message when deferred. */
  rotation?: () => RotationCheck | null
  /** WEB-154: Session.set_timing_lines — the laps cut by this start/finish line instead, and all that comes of them, on the
   *  same fixes, clock and measurements (`confirmed`: the user placed it). For a held analysis: it frees nothing. */
  recut: (line: Line, confirmed: boolean, /** Session.out from now on; absent: as it is. */ out?: readonly number[]) => { session: Session; analysis: Analysis }
  /** SRV-35: the crossings with the receiver's drift taken out (./steady.ts); null: too few laps. About a
   *  second for an hour, so asked for once the page can be used. */
  steady: () => Steady | null
  /** WEB-172: these lines as a track to be known by (track_db.make_entry over Session.track_location and timing_lines_latlon). */
  asTrack: (start: Line, sectors: readonly Line[]) => Omit<TrackSeed, 'name'>
  /** WEB-179: the way back (Session.apply_timing_lines_latlon). */
  toLocal: (lines: readonly TrackSeed['start'][]) => Line[]
}

function noGps(raw: RawTelemetry): AnalysisError {
  // "Camera" is the generic device name (DVNM) some files carry, not a model: say "this camera".
  const cam = raw.camera && raw.camera !== 'Camera' ? raw.camera : 'this camera'
  return new AnalysisError('no-gps',
    `No GPS in this recording (${cam}), so no lap can be timed; the video still plays.`)
}

/** WEB-41: every surviving fix at one point (or only one fix): no start line can be placed and no
 *  lap exists. The view shows the video with this line, not the core's "zero-length line". */
export const NEVER_MOVED = 'The kart never moved in this recording, so there are no laps.'

function neverMoved(f: Fixes): boolean {
  for (let i = 1; i < f.lat.length; i++) if (f.lat[i] !== f.lat[0] || f.lon[i] !== f.lon[0]) return false
  return true
}

/** studio/chapters.py missing_notice, on one line: where the recording starts when its first
 *  chapters are not there, and that it jumps across a missing middle one. "Not in the folder"
 *  reads "not among these files": a drop names files, not a folder. Ends in a full stop like the
 *  other notices. Null when nothing is missing. */
export function missingChapterLine(missing: [number, string][]): string | null {
  let lead = 0
  while (lead < missing.length && missing[lead][0] === lead + 1) lead++
  const first = missing.slice(0, lead), gaps = missing.slice(lead)
  const numbers = (m: [number, string][]) => {
    const n = m.map(([k]) => String(k))
    return n.length === 1 ? `chapter ${n[0]}` : `chapters ${n.slice(0, -1).join(', ')} and ${n.at(-1)}`
  }
  // _MAX_NAMED_SKIPS = 3: the line stays one line however many are gone.
  const files = (m: [number, string][]) =>
    m.slice(0, 3).map(([, f]) => f).join(', ') + (m.length > 3 ? `, +${m.length - 3} more` : '')
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1)
  if (first.length && gaps.length) {
    return `This recording starts at chapter ${lead + 1} and skips ${numbers(gaps)} (${files(missing)} ` +
      `are not among these files): a lap timed across ${gaps.length === 1 ? 'the gap' : 'a gap'} is wrong.`
  }
  if (first.length) {
    return `This recording starts at chapter ${lead + 1}: ${numbers(first)} (${files(first)}) ` +
      `${lead === 1 ? 'is' : 'are'} not among these files, so the first minutes are missing.`
  }
  if (gaps.length) {
    const [verb, it, gap] = gaps.length === 1 ? ['is', 'it', 'the gap'] : ['are', 'them', 'a gap']
    return `${cap(numbers(gaps))} (${files(gaps)}) ${verb} not among these files, so the recording ` +
      `jumps across ${it} and a lap timed across ${gap} is wrong.`
  }
  return null
}

function fixesOf(raw: RawTelemetry & RawExtras): Fixes {
  const n = raw.lat.length
  const ms = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    if (raw.gpsMs) ms[i] = raw.gpsMs[i] > 0 ? raw.gpsMs[i] : NaN
    else ms[i] = Number.isFinite(raw.t[i]) ? raw.t[i] * 1000 : NaN
  }
  return {
    ms, naive: raw.mediaT, lat: raw.lat, lon: raw.lon, alt: raw.alt,
    speed3d: raw.speed3d ?? raw.speed, speed2d: raw.speed, dop: raw.dop, fix: raw.fix,
  }
}

/** Sixty days: a recording's clock comes from the satellites, and the one of the computer may be the one that is behind. By a day and a half every good recording on such a computer had no day, and stood beside no last time. And before the first GoPro with GPS
 *  (2016) a receiver has lost count of its weeks. */
const AHEAD_MS = 60 * 864e5, FIRST_MS = Date.UTC(2016, 0)
/** SRV-103: a usual lap is the middle one of those that are like the best, `like`, where the day changed (alike.ts); null: of all. */
function usualOf(like: readonly number[] | null, out: readonly Lap[]): Session['summary'] {
  const all = summarize(out), of = like && summarize(out.filter((l) => like.includes(l.n - 1)))
  return of ? { ...all, spreadS: of.spreadS, sigmaS: of.sigmaS } : all
}
/** Between two fixes of a lap, s: past it the way between them is not known. */
const GAP_S = 1

/** Run the whole pipeline; also returns what the Session has no field for. */
export function analyzeDetailed(raw: RawTelemetry & RawExtras, core: Core,
  meta: { key: string; name: string; bytes: number }, opts: AnalyzeOptions = {}):
  { session: Session; analysis: Analysis } {
  raw = bare(raw)   // SRV-41: a film beside another logger's file changes none of its laps
  if (raw.gps === 'none' || raw.lat.length === 0) throw noGps(raw)
  // SRV-100: a place that is told on while the kart drives on is no fix (sky.ts).
  const stuck = raw.logger ? null : held(fixesOf(raw))
  if (stuck) raw = { ...raw, fix: stuck }
  const fr = fixesOf(raw)
  // WEB-68: the gate's census of the moving raw fixes, before it drops them (load_recording's)
  const census = censusOf(fr)
  // WEB-71: the per-second quality strip, on the raw fixes and the video's length (load_recording's)
  let span = 0
  for (const d of raw.chapterDurationS) span += d
  const strip = buildStrip(fr, span)
  let f = gateQuality(fr)
  f = clean(f, core)
  if (f.lat.length === 0) throw noGps(raw)
  if (neverMoved(f)) throw new AnalysisError('never-moved', NEVER_MOVED)

  const times = gps9Times(f.ms, f.naive)
  // WEB-64: the first and last kept fix's wall clock (Session._wall_clock_ms; 0 = unstamped)
  const stamped = f.ms[0] || 0, wrong = !!opts.now && !!stamped && (stamped > opts.now + AHEAD_MS || (!raw.logger && stamped < FIRST_MS))
  const wallMs: [number, number] = wrong || (raw.logger && !raw.gpsMs) ? [0, 0] : [stamped, f.ms[f.ms.length - 1] || 0]
  // WEB-285: another logger's clock was held against no truth, so its laps ask for what an estimated clock's do.
  const estimated = !!raw.logger || !usedGps9(f.ms)
  const fitted = fit(times, f.naive)
  let clock = withGpsLag(fitted, opts.gpsLagS)
  let lag: LagMeasure | null = null
  let rotIn: RotationInputs | null = null   // WEB-73: kept for the rotation cross-check (late)
  const keptNaive = f.naive, asFiled = f
  const made = raw.logger ? [] : leaps(f, times, [...raw.chapterMediaStartS]), roof = dark(times, made)   // before the filter, which draws a leap out
  f = smoothTrack(f, times)

  // The IMU columns stay in the worker: the Session carries the raw GPS only.
  const { imu: _imu, loggerG: _g, ...rawNoImu } = raw
  const laps = core.createLaps()
  let disposeLaps = true
  try {
    let hand: readonly number[] = opts.out ?? []
    const again = (line: Line, confirmed: boolean, out = hand) => { hand = out; laps.setLines(line); return cut(line, confirmed) }
    laps.setPoints({ lat: f.lat, lon: f.lon, alt: f.alt, fullSpeed: f.speed3d, t: times,
      groundSpeed: f.speed2d })
    const origin = laps.centreOrigin()
    laps.setOrigin(origin)
    let seed: Pick<TrackSeed, 'name' | 'sectors'> | null = opts.home?.name ? { name: opts.home.name } : null, unlike = opts.home?.unlike, unpassed = opts.home?.unpassed
    /** The outlines of the quickest laps by the lines as they are now, of those that GPS followed all the way: over a gap the lap went straight on, and is of another shape. */
    const outlines = (most = 3): Shape[] => {
      const all: Shape[] = []
      for (const i of [...classifyLaps(laps).valid].sort((a, b) => laps.lap(a).timeS - laps.lap(b).timeS)) {
        const c = laps.lapColumns(i), m = c.x.length
        if (m <= 8 || c.t.some((t, k) => k > 0 && t - c.t[k - 1]! > GAP_S)) continue
        if (all.push(shapeOf({ lengthM: laps.lap(i).distanceM, x: Array.from(c.x), y: Array.from(c.y) })) >= most) break
      }
      return all
    }
    /** How far this drive is from a saved track: any of its laps will do. null: it has none whole by the lines there are, and that says nothing. */
    const off = (t: TrackSeed): number | null => { const all = outlines(); return all.length ? Math.min(...all.map((o) => offBy(t.shape!, o))) : null }
    const steps = missingFixSteps(times)
    /** It begins or ends in one of these stretches. */
    const within = (t: Float64Array, of: readonly [number, number][]): boolean => of.some(([a, b]) => [t[0]!, t[t.length - 1]!].some((x) => x > a && x < b))
    /** A hole lies at one of its crossings, or near it: its time may be right, but of several another is surer. */
    const unsure = (t: Float64Array): boolean => lapDropoutKinds(t, steps)[0] || within(t, made) || within(t, roof)
    let line: Line
    try {
      if (opts.home) laps.setLines(line = opts.home.line)
      else {
        // SRV-100: a saved track by its lap's shape, not by its place alone. One without a shape is known as ever.
        const guess = (): Line => { const { x, y } = core.csLocal(origin, f.lat, f.lon, f.alt); return placeUnknownStartLine(laps, x, y, open(f.speed3d, times, roof)) }
        const fitted = (t: TrackSeed): Line => fitStartLine(laps, seedLine(core, origin, t)), { shaped, bare } = tracksAt(origin.lat, origin.lon, withSaved(opts.tracks ?? []))
        let by = shaped.map((t) => { fitted(t); return { t, m: off(t) } })
        // Not once round by a track's own line: by any line then. And where there is no whole lap at all, the place is all that is known of it.
        if (by.some((x) => x.m === null)) { guess(); by = by.map((x) => ({ ...x, m: x.m ?? off(x.t) })) }
        const is = by.length && by.every((x) => x.m === null) ? detectTrack(origin.lat, origin.lon, [...shaped, ...(bare ? [bare] : [])]) : by.filter((x) => x.m !== Infinity).sort((a, b) => (a.m ?? 1e9) - (b.m ?? 1e9))[0]?.t ?? bare
        if (is) {
          seed = is; line = fitted(is)
          // A line that GPS never caught, or that is another layout's: another counts the laps, and none of them is of that track's times.
          const caught = (): number[] => classifyLaps(laps).valid.filter((i) => !within(laps.lapColumns(i).t, made)), had = caught(), now = had.length
          if (had.reduce((s, i) => s + laps.lap(i).timeS, 0) < (times[times.length - 1]! - times[0]!) / 2) { const own = guess(); if (better(caught().length, now)) { unpassed = is.name; seed = null; line = own } else line = fitted(is) }
        } else { unlike = shaped[0]?.name; line = guess() }
      }
    } catch (e) {
      // Fixes that differ only in the last bits (a kart parked with the camera on): the line
      // placement finds no direction of travel. The same sentence as identical fixes.
      if (e instanceof Error && /zero-length line/.test(e.message)) throw new AnalysisError('never-moved', NEVER_MOVED)
      throw e
    }

    const fitted0 = line
    let drawn: Shape | undefined   // taken as the laps are cut: they may be let go of before a track is saved
    const asTrack: Analysis['asTrack'] = (start, sectors) => {
      let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity]
      for (let i = 0; i < f.lat.length; i++) { a = Math.min(a, f.lat[i]); b = Math.min(b, f.lon[i]); c = Math.max(c, f.lat[i]); d = Math.max(d, f.lon[i]) }
      const [first, ...rest] = latLonLines(core, origin, [start, ...sectors])
      return { centroid: [origin.lat, origin.lon], bbox: [a, b, c, d], start: first, sectors: rest, ...(drawn ? { shape: drawn } : {}) }
    }
    const toLocal: Analysis['toLocal'] = (ls) => ls.map((l) => seedLine(core, origin, { name: '', centroid: [0, 0], start: l }))
    return cut(line)
    function cut(line: Line, confirmed?: boolean): { session: Session; analysis: Analysis } {
    const recut = confirmed !== undefined, kept = opts.kept
    drawn = outlines(1)[0]
    const provisional = !(confirmed || (seed && near(line, fitted0)))
    const cols = laps.trackColumns()
    const info = laps.laps()
    const { valid, reasons } = classifyLaps(laps, hand)
    const validSet = new Set(valid)
    // WEB-41, Session.chapter_gap_notes: a valid lap holding a join across a missing chapter is
    // short by that chapter. The join sits at the next chapter's media start, on the telemetry
    // axis through the STAMP map (the fitted clock, no GPS lag).
    const joins = (raw.missingChapters ?? []).map((g) => toTelemetry(fitted, raw.chapterMediaStartS[g.k] ?? NaN))
    const gapLaps = new Set(valid.filter((i) => joins.some((tj) => info[i].startT < tj && tj < info[i].endT)))
    // WEB-30: dropout, the corridor (off the line), the best lap they leave, the corners — over
    // the laps a chapter gap leaves, so the reference lap is never one timed across a gap.
    const sc = sessionCorners(valid.filter((i) => !gapLaps.has(i)), (i) => laps.lapColumns(i), (i) => info[i].timeS,
      (t) => lapHasDropout(t, steps) || within(t, made), hasGap,
      Array.from({ length: Math.max(0, info.length - 1) }, (_, i) => i), unsure, (t) => within(t, made))
    // WEB-61: the laps a reader could expect counted (Session.valid_lap_ids ∪ excluded_lap_ids, the
    // excluded ones closed), which Quickest passes reports "not counted" when no grid row has them.
    const expectedLaps = [...new Set([...valid, ...[...reasons.keys()].filter((i) => i + 1 < info.length)])]
    const out: Lap[] = []
    // Per lap: the two crossing chords and speeds the track columns lack (./delta.ts rebuilds
    // lapColumns from them): [startChord, finishChord, startSpeed, finishSpeed].
    const lapEdges = new Float64Array(4 * Math.max(0, info.length - 1))
    // Every piece but the last: the segmenter opens one at each crossing, and the one opened at
    // the final crossing never closes (_signal.closed_lap_ids).
    for (let i = 0; i + 1 < info.length; i++) {
      const L = info[i]
      const v = validSet.has(i)
      const lc = laps.lapColumns(i)
      const m = lc.dist.length
      lapEdges.set([lc.dist[1], lc.dist[m - 1] - lc.dist[m - 2],
        lc.fullSpeed[0], lc.fullSpeed[m - 1]], 4 * i)
      const off = sc.offLine.has(i), drop = sc.dropout.has(i), gapped = gapLaps.has(i)
      const lap: Lap = {
        n: i + 1, startT: L.startT, endT: L.endT, timeS: L.timeS,
        startMediaT: 0, endMediaT: 0,   // below, by the clock with the lag
        startIdx: L.startIdx, endIdx: L.endIdx, distanceM: L.distanceM,
        valid: v, clean: v && !drop && !off && !gapped,
      }
      // Session.lap_warnings: the chapter gap wins (it says why the time is wrong), then the
      // off-line sentence over the dropout one.
      if (v && (gapped || off || drop)) lap.excludedBy = gapped ? 'missing-chapter' : off ? 'off-line' : 'dropout'
      if (reasons.get(i) === 'hand') lap.hand = true
      if (reasons.get(i) === 'way') lap.back = true
      if (off || (drop && within(lc.t, made))) lap.offLine = true   // nor is one the best whose start or end the receiver made up
      if (drop && unsure(lc.t)) lap.unsure = true
      const cs = sc.corners?.stats.get(i)
      if (cs) lap.corners = cs
      const wp = sc.corners?.warps.get(i)
      if (wp) lap.warpToBest = { best: wp[0], lap: wp[1] }
      out.push(lap)
    }
    // WEB-68: the GPS timing quality (load_recording's verdict over the timed laps, then
    // Session.timing_quality's vote of the valid ⚠ dropout laps, chapter-gap laps not voting)
    const kinds = [...sc.dropout].map((i) => lapDropoutKinds(sc.cols(i).t, steps))
    const timing = judge(census, keptNaive, times, info.length >= 2 ? [info[0].startT, info[info.length - 1].startT] : null,
      estimated, { flagged: kinds.length, laps: valid.length, atLine: kinds.filter((k) => k[0]).length, inside: kinds.filter((k) => k[1]).length })
    if (raw.logger) timing.logger = true
    const summary = usualOf(sc.changes.length ? sc.clean : null, out), track: Session['track'] = { name: seed ? seed.name : null, provisional, ...(unlike ? { unlike } : {}), ...(unpassed ? { unpassed } : {}), line: [line[0], line[1], line[2], line[3]],
      ...(!recut && seed?.sectors?.length ? { sectors: seed.sectors.map((l) => seedLine(core, origin, { name: '', centroid: [0, 0], start: l }) as [number, number, number, number]) } : {}),
      ...(recut ? { fitted: [fitted0[0], fitted0[1], fitted0[2], fitted0[3]], confirmed } : {}) }
    if (!recut) opts.onLaps?.({ laps: out, summary, track, timing })
    // After the laps, which hang on none of it (SRV-96): where in the film they are.
    if (recut) rotIn = null
    else if (kept) lag = kept.imu?.lag ?? null
    else if (opts.gpsLagS === undefined && raw.imu) {
      // Session._build_rotation + _install_gps_lag: measured on the pure two-clock map, over the
      // valid laps; a refusal (or a lag past 1 s, withGpsLag) keeps the map uncorrected.
      rotIn = rotationInputs(raw.imu, valid.map((i) => laps.lapColumns(i)))
      lag = rotIn && lagOf(rotIn, (t) => toMedia(fitted, t))
      clock = withGpsLag(fitted, lag?.lagS)
    }
    for (const l of out) { l.startMediaT = toMedia(clock, l.startT); l.endMediaT = toMedia(clock, l.endT) }
    const mediaT = new Float64Array(cols.t.length)
    for (let i = 0; i < mediaT.length; i++) mediaT[i] = toMedia(clock, cols.t[i])
    const session: Session = {
      key: meta.key, name: meta.name, bytes: meta.bytes, rules: RULES,
      t: cols.t, mediaT, x: cols.x, y: cols.y, dist: cols.dist, speed: cols.fullSpeed,
      laps: out, ...(hand.length ? { out: [...hand] } : {}),
      track,
      summary,
      ...(sc.changes.length ? { days: { changes: sc.changes, of: sc.clean.map((i) => i + 1), rest: sc.kinds.filter((k) => !sc.clean.includes(k[0]!)).map((k) => k.map((i) => i + 1)) } } : {}), ...(sc.dim ? { holed: sc.dim } : {}), ...(wrong ? { wrongClock: stamped } : {}),
      raw: rawNoImu,
      lapEdges,
      // WEB-60: the altitude the core's points carry (smoothTrack's), index-aligned with t.
      alt: f.alt,
      timing,
    }
    if (clock.gpsLag !== 0) session.gpsLagS = clock.gpsLag
    // WEB-68: the Stats page's no-laps prose (no_laps_body_for), where it shows: no valid lap
    if (!valid.length) {
      const left = new Map([...reasons].filter(([i]) => i + 1 < info.length))
      session.noLaps = noLapsBody(timing, !provisional, info.length, exclusionSummary(left),
        [...left.values()].includes('open'), confirmed)
    }
    // WEB-48: the leading chapters too (a drop that starts at chapter 2), in the desktop's words.
    const missingLine = missingChapterLine(raw.absentChapters ?? [])
    // WEB-74: the chapters the scan skipped and the desynced ones, in the desktop's status-line
    // clauses (chapters.skipped_notice / desync_notice, in its order, each with a full stop), and
    // the two DATA TRUST rows' inputs.
    const skipped = raw.unreadChapters ?? [], loadedNames = raw.chapterNames ?? []
    const desynced = raw.chapterMetaS ? desyncedChapters({ names: loadedNames, durationS: raw.chapterDurationS, metaS: raw.chapterMetaS }) : []
    const said = [skippedNotice(skipped.map(([n]) => n), new Map(skipped), loadedNames), desyncNotice(desynced)]
      .flatMap((c) => c ? [`${c}.`] : [])
    if (missingLine) said.push(missingLine)
    if (said.length) session.notice = said.join(' ')
    const chapterTrust = skipped.length || desynced.length ? { skipped, loaded: loadedNames, desynced: desynced.length } : null
    // WEB-33: the brake / coast channels (Session.driving) over the valid laps, laid onto the
    // track samples for the speed chart's bands.
    // WEB-36: the g-meter (Session._build_gmeter): the IMU joined BY LABEL to the trace, one fit per
    // chapter; its grid is the one the brake threshold is measured on (the ACCL stamps, or the
    // trace's own when the accelerometer is refused or absent). With `deferG` it is computed AFTER
    // the session is posted (analysis.late): the threshold then starts on the ACCL grid wherever an
    // IMU exists and is re-derived in `late` only when the meter refuses it — the final Session is
    // the same either way (gmeter_check.ts proves it).
    let cRows: CornerRow[] = [], sRep: StraightStat[] = []
    if (sc.corners && sc.best !== null) {
      session.corners = { refLapN: sc.best + 1, refDistM: sc.corners.totalRef,
        list: sc.corners.list.map((c, k) => ({ n: c.cid, startDist: c.enter, apexDist: c.apex,
          endDist: c.exit, direction: c.direction > 0 ? 'left' as const : 'right' as const,
          turnDeg: c.turnDeg, x: sc.corners!.apexXY[k][0], y: sc.corners!.apexXY[k][1] })) }
      // WEB-36: the Stats page's CORNERS table, its cells as the desktop prints them.
      const rows = cRows = cornerRows(sc)
      if (rows.length) session.stats = { corners: rows.map((r) => ({ n: r.cid, direction: r.direction, cells: r.cells, mph: r.mph, marked: r.marked })) }
      // WEB-38: CORNERS BY LAP, the laps × corners grid.
      const matrix = cornerMatrix(sc)
      const byLap = cornerGrid(sc, (i) => info[i].timeS, !provisional, matrix,
        // WEB-61: the note's left-out laps — ⊘ excluded (closed) and each ⚠ lap's kind
        { excluded: expectedLaps.length - valid.length, kinds: out.flatMap((l) => l.valid && l.excludedBy && !sc.clean.includes(l.n - 1) ? [l.excludedBy] : []) })
      if (byLap) session.stats = { corners: session.stats?.corners ?? [], byLap }
      // WEB-61: Corners ▸ Quickest passes, off the same grid (its sector rows come with the sector tables).
      const quickest = { corners: withClips(quickestCorners(matrix, session.corners.list.map((c) => ({ cid: c.n, direction: c.direction })),
        expectedLaps, estimated, !provisional), (lap, cid) => passClip(sc.corners!, sc.cols, lap, cid)), counted: sc.clean.length }
      session.stats = { ...session.stats, corners: session.stats?.corners ?? [], quickest }
      // WEB-39: STRAIGHTS, the partition's even segments.
      const st = straightsTable(sc)
      if (st) {
        const { report, ...straights } = st
        sRep = report
        session.stats = { ...session.stats, corners: session.stats?.corners ?? [], straights }
      }
    }
    let segmentBests: SegmentBests | null = null
    if (sc.corners && sc.best !== null && !sc.dim) {   // under a bridge a part of it is of nobody's lap (SRV-103)
      // WEB-32: the ideal lap, off the corner partition.
      const ideal = idealField(segmentBests = idealOf(sc), info[sc.best].timeS)
      if (ideal) session.ideal = ideal
    }
    // The columns `derive` and `late` read; with `deferG`, copies (the posted Session's buffers are
    // transferred away from the worker before `late` runs).
    let C = { t: cols.t, x: cols.x, y: cols.y, fullSpeed: cols.fullSpeed, starts: raw.chapterMediaStartS }
    /** The brake / coast channels and everything read off them, onto `into`. */
    const derive = (acclGrid: boolean, into: Partial<Session>) => {
      const channels = sessionChannels(sc, valid, C.t, C.fullSpeed, acclGrid ? raw.imu?.accl : undefined, kept?.thetaB)
      if (channels) {
        const brake = new Uint8Array(C.t.length), coast = new Uint8Array(C.t.length)
        for (const [id, ch] of channels.laps) {
          const L = info[id], t0 = sc.cols(id).t[0], e = sc.arrays(id).elapsed
          for (let j = L.startIdx; j < L.endIdx && j < C.t.length; j++) {   // raw fixes [startIdx, endIdx)
            const x = C.t[j] - t0
            if (ch.events.some((ev) => x >= ev.onsetTime - 1e-9 && x <= ev.onsetTime + ev.duration + 1e-9)) brake[j] = 1
            if (ch.coasts.some((c) => x >= e[c.i0] - 1e-9 && x <= e[c.i1] + 1e-9)) coast[j] = 1
          }
        }
        into.brake = brake
        into.coast = coast
        into.thetaB = channels.thetaB
      }
      let opportunities: Opportunities | null = null
      let brakes: Map<number, BrakeDirection> = new Map()
      let brakeRows: BrakeRows = []
      if (sc.corners && sc.best !== null) {
        const opps = opportunities = opportunitiesOf(sc, channels)
        // WEB-34: the braking-direction test over the same laps' brake onsets.
        const detail: BrakeDetail = new Map()
        brakeRows = brakeOnsetRows(sc, channels, detail)
        brakes = brakeDirections(brakePairs(sc, brakeRows))
        if (opps && sc.corners.list.length) into.coaching = coachingField(opps, valid.length, sc.dropout.size, brakes)
        // WEB-36: the Stats page's BRAKING table, beside CORNERS.
        const braking = brakeRowsTable(sc.corners.list.map((c) => c.cid), brakeRows, detail)
        // WEB-39: COASTING, off the same channels' coast spans.
        const cr = coastRows(sc, channels)
        const coasting = cr ? coastTable(sc.corners.list.map((c) => c.cid), cr) : null
        // WEB-51: the note under CORNERS (it quotes the Coaching ranking and the ideal lap's gap).
        const cornersNoteText = cornersNote(cRows, opps, session.ideal?.gapMs ?? null)
        // ...and under STRAIGHTS (it quotes the Coaching lead and the IDEAL LAP's give-backs).
        const straights = session.stats?.straights
        const sNote = (mph: boolean) => straightsNote(sRep, segmentBests, sc.best, opps, estimated, mph)
        if (braking.length || coasting || session.stats) into.stats = { ...session.stats, corners: session.stats?.corners ?? [],
          ...(braking.length ? { braking } : {}), coasting: coasting ?? undefined,
          ...(cornersNoteText ? { cornersNote: cornersNoteText } : {}),
          ...(straights && sNote(false) ? { straights: { ...straights, note: sNote(false), mph: { ...straights.mph!, note: sNote(true) } } } : {}) }
      }
      return { channels, opportunities, brakes, brakeRows }
    }
    const gField = (gm: GMeter | null): Session['g'] | undefined => {
      if (!gm || !gm.times.length) return undefined
      const refusal = axisRefusal(gm.axis), notShown = coverageRefusal(gm.coverage)
      // WEB-71: central_view hands the toggle `refusal or coverage.refusal()`
      const own = raw.loggerG && measuredG(raw.loggerG, gm.times, gm.lat)
      if (own) return { t: gm.times, lat: own, long: gm.longGps ?? gm.long, source: gm.source, note: OWN_G }
      return { t: gm.times, lat: gm.lat, long: gm.longGps ?? gm.long, source: gm.source,
        ...(refusal ? { refusal } : {}), ...(notShown ? { notShown } : {}),
        ...(gm.source === 'gps' ? { note: sourceNote('gps', refusal ?? notShown)! } : {}) }
    }
    // WEB-73: Session.rotation_cross — the gyro's closed-lap check over the valid laps, with the
    // lag sweep's offset (measured here too when a lag was passed in); additive, like the desktop's.
    let rot: RotationCheck | null | undefined
    const rotation = (): RotationCheck | null => {
      if (rot !== undefined) return rot
      rot = null
      try {
        // WEB-154: over laps cut anew (rotation.recheck) with the offset the load measured
        const traces = () => valid.map((i) => laps.lapColumns(i)), yaw = kept?.imu?.yaw
        const rin = rotIn ?? (yaw ? { yr: unpackYaw(yaw), path: pathReference(traces()) } : raw.imu ? rotationInputs(raw.imu, traces()) : null)
        if (rin) rot = crossCheck(rin, rotIn || kept || recut ? lag : lagOf(rin, (t) => toMedia(fitted, t)))
      } catch (e) { console.error(e) }
      return rot
    }
    const byN = new Map<number, Exclusion>()
    for (const [i, r] of reasons) byN.set(i + 1, r)
    // WEB-38: the Stats page's PER LAP table — its g, brake and coast cells read the g-meter, so it
    // is built once the meter is (with the late message when deferred).
    const perLap = (g: Session['g'] | undefined, channels: SessionChannels | null, stats: Session['stats'],
      cross: CrossCheck | null, coverage: GMeter['coverage'] = null, axis: GMeter['axis'] = null): Session['stats'] => {
      const warned = new Set<number>([...sc.dropout, ...sc.offLine.keys(), ...gapLaps])
      const lapIn = { valid, lapTime: (i: number) => info[i].timeS, start: (i: number) => info[i].startT,
        arrays: (i: number) => { const a = sc.arrays(i); return { ...a, v: a.v.map((x) => x * 3.6) } }, channel: (i: number) => channels?.laps.get(i), g: g ?? null,
        brakeTime: (i: number) => { const ch = channels!.laps.get(i)!; return brakeTimeOn(sc.arrays(i).elapsed, ch.on, ch.events) },
        best: provisional ? null : sc.best, warned }
      const rows = perLapRows(lapIn)
      // WEB-39: CORNERS' eighth column, Grip (est), off the same meter.
      const grip = stats?.corners.length ? gripCells(sc, g ?? null, C.t, Float64Array.from(C.fullSpeed, (v) => v * 3.6)) : null
      const corners = grip && stats ? stats.corners.map((r, k) => ({ ...r, cells: [...r.cells.slice(0, 7), grip[k]] })) : stats?.corners
      // WEB-47: PACE and DATA TRUST, built here so they ride the late message (the rolling best
      // walks every consecutive clean pair's columns; DATA TRUST names the g source).
      const closedValid = valid.filter((i) => i + 1 < info.length)
      const rolling = bestRollingLap(closedValid, bestCandidates(out).map((l) => l.n - 1), (i) => info[i].timeS,
        (i) => !out[i]!.clean, (i) => sc.cols(i))
      const excluded = new Map([...reasons].filter(([i]) => i + 1 < info.length))
      const pace = paceTable(sc.changes.length ? out.map((l) => (l.clean && !sc.clean.includes(l.n - 1) ? { ...l, clean: false } : l)) : out, rolling, estimated)
      const trust = trustRows({ laps: out, closed: Math.max(0, info.length - 1), excluded, trackName: session.track.name,
        provisional: provisional, g: g ? { source: g.source, ...(g.note === OWN_G ? { own: true as const } : {}), ...(g.refusal ? { refusal: g.refusal } : {}) } : null, cross,
        quality: timing, coverage, strip: qualityRow(), rotation: rotation(), ...syncRow(), chapters: chapterTrust })
      // WEB-76: the card's hover — its computed sentences and figures; the prose is the Stats chunk's
      const trustTip = trustTips({ quality: timing, ...syncRow(),
        strip: qualityRow(), coverage, cross, rotation: rotation(), axis, device: raw.camera })
      // WEB-64: the SESSION, SPEED · G and DRIVING tiles (they read the meter, so they ride the late message too)
      const tiles = statsTiles({ ...lapIn, trace: { t: C.t, x: C.x, y: C.y, speed: C.fullSpeed }, wallMs,
        excluded: excluded.size, clean: out.filter((l) => l.clean).map((l) => l.n - 1) })
      // WEB-77: the stitched targets' hover leads with the degraded clock's sentence (set_target_tile)
      if (!provisional && timingDegraded(timing)) tiles.tip.mute = timingDetail(timing)
      // WEB-65: STINTS, MOMENTS and the IDEAL LAP section — no g read, but built here so nothing new
      // runs before the first lap is posted.
      const ids65 = sc.all, prov65 = provisional
      const vmin65 = (i: number) => { const v = sc.arrays(i).v; let m = Infinity; for (const x of v) if (x < m) m = x; return v.length ? m * 3.6 : null }
      const stints = stintTable({ ids: ids65, times: ids65.map((i) => info[i].timeS), starts: ids65.map((i) => info[i].startT),
        ends: ids65.map((i) => info[i].startT + info[i].timeS), vmins: ids65.map(vmin65) })
      const m65 = cornerMatrix(sc)
      const mm65 = m65 && sc.corners ? withScales(m65, sc.corners.list.map((c) => c.cid)) : null
      const times65 = new Map(ids65.map((i) => [i, info[i].timeS]))
      const moments = momentsView(times65, mm65, sc.best, prov65, estimated, timingDetail(timing))
      // WEB-90: the slow-lap notes (Session._story: the same clean laps and matrix as MOMENTS; every
      // crossing that is no lap of the Laps table — a ⊘ lap or one too brief — and the first timed lap)
      const leftOut = new Map<number, string>()
      for (let i = 0; i < info.length; i++) if (!validSet.has(i)) leftOut.set(i, reasons.has(i) ? AFTER_LEFT_OUT : AFTER_TOO_BRIEF)
      let first90 = 0
      while (first90 < info.length && leftOut.get(first90) === AFTER_TOO_BRIEF) first90++
      const slow = slowLapNotes(sc.changes.length ? new Map(sc.clean.map((i) => [i, info[i].timeS])) : times65, mm65, first90 < info.length ? first90 : 0, leftOut)
      // WEB-96: what the Laps table adds to them — the hover's trust lines, and per cued lap the clip
      // its cue plays (the worst culprit's pass) on the media clock
      if (slow) {
        const trust96 = trustLines(prov65, timingDegraded(timing) ? timingDetail(timing) : '')
        if (trust96) slow.trust = trust96
        for (const note of slow.notes) {
          const clip = note[1] && sc.corners ? passClip(sc.corners, sc.cols, note[0] - 1, Number(/\d+/.exec(note[1])![0])) : null
          if (clip) note[4] = [toMedia(clock, clip[0]), toMedia(clock, clip[1])]
        }
      }
      // WEB-68: the tiles' mute is set_target_tile's, provisional or a degraded clock (GPS-low too)
      const idealLap = idealSection(segmentBests, sc.best, prov65, timingDegraded(timing))
      stats = { ...stats, corners: stats?.corners ?? [], ...(stints ? { stints } : {}), ...(moments ? { moments } : {}), ...(slow?.notes.length ? { slow } : {}), ...(idealLap ? { idealLap } : {}) }
      // WEB-79: the per-cell hovers' worker-only figures (the texts are built on a hover, on the page)
      const absent = new Map((raw.absentChapters ?? []).map(([k, f]) => [f, k]))
      const unread = new Set((raw.unreadChapters ?? []).map(([f]) => f.split(/[\\/]/).pop()))
      const warn: NonNullable<NonNullable<Session['stats']>['cellTip']>['warn'] = []
      for (const i of valid) {
        if (gapLaps.has(i)) {
          const g = (raw.missingChapters ?? []).find((_, k) => info[i].startT < joins[k]! && joins[k]! < info[i].endT)!
          warn.push([i + 1, g.names.map((f) => [absent.get(f) ?? 0, f] as [number, string]), g.names.every((f) => unread.has(f)) ? 1 : 0])
        } else if (sc.offLine.has(i)) warn.push([i + 1, sc.offLine.get(i)!, 0])
      }
      // WEB-80: CORNERS' [counted, laps, middle half, ◆ score, one pass, phase triple] and STRAIGHTS' counts
      const ca80 = sc.corners
      const phases = ca80 && sc.best !== null ? phaseReport(ca80, sc.best, sc.clean, sc.arrays,
        (id) => { const e = ca80.segs.get(id)?.edgeOk ?? []; return ca80.list.map((_, i) => Boolean(e[2 * i] && e[2 * i + 1])) }) : null
      const cellTip = { warn, grid: m65 && sc.corners ? gridCols(m65, sc.corners.list.length) : null,
        crn: cRows.map((r) => [r.n, r.nLaps, r.half, r.score, r.one, phases?.get(r.cid) ?? null] as CornerTip),
        str: sRep.map((r) => r.tip) }
      // WEB-82: the holed strip, for the bar under the seek bar (drawn in the video chunk)
      const qbar = qualityBar(strip, holesOf())
      const excl = [...excluded].sort((a, b) => a[0] - b[0]).map(([i, r]) => {
        let why: string = r === 'band' ? 'off the session median' : r === 'stopped' ? 'the kart stopped during it' : r === 'hand' ? 'left out by you' : r === 'way' ? 'you drove the other way round' : r
        if (r === 'open') {
          const c = sc.cols(i), [gap, turn] = lapClosure(c.x, c.y), parts: string[] = []
          if (Number.isFinite(gap)) parts.push(`ends ${pyFixed(gap, 0)} m from its start`)
          if (Number.isFinite(turn) && turn > MAX_LAP_TURN_DEG) parts.push('heading the other way')
          why = parts.length ? parts.join(', ') : 'does not end where it started'
        }
        return [i + 1, info[i].timeS, out[i]!.distanceM, why] as [number, number, number, string]
      })
      // WEB-113: the derived marks of the band over the seek bar, on the bar's own clock
      const marks = autoMarks(strip, valid.map((i) => ({ i, from: info[i].startT, to: info[i].startT + info[i].timeS, spans: lapDropoutSpans(laps.lapColumns(i).t, steps) })),
        excl.map(([n, timeS, , why]) => ({ from: info[n - 1].startT, to: info[n - 1].startT + timeS, why })), (t) => toMedia(clock, t))
      return { ...stats, corners: corners ?? [], ...(rows.length ? { perLap: rows } : {}), pace, trust, trustTip, tiles, cellTip, ...(qbar ? { qbar } : {}), marks,
        // WEB-88: what the copied stats summary needs beyond the page's cells (analysis/report.ts)
        report: { v: valid.length, x: excluded.size, why: exclusionSummary(excluded), wall: wallMs[0] },
        // WEB-93: the ideal lap's composite, for the HTML report's Δ-to-ideal curve (idealCurve.ts)
        idealSegs: (segmentBests?.bests ?? []).map((b, j) => [b, segmentBests!.donors[j]!, ...segmentBests!.donorSpan[j]!] as IdealSeg),
        // WEB-91: the HTML report's Laps table — per valid lap the corners not matched on track at
        // both edges (CornerModel.lap_corner_resolved), per ⊘ lap its why (_signal.exclusion_detail)
        lapsTbl: {
          interp: ca80 ? valid.flatMap((i) => {
            const e = ca80.segs.get(i)?.edgeOk
            const miss = e ? ca80.list.filter((_, k) => !(e[2 * k] && e[2 * k + 1])).map((c) => `C${c.cid}`) : []
            return miss.length ? [[i + 1, miss.join(' ')] as [number, string]] : []
          }) : [],
          excl } }
    }
    // WEB-71: DATA TRUST's "GPS quality over time" — the strip with the valid laps' ⚠ holes put in
    // on the stamp map (without_gps_lag().to_media), each valid lap's window graded by label
    let holes0: [number, number][] | null = null
    const holesOf = () => {
      if (holes0) return holes0
      const spans = new Map<string, [number, number]>()
      for (const i of valid) for (const sp of lapDropoutSpans(laps.lapColumns(i).t, steps)) spans.set(`${sp}`, sp)
      return (holes0 = [...spans.values()].sort((p, q) => p[0] - q[0] || p[1] - q[1])
        .map(([a, b]) => [toMedia(fitted, a), toMedia(fitted, b)] as [number, number]))
    }
    // WEB-285: another logger's file grades no fix and has no picture to be in time with.
    const qualityRow = () => raw.logger ? null : stripRow(strip, holesOf(), valid.map((i) => [info[i].startT, info[i].startT + info[i].timeS]))
    const syncRow = () => raw.logger ? {} : { sync: { clock: fitted, applied: clock.gpsLag, span, media: estimated } }
    // WEB-53: over the laps sessionCorners memoized (the lap core may be gone by the call).
    const scValid = valid.filter((i) => !gapLaps.has(i))
    const sectors = (lines: readonly SectorLine[]) => sectorTables(sc.dim ? { ...sc, clean: [] } : sc, scValid, (i) => info[i].timeS, lines,
      !provisional, { expected: expectedLaps, estimated })
    // The full trace only as the no-best-lap fallback: kept as a reference, never copied.
    const fullXY = { x: session.x, y: session.y }
    const steadied = () => { const p = core.csLocal(origin, asFiled.lat, asFiled.lon, asFiled.alt); return steady(times, p.x, p.y, asFiled.speed2d, info.map((l) => l.startT), line) }
    const suggest = (count: number) => suggestSectors(sc, count, fullXY)
    const keep = (gm: GMeter | null): Kept => {
      const yr = rotIn?.yr ?? (raw.imu && yawRateSeries(raw.imu))
      return { lag, cross: gm?.cross ?? null, coverage: gm?.coverage ?? null, axis: gm?.axis ?? null, ...(yr ? { yaw: packYaw(yr) } : {}) }
    }
    if (kept) {
      const d = derive(false, session), i = kept.imu
      if (kept.g) session.g = kept.g
      session.stats = perLap(kept.g, d.channels, session.stats, i?.cross ?? null, i?.coverage, i?.axis)
      disposeLaps = false
      return { session, analysis: { clock, lag, reasons: byN, segmentBests, gmeter: null, ...d, sectors, suggestSectors: suggest, steady: steadied, rotation, recut: again, asTrack, toLocal } }
    }
    if (!opts.deferG) {
      const gmeter = gmeterOf(raw, cols.t, cols.x, cols.y, cols.fullSpeed, strip)
      const g = gField(gmeter)
      if (g) session.g = g
      session.kept = keep(gmeter)
      const d = derive(gmeter?.source === 'accl', session)
      const st = perLap(g, d.channels, session.stats, gmeter?.cross ?? null, gmeter?.coverage, gmeter?.axis)
      if (st) session.stats = st
      return { session, analysis: { clock, lag, reasons: byN, segmentBests, gmeter, ...d, sectors, suggestSectors: suggest, steady: steadied, rotation, recut: again, asTrack, toLocal } }
    }
    const early = provisionalAccl(raw)
    const d = derive(early, session)
    const earlyStats = session.stats
    disposeLaps = false
    C = { t: cols.t.slice(), x: cols.x.slice(), y: cols.y.slice(), fullSpeed: cols.fullSpeed.slice(), starts: raw.chapterMediaStartS.slice() }
    const late = (): LatePatch => {
      try {
        const gmeter = gmeterOf({ ...raw, chapterMediaStartS: C.starts }, C.t, C.x, C.y, C.fullSpeed, strip)
        const patch: Partial<Session> = {}
        let redo: ReturnType<typeof derive> | undefined
        const g = gField(gmeter)
        if (g) patch.g = g
        patch.kept = keep(gmeter)
        if ((gmeter?.source === 'accl') !== early) {
          // The meter refused the accelerometer: the threshold moves to the GPS grid.
          const into: Partial<Session> = {}
          redo = derive(!early, into)
          patch.brake = into.brake; patch.coast = into.coast; patch.thetaB = into.thetaB; patch.coaching = into.coaching; patch.stats = into.stats
          const st = perLap(g, redo!.channels, into.stats, gmeter?.cross ?? null, gmeter?.coverage, gmeter?.axis)
          if (st) patch.stats = st
        } else {
          const st = perLap(g, d.channels, earlyStats, gmeter?.cross ?? null, gmeter?.coverage, gmeter?.axis)
          if (st) patch.stats = st
        }
        return patch
      } finally {
        laps.dispose()
      }
    }
    return { session, analysis: { clock, lag, reasons: byN, segmentBests, gmeter: null, ...d, late, sectors, suggestSectors: suggest, steady: steadied, rotation, recut: again, asTrack, toLocal } }
    }
  } finally {
    if (disposeLaps) laps.dispose()
  }
}

/** Session._build_gmeter: per-chapter spans [offset_k, offset_k+1) (the last open-ended) when the
 *  recording has more than one chapter; the trace's speed as `tv / 3.6`, as the desktop hands it. */
export function gmeterOf(raw: RawTelemetry & RawExtras, t: Float64Array, x: Float64Array, y: Float64Array,
  fullSpeed: Float64Array, strip?: Strip): GMeter | null {
  const st = raw.chapterMediaStartS
  const bounds: [number, number][] | undefined = st.length > 1
    ? Array.from(st, (o, i) => [o, i + 1 < st.length ? st[i + 1] : o + 1e9] as [number, number]) : undefined
  const v = new Float64Array(fullSpeed.length)
  for (let i = 0; i < v.length; i++) v[i] = (fullSpeed[i] * 3.6) / 3.6
  const imu = raw.imu
  // the partial-GPS switch reads the strip's no-fix share (Session._build_gmeter), else the trace's
  const nf = strip ? noFixShare(strip) : null
  const g = computeGMeter(imu?.accl, imu?.grav, imu?.cori, t, x, y, v, bounds, nf?.share ?? null, nf?.spanS ?? null)
  return g.times.length ? g : null
}

/** RawTelemetry -> Session. Throws AnalysisError('no-gps') when no fix survives. */
export async function analyze(raw: RawTelemetry & RawExtras, core: Core,
  meta: { key: string; name: string; bytes: number }, opts: AnalyzeOptions = {}): Promise<Session> {
  return analyzeDetailed(raw, core, meta, opts).session
}
