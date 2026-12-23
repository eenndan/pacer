// WEB-155: comparing two laps AT ONE PASS — a corner's typical pass beside the best lap's (a Coaching row's Compare), or
// one pass beside the typical one ("Compare with my typical pass") — as the desktop picks, refuses, names and reads it.
// DOM-free: app/atPass.ts puts it on the two videos; check.mjs holds every lap, figure and string here to the real desktop
// code (dump_typical.py, fixtures/typical.json).
//   typicalLap()    stats.typical_pass_lap: the counted pass printed nearest the median, never `not`
//   coachPass()     CornerMatrix.typical_pass, coachStatus() / coachTip() coaching_panel's words for it
//   versus()        stats.pass_vs_typical_of, refusal() CentralView.typical_compare_refusal
//   Anchor          compare_controller.PassAnchor: no number before the entry, the gap since it inside, the two printed
//                   times' gap held after the exit

import type { Session } from '../contracts'
import { bestLap, deltaBetween, pairFlagged } from './compare'
import { pyFixed } from './ideal'
import { basis, clipOf, label, passRefusal } from './pass'
import { invNormCdf, isLevel, LEVEL_S, MATRIX_MIN_LAPS, withLuck } from './quickest'
import { edgeAt, PASS_LEAD_S, PASS_TAIL_S } from './slowLaps'

const f2 = (v: number): string => pyFixed(v, 2)
const round = (v: number, d: number): number => Number(pyFixed(v, d))
/** stats.printed_gap_s: `a` − `b` as printed. */
export const printedGap = (a: number, b: number): number => round(round(a, 2) - round(b, 2), 2)

/** The counted times through stretch `key`, by lap number: CORNERS BY LAP's cells matched at both edges, or SPLITS'. */
export function counted(s: Session, key: number): Map<number, number> {
  const out = new Map<number, number>()
  if (key < 0) {
    const n = (s.stats?.sectorGuides?.d.length ?? 0) + 1
    for (const { n: lap } of s.stats?.splits?.rows ?? []) {
      const r = s.stats!.lapS?.raw?.[lap]
      if (r?.length === n && r.every((v) => v > 0)) out.set(lap, r[-key - 1]!)
    }
    return out
  }
  const c = s.corners?.list.findIndex((x) => x.n === key) ?? -1
  if (c >= 0) for (const r of s.stats?.byLap?.rows ?? []) {
    const v = s.laps.find((l) => l.n === r.n)?.corners?.[c]?.timeS
    if (v != null && v > 0 && !r.muted[c]) out.set(r.n, v)
  }
  return out
}

/** The median of a stretch's counted passes, or null under five of them. */
function median(of: Map<number, number>): number | null {
  const v = [...of.values()].sort((a, b) => a - b), k = v.length >> 1
  return v.length < MATRIX_MIN_LAPS ? null : v.length % 2 ? v[k]! : (v[k - 1]! + v[k]!) / 2
}

export function typicalLap(of: Map<number, number>, typical: number | null, not?: number): number | null {
  if (typical === null) return null
  let best: [number, number, number] | null = null
  for (const [n, t] of of) {
    if (n === not) continue
    const k: [number, number, number] = [Math.abs(printedGap(t, typical)), round(Math.abs(t - typical), 9), n]
    if (!best || k[0] < best[0] || (k[0] === best[0] && (k[1] < best[1] || (k[1] === best[1] && n < best[2])))) best = k
  }
  return best && best[2]
}

export interface CoachPass { cid: number; lapN: number; passS: number; typicalS: number; n: number; bestN: number; bestS: number }
export function coachPass(s: Session, cid: number): CoachPass | null {
  const of = counted(s, cid), typicalS = median(of), bestN = bestLap(s)?.n
  if (typicalS === null || bestN === undefined || !of.has(bestN)) return null
  const lapN = typicalLap(of, typicalS, bestN)
  return lapN === null ? null : { cid, lapN, passS: of.get(lapN)!, typicalS, n: of.size, bestN, bestS: of.get(bestN)! }
}
/** `lost`: the row's own Time lost; `second`: it is measured to the second-quickest pass (coaching.compare_lost_text). */
export const coachStatus = (p: CoachPass, lost: string, second: boolean): string =>
  `C${p.cid} · lap ${p.lapN} ${f2(p.passS)} s vs lap ${p.bestN} ${f2(p.bestS)} s (best lap) as timed — lap ${p.lapN}'s is your typical pass here ` +
  `(median of ${p.n}: ${f2(p.typicalS)} s); typical loss through C${p.cid}: ${lost}${second ? ' to your second-quickest' : ''} · C or Esc: back to one video`
/** Whether a page row's words say its loss is measured to the second-quickest pass (Evidence.one_off_s). */
export const toSecond = (why: string): boolean => why.includes('It is to your second-quickest pass here')
export const coachCaption = (p: CoachPass): string => `lap ${p.lapN} (${f2(p.passS)}) vs best lap ${p.bestN} (${f2(p.bestS)}) · C${p.cid}`
/** coaching_panel.compare_tooltip, or why a row the page does not rank has no Compare. */
export const coachTip = (cid: number, p: CoachPass | null, ranked: boolean): string => !ranked
  ? `C${cid} is not ranked, so there is no loss here to compare — the row says why.`
  : !p ? `No typical pass to compare at C${cid}: that needs at least ${MATRIX_MIN_LAPS} passes matched on track at both edges of the corner, your best lap's among them.`
    : `Compare your typical pass at C${cid} with your best lap's: lap ${p.lapN} (${f2(p.passS)} s) beside lap ${p.bestN} (${f2(p.bestS)} s), both videos at the ` +
      `corner's entry and the charts on the corner.\nLap ${p.lapN} is the lap whose pass here is nearest the median of ${p.n} (${f2(p.typicalS)} s) — not your median lap.\n` +
      "After the corner's exit both videos hold the gap between these two passes as timed, uncoloured: your best lap's pass is partly a lucky one.\n" +
      'C again, or picking a lap, ends the compare.'

export interface Versus { key: number; lapN: number; passS: number; typicalN: number; typicalS: number; gap: number; level: boolean; isTypical: boolean; levelS: number; luck: number; n: number }
const LUCK = [[-0.0049, 0.0147], [-0.0006, 0.0257]] as const // stats._QUICKEST_LUCK_FIT[(kind, "typical")]
/** The step two passes through `key` read level under, the one the Quickest passes name a tie by. */
export const levelOf = (s: Session, key: number): number => {
  const q = s.stats?.quickest?.corners?.levelS ?? LEVEL_S
  return key < 0 ? s.stats?.quickestS?.levelS ?? Math.max(0.15, q) : q
}

export function versus(s: Session, lapN: number, key: number): Versus | null {
  const of = counted(s, key), typical = median(of), typicalN = typicalLap(of, typical, lapN), passS = of.get(lapN)
  if (typicalN === null || passS === undefined) return null
  const typicalS = of.get(typicalN)!, gap = printedGap(typicalS, passS), levelS = levelOf(s, key), n = of.size
  const quickest = [...of].every(([k, t]) => t > passS || (t === passS && k >= lapN))
  const [a, b] = LUCK[key < 0 ? 1 : 0]!
  const luck = quickest ? Math.max(0, round(a + b * invNormCdf((n - 0.375) / (n + 0.25)), 3)) : 0
  return { key, lapN, passS, typicalN, typicalS, gap, level: isLevel(gap, withLuck(levelS, luck)), isTypical: typicalLap(of, typical) === lapN, levelS, luck, n }
}

/** Why lap `lapN`'s pass through `key` is not set beside the typical one, or null. */
export function refusal(s: Session, lapN: number, key: number): string | null {
  const c = label(key), v = versus(s, lapN, key)
  if (key > 0) {
    const no = passRefusal(s, lapN, key)
    if (no) return no
    if (!v) return `${c} has too few counted passes for a typical one (it needs a median of several laps matched on track)`
  } else if (!s.stats?.splits) return `No sector splits to play here: ${c} needs a few clean laps first`
  else if (!counted(s, key).has(lapN)) return `Lap ${lapN} has no counted ${c} split`
  else if (!v) return `${c} has too few counted splits for a typical one (it needs a median of several laps)`
  if (v!.isTypical) return `Lap ${lapN}'s pass (${f2(v!.passS)}) is your typical pass through ${c}: there is nothing typical to set beside it`
  const within = (step: string): string => `Lap ${lapN}'s pass through ${c} is within ${step} s of your typical pass as timed`
  if (v!.level) return isLevel(v!.gap, v!.levelS) ? within(f2(v!.levelS)) // under the step, as timed; else inside the step plus the quickest's luck
    : `${within(pyFixed(withLuck(v!.levelS, v!.luck), 3))}: the quickest of ${v!.n} passes is expected to read about ${pyFixed(v!.luck, 3)} s quicker than typical by luck alone`
  return null
}
export const versusStatus = (v: Versus): string => `Comparing lap ${v.lapN} (${f2(v.passS)}) with your typical pass, lap ${v.typicalN} (${f2(v.typicalS)}): ` +
  `${f2(Math.abs(v.gap))} s ${v.gap > 0 ? 'quicker' : 'slower'} through ${label(v.key)} as timed · C or Esc: back to lap ${v.lapN}`
export const versusCaption = (v: Versus): string => `lap ${v.lapN} (${f2(v.passS)}) vs typical lap ${v.typicalN} (${f2(v.typicalS)}) · ${label(v.key)}`
export const versusTip = (v: Versus): string => `Lap ${v.lapN} and your typical pass through ${label(v.key)}, lap ${v.typicalN}, side by side from the lead-in`

/** Session.stretch_edges and stretch_clip, telemetry seconds: [entry, exit, clip start, clip end]. */
export function stretchOf(s: Session, lapN: number, key: number): [number, number, number, number] | null {
  if (key < 0) {
    const r = s.stats?.lapS?.raw?.[lapN], lap = s.laps.find((l) => l.n === lapN), k = -key - 1
    if (!r || !lap || k >= r.length) return null
    const enter = lap.startT + r.slice(0, k).reduce((a, v) => a + v, 0), leave = enter + r[k]!
    return [enter, leave, enter - PASS_LEAD_S, leave + PASS_TAIL_S]
  }
  const b = basis(s), c = s.corners?.list.find((x) => x.n === key), id = s.laps.findIndex((l) => l.n === lapN), clip = clipOf(s, lapN, key)
  return !b || !c || !clip ? null : [edgeAt(b[0], b[1], id, c.startDist)!, edgeAt(b[0], b[1], id, c.endDist)!, ...clip]
}

const SLACK_S = 0.5 // compare_controller.ANCHOR_SLACK_S
export class Anchor {
  /** Per pane: entry, exit, clip start, clip end (telemetry seconds), its Δ at the entry, the held gap. */
  readonly sides: readonly [Side, Side]
  readonly s: Session
  readonly laps: readonly [number, number]
  readonly key: number
  readonly levelS: number
  private flagged: boolean
  private starts: number[]
  constructor(s: Session, laps: readonly [number, number], key: number, a: Edges, b: Edges, passA: number, passB: number, levelS: number) {
    this.s = s
    this.laps = laps
    this.key = key
    this.levelS = levelS
    this.flagged = pairFlagged(s, laps[0], laps[1])
    this.starts = laps.map((n) => s.laps.find((l) => l.n === n)!.startT)
    const held = printedGap(passA, passB)
    this.sides = [[...a, this.live(0, a[0])!, held], [...b, this.live(1, b[0])!, -held]]
  }
  private live(i: 0 | 1, t: number): number | null {
    return deltaBetween(this.s, this.laps[i]!, this.laps[1 - i]!, t - this.starts[i]!)
  }
  inside(i: 0 | 1, t: number): boolean {
    return t >= this.sides[i][2] - SLACK_S && t <= this.sides[i][3] + SLACK_S
  }
  /** Pane `i`'s readout at telemetry second `t`, and whether it is shown as no verdict. */
  value(i: 0 | 1, t: number): [number | null, boolean] {
    const [entry, exit, , , d0, held] = this.sides[i]
    if (t < entry) return [null, true]
    if (t > exit) return [held, true]
    const d = this.live(i, t)
    return d === null ? [null, true] : [d - d0, this.flagged || Math.abs(round(d - d0, 2)) < this.levelS]
  }
}
type Edges = readonly [number, number, number, number]
type Side = readonly [number, number, number, number, number, number]

/** What the two badges count, under the caption (CompareController._sync_seam_pair's tooltip, its lines after the first). */
export function anchorTip(a: Anchor): string {
  const c = label(a.key), noun = a.key < 0 ? 'sector' : 'corner'
  return `The Δ is lap ${a.laps[0]} against lap ${a.laps[1]} at the same place on track: − is ahead. Counted from ${c}'s entry: no number in the lead-in, ` +
    `the gap since the entry through ${c}, and after its exit the gap through the whole ${noun}, held. A pane leaving the ${noun}'s clip goes back to the laps' gap since the start line. ` +
    `Inside the ${noun} the gap is coloured only beyond ±${f2(a.levelS)} s. After the exit it holds the difference between these two passes as timed, neutral, ` +
    "because a pass picked out of many (the quickest, or your best lap's) is partly luck."
}
