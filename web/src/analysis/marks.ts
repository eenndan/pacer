// WEB-113: the DERIVED half of the desktop's marks (studio/marks.py auto_marks, fed as
// Session.auto_marks feeds it), for the band over the seek bar (video/marksBand.ts, which words them):
//
//   * a GPS dropout — one mark per hole behind a lap's ⚠ (lapDropoutSpans over the valid laps); a hole
//     two laps share goes to the lap whose window holds its middle;
//   * an excluded lap (⊘), over its own window, with the reason the ⊘ surfaces print;
//   * a degraded stretch — a maximal run of cells below good, 5 s or longer, of the strip as the FIXES
//     graded it (the holes above are marks already). Shorter runs are only counted (`short`).
//
// Times are the seek bar's, chained media seconds: a lap's or a hole's go through the session's clock,
// a cell's are media seconds as they are (WEB-113.21). Built in the worker with the late message; DOM-free.

import { GOOD, MODERATE, type Strip } from './quality'

const MIN_DEGRADED_S = 5
export const DEGRADED = 0, DROPOUT = 1, EXCLUDED = 2
/** [kind, from, to, what its words are made of]: a dropout's telemetry seconds; an excluded lap's
 *  reason; a degraded run's [worst class, seconds no fix, poor, moderate]. */
export type Mark = [0, number, number, [number, number, number, number]] | [1, number, number, number] | [2, number, number, string]
export interface Marks { list: Mark[]; short: number }

export function autoMarks(strip: Strip, laps: { i: number; from: number; to: number; spans: [number, number][] }[],
  excluded: { from: number; to: number; why: string }[], media: (t: number) => number): Marks {
  const list: Mark[] = []
  let short = 0
  const { cls, cellS } = strip
  for (let i = 0; i < cls.length;) {
    if (cls[i] > MODERATE) { i++; continue }
    const s: [number, number, number, number] = [GOOD, 0, 0, 0]
    let j = i
    for (; j < cls.length && cls[j] <= MODERATE; j++) {
      s[cls[j] + 1]++
      s[0] = Math.min(s[0], cls[j])
    }
    if (j * cellS - i * cellS < MIN_DEGRADED_S) short++
    else list.push([DEGRADED, i * cellS, j * cellS, [s[0], s[1] * cellS, s[2] * cellS, s[3] * cellS]])
    i = j
  }
  const owned = new Map<string, [number, number, number]>()
  for (const { i, from, to, spans } of laps) for (const [a, b] of spans) {
    const mid = (a + b) / 2, k = `${a},${b}`
    if (!owned.has(k) || (from <= mid && mid <= to)) owned.set(k, [i, a, b])
  }
  for (const [, a, b] of [...owned.values()].sort((p, q) => p[0] - q[0] || p[1] - q[1])) list.push([DROPOUT, media(a), media(b), b - a])
  for (const x of excluded) list.push([EXCLUDED, media(x.from), media(x.to), x.why])
  return { list: list.sort((p, q) => p[1] - q[1]), short }
}
