// What the comparison says in words (WEB-205): the list of where the focus lap loses time, and a few sentences. By rules, from
// the figures on the page alone: differences that were measured, never a cause and never advice (studio/docs/refused-2026-09.md
// §16). Under 0.07 s two laps are level (docs/ACCURACY.md), two passes of a corner under what types.ts partLevel says, and nothing is said of who is quicker. Pure, no DOM, and light
// enough for the page; compare/check.ts holds it.

import { apartM as nearer, U, hundredths, shownM } from '../app/format'
import { atFraction } from '../social/maths'
import { type Differs, LEVEL, LONGER_M, addsUp, SPREAD, brakeLimit, differsAt, longerM, does, is, isYou, over, reasonOf, sharedOf, slower, inRun, lapMs, lineOf, outsOf, runName, runsOf, stretchLevel, thinIn, thinSays, cornersOf, thirdOf, tradesOf, wholeIn } from './spread'
import { whoSaid } from '../social/quicker'
import { BRAKE_M, type CompareAnswer, type CornerCard, type Span, partLevel, sumLevel } from './types'

/** Hundredths with their sign; none on nothing. */
export const signed = (ms: number): string => { const v = hundredths(ms); return v === '0.00' ? v : `${ms < 0 ? '−' : '+'}${v}` }

export { LEVEL, type Differs, differsAt, lapMs, stretchLevel }
export { BRAKE_M }
const SHARE = 0.6, MOST = 3      // the fewest corners that hold this much of what the corners lose, no more than three

/** One name to a slot; a slot called "You" gets its verbs. `alike`: same class and conditions, so that a difference may be called lost. */
export interface Who { names: readonly string[]; focus: number; ref?: number; alike?: boolean; /** Beside a list that has a corner and the way out of it in one row (WEB-333). */ outs?: boolean }

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
/** In the middle of a sentence. */
const mid = (name: string) => (isYou(name) ? 'you' : name)
const list = (a: readonly string[]) => (a.length < 2 ? a.join() : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`)
const s2 = (ms: number) => `${hundredths(ms)} s`

/** Slower through the part than the reference, ms: below zero it is quicker. */
export const lossAt = (a: Pick<CompareAnswer, 'parts'>, part: number, focus: number, ref = 0): number => a.parts[part]!.ms[focus]! - a.parts[part]!.ms[ref]!
/** What became of a part that cost more than the lap: ", but win more elsewhere". Not "win it back": of two who were ahead before it, both heard that it comes afterwards (SRV-104.23). */
export const elsewhere = (lapGap: number, me: boolean, /** Under this the two laps are level (lapMs). */ level: number): string => (Math.abs(lapGap) < level ? `, and ${me ? 'win' : 'wins'} about as much elsewhere` : lapGap > 0 ? `, and ${me ? 'are' : 'is'} ${s2(lapGap)} behind over the lap` : `, but ${me ? 'win' : 'wins'} more elsewhere`)   /* "and win some of it back elsewhere": in one place more than all of that was won, and three of four stopped at "some" (SRV-104.37) */
export const gapOf = (a: Pick<CompareAnswer, 'parts'>, focus: number, ref = 0): number => a.parts.reduce((s, _, k) => s + lossAt(a, k, focus, ref), 0)

/** Of a lap with no brake point before the apex, what its bar in the chart is (SRV-104: "none" stood on the card, beside two bars): metres before the apex where it slowed, too shortly to be called braking;
 *  'after': it slows only past the apex; null: neither. */
export function barAt(a: Pick<CompareAnswer, 'spans' | 'laps' | 'corners'>, c: CornerCard, i: number): number | 'after' | null { const { before, after } = barsAt(a, c, i); return before ?? (after ? 'after' : null) }
/** Both of them: a lap may slow briefly before the apex and once more past it, and the chart has two bars then. */
export function barsAt(a: Pick<CompareAnswer, 'spans' | 'laps' | 'corners'>, c: CornerCard, i: number): { before: number | null; after: boolean } {
  if (c.laps[i]!.brakeM !== null) return { before: null, after: false }
  // A bar that begins in this corner may be the braking for the next one.
  const m = a.laps[0]!.lap.lengthM, k = a.corners.indexOf(c), next = a.corners[k + 1], at = next && next.laps[i]!.brakeM !== null ? next.apex - next.laps[i]!.brakeM! / m : null, from = Math.max(a.corners[k - 1]?.exit ?? 0, c.apex - 120 / m), all = a.spans[i]!.brake.map(([f]) => f).filter((f) => at === null || Math.abs(f - at) * m > 5)
  const before = all.filter((f) => f > from && (c.apex - f) * m > BRAKE_M).pop()
  return { before: before === undefined ? null : (c.apex - before) * m, after: all.some((f) => f >= c.apex - BRAKE_M / m && f < c.exit) }
}
/** Why a lap has no brake point there, in the words of the card: "No braking found" stood beside its "brief, ~35 m". */
export function noBrakeSays(a: Pick<CompareAnswer, 'spans' | 'laps' | 'corners'>, c: CornerCard, i: number): string { const at = barAt(a, c, i); return at === null ? 'No braking found' : at === 'after' ? 'Slows only past the apex' : `Slows only briefly, ~${shownM(at)} ${U.dist} before the apex` }

/** One lap's speed where it begins to brake for a corner, and at the corner's apex, m/s; null: no braking was found. */
export function speedsAt(a: Pick<CompareAnswer, 'laps'>, c: CornerCard, i: number): { onset: number | null; apex: number } {
  const v = a.laps[i]!.lap.speed, m = c.laps[i]!.brakeM
  const { onset, over } = c.laps[i]!
  return { onset: m === null ? null : onset ?? atFraction(v, c.apex - m / a.laps[0]!.lap.lengthM), apex: over ?? atFraction(v, c.apex) }
}
/** How far apart the laps' brake points are, whole metres or feet as shown: null under two of them. `told`: GPS can tell. */
export function brakeSpread(a: CompareAnswer, c: CornerCard): { early: number; late: number; apart: number; limit: number; told: boolean } | null {
  const all = c.laps.flatMap((l, i) => (l.brakeM === null ? [] : [{ i, m: l.brakeM }])).sort((p, q) => q.m - p.m), [first] = all, last = all[all.length - 1]
  if (!first || !last || all.length < 2) return null
  const limit = brakeLimit(a, c, first.m, first.i, last.i)
  return { early: first.i, late: last.i, apart: nearer(first.m, last.m), limit: Math.ceil(limit * U.m), told: first.m - last.m >= limit }
}

export interface Loss { part: number; name: string; corner?: number; lossMs: number; /** Its place; those that GPS cannot tell from the first of a place share it. 0: not ranked. */ rank: number; tied: boolean
  /** The first difference that goes with it, a few words: "brakes ~9 m earlier"; '': none is measured. */ reason: string }
export interface Losses { lose: Loss[]; level: Loss[]; gain: Loss[]; /** A lap has no GPS there: its time through it is not known. */ blind: Loss[] }

export function lossesOf(a: CompareAnswer, focus: number, ref = 0): Losses {
  const out: Losses = { lose: [], level: [], gain: [], blind: [] }
  a.parts.forEach((p, part) => {
    const lossMs = lossAt(a, part, focus, ref), one: Loss = { part, name: p.name, ...(p.corner ? { corner: p.corner } : {}), lossMs, rank: 0, tied: false, reason: '' }
    const blind = [focus, ref].some((i) => over(a.spans[i]!.holes, p.from, p.to))
    const level = partLevel(p, focus, ref)
    if (!blind && lossMs >= level) one.reason = reasonAt(a, part, focus, ref)
    ;(blind ? out.blind : lossMs >= level ? out.lose : lossMs <= -level ? out.gain : out.level).push(one)
  })
  for (const [rows, sign] of [[out.lose, 1], [out.gain, -1]] as const) {
    rows.sort((p, q) => sign * (q.lossMs - p.lossMs) || p.part - q.part)
    let lead: Loss | null = null
    rows.forEach((r, i) => {
      if (lead && sign * (lead.lossMs - r.lossMs) < Math.max(partLevel(a.parts[lead.part]!, focus, ref), partLevel(a.parts[r.part]!, focus, ref))) { r.rank = lead.rank; r.tied = lead.tied = true } else { r.rank = i + 1; lead = r }
    })
  }
  return out
}

export { LONGER_M, longerM, nearer, slower }
function reasonAt(a: CompareAnswer, part: number, focus: number, ref: number): string {
  const c = a.corners.find((k) => k.part === part)
  if (!c) return ''
  return reasonOf(differsAt(a, c, focus, ref), longerM(a, c, focus, ref), c.laps[focus]!, c.laps[ref]!)
}

/** The corners that are lost, those left out whose time is back on the way out of them, all of it or more, or so much that GPS cannot tell the rest (spread.ts): what words name, a card and what to try. */
export function lostCorners(a: CompareAnswer, focus: number, ref = 0): Loss[] {
  const runs = runsOf(a, focus, ref), back = new Set([...tradesOf(a, focus, ref), ...outsOf(a, focus, ref).filter((o) => o.ms < 0)].filter((o) => wholeIn(runs, o)).map((o) => o.from))
  return lossesOf(a, focus, ref).lose.filter((r) => r.corner && !back.has(r.part))
}
/** What is lost there is won back on the way out (`lostCorners`): ms of that way, under 0. A slower corner for a quicker way out is a line of its own, and no fault to mend. */
export const backAt = (a: CompareAnswer, c: CornerCard, me: number, them: number): number => (lossesOf(a, me, them).lose.some((r) => r.part === c.part) && !lostCorners(a, me, them).some((r) => r.part === c.part) ? lossAt(a, c.part + 1, me, them) : 0)
/** What is true of the quicker lap in every one of the corners, at most two things. `q`: its slot; `s`: the slower one's. */
const shared = (a: CompareAnswer, cs: readonly CornerCard[], q: number, s: number, name: string): string[] => sharedOf(cs.map((c) => ({ d: differsAt(a, c, q, s), longer: longerM(a, c, s, q), q: c.laps[q]!, s: c.laps[s]! })), name)

/** The focus lap against the reference in at most three sentences. */
export function summary(a: CompareAnswer, { names, focus, ref = 0, outs: paired }: Who): string[] {
  if (focus === ref) return []
  const LEVEL = lapMs(a, focus, ref)
  const me = names[focus]!, them = names[ref]!, gap = gapOf(a, focus, ref), out: string[] = []
  const { lose, gain, blind } = lossesOf(a, focus, ref), corners = lostCorners(a, focus, ref)   // not one whose time is back on the way out of it (SRV-104)
  const ways = a.parts.reduce((s, p, k) => s + (p.corner || blind.some((b) => b.part === k) ? 0 : lossAt(a, k, focus, ref)), 0)
  out.push(`${whoSaid(mid(me), mid(them), gap / 1000, LEVEL / 1000)}.`)

  // Several parts together, where none has it alone (WEB-290): said beside the corners, and a corner in one is not said twice.
  const runs = runsOf(a, focus, ref).filter((r) => r.ms > 0), trades = tradesOf(a, focus, ref), pairs = outsOf(a, focus, ref), outs = paired ? pairs : []
  const alone = corners.filter((r) => !runs.some((x) => inRun(x, r.part)))
  const all: { name: string; lossMs: number; of?: Loss }[] = [...alone.map((of) => { const o = outs.find((x) => x.from === of.part); return { name: o ? runName(o) : of.name, lossMs: o?.ms ?? of.lossMs, of } }), ...runs.map((r) => ({ name: runName(r), lossMs: r.ms }))].sort((p, q) => q.lossMs - p.lossMs)
  const told = all.reduce((s, r) => s + r.lossMs, 0), inCorners = told - outs.reduce((s, o) => s + (all.some((r) => r.of?.part === o.from) ? lossAt(a, o.to, focus, ref) : 0), 0), top: typeof all = []
  let ms = 0
  for (const r of all) if (top.length < MOST && ms < SHARE * told) { top.push(r); ms += r.lossMs }
  const one = top.length === 1 ? outs.find((o) => o.from === top[0]!.of?.part) : undefined, where = list(top.map((r) => r.name)) + (one ? ` (${addsUp(one.ms, lossAt(a, one.from, focus, ref))})` : ''), behind = gap >= LEVEL, line = Math.abs(gap) >= LEVEL ? lineOf(a, focus, ref) : null
  const rest = behind && runs.length && ms < 0.7 * gap && !line && top.length === all.length ? ', the rest spread over the lap' : ''
  let spot = 'There', named = top.some((r) => !r.of) ? [] : corners.filter((r) => top.some((x) => x.of === r))
  const together = sumLevel(a, 'ways', focus, ref), straights = (by: number, of: number) => `${by >= of ? 'All' : by > of / 2 ? 'Most' : s2(by)} of it is on the straights, the braking included.`
  let best = gain.filter((r) => r.corner && !trades.some((t) => t.from === r.part) && !pairs.some((o) => o.from === r.part && o.ms > 0)).map((r) => { const o = outs.find((x) => x.from === r.part); return o ? { name: runName(o), lossMs: o.ms } : r }).sort((p, q) => p.lossMs - q.lossMs).slice(0, 2)
  if (behind && ways > inCorners && ways >= together) {
    out.push(a.corners.length ? straights(ways, gap) : '')
    named = []
  } else if (top.length && behind && ms > gap) {
    // The list's own figures, each beside its place, and no sum of several: "win 0.37 s back over the rest of the lap, 0.34 s of it in C2 … Another 0.13 s goes elsewhere" was read three times by three of three (SRV-104.30).
    const [one] = best
    out.push(`${cap(me)} ${does(me, 'lose')} ${top.length > 1 ? list(top.map((r) => `${s2(r.lossMs)} in ${r.name}`)) : `${s2(ms)} in ${where}`}, and ${does(me, 'win')} ${one ? `${s2(one.lossMs)} back in ${one.name}` : `${s2(ms - gap)} back over the rest of the lap`}.`)
    spot = one ? `In ${list(named.map((r) => r.name))}` : spot
    best = []
  } else if (top.length && behind) out.push(`${s2(ms)} of it is in ${where}${rest}.`)
  else if (top.length) out.push(`${cap(me)} still ${does(me, 'lose')} ${s2(ms)} in ${where}.`)
  else if (Math.abs(gap) >= LEVEL && a.corners.length && (behind || !gain.some((r) => r.corner))) {
    // Level in every corner, and not over the lap: it adds up.
    const way = (behind ? lose : gain).find((r) => !r.corner && !trades.some((t) => inRun(t, r.part)) && !pairs.some((o) => inRun(o, r.part))), run = behind ? undefined : runsOf(a, focus, ref).filter((r) => r.ms < 0).sort((p, q) => p.ms - q.ms)[0], third = thirdOf(a, focus, ref)
    out.push(-ways >= together && !behind ? straights(-ways, -gap) : run && -run.ms <= -gap ? `${s2(run.ms)} of it is in ${runName(run)}${run.ms > 0.7 * gap ? ', the rest spread over the lap' : ''}.` : way ? `${s2(way.lossMs)} of it is on the way from ${way.name.replace('Line', 'the line').replace(/line$/, 'the line').replace('the the', 'the')}${Math.abs(way.lossMs) < 0.7 * Math.abs(gap) ? ', the rest spread over the lap' : ''}.`
      : third ? `Most of it is in the ${third} third of the lap${((c) => (c ? `, ${c}` : ''))(cornersOf(a, third))}.` : line ? '' : `${((w) => (w ? thinSays(w) : SPREAD))(thinIn(a, focus, ref))}.`)
  }

  const what = shared(a, named.map((r) => a.corners.find((c) => c.part === r.part)!), ref, focus, them)
  if (what.length) out.push(`${spot} ${mid(them)} ${what.join(' and ')}.`)   // "There" was taken for the place named last, where time is won
  else if (best.length) out.push(`${cap(me)} ${is(me)} quicker in ${list(best.map((r) => `${r.name} (${s2(r.lossMs)})`))}.`)
  const said = out.filter(Boolean).slice(0, 3)
  // On the way to the line or from it, level there and yet much of the gap: not left out, and not told as lost.
  if (line && !said.some((x) => x.includes('on the straights'))) said.push(`${said.length > 1 ? `${said.pop()} ` : ''}${top.length ? 'Another ' : ''}${s2(line.ms)} ${top.length ? '' : 'of it '}shows ${line.name}, too little for GPS to be sure there.`)
  return said
}

/** One part in a line or two, for its card, a caption, or the text of what is shared about it. */
export function partSays(a: CompareAnswer, part: number, { names, focus, ref = 0, alike = true }: Who): string {
  const p = a.parts[part]!, ms = lossAt(a, part, focus, ref), me = names[focus]!, them = names[ref]!, c = a.corners.find((k) => k.part === part)
  if ([focus, ref].some((i) => over(a.spans[i]!.holes, p.from, p.to))) return `${p.name}: no GPS here on one of the laps, so its time is not known.`
  if (Math.abs(ms) < partLevel(p, focus, ref)) return `${p.name}: ${s2(ms)} apart, too close to tell.`
  const [q, s] = ms > 0 ? [ref, focus] : [focus, ref], quick = names[q]!
  const lead = ms > 0 && alike ? `${p.name}: ${mid(me)} ${does(me, 'lose')} ${s2(ms)}.` : `${p.name}: ${mid(quick)} ${is(quick)} ${s2(ms)} quicker.`
  const what = c ? shared(a, [c], q, s, quick) : []
  return what.length ? `${lead} ${cap(ms > 0 ? them : me)} ${what.join(' and ')}.` : lead
}

// ---- a stretch of the lap, for a clip of it (WEB-238) ----
/** The corner where most time changes hands, whichever way; null: there is none, or no GPS in any. */
export function mostIn(a: CompareAnswer, focus: number, ref = 0): number | null {
  const all = a.corners.filter((c) => { const p = a.parts[c.part]!; return ![focus, ref].some((i) => over(a.spans[i]!.holes, p.from, p.to)) })
  return all.sort((p, q) => Math.abs(lossAt(a, q.part, focus, ref)) - Math.abs(lossAt(a, p.part, focus, ref)) || p.part - q.part)[0]?.part ?? null
}
/** What a stretch is called: "C4", "C3 to C6", "C4 to C5" for the way between, "Whole lap". */
export function stretchName(a: CompareAnswer, [from, to]: Span): string {
  if (from <= 0 && to >= 1) return 'Whole lap'
  const cs = a.corners.filter((c) => c.apex >= from && c.apex <= to)
  if (cs.length) return cs.length > 1 ? `C${cs[0]!.n} to C${cs[cs.length - 1]!.n}` : `C${cs[0]!.n}`
  const mid_ = (from + to) / 2
  return a.parts.find((p) => mid_ >= p.from && mid_ <= p.to)?.name ?? 'The lap'
}
/** What is called level here, for the foot of a list: "under 0.10 s in a corner, 0.07 s elsewhere". */
export function levelSays(a: Pick<CompareAnswer, 'parts'>, i: number, j: number): string {
  const of = (corner: boolean) => { const v = a.parts.filter((p) => !!p.corner === corner).map((p) => partLevel(p, i, j) / 1000), [lo, hi] = [Math.min(...v), Math.max(...v)]; return !v.length ? '' : lo!.toFixed(2) === hi!.toFixed(2) ? `${lo.toFixed(2)} s` : `${lo.toFixed(2)} to ${hi.toFixed(2)} s` }
  return of(true) ? `under ${of(true)} in a corner, ${of(false)} elsewhere` : `under ${of(false)}`
}
/** Where the time went on a stretch: a line, and what was measured with it ('': nothing). Of people by name: who is quicker, never who loses. */
export function stretchSays(a: CompareAnswer, [from, to]: Span, part: number | null, who: Who): [string, string] {
  const { names, focus, ref = 0 } = who, cut = (s: string): [string, string] => { const i = s.indexOf('. '); return i < 0 ? [s, ''] : [s.slice(0, i + 1), s.slice(i + 2)] }
  if (part !== null) return cut(partSays(a, part, { ...who, alike: false }))
  if (from <= 0 && to >= 1) { const [gap, where = '', what = ''] = summary(a, who); return where ? [where, what] : [gap ?? '', ''] }
  const name = stretchName(a, [from, to])
  if ([focus, ref].some((i) => over(a.spans[i]!.holes, from, to))) return [`${name}: no GPS here on one of the laps, so its time is not known.`, '']
  const t = (i: number) => atFraction(a.laps[i]!.lap.t, to) - atFraction(a.laps[i]!.lap.t, from), ms = Math.round(1000 * (t(focus) - t(ref)))
  if (Math.abs(ms) < stretchLevel(a, [from, to], focus, ref)) return [`${name}: ${s2(ms)} apart, too close to tell.`, '']
  const quick = names[ms > 0 ? ref : focus]!
  return [`${name}: ${mid(quick)} ${is(quick)} ${s2(ms)} quicker.`, '']
}
