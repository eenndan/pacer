// The shared types every package codes against (WEB-PLAN §3.7, copied verbatim).
// Speeds are m/s, angles degrees, times seconds; x/y are local metres.
// Arrays of one object share a length.

import type { QuickestPart } from './analysis/quickest'
import type { SectorTables } from './analysis/sectors'
import type { TileGroup } from './analysis/statsTiles'
import type { StintTable } from './analysis/statsStints'
import type { Mph } from './analysis/mph'
import type { MomentsView } from './analysis/statsMoments'
import type { IdealSectionView } from './analysis/statsIdeal'

export interface ChapterFile {
  file: File; name: string; handle?: FileSystemFileHandle
  /** SRV-100: the file's own date, where it goes by the date of the one that was read first (store/sessions.ts ChapterRef). */
  fileDate?: number
  /** The folder it came from, when the pick or drop said (a folder dropped, webkitRelativePath):
   *  files of two folders are never one recording, so GX010070 from two cards stays two (WEB-41). */
  dir?: string
  /** SRV-41: a film's file beside another logger's: that log, which the recording is known by. */
  of?: ChapterFile
}
export interface Recording { key: string; chapters: ChapterFile[] }   // chained, in order

export interface RawTelemetry {
  t: Float64Array        // GPS clock, seconds from the first fix of the recording
  mediaT: Float64Array   // the same fixes on the chained media clock, seconds
  lat: Float64Array; lon: Float64Array; alt: Float64Array
  speed: Float64Array    // m/s, 2D
  dop: Float32Array; fix: Uint8Array
  chapterFirstIdx: Uint32Array
  chapterMediaStartS: Float64Array   // media time at which each chapter starts
  chapterDurationS: Float64Array     // from the video track
  camera: string                     // e.g. "HERO11 Black", '' if unknown
  gps: 'GPS9' | 'GPS5' | 'none'
  /** WEB-41: where the chained chapters jump across chapters that are not among them (GX01 +
   *  GX03): k = the index of the chapter AFTER the jump, names = the missing chapters' file
   *  names (studio/chapters.py gap_joins). Absent when the chapters are consecutive. */
  missingChapters?: { k: number; names: string[] }[]
  /** WEB-48: every chapter of the recording not among the chained ones, as [chapter number, the
   *  camera's file name], ascending — the leading ones too (a drop of GX02 + GX03 starts at
   *  chapter 2), which `missingChapters` has no join for (studio/chapters.py missing_chapters).
   *  Absent when none is missing; a missing LAST chapter is never invented. */
  absentChapters?: [number, string][]
  /** WEB-74: the chained chapters' file names and GPMF-track lengths (s; 0: none), index-aligned
   *  with chapterDurationS — ChapterMap's paths and meta_durations. Absent on the demo. */
  chapterNames?: string[]
  chapterMetaS?: Float64Array
  /** WEB-74: the dropped chapters the scan could not chain, [name, studio/chapters.py SKIP_* code],
   *  in chapter order (Session.skipped_chapters / skip_reasons). Absent when none was skipped. */
  unreadChapters?: [string, 'not_video' | 'incomplete' | 'no_telemetry' | 'no_permission' | 'gone' | 'unreadable'][]
  /** SRV-100: the chapters of whose telemetry a part is not in the file: a copy that stopped, whose index was there. Absent when all is. */
  cutChapters?: string[]
  /** SRV-100: from when to when, on the chained media clock, a HERO5 to HERO10 said it had no lock (GPSF 0): it goes on writing rows, which are read as the desktop reads
   *  them, without that. Absent when it had one. */
  unlocked?: [number, number][]
  /** WEB-285: read from another logger's file (demux/logger.ts): which kind, and how many positions a second it had. No video. */
  logger?: { format: 'VBO' | 'CSV' | 'GPX'; hz: number
    /** SRV-41: the first position's time, ms since the epoch, where its clock is Greenwich's; that its speeds were worked out of its places; and the
     *  laps its own timer had. */
    at?: number; derived?: true; own?: import('./analysis/ownLaps').OwnLaps
    /** A film beside it (analysis/beside.ts): where its first picture lies on the log's clock, s, and who said so. The chapter tables are then the film's. */
    film?: { at: number; by: 'hand' | 'clocks'; /** SRV-56: the crossing of the line that the hand set it by, s of the log: until the film's own crossings have put it right. */ mark?: number; /** SRV-103: when it was put there by hand, ms: of two tabs the later one counts. */ on?: number } }
}

export interface Lap {
  n: number                 // 1-based, as shown
  /** WEB-102: said in place of "lap n": a shared lap's owner (social/toSession.ts). */
  label?: string
  startT: number; endT: number; timeS: number     // GPS clock
  startMediaT: number; endMediaT: number
  startIdx: number; endIdx: number
  distanceM: number
  /** SRV-34: how far its time is known, ms (analysis/open.ts), where that came with the lap: a shared one's (social/toSession.ts). */
  openMs?: number
  valid: boolean; clean: boolean
  /** SRV-100: not valid because the driver left it out (Session.out). */
  hand?: true
  /** SRV-103: not valid because it goes round the other way than most (analysis/alike.ts). */
  back?: true
  /** SRV-48: only on steadyLaps.ts's view by the film: what its time is of, and the decimals it is good for. */
  by?: 'film' | 'drift' | 'gps'; dp?: 1 | 2
  /** Why a valid lap is not clean (WEB-30): a GPS dropout its time can feel, or it left the line
   *  the other laps drive (the corridor test); absent on a clean or invalid lap. */
  excludedBy?: 'dropout' | 'off-line' | 'missing-chapter'
  /** True when the lap left the line, or begins or ends at a place that the receiver made up (SRV-100), even if a dropout also holds (an off-line lap may never be
   *  the best, not even when every lap is flagged); absent when it did not. */
  offLine?: boolean
  /** SRV-100: GPS was gone where it begins or ends, or had been made up until then; only on a lap that is not clean. */
  unsure?: true
  /** Per corner, in Session.corners.list order (valid laps only). */
  corners?: LapCorner[]
  /** The corner-anchored warp onto the best lap (studio CornerModel.lap_alignment): knots of a
   *  monotone piecewise-linear map, best-lap odometer (m) → this lap's odometer (m). Absent on
   *  the best lap itself and where no warp could be built (the Δ then pairs equal fractions). */
  warpToBest?: { best: Float64Array; lap: Float64Array }
}

/** One lap through one corner (studio/corners.py CornerStat; speeds m/s, distance on this lap). */
export interface LapCorner {
  timeS: number
  minSpeed: number; minSpeedDist: number
  entrySpeed: number; exitSpeed: number
}

/** One detected corner, on the best lap's odometer (m) and in local metres at its apex. */
export interface Corner {
  n: number                          // C1… in track order
  startDist: number; apexDist: number; endDist: number
  direction: 'left' | 'right'
  turnDeg: number
  x: number; y: number
}

export interface Summary {
  fastestN: number | null; fastestS: number | null
  gapToSecondS: number | null
  lapCount: number; cleanCount: number
  spreadS: number | null; sigmaS: number | null
}

/** WEB-32: the ideal lap (studio corner_model.SegmentBests): the quickest time through each corner
 *  and each straight over the clean laps, stitched. Present only where the desktop shows one. */
export interface Ideal {
  totalS: number
  /** The best lap's printed time minus the ideal's (ms, ≥ 0): "on the table". */
  gapMs: number
  laps: number; donors: number; corners: number
}

/** WEB-32: where the time is (studio/coaching.py): the desktop's headline, theme sentence and its
 *  "Start with" line, and up to three ranked corners; `empty` when it ranks nothing. */
export interface Coaching {
  headline: string
  sentence: string
  start: string
  rows: { n: number; lostS: number; lost: string; doneIt: string; entryDist: number; reason?: string; mph?: { reason: string }
    /** WEB-34: coaching.brake_direction_line where this corner's laps separate a direction
     *  ("Braking later went with quicker passes here (22 laps)"); absent otherwise. */
    brakeLine?: string }[]
  /** WEB-33: theme_actions' cause line ("Apex speed is the common thread — …"); absent when the
   *  desktop prints none. A row's `reason` is its lever (coaching.reason_sentence, no count). */
  cause?: string
  empty?: { title: string; body: string }
  /** WEB-91: coaching.page_text's every shown row, [cid, Time lost, Done it?, How to find it (its
   *  braking line after a newline), ranked 1/0], the shortlist's cids and its shown total — the
   *  HTML report's COACHING table (analysis/reportHtml.ts). Absent with no shown row. */
  page?: { rows: [number, string, string, string, 0 | 1][]; top: number[]; total: number; mph?: { rows: [number, string, string, string, 0 | 1][] }
    /** SRV-103: per ranked corner of `rows` what is measured there against the best lap, whichever of it the sentence says: km/h slower at the apex, s longer on the brakes, s longer off both pedals. */
    habits?: Record<number, [apex: number, brake: number, coast: number]> }
  /** WEB-92: share_card._top_opportunity — [corner label, time lost (s), a tie's smallest loss or
   *  null, the corners named, the reason ('' for a tie), measured to the second-quickest pass]. */
  card?: [string, number, number | null, number[], string, 0 | 1]
  mph?: { card: NonNullable<Coaching['card']> }
}

/** WEB-68: data_quality.TimingQuality as the worker judges it (analysis/timing.ts): the share of
 *  moving raw fixes the quality gate rejected — over the timed laps (`inLaps`: [moving, rejected]
 *  there) or, below two crossings or with a rejection at their edge, the whole drive (null) — and
 *  the laps' GPS-dropout vote ([⚠ laps, valid laps]; [at the line, inside a lap]). */
export interface TimingQuality {
  media: boolean; moving: number; rejected: number; spacingS: number
  droppedFraction: number; inLaps: [number, number] | null; movingFraction: number; outsideS: number
  lapDropouts: [number, number]; dropoutWhere: [number, number]
  /** WEB-285: timed by another logger, whose clock was never held against a truth: `media` is set with it, for the same wide limits. */
  logger?: true
}

export interface Session {
  key: string; name: string; bytes: number
  /** SRV-100: by which rules its laps were read (analysis/rules.ts); absent: by those before there were any. */
  rules?: number
  /** SRV-100: laps that the driver said do not count, each by a moment in the middle of it on the GPS clock (Lap.startT): the lap that holds it is out, wherever the start line lies. */
  out?: number[]
  /** SRV-103: GPS drops out in every lap, and corners are of what it saw: of these, by their numbers, nothing is known. */
  holed?: number[]
  /** SRV-103: what its clock says, ms, where that cannot be: it has no day then. */
  wrongClock?: number
  /** SRV-103: with which laps the day changed (rain, another road at one place), and the laps that corners and advice are of: those that are like the best. Absent: all are. */
  days?: { changes: { n: number; byS: number; road?: true }[]; of: number[]; /** The others that count, by days. */ rest: number[][] }
  t: Float64Array; mediaT: Float64Array
  x: Float64Array; y: Float64Array; dist: Float64Array; speed: Float64Array
  /** WEB-60: the smoothed GPS altitude (m) per track sample (load._smooth_track's, the core's
   *  points' altitude), for the map's Elevation line; absent from an older cached Session. */
  alt?: Float64Array
  laps: Lap[]
  /** `line`: the start/finish line in local metres. WEB-154: once it was moved (or a moved one was restored),
   *  `fitted` is the loader's own and `confirmed` says that the user placed the one in use. `due`: the laps are not cut by it yet. */
  track: { name: string | null; provisional: boolean; line: [number, number, number, number]
    fitted?: [number, number, number, number]; confirmed?: boolean; due?: true
    /** SRV-100: a saved track is at this place, and these laps are of another layout. */
    unlike?: string
    /** SRV-100: the saved track that lies here, whose line this recording hardly crossed: its laps begin elsewhere, and are none of that track's. */
    unpassed?: string
    /** WEB-172: the sector lines saved with the track, in the same metres; for the opening alone. */
    sectors?: [number, number, number, number][] }
  summary: Summary
  raw: RawTelemetry
  /** The GPS stamps' latency behind the picture (s), measured from the gyro and already folded
   *  into mediaT / startMediaT; absent when not measured (the map is then uncorrected). */
  gpsLagS?: number
  /** The corners (WEB-30), detected on the best lap's odometer; absent with no best lap. */
  corners?: { refLapN: number; refDistM: number; list: Corner[] }
  /** WEB-41: the one line the view shows above the session (a missing chapter; no laps because
   *  the kart never moved; no GPS). Absent when there is nothing to say. */
  notice?: string
  /** WEB-68: the GPS timing quality; absent from an older cached Session. */
  timing?: TimingQuality
  /** WEB-68: with no valid lap, the Stats page's prose under its banner (no_laps_body_for). */
  noLaps?: string
  /** SRV-35: every pass of the start line with the receiver's drift taken out (analysis/steady.ts), an estimate beside the laps, never in place of them.
   *  Asked for by the page alone, where GPS wanders (app/Steadier.tsx); null: it could not be had; absent: not asked for. */
  steady?: import('./analysis/steady').Steady | null
  /** SRV-55: of the laps off the line, those that only GPS took there (analysis/drifted.ts); absent: not known. */
  drifted?: number[]
  /** SRV-35: the reader has asked for those times in this recording; kept with it, as lineMode is. */
  steadier?: boolean
  /** SRV-48: the passes of the start line read off the film (video/film.ts), once the driver asked for that; kept with the recording. */
  film?: import('./analysis/filmLaps').FilmTimes
  /** SRV-35: only on analysis/steadyLaps.ts's view of a Session: its times are estimates, good to so many decimals. */
  estimate?: 1 | 2
  /** WEB-41: no lap can be timed (no GPS, or the kart never moved): the view shows the video
   *  and the notice only. */
  videoOnly?: boolean
  /** WEB-31: per lap (Session.laps order) [startChordM, finishChordM, startSpeed, finishSpeed] —
   *  the interpolated crossings the track columns lack, so analysis/delta.ts can rebuild the
   *  core's lap columns. Absent from an older Session: no Δ is drawn. */
  lapEdges?: Float64Array
  /** WEB-54: the sector lines the user placed (the map's Add sector), [x1, y1, x2, y2] in this
   *  Session's LOCAL metres; absent with none. Kept in the cached Session and the Recent record, so
   *  a reopen draws them, and their tables (stats.sectors / splits), with no extra work. */
  sectorLines?: [number, number, number, number][]
  /** WEB-32: absent with no corner partition, or where one lap holds every segment. */
  ideal?: Ideal
  /** WEB-32: absent with no corners (nothing to rank). */
  coaching?: Coaching
  /** WEB-33: per track sample (Session.t order), 1 inside a detected brake event / a coasting span
   *  of a valid lap (studio/driving.py, ./analysis/channels.ts), else 0; absent from an older
   *  Session. */
  brake?: Uint8Array
  coast?: Uint8Array
  /** WEB-59: the session's brake threshold (driving_channels.thresholds().theta_b, g), which the
   *  map's Pedal line reads; settled by the late message. Absent with no brake channels. */
  thetaB?: number
  /** WEB-59: the map line's colouring mode (map_view._RAINBOW_ORDER), as the user last picked it
   *  for this recording; absent = the desktop's default, "speed". Kept in the cache and the Recent
   *  record like the sector lines. */
  lineMode?: string
  /** WEB-36: the g-meter (studio/gmeter.py) on its 50 Hz grid: lateral g (+ left) and the dial's
   *  longitudinal g (+ accelerating, the GPS speed derivative). On an 'accl' meter `t` is the ACCL
   *  stamps' media clock (no GPS lag) and `long` was laid on it by telemetry label; on a 'gps'
   *  meter both are GPS content on the telemetry axis. `refusal`: why the accelerometer was
   *  refused (AxisCheck.refusal); `note`: the line a GPS meter shows. Absent with no g at all. */
  /** WEB-36: the Stats page's CORNERS table (studio/stats_corners.py) — per corner the cells
   *  Corner · Best · Median · σ (s) · Med loss · Apex best · Apex med, printed as the desktop
   *  prints them; `marked` = the "◆" corners. Absent with no corners or clean laps. */
  /** WEB-106: set on analysis/mph.ts's copy only, whose texts are in mph. Wherever a row, a tile or a note of
   *  `stats` or `coaching` prints a speed, its `mph` holds what reads differently in mph (a row's cells by their
   *  index); absent from an older cached Session. */
  mph?: true
  stats?: { corners: { n: number; direction: 'left' | 'right'; cells: string[]; mph?: Mph; marked: boolean }[]
    /** BRAKING (studio/stats_braking.py): Corner · n · Onset σ m · Span m · Commit % · Bound m (est),
     *  the corners with a matched brake event; absent when none has one. */
    braking?: { n: number; cells: string[] }[]
    /** WEB-51: the note under CORNERS (CornersSection._note_text): what Med loss is measured
     *  against, which lap × corner times count, the Coaching tab's totals over the same corners,
     *  the ideal lap's gap. Absent with no rows. */
    cornersNote?: string
    /** WEB-38: CORNERS BY LAP (stats_panel._refresh_corner_grid): Lap · Lap time · C1…, per clean lap
     *  the cells as printed, each corner's heat level (−2…+2) and whether its window was unmatched. */
    byLap?: { columns: string[]; rows: { n: number; cells: string[]; heat: number[]; muted: boolean[] }[]
      /** WEB-61: the line under the grid (stats_panel._corner_grid_note_text). */
      note?: string }
    /** WEB-38: PER LAP (stats_panel._refresh_lap_table): Lap · Time · Vmax · Avg · Min · Lat g · Brk g ·
     *  Brake s · Coast s per valid lap, as printed; arrives with the late message (it reads Session.g). */
    perLap?: { n: number; cells: string[]; mph?: Mph }[]
    /** WEB-39: STRAIGHTS (studio/stats_straights.py): Straight · Best · Median · σ (s) · Trap best ·
     *  Trap med · Exit Δ, the heading with its "too short to list" count; `n` = the corner feeding it. */
    straights?: { heading: string; mph?: { heading: string; note?: string }; rows: { n: number; cells: string[]; mph?: Mph }[]
      /** WEB-51: the exit-leverage note under it (StraightsSection._note_text); absent when empty. */
      note?: string }
    /** WEB-39: COASTING (studio/stats_coasting.py): Where · s / lap · Laps · Share % · vs the top
     *  place, its heading and note; `n` = the corner a row rings. Reads the coast channel, so it is
     *  re-sent with the late message when the threshold moves. */
    coasting?: { heading: string; note: string; rows: { n: number; cells: string[] }[] }
    /** WEB-47: PACE (stats_panel's six tiles): the heading ("PACE · needs 1 clean lap" with none) and
     *  per tile its caption and value as printed. Arrives with the late message. */
    pace?: { heading: string; rows: { caption: string; value: string }[] }
    /** WEB-47: DATA TRUST (stats_trust.TrustSection), the rows the browser can state (statsPace.ts
     *  names the rest): value = lead + words + the rest, `words` the verdict in its tone. */
    trust?: { term: string; value: string; caveat: boolean; lead?: string; words?: string
      tone?: 'good' | 'caution' | 'bad' | 'neutral' }[]
    /** WEB-76: the DATA TRUST card's hover (statsPace.trustTips): computed sentences, and
     *  [code, ...figures] for the fixed paragraphs the Stats chunk's statsHovers.ts holds. */
    trustTip?: (string | [number, ...string[]])[]
    /** WEB-82: the holed per-second GPS quality strip the bar under the seek bar draws (quality.ts). */
    qbar?: import('./analysis/quality').QualityBar
    /** WEB-113: the derived marks the band over the seek bar draws (analysis/marks.ts). Late message
     *  only; absent from an older cached Session. */
    marks?: import('./analysis/marks').Marks
    /** WEB-53: SECTORS (stats_panel._refresh_sectors): Sector · Best · Median · σ (s) per split
     *  column, and SPLITS (_refresh_splits): Lap · S1… · Lap time per clean lap with its note —
     *  analysis/sectors.ts. Only with sector lines (WEB-54: set by the map's Add sector, through the
     *  worker; cleared by Reset sectors). */
    sectors?: NonNullable<SectorTables['sectors']>
    splits?: NonNullable<SectorTables['splits']>
    /** WEB-55: the lap table's S columns (lap_table's split cells, " ★" on a session best), per lap
     *  number; and the speed chart's boundary guides (the best lap's boundary odometer metres and
     *  its length). Both with the sector tables, only with sector lines. */
    /** WEB-150: `raw`, the same splits unrounded (s), for the lap times file; absent from an older cached Session. */
    lapS?: { cols: number; byN: Record<number, string[]>; raw?: Record<number, number[]> }
    sectorGuides?: { d: number[]; refDistM: number }
    /** WEB-61: Corners ▸ Quickest passes (analysis/quickest.ts): the corner rows off the CORNERS BY
     *  LAP grid (null without it) and the consistency-lap count its empty state names; with sector
     *  lines, `quickestS`, its sector rows off SPLITS (set with the sector tables). */
    quickest?: { corners: QuickestPart | null; counted: number }
    quickestS?: QuickestPart
    /** WEB-65: STINTS (statsStints.ts, absent at one run), MOMENTS (statsMoments.ts, absent with
     *  nothing to say) and the IDEAL LAP section (statsIdeal.ts, absent where the desktop hides
     *  it); all three ride the late message. */
    stints?: StintTable
    /** WEB-79: the per-cell hovers' figures only the worker has (statsHoverCells.ts builds every
     *  text on demand): `warn`, each ⚠ lap that is not a plain dropout — [lap n, the metres it left
     *  the line by] or [lap n, the missing chapters it was timed across as [number, file], 1 when
     *  all of them are unreadable] (Session.lap_warnings); `grid`, CORNERS BY LAP's per-corner
     *  [typical pass (null: too few), laps matched on track, ▼ step (null)]. Late message only. */
    cellTip?: { warn: [number, number | [number, string][], 0 | 1][]; grid: [number | null, number, number | null][] | null
      /** WEB-80: per CORNERS row and per STRAIGHTS row (statsHoverMore.ts). */
      crn?: CornerTip[]; str?: [number, number, number, number | null][] }
    moments?: MomentsView
    /** WEB-90: the slow-lap notes (analysis/slowLaps.ts, story.slow_lap_notes): the rule and per
     *  slow lap [n, culprit cue, row text, text, WEB-96 its cue's clip on the media clock], and the
     *  hover's trust lines; absent with none. Late message only. */
    slow?: import('./analysis/slowLaps').SlowLaps
    idealLap?: IdealSectionView
    /** WEB-88: the copied stats summary's figures the page has no cell for (analysis/report.ts): the
     *  valid and excluded counts, the excluded laps' reasons in words, the first kept fix's wall
     *  clock (epoch ms, 0: none). Late message only. */
    report?: { v: number; x: number; why: string; wall: number }
    /** WEB-91: the HTML report's Laps table figures the page has no cell for: [lap n, the corners
     *  not matched on track ("C2 C5")] per valid lap with any, [lap n, time, distance, why] per ⊘ lap.
     *  Late message only. */
    lapsTbl?: { interp: [number, string][]; excl: [number, number, number, string][] }
    /** WEB-93: the ideal lap's composite per partition segment (analysis/idealCurve.ts), which the
     *  HTML report's Δ-to-ideal curve is drawn from; empty with no corner partition. Late message only; absent from an older cached
     *  Session, which then offers no report. */
    idealSegs?: import('./analysis/idealCurve').IdealSeg[]
    /** WEB-64: the SESSION, SPEED · G and DRIVING tile groups (analysis/statsTiles.ts): per group its
     *  heading and (caption, value) tiles as printed; a group the desktop hides is null. Arrives with
     *  the late message (it reads the g-meter). */
    tiles?: { session: TileGroup; speed: TileGroup | null; driving: TileGroup | null; env?: number | null
      /** WEB-77: the tiles' hovers' worker-only figures (statsTiles.StatsTiles.tip); absent from an older cached Session. */
      tip?: { kept: number | null; slow: [number, number, number] | null; mute?: string } } }
  /** WEB-154: what laps cut anew by a moved start/finish line still need of the IMU, which stays in the worker
   *  (analysis/retime.ts); arrives with the late message. Absent on a Session an older build kept. */
  kept?: import('./analysis/retime').Kept
  g?: { t: Float64Array; lat: Float64Array; long: Float64Array; source: 'accl' | 'gps'; refusal?: string; note?: string
    /** WEB-71: GpsCoverage.refusal() — why a partial-GPS recording's accelerometer is not shown. */
    notShown?: string }
}

export type ScanMessage =
  | { type: 'progress'; done: number; total: number }
  | { type: 'session'; session: Session }
  | { type: 'error'; code: 'no-gps' | 'not-gopro' | 'read-failed'; line: string }

/** WEB-80: a CORNERS row's hover figures — passes counted, laps with a row, the middle half (null
 *  under 5 passes), the ◆ score, [lap n, printed gap, σ without it] when one pass carries most of σ,
 *  and Session.phase_report's (entry, apex, exit) median triple (null: none). */
export type CornerTip = [number, number, number | null, number, [number, number, number] | null, [number, number, number] | null]
