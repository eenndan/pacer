// The rows of "Where … loses time" (WEB-333), for the list, for Next and for the keys: one order, by one lap or by what is usual. A corner and the way out
// of it are one row where both are told (spread.ts outsOf); parts told together (runsOf) are one row that has those told by themselves in it. So no time is in two rows (SRV-104). Pure but for `goTo`.
import { hundredths } from '../app/format'
import { type Loss, type Losses, type Who, gapOf, lossesOf, summary } from './say'
import { RUN_MS, type Run, addsUp, inRun, outsOf, runName, runsOf, tradesOf, wholeIn, widestThird } from './spread'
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
/** The corner put first of what the lap in slot 0 loses to the one in `focus`, with its way out: by its number. */
export function firstCorner(a: CompareAnswer, focus = 1): number | undefined { const top = rowsOf(a, focus).gain[0], part = top ? heldCorner(a, top) : null; return a.corners.find((c) => c.part === part)?.n }
/** The headline's sentences: they begin with what the list has first. Where the summary would begin with another part, that one alone is said. */
export function headSays(a: CompareAnswer, who: Who): string {
  const [, ...said] = summary(a, { ...who, outs: true }), x = first(a, who.focus), all = said.join(' ')
  if (!x || x.ms <= 0 || !said[0] || /^The /.test(x.name)) return all
  const way = / to /.test(x.name) && !x.run, name = way ? x.name.replace(/\bline\b/i, 'the line') : x.run || x.of ? runName(x) : x.name, at = said[0].indexOf(name)
  if (at >= 0 && said[0].search(/\bC\d/) >= at - 1 && !way) return all
  const me = who.names[who.focus]!, s = me === 'You' ? '' : 's', of = hundredths, place = `${way ? 'on the way from' : 'in'} ${name}${x.of && !x.run ? ` (${addsUp(x.ms, x.of[0]!.ms)})` : ''}`
  // Of a lap that is ahead: what put it there comes first (SRV-29: 2.6 s ahead, and the one sentence was of 0.15 s lost).
  const [best, more] = rowsOf(a, who.focus).gain.filter((g) => !g.run && !/ to /.test(g.name)), by = -gapOf(a, who.focus, who.ref)
  if (best && by >= 70 && -best.ms > x.ms) {
    const say = (g: Item) => `${g.of ? runName(g) : g.name} (${of(g.ms)} s)`
    return `${me} ${me === 'You' ? 'are' : 'is'} quicker in ${say(best)}${more && more.ms < best.ms / 2 ? ` and ${say(more)}` : ''}, and still lose${s} ${of(x.ms)} s ${place}.`
  }
  return `${me} lose${s} the most, ${of(x.ms)} s, ${place}.`
}

/** From before anyone brakes for its corner to past the end of it. */
export const spanOf = (st: Studio, x: Item): Span => (x.run ? x.run.span : [st.stretchOf(x.from)[0], st.stretchOf(x.to)[1]])
export const isOn = (st: Studio, x: Item): boolean => { const { part, stretch } = st.s; if (x.from === x.to) return part === x.from; const [f, t] = spanOf(st, x); return part === null && stretch[0] === f && stretch[1] === t }
export const goTo = (st: Studio, x: Item): void => (x.from === x.to ? st.select(x.from) : st.play(spanOf(st, x)))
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
