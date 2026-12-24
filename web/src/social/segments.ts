// The best of everyone (WEB-112): the quickest time anybody has through each part of a track, put together, and where one
// driver's own quickest parts are hiding. The parts are cornerWork.ts's, in whole milliseconds, so every column here sums
// to its total exactly. Pure, no DOM; check.mjs holds it.

import { SPREAD } from '../compare/spread'
import type { LapClock } from './contracts'
import type { Corner } from './learn'

export interface Segment {
  /** "C3", or the way between two: "C3 – C4", "Line – C1", "C9 – line". */
  name: string
  /** What the laps it names ask for there, the worst of them: compare/types.ts partLevel. */
  level: number[]
  bestMs: number
  /** The lap that has it: of equal ones the earliest. */
  lap: LapClock
  /** The record lap's own time here, over the best. */
  recordMs: number
  /** The driver's best here, over everyone's; and their best lap's time here, over their own best. Null without a lap. */
  mineMs: number | null
  hiddenMs: number | null
  mineLap: LapClock | null
}
export interface BestOf {
  segments: Segment[]
  totalMs: number
  /** The record: not under that name, which gone.ts takes for one that may be null. */
  held: LapClock
  /** The driver's best lap, the sum of their best parts, and how many laps those are of. */
  mine: { lap: LapClock; totalMs: number; laps: number } | null
}

const msOf = (l: LapClock) => Math.round(l.lapTimeS * 1000)
/** The quickest lap; `laps` are oldest first, so of equal ones it is the earliest. */
const quickest = (laps: readonly LapClock[]): LapClock => laps.reduce((b, l) => (msOf(l) < msOf(b) ? l : b))

export function bestOf(laps: readonly LapClock[], corners: readonly Corner[], ms: readonly number[][], me: string | null, level: readonly number[][] = ms.map((m) => m.map(() => 0))): BestOf | null {
  if (!laps.length || !corners.length) return null
  const asks = new Map(laps.map((l, i) => [l, level[i]!])), at = new Map(laps.map((l, i) => [l, ms[i]!])), own = laps.filter((l) => l.author.id === me)
  const record = quickest(laps), mine = own.length ? quickest(own) : null
  const least = (of: readonly LapClock[], k: number) => of.reduce((b, l) => (at.get(l)![k]! < at.get(b)![k]! ? l : b))
  const c = (i: number) => `C${corners[i]!.n}`, last = corners.length - 1
  const segments = at.get(record)!.map((r, k): Segment => {
    const lap = least(laps, k), bestMs = at.get(lap)![k]!, mineLap = mine && least(own, k), my = mineLap && at.get(mineLap)![k]!
    return { level: [record, lap, mine, mineLap].flatMap((l) => (l ? [asks.get(l)![k]!] : [])), name: k % 2 ? c((k - 1) / 2) : k === 0 ? `Line – ${c(0)}` : k / 2 > last ? `${c(last)} – line` : `${c(k / 2 - 1)} – ${c(k / 2)}`, bestMs, lap, recordMs: r - bestMs,
      mineMs: my === null ? null : my - bestMs, hiddenMs: my === null ? null : at.get(mine!)![k]! - my, mineLap }
  })
  const sum = (f: (s: Segment) => number) => segments.reduce((t, s) => t + f(s), 0), totalMs = sum((s) => s.bestMs)
  return { segments, totalMs, held: record, mine: mine && { lap: mine, totalMs: totalMs + sum((s) => s.mineMs!), laps: own.length } }
}

const s3 = (ms: number) => `${(ms / 1000).toFixed(3)} s`
/** Where the driver's own theoretical best is hiding, in one sentence over the figures of the table. */
export function hiding({ segments, mine }: BestOf): string {
  if (!mine) return ''
  if (mine.laps < 2) return 'You have one lap in this class here. With a second one, this shows where your own best lap is hiding.'
  const all = msOf(mine.lap) - mine.totalMs
  if (!all) return 'Your best lap already has your best time through every part of the track.'
  const top: Segment[] = []
  let ms = 0
  // A part that is level says nothing of where it is.
  for (const s of segments.filter((s) => s.hiddenMs! >= Math.max(1, ...s.level)).sort((a, b) => b.hiddenMs! - a.hiddenMs!)) if (top.length < 3 && ms < 0.6 * all) { top.push(s); ms += s.hiddenMs! }
  const names = top.map((s) => s.name), list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
  const more = `Your best parts add up to a lap ${s3(all)} quicker than your best one`
  return !top.length ? `${more}, ${SPREAD.toLowerCase()}.` : `${more}: ${ms === all ? 'all' : s3(ms)} of that is in ${list}.`
}
