// What a comparison says to whoever was sent it, on a phone (SRV-104, Short.tsx): which corners, in what order, what to do there and what was measured. Pure, no DOM; held by `npm run check -- told`.
import { U, hundredths } from '../app/format'
import type { Analysis, AnalysisNote } from '../community/types'
import { longerM } from '../compare/say'
import { lostAt, noneAt, tryAt } from '../compare/toTry'
import { type CompareAnswer, type CornerCard, partLevel } from '../compare/types'
import { type Item, rowsOf } from '../compare/walk'
import { LAP, REF, cornerAt, cornerFacts, spanOf, standOf, stopOf } from './model'

const MOST = 3
/** One corner. `ms`: what the corner alone costs, as the message that leads here has it, the map, the table and the card (0.04 of C8 stood here, 0.15 there). `out`: on the way out of it, where the list has the
 *  two in one row. `trade`: that is won back, or lost again. `none`: nothing GPS can tell, and why. */
export interface Told { c: CornerCard; ms: number; out: number; trade: boolean; none: string }
const lossOf = (cmp: CompareAnswer, c: CornerCard): number => { const { ms } = cmp.parts[c.part]!; return ms[LAP]! - ms[REF]! }
/** The author's words on a corner, in the lap's order. */
export const notesIn = (cmp: CompareAnswer, notes: readonly AnalysisNote[], c: CornerCard): AnalysisNote[] => notes.filter((n) => { const [from, to] = spanOf(cmp, n); return cornerAt(cmp, (from + to) / 2)?.n === c.n && n.text })
/** Where the films hold for a note: at its place, or at the end of its stretch, as its story does. */
export const holdOf = (cmp: CompareAnswer, n: AnalysisNote): number => (n.toM === undefined || n.drawing ? standOf(cmp, n) : stopOf(cmp, n).at)
/** The corners it is about, the dearest first; one its author wrote of is always there; last the one the reader is best in. None: there is nothing to try, and the whole page says more. */
export function cornersFor(cmp: CompareAnswer, notes: Analysis['notes']): Told[] {
  const { lose, gain, trades } = rowsOf(cmp, LAP), told = (c: CornerCard, all: number, trade: boolean, none = ''): Told => ({ c, ms: lossOf(cmp, c), out: all - lossOf(cmp, c), trade, none })
  /** The row of the list that is of this corner alone, or of it and its way out. */
  const row = (rows: readonly Item[], c: CornerCard) => rows.find((r) => c.part >= r.from && c.part <= r.to && cmp.corners.filter((k) => k.part >= r.from && k.part <= r.to).length === 1)
  const dear = (p: Told, q: Told) => q.ms - p.ms, level = (c: CornerCard) => partLevel(cmp.parts[c.part]!, REF, LAP), said = (t: Told) => notesIn(cmp, notes, t.c).length > 0
  // What comes back on the way out is no second place: Compare's list has it last too.
  const late = (p: Told, q: Told) => Number(p.trade || /^A trade/.test(p.none)) - Number(q.trade || /^A trade/.test(q.none)) || dear(p, q)
  // Every corner that is lost, also one that the list tells together with its neighbours.
  const lost = cmp.corners.filter((c) => lostAt(cmp, c, LAP, REF) !== null).map((c) => told(c, Math.max(row(lose, c)?.ms ?? 0, lossOf(cmp, c)), false)).sort(dear), [first] = lost
  if (!first) return []
  const best = cmp.corners.filter((c) => row(gain, c) && lossOf(cmp, c) <= -level(c)).map((c) => told(c, row(gain, c)!.ms, false)).sort((p, q) => p.ms - q.ms)[0]
  const seen = [...lost.slice(1), ...cmp.corners.flatMap((c) => { const r = row(trades, c); return r ? told(c, r.ms, true) : [] })].filter((t) => t.c !== best?.c)
  // One the author wrote of that GPS tells nothing of, or that is won.
  const more = cmp.corners.filter((c) => ![first, ...(best ? [best] : []), ...seen].some((t) => t.c === c)).map((c) => { const none = noneAt(cmp, c, LAP, REF); return told(c, lossOf(cmp, c), false, /^You are/.test(none) ? '' : none) }).filter(said)
  const kept = [...seen, ...more].sort((p, q) => Number(said(q)) - Number(said(p)) || late(p, q)).slice(0, MOST - 1).sort(late)
  return [first, ...kept, ...(best ? [best] : [])]
}
const metres = (v: number): string => `~${Math.round(v * U.m)} ${U.dist}`
/** What to do there, and what was measured. `them`: whose the other lap is, null where it is the reader's too. `asked`: it is who sent it, who can be asked. `brakes`: how a lap brakes where only one of the two has a brake point (parts.tsx). */
export function saysOf(cmp: CompareAnswer, t: Told, whose: string | null, asked: boolean, brakes: (t: string) => string): { head: string; more: string } {
  const { c } = t, s = (v: number) => `${hundredths(v)} s`, cap = (v: string) => v && `${v[0]!.toUpperCase()}${v.slice(1)}.`, them = whose ?? 'your other lap', past = Math.abs(t.out) > Math.abs(t.ms)
  if (/nothing certain/.test(t.none)) return { head: t.none, more: '' }
  const all = cornerFacts(cmp, c), facts = all.filter((f) => (f.what === 'Slowest' || f.what === 'Exit') && f.says !== 'level').map((f) => `${f.says} ${f.what === 'Exit' ? 'on the way out' : 'at the slowest point'} (${f.lap}, ${them} ${f.ref})`).join(', ')
  const one = all.find((f) => f.what === 'Brakes' && !f.says && f.lap !== f.ref), rest = [one && cap(`you: ${brakes(one.lap)}; ${them}: ${brakes(one.ref)}`), facts && `You are ${facts}.`].filter(Boolean).join(' ')
  if (t.none) return { head: t.none, more: rest }
  if (t.trade) return { head: t.ms > 0 ? past ? `Nothing to win here: more than you lose, ${s(t.out)}, comes back on the way out.` : `${-t.out * 1.5 >= t.ms ? 'Little to win here' : 'Not first'}: of ${s(t.ms)}, ${s(t.out)} comes back on the way out.` : `Won here, and ${past ? `more than that, ${s(t.out)},` : s(t.out)} lost again on the way out.`, more: `You ${t.ms > 0 ? 'lose' : 'win'} ${s(t.ms)} in the corner. ${rest}`.trim() }
  if (t.ms < 0) return { head: `You are ${s(t.ms)} quicker here${t.out >= 5 ? `, but lose ${s(t.out)} on the way out` : '. Keep doing it'}.`, more: rest }
  const tip = tryAt(cmp, c, LAP, REF), [does, where] = tip.replace(/\.$/, '').split(': '), off = longerM(cmp, c, LAP, REF) > 0 ? cap(`${them} is off them ${metres(c.laps[REF]!.offM!)} before the apex, you ${metres(c.laps[LAP]!.offM!)}`) : where && cap(`${them}: ${where}`)
  // A speed to carry is what comes of it, not what to do: where the brakes are alike nothing here says how.
  const how = asked && /^Carry/.test(tip) && all.some((f) => f.what === 'Brakes' && f.says === 'about the same place') ? `You both brake at about the same place, so how is for ${them} to say.` : ''
  return { head: does ? `${does}.` : 'No one thing stands out here. Watch both.', more: [off, `It costs you ${s(t.ms)}${t.out >= 5 ? `, and ${s(t.out)} more on the way out` : ''}.`, rest, how].filter(Boolean).join(' ') }
}
/** Words on what no figure here shows: said plainly, for "too long with the throttle" stood beside "be done with the brakes sooner" and nothing tied the two. */
export const unseen = (notes: readonly AnalysisNote[]): boolean => notes.some((n) => /throttle|\bgas\b|accelerat|\bpower\b/i.test(n.text))
