// What the comparison says in words (WEB-205): the list of where the focus lap loses time, and a few sentences. By rules, from
// the figures on the page alone: differences that were measured, never a cause and never advice (studio/docs/refused-2026-09.md
// §16). Under 0.07 s two laps are level (docs/ACCURACY.md), two passes of a corner under what types.ts partLevel says, and nothing is said of who is quicker. Pure, no DOM, and light
// enough for the page; compare/check.ts holds it.

import { U, hundredths, kmh } from '../app/format'
import { atFraction } from '../social/maths'
import { type Differs, LEVEL, brakeLimit, differsAt, lapMs, outsOf, runsOf, stretchLevel, tradesOf, wholeIn } from './spread'
import { BRAKE_M, type CompareAnswer, type CornerCard, type Span, partLevel } from './types'

/** Hundredths with their sign; none on nothing. */
export const signed = (ms: number): string => { const v = hundredths(ms); return v === '0.00' ? v : `${ms < 0 ? '−' : '+'}${v}` }

export { LEVEL, type Differs, differsAt, lapMs, stretchLevel }
export { BRAKE_M }

/** One name to a slot; a slot called "You" gets its verbs. `alike`: same class and conditions, so that a difference may be called lost. */
export interface Who { names: readonly string[]; focus: number; ref?: number; alike?: boolean }

const isYou = (name: string) => name.toLowerCase() === 'you'
export const is = (name: string) => (isYou(name) ? 'are' : 'is')
const does = (name: string, verb: string) => (isYou(name) ? verb : `${verb}s`)
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
/** In the middle of a sentence. */
export const mid = (name: string) => (isYou(name) ? 'you' : name)
export const s2 = (ms: number) => `${hundredths(ms)} s`

/** Slower through the part than the reference, ms: below zero it is quicker. */
export const lossAt = (a: Pick<CompareAnswer, 'parts'>, part: number, focus: number, ref = 0): number => a.parts[part]!.ms[focus]! - a.parts[part]!.ms[ref]!
/** What became of a part that cost more than the lap: ", but win more elsewhere". Not "win it back": of two who were ahead before it, both heard that it comes afterwards (SRV-104.23). */
export const elsewhere = (lapGap: number, me: boolean, /** Under this the two laps are level (lapMs). */ level: number): string => (Math.abs(lapGap) < level ? `, and ${me ? 'win' : 'wins'} about as much elsewhere` : lapGap > 0 ? `, and ${me ? 'are' : 'is'} ${s2(lapGap)} behind over the lap` : `, but ${me ? 'win' : 'wins'} more elsewhere`)   /* "and win some of it back elsewhere": in one place more than all of that was won, and three of four stopped at "some" (SRV-104.37) */
export const gapOf = (a: Pick<CompareAnswer, 'parts'>, focus: number, ref = 0): number => a.parts.reduce((s, _, k) => s + lossAt(a, k, focus, ref), 0)

/** Nearer than this, metres, two ends of braking are one place; and the clocks it was measured for (insideTruth.ts, `check -- inside`). */
export const LONGER_M = 10
const LONGER_CLOCKS = 3
/** Metres that the focus lap brakes on for after the reference has stopped (under 0: the other way round), where both begin at about one place; 0: not told. */
export function longerM(a: CompareAnswer, c: CornerCard, focus: number, ref = 0): number {
  const f = c.laps[focus]!, r = c.laps[ref]!, from = c.apex - Math.max(f.brakeM ?? 0, r.brakeM ?? 0) / a.laps[0]!.lap.lengthM
  if (f.brakeM === null || r.brakeM === null || f.offM === null || r.offM === null || Math.max(a.unsteady[focus] ?? 0, a.unsteady[ref] ?? 0) >= LONGER_CLOCKS) return 0
  // `differsAt` tells no difference of two brake points that are far apart either, where the later kart had slowed already: those are not one place (SRV-104: "15 m longer", of a braking that was 4 m longer).
  if (Math.abs(f.brakeM - r.brakeM) >= brakeLimit(a, c, Math.max(f.brakeM, r.brakeM), focus, ref)) return 0
  if ([focus, ref].some((i) => over(a.spans[i]!.holes, from, c.apex))) return 0
  // As far apart as the two are shown: 17 and 6 are 11, though 11.6 were measured.
  return Math.abs(r.offM - f.offM) >= LONGER_M ? (Math.round(r.offM * U.m) - Math.round(f.offM * U.m)) / U.m : 0
}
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

export const over = (holes: readonly Span[], from: number, to: number) => holes.some(([a, b]) => a < to && b > from)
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

const shownM = (m: number) => Math.round(Math.abs(m) * U.m)
/** The same of two brake points, metres before the apex: 29 and 37 are 8 apart, though 8.6 were measured (SRV-69). */
export const nearer = (f: number | null, r: number | null): number => Math.abs(shownM(f ?? 0) - shownM(r ?? 0))
/** How far apart two speeds are, of the figures as they are shown (SRV-55): one difference is one number wherever it stands on the page. */
export const slower = (f: number, r: number): number => Math.abs(Number(kmh(f)) - Number(kmh(r)))
function reasonAt(a: CompareAnswer, part: number, focus: number, ref: number): string {
  const c = a.corners.find((k) => k.part === part)
  if (!c) return ''
  const d = differsAt(a, c, focus, ref), f = c.laps[focus]!, r = c.laps[ref]!
  if (d.brakeM > 0) return `brakes ~${nearer(f.brakeM, r.brakeM)} ${U.dist} earlier`
  // What was done comes before what came of it (SRV-104): "12 km/h slower" stood first, and the 12 m longer on the brake far below.
  const longer = longerM(a, c, focus, ref)
  if (longer > 0) return `on the brakes ~${shownM(longer)} ${U.dist} longer`
  if (d.min < 0) return `${slower(f.min, r.min)} ${U.speed} slower at the slowest point`
  if (d.exit < 0) return `${slower(f.exit, r.exit)} ${U.speed} slower on the way out`
  if (d.entry < 0) return `${slower(f.entry, r.entry)} ${U.speed} slower on the way in`
  return ''
}

/** The corners that are lost, those left out whose time is back on the way out of them, all of it or more, or so much that GPS cannot tell the rest (spread.ts): what words name, a card and what to try. */
export function lostCorners(a: CompareAnswer, focus: number, ref = 0): Loss[] {
  const runs = runsOf(a, focus, ref), back = new Set([...tradesOf(a, focus, ref), ...outsOf(a, focus, ref).filter((o) => o.ms < 0)].filter((o) => wholeIn(runs, o)).map((o) => o.from))
  return lossesOf(a, focus, ref).lose.filter((r) => r.corner && !back.has(r.part))
}
/** What is lost there is won back on the way out (`lostCorners`): ms of that way, under 0. A slower corner for a quicker way out is a line of its own, and no fault to mend. */
export const backAt = (a: CompareAnswer, c: CornerCard, me: number, them: number): number => (lossesOf(a, me, them).lose.some((r) => r.part === c.part) && !lostCorners(a, me, them).some((r) => r.part === c.part) ? lossAt(a, c.part + 1, me, them) : 0)
/** What is true of the quicker lap in every one of the corners, at most two things. `q`: its slot; `s`: the slower one's. */
function shared(a: CompareAnswer, cs: readonly CornerCard[], q: number, s: number, name: string): string[] {
  const span = (v: number[]) => { const lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? `${lo}` : `${lo}–${hi}` }
  const d = cs.map((c) => differsAt(a, c, q, s)), said: string[] = []
  if (!cs.length) return said
  for (const [sign, word] of [[-1, 'later'], [1, 'earlier']] as const) if (d.every((x) => sign * x.brakeM > 0)) said.push(`${does(name, 'brake')} ~${span(cs.map((c) => nearer(c.laps[q]!.brakeM, c.laps[s]!.brakeM)))} ${U.dist} ${word}`)
  if (!said.length) { const off = cs.map((c) => longerM(a, c, s, q)); if (off.every((x) => x > 0)) said.push(`${is(name)} done with the brakes ~${span(off.map(shownM))} ${U.dist} sooner`) }
  const min = d.every((x) => x.min > 0), exit = d.every((x) => x.exit > 0)
  if (min) said.push(`${is(name)} ${span(cs.map((c) => slower(c.laps[q]!.min, c.laps[s]!.min)))} ${U.speed} quicker at the slowest point`)
  if (said.length < 2 && exit) { const by = span(cs.map((c) => slower(c.laps[q]!.exit, c.laps[s]!.exit))); said.push(min ? `${by} on the way out` : `${is(name)} ${by} ${U.speed} quicker on the way out`) }
  if (!said.length && d.every((x) => x.entry > 0)) said.push(`${is(name)} ${span(cs.map((c) => slower(c.laps[q]!.entry, c.laps[s]!.entry)))} ${U.speed} quicker on the way in`)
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
