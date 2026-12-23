// The comparison video's plan (WEB-97): the desktop's two-lap compare export
// (studio/export_compare.py) decided before a frame is decoded — the two-pane frame
// (compare_geometry), and per output frame where pane B's lap is and every string burned
// in (lock_to_track + build_frames). check.mjs holds it to the desktop's own answers.
//
// LOCKED TO TRACK POSITION, not to the clock: output frame i shows pane A's picture at
// T0 + i / fps, and pane B's at the instant lap B was at the same place on track (compare.ts's
// mapping, the live pane's paused settle). So the clip is lap A's length plus its finish frame,
// both panes start and finish on the line, and lap B's footage is consumed slightly fast or slow.
//
// Runs in the export worker: the Session's few columns it reads are cloned there, so the page's
// chunks carry none of this.
import { U } from '../app/format'
import type { Session } from '../contracts'
import { cols as colsOf, pairFlagged, refElapsedAt } from '../analysis/compare'
import { lapColumnsOf } from '../analysis/delta'
import { msText, printedMs, pyFixed } from '../analysis/ideal'
import { interpAt } from '../analysis/lag'
import { label } from '../analysis/pass'
import { Anchor } from '../analysis/typical'
import { type CrossPlace, placeAt, placeGuesses } from '../analysis/crossPlace'
import { pyRound } from './compareFrame'

/** What the plan reads of a Session (plus lapEdges, which lapColumnsOf needs). */
export type PlanSession = Pick<Session, 't' | 'mediaT' | 'dist' | 'speed' | 'laps' | 'lapEdges' | 'corners' | 'summary'>

export * from './compareFrame'

// ---- the frames -----------------------------------------------------------------------------------
export type DeltaTone = 'level' | 'ahead' | 'behind'
export interface CompareFrame {
  /** Where on the lap both panes are, 0..1 of the best lap's odometer; NaN at a pass, which draws no bar. */
  fraction: number
  captionA: string; captionB: string
  speedA: string; speedB: string
  delta: string
  tone: DeltaTone
}
export interface ComparePlan {
  /** Media times (chained clock): pane A's first frame, and pane B's stream start. */
  t0: number; tB0: number
  fps: number
  /** Per output frame: which frame of pane B's fps grid from tB0 is shown (_PaneStream.index_for). */
  kB: Int32Array
  /** How many of them have a picture of pane A's own; after those its last one holds (a pass, WEB-170). */
  framesA: number
  frames: CompareFrame[]
  prefix: string
}

const LEVEL_S = 0.07 // library.PB_PRECISION_S
const EVEN_S = 0.005 // theme.DELTA_EVEN_EPS_S
const ON_LINE_S = 1e-9

/** _signal.fmt_time */
function fmtTime(sec: number): string {
  const s = sec % 60, m = Math.round((sec - s) / 60)
  const text = pyFixed(s, 3).padStart(6, '0')
  return text[0] === '6' ? `${m + 1}:00.000` : `${m}:${text}`
}

/** theme.format_delta_run(d, units=False) with the burned level rule (is_level on the printed
 *  value): white and no arrow under 0.07 s, or on a pair with a ⚠ lap. */
function deltaText(digits: string, d: number, flagged: boolean): { delta: string; tone: DeltaTone } {
  const v = Number(digits)
  const tone: DeltaTone = flagged || v < LEVEL_S ? 'level' : d < 0 ? 'ahead' : 'behind'
  const arrow = tone === 'level' ? '' : d < 0 ? ' ▲' : ' ▼'
  return { delta: `Δ ${v === 0 ? '' : d < 0 ? '\u2212' : '+'}${digits}${arrow}`, tone }
}

/** timeline.nearest_sample: the sample nearest `t`, a tie to the later one. */
function nearest(times: Float64Array, t: number): number {
  let lo = 0, hi = times.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (times[m]! < t) lo = m + 1; else hi = m }
  if (lo >= times.length) return times.length - 1
  return lo > 0 && t - times[lo - 1]! < times[lo]! - t ? lo - 1 : lo
}

/** WEB-192: pane B's lap where it is another recording's: that recording, on its own clocks, and where the two laps are level. */
export interface OtherLap { session: PlanSession; place: CrossPlace }

/** Laps `aN` (pane A) and `bN` (pane B), 1-based, at `fps`; with `other`, `bN` is that recording's.
 *  Throws one line for a lap with no track position to lock to. */
export function comparePlan(ps: PlanSession, aN: number, bN: number, fps: number, other?: OtherLap): ComparePlan {
  const s = ps as Session, sB = (other?.session ?? ps) as Session
  const a = s.laps.find((l) => l.n === aN), b = sB.laps.find((l) => l.n === bN)
  const cols = a && lapColumnsOf(s, a)
  const total = cols ? cols.dist[cols.dist.length - 1]! : 0
  const cB = other && b && colsOf(sB, b)
  if (!a || !b || !(total > 0) || (other ? !cB || !(cB.dist[cB.dist.length - 1]! > 0) : refElapsedAt(s, aN, bN, 0) === null)) {
    throw new Error(`${other && a && total > 0 ? 'reference ' : ''}lap ${a && total > 0 ? bN : aN} has no track position to lock to`)
  }
  const t0 = a.startMediaT, tB0 = b.startMediaT
  // frame_count over the window with its finish frame: the first frame at or past the line.
  const n = Math.max(1, Math.ceil((a.endMediaT + 1 / fps - t0 - ON_LINE_S) * fps))
  const spanA = a.endT - a.startT, spanB = b.endT - b.startT
  // s on the best lap's odometer, through lap A's warp where it has a real one
  const w = a.n === (s.corners?.refLapN ?? s.summary.fastestN) || (a.warpToBest?.best.length ?? 0) <= 2 ? undefined : a.warpToBest
  const flagged = other ? !a.clean || !b.clean : pairFlagged(s, aN, bN)
  const ref = other ? 'REF LAP' : 'LAP'
  const name = (l: typeof a, what = 'LAP') => `${what} ${l.n}${l.clean ? '' : ' · ⚠ not counted'}   `
  const nameA = name(a), nameB = name(b, ref)
  const kmh = (t: number, of = s) => pyFixed(of.speed[nearest(of.t, t)]! * U.kmh, 0)
  const g = [{ j: 0 }, { j: 0 }, { j: 0 }, { j: 0 }], gX = placeGuesses()
  const kB = new Int32Array(n)
  const frames: CompareFrame[] = []
  for (let i = 0; i < n; i++) {
    const tm = t0 + i / fps
    const tA = interpAt(tm, s.mediaT, s.t, g[0]!)
    let fraction = 1, eA = spanA, eB = spanB, d: { delta: string; tone: DeltaTone }
    if (tm >= a.endMediaT - ON_LINE_S) {
      // both finishes, exactly: the gap is the difference of the two printed times
      const ms = printedMs(spanA) - printedMs(spanB)
      d = deltaText(msText(ms, 2), ms, flagged)
    } else {
      eA = Math.min(Math.max(tA - a.startT, 0), spanA)
      if (other) {
        ;[fraction, eB] = placeAt(other.place, cols!, cB!, eA, gX)
      } else {
        eB = refElapsedAt(s, aN, bN, eA)!
        const m = interpAt(eA, cols!.elapsed, cols!.dist, g[1]!)
        fraction = w ? interpAt(m, w.lap, w.best, g[2]!) / w.best[w.best.length - 1]! : m / total
      }
      eB = Math.min(Math.max(eB, 0), spanB)
      const raw = eA - eB
      d = deltaText(Math.abs(raw) <= EVEN_S ? '0.00' : pyFixed(Math.abs(raw), 2), raw, flagged)
    }
    const tB = b.startT + eB
    kB[i] = Math.max(0, pyRound((interpAt(tB, sB.t, sB.mediaT, g[3]!) - tB0) * fps))
    frames.push({ fraction, captionA: nameA + fmtTime(eA), captionB: nameB + fmtTime(eB), speedA: kmh(tA), speedB: kmh(tB, sB), ...d })
  }
  return { t0, tB0, fps, kB, framesA: n, frames, prefix: `LAP ${aN} vs ${ref} ${bN}` }
}

/** WEB-170: a comparison at one pass (export_compare.PassPair): what the page works out of the Session. `edges`: per lap the
 *  entry, the exit and the clip's ends, telemetry seconds; `clips`: those ends on the media clock, inside the footage. */
export interface PassPair { key: number; edges: [Edges, Edges]; clips: [[number, number], [number, number]]; times: [number, number]; levelS: number }
type Edges = [number, number, number, number]

/** export_compare.lock_to_clips and build_pass_frames: each pane plays its own pass from its lead-in, the shorter one holding
 *  its last frame; no gap before the entry, the gap since it inside, the two printed times' gap held after the exit. */
export function passPlan(ps: PlanSession, aN: number, bN: number, p: PassPair, fps: number): ComparePlan {
  const s = ps as Session, name = label(p.key)
  const rule = new Anchor(s, [aN, bN], p.key, p.edges[0], p.edges[1], ...p.times, p.levelS)
  const count = ([from, to]: [number, number]) => Math.max(1, Math.ceil((to - from - ON_LINE_S) * fps))
  const nA = count(p.clips[0]), nB = count(p.clips[1]), n = Math.max(nA, nB)
  const kB = new Int32Array(n), frames: CompareFrame[] = [], g = [{ j: 0 }, { j: 0 }]
  const say = (i: 0 | 1, t: number) => `LAP ${i ? bN : aN}   ${name}${t > p.edges[i][1] ? ` · ${pyFixed(p.times[i], 2)} s` : ''}`
  const kmh = (t: number) => pyFixed(s.speed[nearest(s.t, t)]! * U.kmh, 0)
  for (let i = 0; i < n; i++) {
    kB[i] = Math.min(i, nB - 1)
    const [tA, tB] = [p.clips[0][0] + Math.min(i, nA - 1) / fps, p.clips[1][0] + kB[i]! / fps].map((t, k) => interpAt(t, s.mediaT, s.t, g[k]!)) as [number, number]
    const [d, neutral] = rule.value(0, tA)
    const run = d === null ? { delta: 'Δ —', tone: 'level' as const } : deltaText(Math.abs(d) <= EVEN_S ? '0.00' : pyFixed(Math.abs(d), 2), d, neutral)
    frames.push({ fraction: NaN, captionA: say(0, tA), captionB: say(1, tB), speedA: kmh(tA), speedB: kmh(tB), ...run })
  }
  return { t0: p.clips[0][0], tB0: p.clips[1][0], fps, kB, framesA: nA, frames, prefix: `LAP ${aN} vs LAP ${bN}` }
}
