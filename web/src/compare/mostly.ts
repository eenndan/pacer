// What a driver mostly loses to the reference (WEB-333), beside what one lap of theirs lost: of each part the middle of their clean laps less the
// reference's one pass. The error of that one pass is in every difference, so counting laps does not do: the middle has a limit of its own, over which two
// drivers who are equal are said to differ anywhere on the lap in about one comparison of a hundred. mostlyTruth.ts measures it; web/docs/next/compare.md
// §9.8 tells it. It counts what was driven: no cause, no chance, nothing of the next lap (refused-2026-09.md §3, §8). Pure, no DOM.
import { hundredths } from '../app/format'
import { OUT_MS, outName } from './spread'
import { type CompareAnswer, SLOW_MS, levelOf, partLevel } from './types'

/** ms, by the worse clock; by the poorest nothing is said: of ten habits of 0.3 s it named not one. */
const LIMITS = { corner: [170, 190, 300], slow: [190, 310, 550], way: [200, 270, 490], /** A corner and the way out of it. */ out: [190, 250, 440], outSlow: [200, 330, 620] } as const
export const USUALLY = { laps: 4, share: 0.75 } as const

/** One clean lap through every part of the table's; null: no GPS there, or it is cut elsewhere. */
export interface LapIn { timeS: number; unsteady: number; parts: readonly ({ ms: number; level: number; /** SRV-78: against laps of the same recording, without the drift of GPS (level.ts lessAt). */ less?: number } | null)[] }
/** `from`, `to`: parts of the answer, both in it. `ms`: + where they mostly lose; `by`: each lap's; `n` of `of` are off that way by more than GPS can tell of one lap. */
export interface Row { name: string; from: number; to: number; ms: number; by: number[]; n: number; of: number; /** Under `limit` it is not told; `level`: what one lap of these asks for. */ limit: number; level: number; told: boolean }
export interface Usually { laps: number; /** Laps there are, where more than were asked. */ there: number; /** The middle lap time. */ timeS: number; /** The lap's order; a corner and its way out are one row where both are off the same way. `parts`: the two of such a row. */ rows: (Row & { parts?: [Row, Row] })[] }

export const middle = (v: readonly number[]): number => { const s = [...v].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k]! : (s[k - 1]! + s[k]!) / 2 }

export function usually(a: Pick<CompareAnswer, 'parts' | 'spans' | 'unsteady'>, laps: readonly LapIn[], there = laps.length): Usually | null {
  if (laps.length < USUALLY.laps) return null
  const clock = Math.max(a.unsteady[0] ?? 0, Math.round(middle(laps.map((l) => l.unsteady)))) as 0 | 1 | 2 | 3
  if (clock > 2) return null
  const c = clock as 0 | 1 | 2
  const row = (from: number, to: number): Row | null => {
    const ps = a.parts.slice(from, to + 1), first = ps[0]!
    if (ps.some((p) => a.spans[0]!.holes.some(([x, y]) => x < p.to && y > p.from))) return null
    const all = laps.flatMap((l) => { const own = l.parts.slice(from, to + 1); return own.every((x) => x) ? [{ ms: own.reduce((s, x, k) => s + x!.ms - ps[k]!.ms[0]!, 0), asks: Math.max(to > from ? OUT_MS[c] : 0, partLevel({ level: [first.level[0]!, own[0]!.level] })), level: own[0]!.level }] : [] })
    if (all.length < USUALLY.laps) return null
    const by = all.map((x) => x.ms), ms = Math.round(middle(by)), way = Math.sign(ms), n = all.filter((x) => way * x.ms >= x.asks).length
    const slow = Math.max(first.level[0]!, middle(all.map((x) => x.level))) >= levelOf(SLOW_MS - 1, clock), level = middle(all.map((x) => x.asks)), limit = LIMITS[!first.corner ? 'way' : to > from ? (slow ? 'outSlow' : 'out') : slow ? 'slow' : 'corner'][c]
    return { name: to > from ? outName(first.name) : first.name, from, to, ms, by, n, of: all.length, limit, level, told: Math.abs(ms) >= limit && n >= USUALLY.share * all.length }
  }
  const rows: Usually['rows'] = []
  for (let k = 0; k < a.parts.length; k++) {
    const p = a.parts[k]!, q = a.parts[k + 1], x = row(k, k), y = p.corner && q && !q.corner ? row(k + 1, k + 1) : null
    // The two in one row on the terms the list of one lap has: each of them off by more than one lap's limit; and where one is lost and the other won, what is left (SRV-104).
    const both = x && y && (x.ms * y.ms > 0 || (x.told && y.told)) && Math.abs(x.ms) >= x.level && Math.abs(y.ms) >= y.level ? row(k, k + 1) : null
    if (both && (both.told || x!.ms * y!.ms < 0)) { rows.push({ ...both, parts: [x!, y!] }); k++ } else if (x) rows.push(x)
  }
  return { laps: laps.length, there, timeS: middle(laps.map((l) => l.timeS)), rows }
}
/** Whether the list opens with what is usual: where it names a loss. Of a habit and of one that has a slip elsewhere this names the habit more often
 *  than either list alone (§9.8). */
export const opens = (u: Usually | null): 'lap' | 'usual' => (u?.rows.some((r) => r.told && r.ms > 0) ? 'usual' : 'lap')

const s2 = (ms: number) => `${hundredths(ms)} s`
/** One sentence under the headline: the two largest that are told. `you`: the reader's laps. */
export function usuallySays(u: Usually, name: string): string {
  const you = name === 'You', top = (sign: 1 | -1) => u.rows.filter((r) => r.told && sign * r.ms > 0).sort((p, q) => sign * (q.ms - p.ms)).slice(0, 2), lose = top(1), win = top(-1)
  const list = (v: typeof lose) => v.map((r) => `${s2(r.ms)} in ${r.name.replace(' and out of it', ' with the way out')} on ${r.n} of ${r.of} laps`).join(', ')
  return lose.length ? `Usually ${you ? 'you lose' : `${name} loses`} ${list(lose)}.` : win.length ? `Usually ${you ? 'you are' : `${name} is`} quicker: ${list(win)}.` : 'No usual loss that GPS can tell in any one place.'
}
