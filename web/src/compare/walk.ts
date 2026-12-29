// The rows of "Where … loses time" (WEB-333), for the list, for Next and for the keys: one order, by one lap or by what is usual. A corner and the way out
// of it are one row where both are told (spread.ts outsOf); parts told together (runsOf) are one row that has those told by themselves in it. So no time is in two rows (SRV-104). Pure but for `goTo`.
import { type Loss, type Losses, type Who, gapOf, is, lapMs, lossesOf, mid, over, partSays, s2, stretchLevel, stretchName } from './say'
import { atFraction } from '../social/maths'
import { whoSaid } from '../social/quicker'
import { RUN_MS, type Run, inRun, outsOf, runName, runsOf, tradesOf, wholeIn, widestThird } from './spread'
import type { Slot, Studio } from './store'
import { type CompareAnswer, MAX_LAPS, type Span, partLevel } from './types'
import type { Row, Usually } from './mostly'

/** `ms`: + where the focus lap loses. `level`: what GPS leaves open there. `of`: the two parts of a corner with its way out, or what is told by itself among parts together. */
export interface Item { name: string; from: number; to: number; ms: number; level: number; run?: Run; usual?: Row; of?: Item[]; rank: number; tied: boolean }
export interface Rows { lose: Item[]; gain: Item[]; lists: Losses; runs: Run[]; /** Lost in a corner and won back on the way out, or the other way round. */ trades: Item[]; /** Of the usual ones: not told. */ rest: Item[] }

/** The largest first, and those that GPS cannot tell from the first of a place share it. */
function ranked(all: Item[], sign: 1 | -1): Item[] {
  const v = all.filter((x) => sign * x.ms > 0).sort((p, q) => sign * (q.ms - p.ms) || p.from - q.from)
  let lead: Item | null = null, n = 0
  for (const x of v) {
    n++
    if (lead && Math.abs(lead.ms - x.ms) < Math.max(lead.level, x.level)) { x.rank = lead.rank; x.tied = lead.tied = true } else { x.rank = n; lead = x }
  }
  return v
}
const none = { rank: 0, tied: false }
export function rowsOf(a: CompareAnswer, focus: number, usual: Usually | null = null): Rows {
  const lists = lossesOf(a, focus), runs = runsOf(a, focus)
  if (usual) {
    // Of a row that is told both parts are over what one lap asks for: they keep their figures.
    const item = (r: Usually['rows'][number]): Item => ({ name: r.name, from: r.from, to: r.to, ms: r.ms, level: r.level, usual: r, ...(r.parts ? { of: r.parts.map((y) => item({ ...y, told: true })) } : {}), ...none }), told = usual.rows.filter((r) => r.told).map(item)
    return { lose: ranked(told, 1), gain: ranked(told, -1), lists, runs: [], trades: [], rest: usual.rows.filter((r) => !r.told).map(item) }
  }
  const one = (r: Loss): Item => ({ name: r.name, from: r.part, to: r.part, ms: r.lossMs, level: partLevel(a.parts[r.part]!, 0, focus), ...none }), whole = (o: Run) => wholeIn(runs, o), outs = outsOf(a, focus).filter(whole), trades = tradesOf(a, focus).filter(whole)
  const told = [...lists.lose, ...lists.gain].map(one).filter((x) => ![...outs, ...trades].some((o) => x.from >= o.from && x.to <= o.to)), pair = (o: Run): Item => {
    const of = [o.from, o.to].map((k) => one([...lists.lose, ...lists.gain].find((r) => r.part === k)!))
    return { name: o.name, from: o.from, to: o.to, ms: o.ms, level: of[0]!.level, of, ...none }
  }, alone = [...told, ...outs.map(pair)], limit = RUN_MS[Math.max(a.unsteady[focus] ?? 0, a.unsteady[0] ?? 0)] ?? 0
  const all = [...alone.filter((x) => !runs.some((r) => inRun(r, x.from))), ...runs.map((r): Item => { const of = alone.filter((x) => inRun(r, x.from)).sort((p, q) => p.from - q.from); return { name: r.name, from: r.from, to: r.to, ms: r.ms, level: limit, run: r, ...(of.length ? { of } : {}), ...none } })]
  return { lose: ranked(all, 1), gain: ranked(all, -1), lists, runs, trades: trades.map(pair), rest: [] }
}

/** What is told of a gap, all of it together, is little of it. */
export const littleOf = (told: readonly Item[], gap: number): boolean => told.reduce((s, x) => s + Math.abs(x.ms), 0) <= gap / 3
/** What the ranking puts first, for the list, the headline and the films on arrival: the largest loss; where there is none the largest gain, or the third the gap
 *  grows in. */
export function first(a: CompareAnswer, focus: number, usual: Usually | null = null): Item | null {
  const r = rowsOf(a, focus, usual)
  return usual ? r.lose[0] ?? r.gain[0] ?? null : leadOf(a, focus, r.lose.length || !r.gain.length ? 1 : -1) ?? leadOf(a, focus, -1)
}
/** Where the focus lap loses the most (`way` 1) or wins it (-1), for the film, the list, and what is said and to be tried under them: the first of its rows, or, where all that is told is little of the gap, or nothing is, the third of the lap
 *  that has more. Each asked by itself, one said "C3 to C4, 0.07 s" and another "the middle third, 0.15 s" of one gap (SRV-104.30). */
export function leadOf(a: CompareAnswer, focus: number, way: 1 | -1): Item | null {
  const r = rowsOf(a, focus), told = way > 0 ? r.lose : r.gain, x = told[0], wide = widestThird(a, focus), t = wide && way * wide.ms > 0 ? wide : null
  if (x && !(t && Math.abs(t.ms) > Math.abs(x.ms) && littleOf(told, way * gapOf(a, focus)))) return x
  return t && (x || !(way > 0 ? r.gain : r.lose).length) ? { name: `The ${t.name} third${t.at && `, ${t.at}`}`, from: 0, to: 1, ms: t.ms, level: t.level, run: { from: 0, to: 1, name: t.name, span: t.span, ms: t.ms }, ...none } : null
}
/** Such a third, and no row of the list. */
export const isThird = (x: Pick<Item, 'name'>): boolean => /^The \w+ third\b/.test(x.name)
/** The one corner in what the ranking puts first; null: none, several, or a third of the lap, which is no corner whatever parts it is said with (SRV-95). */
export const heldCorner = (a: CompareAnswer, h: { name: string; from: number; to: number }): number | null => { const v = /^The /.test(h.name) ? [] : a.corners.filter((c) => c.part >= h.from && c.part <= h.to); return v.length === 1 ? v[0]!.part : null }
/** In a sentence: "from C3 to C5", "on the way from C4 to C5", "in C1 with the way out", "in the last third". */
export const placed = (x: Item): string => { const place = x.name.replace(/\bline\b/i, 'the line').replace(/^The /, 'the '); return isThird(x) || (!x.run && !x.of && !/ to /.test(x.name)) ? `in ${place}` : !x.run && !x.of ? `on the way from ${place}` : x.run && !/ with /.test(x.name) ? `from ${place}` : `in ${runName({ name: place })}` }
/** What a card of two laps says of them, slot 0 against slot 1: what the slower one's list has first, with its figure and in its words, so that what is sent says what the page says (SRV-104.26, .37). `behind`: slot 0 is the slower.
 *  `slow`: who loses it; `n`: the one corner in it; `alone`: that corner by itself, and nothing with it. */
export interface Lead { ms: number; slow: 0 | 1; place: string; n?: number; alone: boolean }
export function leadCard(a: CompareAnswer, behind: boolean): Lead | null {
  const x = leadOf(a, 1, behind ? -1 : 1) ?? leadOf(a, 1, behind ? 1 : -1), part = x ? heldCorner(a, x) : null, n = a.corners.find((c) => c.part === part)?.n
  return x && { ms: Math.abs(x.ms), slow: x.ms < 0 ? 0 : 1, place: placed(x), alone: n !== undefined && !x.of && !x.run, ...(n === undefined ? {} : { n }) }
}
const cut = (s: string): [string, string] => { const i = s.indexOf('. '); return i < 0 ? [s, ''] : [s.slice(0, i + 1), s.slice(i + 2)] }
/** Who was quicker over the lap. */
export const clock = (a: CompareAnswer, { names, focus, ref = 0 }: Who): string => `${whoSaid(mid(names[focus]!), mid(names[ref]!), gapOf(a, focus, ref) / 1000, lapMs(a, focus, ref) / 1000)}.`
/** Of the whole lap what the list has first, and what was measured with it where that is one corner (SRV-104.49); null: nothing GPS can tell. */
export function mostSays(a: CompareAnswer, who: Who): [string, string] | null {
  const { focus, ref = 0 } = who, gap = gapOf(a, focus, ref), x = !(focus && ref) && Math.abs(gap) >= lapMs(a, focus, ref) ? leadOf(a, focus || ref, gap > 0 === !ref ? 1 : -1) : null, part = x && heldCorner(a, x)
  return x && [`Most ${placed(x)}: ${s2(x.ms)}.`, part === null ? '' : cut(partSays(a, part, { ...who, alike: false }))[1]]
}
/** Where the time went on a stretch: a line, and what was measured with it ('': nothing). Of people by name: who is quicker, never who loses. */
export function stretchSays(a: CompareAnswer, [from, to]: Span, part: number | null, who: Who): [string, string] {
  const { names, focus, ref = 0 } = who
  if (part !== null) return cut(partSays(a, part, { ...who, alike: false }))
  if (from <= 0 && to >= 1) return mostSays(a, who) ?? [clock(a, who), '']
  const name = stretchName(a, [from, to])
  if ([focus, ref].some((i) => over(a.spans[i]!.holes, from, to))) return [`${name}: no GPS here on one of the laps, so its time is not known.`, '']
  const t = (i: number) => atFraction(a.laps[i]!.lap.t, to) - atFraction(a.laps[i]!.lap.t, from), ms = Math.round(1000 * (t(focus) - t(ref)))
  if (Math.abs(ms) < stretchLevel(a, [from, to], focus, ref)) return [`${name}: ${s2(ms)} apart, too close to tell.`, '']
  const quick = names[ms > 0 ? ref : focus]!
  return [`${name}: ${mid(quick)} ${is(quick)} ${s2(ms)} quicker.`, '']
}

/** From before anyone brakes for its corner to past the end of it. */
export const spanOf = (st: Studio, x: Item): Span => (x.run ? x.run.span : [st.stretchOf(x.from)[0], st.stretchOf(x.to)[1]])
export const isOn = (st: Studio, x: Item): boolean => { const { part, stretch } = st.s; if (x.from === x.to) return part === x.from; const [f, t] = spanOf(st, x); return part === null && stretch[0] === f && stretch[1] === t }
export const goTo = (st: Studio, x: Item): void => (x.from === x.to ? st.select(x.from) : st.play(spanOf(st, x)))
/** The row of the list that plays, of one lap: a corner with its way out, or several parts together. What stands over the films and under them is of that, and not of the run up to it: "0.719 s quicker here", and C5, stood there when C6 with
 *  the way out had been asked for (SRV-104.37). */
export function rowOn(st: Studio): Item | null { const { answer, focus, part } = st.s, r = answer && focus && part === null ? rowsOf(answer, focus) : null; return r ? [...r.lose, ...r.gain].flatMap((x) => [x, ...(x.of ?? [])]).find((x) => x.from !== x.to && !isThird(x) && isOn(st, x)) ?? null : null }
/** The one corner of that row. */
export const cornerOn = (st: Studio): number | null => { const x = rowOn(st); return x && st.s.answer ? heldCorner(st.s.answer, x) : null }
/** The one corner in a stretch that plays and is no part by itself: a corner with the way out of it, which begins before it. null: none, several, or the whole lap. */
export const cornerPlayed = (a: CompareAnswer, [from, to]: Span): CompareAnswer['corners'][number] | null => { const v = from <= 0 && to >= 1 ? [] : a.corners.filter((c) => c.apex >= from && c.apex <= to); return v.length === 1 ? v[0]! : null }
/** The list that is shown. */
export const shown = (st: Studio): Usually | null => (st.s.by === 'usual' ? st.s.usual : null)
/** The next loss, or the one before; `most`: of so many. */
export function step(st: Studio, by: 1 | -1, most = Infinity): void {
  const { answer, focus } = st.s
  if (!answer || !focus) return
  const go = rowsOf(answer, focus, shown(st)).lose.slice(0, most), at = go.findIndex((x) => isOn(st, x)), to = go[at < 0 ? (by > 0 ? 0 : go.length - 1) : (at + by + go.length) % go.length]
  if (to) goTo(st, to)
}
/** The slots with this lap among them, and its place; the reference and the lap whose losses are listed stay. */
export function seated(slots: readonly Slot[], focus: number, x: Slot): { slots: Slot[]; focus: number; at: number } {
  const own = slots[focus], had = slots.findIndex((y) => y.key === x.key)
  if (had >= 0) return { slots: [...slots], focus, at: had || focus }   // the reference plays in every pair
  const all = slots.filter((y, i) => !y.pass || i === 0 || i === focus)
  while (all.length >= MAX_LAPS) all.splice(all[all.length - 1] === own ? all.length - 2 : all.length - 1, 1)
  all.push({ ...x, pass: true })
  return { slots: all, focus: Math.max(1, all.indexOf(own!)), at: all.length - 1 }
}
