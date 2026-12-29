// What the comparison says in words (WEB-205): the list of where the focus lap loses time, and a few sentences. By rules, from
// the figures on the page alone: differences that were measured, never a cause and never advice (studio/docs/refused-2026-09.md
// §16). Under 0.07 s two laps are level (docs/ACCURACY.md), two passes of a corner under what types.ts partLevel says, and nothing is said of who is quicker. Pure, no DOM, and light
// enough for the page; compare/check.ts holds it.

import { apartM as nearer, U, hundredths, shownM } from '../app/format'
import { atFraction } from '../social/maths'
import { type Differs, LEVEL, LONGER_M, brakeLimit, differsAt, does, is, isYou, lapMs, longerM, outsOf, over, reasonOf, runsOf, sharedOf, slower, stretchLevel, tradesOf, wholeIn } from './spread'
import { BRAKE_M, type CompareAnswer, type CornerCard, type Span, partLevel } from './types'

/** Hundredths with their sign; none on nothing. */
export const signed = (ms: number): string => { const v = hundredths(ms); return v === '0.00' ? v : `${ms < 0 ? '−' : '+'}${v}` }

export { LEVEL, type Differs, differsAt, lapMs, stretchLevel }
export { BRAKE_M }

/** One name to a slot; a slot called "You" gets its verbs. `alike`: same class and conditions, so that a difference may be called lost. */
export interface Who { names: readonly string[]; focus: number; ref?: number; alike?: boolean }

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
/** In the middle of a sentence. */
export const mid = (name: string) => (isYou(name) ? 'you' : name)
export const s2 = (ms: number) => `${hundredths(ms)} s`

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

export { LONGER_M, is, longerM, nearer, over, slower }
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
