// The comparison's shared shapes (WEB-202), frozen before the parts are built so that they can be built at once.
// Spec: web/docs/next/compare.md and video.md. Additive changes only; tell the others in the pull request.
import type { LapPost, LapTelemetry, Track } from '../social/contracts'
import type { Clip } from '../social/clipSync'

export const MAX_LAPS = 4
/** Lap against another person's lap: under this the two are level, grey, and never called a loss (docs/ACCURACY.md). */
export const LEVEL_S = 0.07
/** What GPS can tell of a part of the lap, ms: twice the σ of a difference between two laps, measured on laps whose truth is known (partTruth.ts;
 *  web/docs/next/compare.md §9). A corner's two edges are put in place by GPS, and it turns between them, so the error does not cancel as along a
 *  straight; it is a distance, so in a slow corner it is more time. By how unsteady the lap's clock is (steady.ts): 0 steady, to 3. */
const LEVELS = { corner: [100, 150, 200, 300], slow: [150, 200, 300, 500], way: [70, 120, 210, 400], /** All the straights together. */ ways: [140, 300, 440, 1000], /** A third of the lap. */ third: [130, 180, 350, 700] } as const
/** 58 km/h at the slowest point: under it a corner is a slow one, m/s. */
export const SLOW_MS = 16
/** What one lap asks for in a part; `min`: its slowest speed in the corner, none on the way between two. */
export const levelOf = (min: number | undefined, unsteady: number): number => LEVELS[min === undefined ? 'way' : min < SLOW_MS ? 'slow' : 'corner'][unsteady]!
/** Under this many ms two laps, by their slots, are level in a part: the worse of the two decides. The one place that says so. */
export const partLevel = (p: Pick<Part, 'level'>, i = 0, j = 1): number => Math.max(p.level[i] ?? 0, p.level[j] ?? 0)
/** The same for many parts taken together. */
export const sumLevel = (a: Pick<CompareAnswer, 'unsteady'>, of: 'ways' | 'third', i = 0, j = 1): number => LEVELS[of][Math.max(a.unsteady[i] ?? 0, a.unsteady[j] ?? 0)]!
/** Under this two speeds in one place are level, m/s: 1.8 km/h, and by how unsteady the laps' clocks are (steady.ts) up to 6.8. On a real recording two laps' speeds in a corner were
 *  off by 2.5 to 3.5 km/h (1 sigma) against the films' own clock (SRV-63); "3 km/h more at the slowest point" was told of a corner where they were alike. */
export const LEVEL_MS = [0.5, 1.5, 1.7, 1.9] as const
type Clocks = Pick<CompareAnswer, 'unsteady'>
const clockOf = (a: Clocks, i: number, j: number): number => Math.max(a.unsteady[i] ?? 0, a.unsteady[j] ?? 0)
export const speedLevel = (a: Clocks, i = 0, j = 1): number => LEVEL_MS[clockOf(a, i, j)]!
/** Two brake points nearer than this are about the same place: so long at the speed there, and no less than so many metres. */
const BRAKES = [[0.15, 3], [0.5, 6], [0.5, 6], [0.5, 9]] as const
export const brakeLevel = (a: Clocks, speed: number, i = 0, j = 1): number => { const [s, m] = BRAKES[clockOf(a, i, j)]!; return Math.max(m, s * speed) }
/** 1.5 fixes of a 10 Hz GPS at the speed karts brake at. A brake point nearer than this to the apex is none. */
export const BRAKE_M = 3

/** A lap resampled so that its sample i is the same place on the track as the reference's sample i. */
export interface Aligned {
  lap: LapTelemetry
  /** The reference's samples as fractions of this lap's own distance: for its clip's times and its comments. */
  warp: number[]
  /** False: matched by distance, not by corner. The page says so. */
  real: boolean
  /** SRV-40: laid without the drift of GPS that came with it (align.ts driftless). */
  driftless?: true
  /** SRV-62: laid as GPS had it, which had drifted: the laps lay no nearer together without what is known of that. */
  drifts?: true
  /** SRV-59: nothing said that GPS wandered, a recording of a few laps cannot tell; but it lies so many metres off the reference, now here, now there. */
  roamM?: number
  /** SRV-51: laid by the two films (filmPlace.ts), with GPS only to say where to look. SRV-90: and by what the camera felt of the road (onRoad.ts), where that says the same. */
  filmed?: true
  /** SRV-95: and that lets some corner of it be told of by less. */
  felt?: true
  /** SRV-62: by the films as another browser had read them, whose post this is. */
  lent?: { /** Whose, where the post does not say it. */ by?: string }
}
/** A corner, or the way between two. from, to: fractions 0..1 of the reference. */
export interface Part { name: string; corner?: number; from: number; to: number; /** Each lap's, slot order. */ ms: number[]; /** What each lap asks for (levelOf): read by partLevel. */ level: number[] }
/** One lap through one corner. Speeds m/s; brakeM: metres before the apex, BRAKE_M or more; null when none was found. */
export interface Through { entry: number; min: number; exit: number; brakeM: number | null; /** The speed there, and over the apex, m/s. */ onset?: number; over?: number; /** Metres past the apex where it is 1 m/s over its slowest again. */ goM?: number; /** Of two laps: its speed as far before the apex as the one that brakes first begins to. */ first?: number; /** Metres before the apex where that braking ends (release.ts); null: none was found, or it is braked for twice. */ offM: number | null }
export interface CornerCard { n: number; left: boolean; turnDeg: number; enter: number; apex: number; exit: number; part: number; laps: Through[]; /** Each lap's, its entry, apex and exit third, ms, by the same two places on the track: they add up to the part's own. null: it was not found there (WEB-335). */ thirds: (Third | null)[] }
export type Third = readonly [entry: number, apex: number, exit: number]
export type Span = readonly [from: number, to: number]
export interface Spans { brake: Span[]; coast: Span[]; /** No GPS here. */ holes: Span[] }
export interface CompareAsk { laps: LapTelemetry[]; ref: number; outline: Track['outline']; /** SRV-40: all of one recording: without the drift, GPS then tells more of their corners. */ one?: boolean; /** SRV-51: by lap, cm further along it than it is laid without this, at each of the reference's samples; null: no films. */ film?: (readonly number[] | null)[]; /** And how well that is known there, cm, 1 sigma. */ unsure?: (readonly number[] | null)[]; /** SRV-90: at which of those samples the camera felt enough of the road to be asked for less (onRoad.ts). */ sure?: (readonly boolean[] | null)[]; /** SRV-62: how a post has one of the laps on another of them, by their places in `laps` (lay.ts). */ lent?: { on: number; lap: number; at: string; by?: string } }
export interface CompareAnswer { /** The slot on whose lap all of it is laid, where that is not the first (CompareAsk `ref`). */ base?: number; laps: Aligned[]; parts: Part[]; corners: CornerCard[]; spans: Spans[]; /** Each lap's: how far its clock and its speed are from agreeing, 0 to 3 (steady.ts): the further, the more is level. */ unsteady: number[]; /** Under how many seconds each lap's TIME is level with another's (level.ts slotLevel). */ asks: number[] }

/** `diff`: the speed difference to the reference. */
export type Channel = 'delta' | 'speed' | 'diff' | 'across' | 'along' | 'pedals'
/** The charts' x axis: the reference's metres, or its seconds. Either way what stands on one upright is one place on the track. */
export type Axis = 'm' | 's'
/** What the map shows. */
/** What a phone or an upright tablet shows under the films. */
export type Tab = 'losses' | 'map' | 'charts' | 'corners'
export type MapShows = 'quicker' | 'gain' | 'speed' | 'lines'
export interface CompareState {
  laps: LapPost[]            // slot order; slot 0 is the reference
  focus: number              // whose losses are listed
  cursor: number             // 0..1 of the reference; moves each frame: subscribers paint, components do not re-render
  window: Span               // [0, 1]: the whole lap
  part: number | null        // index into parts
  sync: Lock
  playing: boolean; rate: number; loop: boolean
  channels: Channel[]
  pair: [number, number]     // the two slots on video
}

export type View = 'side' | 'stack' | 'wipe' | 'ghost' | 'pip' | 'diff'
/** The same place on the track, or both from the line at once. */
export type Lock = 'place' | 'moment'
export interface CompareClip { id: string; name: string; url: string; /** The lap runs on into another file, which begins `at` seconds into this one (video/seam.ts). */ next?: { url: string; at: number }; /** Of an own file: seconds between its key frames (clipSync.ts). */ keyS?: number; poster?: string; width: number; height: number; fps: number; /** Seconds into the clip at each ALIGNED sample. */ t: readonly number[] }
export interface Align { dx: number; dy: number; scale: number; rot: number }
export interface Look {
  view: View; wipe: number; wipeAxis: 'x' | 'y'; mix: number
  pip: { corner: 'tl' | 'tr' | 'bl' | 'br'; big: 0 | 1 }
  zoom: { k: number; x: number; y: number }; /** B's own, when the two are not zoomed as one (WEB-255). */ zoomB?: { k: number; x: number; y: number } | null; align: Align
}
export interface CompareEngine extends Clip {
  readonly kind: 'frames' | 'elements'
  readonly place: number
  /** The film came to `place` by itself, playing; false: it was sent there. */
  readonly ran: boolean
  rate: number; lock: Lock; sound: 'off' | 'a' | 'b'
  step(n: number): void
  /** The stretch it goes round, without going to its start. */
  keep(s: Span | null): void
  look(l: Look): void
  /** The picture on the screen now, of clip 0 or 1; null: there is none (WEB-255). */
  still?(which: 0 | 1): Promise<ImageBitmap | null>
  settled(): Promise<void>
  close(): void
}

/** Slot identities: colour (theme token), dash and number, so that colour is never the only cue. */
export const SLOTS = [
  { ink: '--me', dash: [] }, { ink: '--rival', dash: [6, 3] }, { ink: '--third', dash: [2, 3] }, { ink: '--fourth', dash: [8, 3, 2, 3] },
] as const satisfies readonly { ink: string; dash: readonly number[] }[]
