// Where the time goes between two laps (WEB-107): the figures (cornerWork.ts makes them) and one sentence about
// them. Pure, no DOM; check.mjs holds it.

import { slotLevel } from '../compare/level'
import { U, kmh } from '../app/format'
import { type Differs, differsAt } from '../compare/say'
import { SPREAD, runName, runsOf, thirdOf } from '../compare/spread'
import { type CompareAnswer, partLevel, sumLevel } from '../compare/types'

/** A corner of the track (WEB-109: every lap there has the same ones); the places are fractions of a lap's distance. */
export interface Corner { n: number; enter: number; apex: number; exit: number; left: boolean; turnDeg: number }
/** One lap's way through a corner: m/s, and metres before the apex where it began to brake (null: it didn't). */
export interface Pass { entry: number; min: number; exit: number; brakeM: number | null }
export interface CornerRow extends Corner { /** This lap minus the other through the corner. */ dMs: number; /** Under this the two are level there (compare/types.ts partLevel). */ levelMs: number; a: Pass; b: Pass; /** How this lap differs from the other, what GPS cannot tell left at 0 (compare/say.ts differsAt, SRV-63). */ is?: Differs }
const NONE: Differs = { brakeM: 0, entry: 0, min: 0, exit: 0 }
/** How the lap in `of` differs from the other there: above 0 it brakes earlier, is quicker. A row without it tells nothing. */
export const differsIn = ({ is = NONE }: Pick<CornerRow, 'is'>, of: 'a' | 'b' = 'a'): Differs => (of === 'a' ? is : { brakeM: -is.brakeM, entry: -is.entry, min: -is.min, exit: -is.exit })
/** In whole milliseconds, so that rows + straights = lap exactly. */
export interface Compared { rows: CornerRow[]; straightsMs: number; /** Under this the straights are level. */ straightsLevelMs: number; lapMs: number; /** Under this the two lap times are level. */ lapLevelMs: number; /** Where most of it came, when no corner has it. */ third?: string; /** The most that parts side by side hold together of the gap (spread.ts), its name as in a sentence. */ run?: { name: string; ms: number } }

/** Two laps of an answer as the pages' table has them (WEB-205): its reference against the lap in slot `other`; alone, against itself. */
export function comparedOf(w: Pick<CompareAnswer, 'laps' | 'parts' | 'corners' | 'unsteady' | 'asks' | 'spans'>, other = 0): { corners: Corner[]; compared: Compared } {
  const d = (k: number) => w.parts[k]!.ms[0]! - w.parts[k]!.ms[other]!, corners = w.corners.map(({ n, enter, apex, exit, left, turnDeg }): Corner => ({ n, enter, apex, exit, left, turnDeg }))
  const rows = w.corners.map((c, i): CornerRow => ({ ...corners[i]!, dMs: d(c.part), levelMs: partLevel(w.parts[c.part]!, 0, other), a: c.laps[0]!, b: c.laps[other]!, ...(other ? { is: differsAt(w, c, 0, other) } : {}) })), lapMs = w.parts.reduce((s, _, k) => s + d(k), 0), third = thirdOf(w, 0, other), run = runsOf(w, 0, other).filter((r) => r.ms * lapMs > 0).sort((p, q) => Math.abs(q.ms) - Math.abs(p.ms))[0]
  return { corners, compared: { rows, straightsMs: lapMs - rows.reduce((s, r) => s + r.dMs, 0), straightsLevelMs: sumLevel(w, 'ways', 0, other), lapMs, lapLevelMs: Math.round(1000 * slotLevel(w, 0, other)), ...(third ? { third } : {}), ...(run ? { run: { name: runName(run), ms: Math.abs(run.ms) } } : {}) } }
}

/** Who reads the table: the lap that is to learn ('a' is the page's own) and what each is called in a sentence. */
export interface Learner { is: 'a' | 'b'; name: string; other: string }

/** What the lap that learns loses, in ms: positive is a loss. */
export const lossOf = (who: Learner, dMs: number): number => (who.is === 'a' ? dMs : -dMs)
export const byLoss = (rows: readonly CornerRow[], who: Learner): CornerRow[] => [...rows].sort((p, q) => lossOf(who, q.dMs) - lossOf(who, p.dMs) || p.n - q.n)

const SHARE = 0.6, MOST = 3          // the fewest corners that hold this much of what the corners lose, no more than three
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)
const COUNT = ['', 'one corner', 'two corners', 'three corners']
const list = (a: string[]) => (a.length < 2 ? a.join() : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`)
const s2 = (hundredths: number) => `${(hundredths / 100).toFixed(2)} s`

/** What is true in every one of `rows` of the quicker lap there, in the figures the table prints. */
function causes(rows: readonly CornerRow[], who: Learner): string {
  const quick = (r: CornerRow) => (who.is === 'a' ? r.b : r.a), slow = (r: CornerRow) => (who.is === 'a' ? r.a : r.b)
  const span = (v: number[]) => { const lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? `${lo}` : `${lo}–${hi}` }
  const said: string[] = [], shown = (m: number) => Math.round(m * U.m), is = rows.map((r) => differsIn(r, who.is === 'a' ? 'b' : 'a'))
  const brakes = rows.map((r) => [quick(r).brakeM, slow(r).brakeM] as const)
  if (brakes.every(([q, s]) => q !== null && s !== null)) {
    for (const [sign, word] of [[1, 'later'], [-1, 'earlier']] as const) {
      if (is.every((d) => sign * d.brakeM < 0)) said.push(`brakes ${span(brakes.map(([q, s]) => sign * (shown(s!) - shown(q!))))} ${U.dist} ${word}`)
    }
  }
  const more = (k: 'min' | 'exit') => rows.map((r) => Number(kmh(quick(r)[k])) - Number(kmh(slow(r)[k])))
  const apex = more('min'), exit = more('exit')
  if (is.every((d) => d.min > 0)) said.push(`is ${span(apex)} ${U.speed} quicker at the slowest point`)
  if (said.length < 2 && is.every((d) => d.exit > 0)) said.push(`leaves ${span(exit)} ${U.speed} quicker`)
  return said.length ? `: there ${who.other} ${said.join(' and ')}` : ''
}

/** The table in one line, from its figures alone. */
export function takeaway({ rows, straightsMs, straightsLevelMs, lapMs, lapLevelMs, third, run }: Compared, who: Learner): string {
  if (!rows.length) return 'No corner stands out on this line, so there is nothing to split the lap by.'
  const lost = byLoss(rows, who).filter((r) => lossOf(who, r.dMs) >= r.levelMs), all = lost.reduce((s, r) => s + lossOf(who, r.dMs), 0)
  let ms = 0
  const top: CornerRow[] = []
  for (const r of lost) if (top.length < MOST && ms < SHARE * all) { top.push(r); ms += lossOf(who, r.dMs) }
  const straights = lossOf(who, straightsMs), onStraights = straights > all && straights >= straightsLevelMs
  if (onStraights) ms = straights
  const p = Math.round(ms / 10), lap = Math.round(lossOf(who, lapMs) / 10)
  const where = onStraights ? 'on the straights, the braking for the corners included' : `in ${COUNT[top.length]}, ${list(top.map((r) => `C${r.n}`))}`
  const why = onStraights ? '' : causes(top, who)
  if (lap <= 0) {
    const level = lap < 0 && -lapMs * (who.is === 'a' ? 1 : -1) < lapLevelMs, ahead = level ? `The two laps are level, ${s2(-lap)} apart` : lap < 0 ? `${cap(who.name)} is ${s2(-lap)} quicker` : 'The two laps are equally quick'
    return p > 0 ? `${ahead}, but ${lap < 0 && !level ? 'still' : who.name} loses ${s2(p)} ${where}${why}.` : `${ahead}${level ? '' : lap < 0 ? ', and loses nothing in any corner' : ', corner by corner'}.`
  }
  if (p <= 0) return `${cap(who.name)} loses ${s2(lap)}, ${run && run.ms <= 10 * lap + 5 ? `${s2(Math.round(run.ms / 10))} of it in ${run.name}` : third ? `most of it in the ${third} third of the lap` : SPREAD.toLowerCase()}.`
  return p <= lap ? `${s2(p)} of the ${s2(lap)} ${who.name} loses is ${where}${why}.`
    : `${cap(who.name)} loses ${s2(p)} ${where}, and wins ${s2(p - lap)} back elsewhere${why}.`
}
