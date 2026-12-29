// The one thing to try at a corner (SRV-43): what the quicker of two laps did there that the other did not, as something to do, with its place on the
// track. Measured on that lap, not worked out by a model of the kart (refused: studio/docs/refused-2026-09.md §16), so whose it is stands beside it, and
// no gain is promised. Nothing where the loss, or what differs, is under what GPS can tell. Pure, no DOM; compare/check.ts holds it.
import { U, hundredths, kmh } from '../app/format'
import { backAt, slower as by, differsAt, elsewhere, gapOf, lapMs, longerM, lossAt, nearer, signed, speedsAt, LEVEL } from './say'
import { alikeIn, brakeLimit, runName, thinIn } from './spread'
import { BRAKE_M, type CompareAnswer, type CornerCard, type Part, partLevel, speedLevel } from './types'
import { type Item, heldCorner, isThird, leadOf, rowsOf, placed } from './walk'

const shownM = (m: number): number => Math.round(Math.abs(m) * U.m)
/** No GPS on one of the two there, or two laps that do not lie on one another. */
const holed = (a: CompareAnswer, p: Part, me: number, them: number): boolean => !a.laps[me]!.real || !a.laps[them]!.real || [me, them].some((i) => a.spans[i]!.holes.some(([f, t]) => f < p.to && t > p.from))
const blind = (a: CompareAnswer, c: CornerCard, me: number, them: number): boolean => holed(a, a.parts[c.part]!, me, them)
/** ms that `me` loses to `them` there; null: level, ahead, no GPS on one of the two, or two laps that do not lie on one another. */
export function lostAt(a: CompareAnswer, c: CornerCard, me: number, them: number): number | null {
  const p = a.parts[c.part]!, ms = lossAt(a, c.part, me, them)
  if (blind(a, c, me, them)) return null
  return ms >= partLevel(p, me, them) && !backAt(a, c, me, them) ? ms : null
}
/** Why there is nothing to try at a corner that is not lost (`lostAt` null). */
export function noneAt(a: CompareAnswer, c: CornerCard, me: number, them: number): string {
  const p = a.parts[c.part]!, ms = lossAt(a, c.part, me, them)
  if (blind(a, c, me, them)) return 'GPS says nothing certain here.'
  const back = ms > 0 ? backAt(a, c, me, them) : 0
  if (back) return `A trade: ${signed(ms).slice(1)} s lost here, ${signed(-back).slice(1)} s won back on the way out.`
  if (ms <= -partLevel(p, me, them)) return `You are ${signed(-ms).slice(1)} s quicker here.`
  const after = afterAt(a, c, me, them)
  if (!after) {
    // "Level here" stood beside "you lose 0.32 s" of the corners round it: what is lost in each is under what GPS can tell, and together it is not.
    const x = ms > 0 ? leadOf(a, me || them, me ? 1 : -1) : null, lost = Math.abs(x?.ms ?? 0), within = !!x?.run && !isThird(x) && c.apex > x.run.span[0] && c.apex < x.run.span[1], tip = within ? asThey(a, c, me, them) : '', how = within ? howAt(a, x!.run!.span, me, them) : null
    // What is told of the corner itself goes first: "out of all three" stood over its own "Exit Level, Slowest −4".
    return tip ? `${tip} C${c.n} is part of ${plainOf(x!)}, where you lose ${hundredths(lost)} s; by itself it is too close to tell.` : how ? `C${c.n} is part of ${plainOf(x!)}, where you lose ${hundredths(lost)} s: on average ${how.by} slower ${how.where}${how.most && `, and ${how.most}`}.` : 'Level here, as far as GPS can tell.'
  }
  return after.tip ? `${after.tip} Level in C${c.n} itself, but you lose ${signed(after.ms).slice(1)} s right after it.` : `Level in C${c.n} itself, as far as GPS can tell, but you lose ${signed(after.ms).slice(1)} s right after it.`
}
/** A corner that is level, with what is lost right after it. "Level here" stood under "Exit −7 km/h", and six of six asked whether there was something to do or not; "Leave it with 7 km/h more" did not say how (two of
 *  two). `tip`: what the other did otherwise in it, where they left it quicker, said as of a corner that is lost; ''. null: nothing is lost there. */
export function afterAt(a: CompareAnswer, c: CornerCard, me: number, them: number): { ms: number; tip: string } | null {
  const next = a.parts[c.part + 1], ms = next && !next.corner ? lossAt(a, c.part + 1, me, them) : 0
  if (!next || ms < partLevel(next, me, them) || holed(a, next, me, them) || blind(a, c, me, them) || Math.abs(lossAt(a, c.part, me, them)) >= partLevel(a.parts[c.part]!, me, them)) return null
  return { ms, tip: differsAt(a, c, them, me).exit > 0 ? asThey(a, c, me, them) : '' }
}
/** "C2 to C4", "C1 with the way to it". */
const plainOf = (x: Item): string => runName({ name: x.name.replace(/\bline\b/i, 'the line').replace(/^The /, 'the ') }).replace(/ together$/, '')
/** The same of all of them, where none is lost. */
export const noneIn = (a: CompareAnswer, me: number, them: number): string => (a.corners.every((c) => blind(a, c, me, them)) ? 'GPS says nothing certain of these two.' : 'No corner stands out, as far as GPS can tell.')
/** '': no one difference stands out. */
export function tryAt(a: CompareAnswer, c: CornerCard, me: number, them: number): string {
  return lostAt(a, c, me, them) === null ? '' : asThey(a, c, me, them)
}
/** What to do at a corner: in it, or, where that is level, on the way out of it. */
export const doAt = (a: CompareAnswer, c: CornerCard, me: number, them: number): string => tryAt(a, c, me, them) || (afterAt(a, c, me, them)?.tip ?? '')
/** What `them` did otherwise there, as something to do. */
function asThey(a: CompareAnswer, c: CornerCard, me: number, them: number): string {
  const d = differsAt(a, c, them, me), r = c.laps[them]!, f = c.laps[me]!, { onset } = speedsAt(a, c, them)
  const slowest = d.min > 0 ? `${by(r.min, f.min)} ${U.speed} more at the slowest point` : '', out = d.exit > 0 ? `${by(r.exit, f.exit)} ${U.speed} more at the exit` : ''
  const at = r.brakeM === null ? '' : `~${shownM(r.brakeM)} ${U.dist} before the apex`
  if (d.brakeM < 0) return `Brake ~${nearer(r.brakeM, f.brakeM)} ${U.dist} later: ${onset === null ? '' : `at ${kmh(onset)} ${U.speed}, `}${at}.`
  // Earlier is no gain by itself: only with the speed that came of it.
  if (d.brakeM > 0 && (slowest || out)) return `Brake ~${nearer(r.brakeM, f.brakeM)} ${U.dist} earlier: ${at}. Then ${slowest || out}.`
  // Of 75 made-up recordings none that braked early or was slow in the middle gathered speed this much later and left slower (SRV-104.46). By how many metres is not said: it came out a third more than the throttle was late. Slower in the middle as well, that comes first.
  if (d.exit > 0 && d.exit >= 2 * d.min && (f.goM ?? 0) - (r.goM ?? 0) >= 10) return `Get on the throttle sooner: ${out}.`
  // Both begin to brake at about one place, and one lets go sooner: that is what to do, and the speed is what comes of it (SRV-104).
  const longer = longerM(a, c, me, them)
  if (longer > 0 && (slowest || out)) return `Be done with the brakes ~${shownM(longer)} ${U.dist} sooner: ~${shownM(r.offM!)} ${U.dist} before the apex.`   // the debrief's words (app/lead.ts), and no more than that: a phone keeps two lines for it, in wide letters too, and the speed stands over it and in the list
  if (slowest) return `Carry ${slowest}: ${kmh(r.min)} ${U.speed}.`
  if (out) return `Carry ${out}: ${kmh(r.exit)} ${U.speed}.`
  return d.entry > 0 ? `Come in with ${by(r.entry, f.entry)} ${U.speed} more: ${kmh(r.entry)} ${U.speed}.` : ''
}
/** What my later lap does otherwise there than my earlier one, of the same things; '': nothing that GPS can tell. */
export function didAt(a: CompareAnswer, c: CornerCard, now: number, then: number): string {
  if (!a.laps[now]!.real || !a.laps[then]!.real) return ''
  const d = differsAt(a, c, now, then), n = c.laps[now]!, w = c.laps[then]!, said: string[] = []
  if (d.brakeM) said.push(`brake ~${nearer(n.brakeM, w.brakeM)} ${U.dist} ${d.brakeM < 0 ? 'later' : 'earlier'}`)
  if (d.min) said.push(`carry ${by(n.min, w.min)} ${U.speed} ${d.min > 0 ? 'more' : 'less'} at the slowest point`)
  else if (d.exit) said.push(`carry ${by(n.exit, w.exit)} ${U.speed} ${d.exit > 0 ? 'more' : 'less'} at the exit`)
  else if (d.entry && !d.brakeM) said.push(`come in with ${by(n.entry, w.entry)} ${U.speed} ${d.entry > 0 ? 'more' : 'less'}`)
  return said.length ? `You now ${said.join(' and ')}.` : ''
}
/** The corner to begin with: `wanted` where time is lost there, else the one that costs the most. */
export function startAt(a: CompareAnswer, me: number, them: number, wanted?: (c: CornerCard) => boolean): { c: CornerCard; ms: number } | null {
  const all = a.corners.flatMap((c) => { const ms = lostAt(a, c, me, them); return ms === null ? [] : [{ c, ms }] })
  return (wanted && all.find((x) => wanted(x.c))) || (all.sort((p, q) => q.ms - p.ms || p.c.part - q.c.part)[0] ?? null)
}

/** The corner to begin with on the whole lap: the one that costs most as the list counts it, with the way out where the two are one row. By the corner alone "Try in C8" stood under "You lose most in C1 and out of it", and
 *  "You lose most in C3 to C5" over "Try in C8" with no word why: three of three stopped at it (SRV-104.30). `why`: how much there is to win, and of what; or why it is not where the most is lost.
 *  `usual`: what the list has first, where it goes by what is usual. */
export function beginAt(a: CompareAnswer, me: number, them: number, usual?: Item | null): { c: CornerCard; ms: number; why: string; /** Its row in the list, where that has the way out with it, and what both cost. */ whole?: { x: Item; ms: number } } | null {
  if (me && them) { const x = startAt(a, me, them); return x && { ...x, why: '' } }
  const way = me ? 1 : -1, rows = rowsOf(a, me || them), told = [...rows.lose, ...rows.gain].flatMap((r) => (r.run ? r.of ?? [] : [r])), s = hundredths
  const all = a.corners.flatMap((c) => { const ms = lostAt(a, c, me, them), r = told.find((y) => y.from === c.part); return ms === null ? [] : [{ c, ms, all: r ? Math.max(0, way * r.ms) : ms, out: !!r?.of, r }] }).sort((p, q) => q.all - p.all || p.c.part - q.c.part)
  const x = usual ?? leadOf(a, me || them, way), most = all[0]
  if (!most) return null
  const { c, ms } = most, it = `${s(most.all)} s${most.out ? ' with the way out' : ''}`, there = !!x && (isThird(x) ? c.apex >= x.run!.span[0] && c.apex <= x.run!.span[1] : c.part >= x.from && c.part <= x.to)
  return { c, ms, ...(most.out && most.all > 0 ? { whole: { x: most.r!, ms: most.all } } : {}), why: !x || (usual && x.ms <= 0) || (there && (!x.run || usual)) ? '' : usual ? `You usually lose most ${placed(x)}; on this lap here, ${it}.`
    : there ? `${s(most.all)} of the ${s(x.ms)} s is in C${c.n}${most.out ? ' with the way out' : ''}.` : `You lose more ${placed(x)}${x.run ? ', but not in one place' : ''}. Of single corners this one costs most: ${it}.` }
}

export interface Where { head: string; says: string; at: { name: string; x: Item; /** Won there, and not lost. */ won?: true } | null; /** What the other does otherwise all through it. */ how?: string; /** A corner to drive otherwise: `head` says how, for the way out of it. */ c?: CornerCard }
/** Lost alike in all three thirds, twice what GPS can tell of the lap, and no corner that is lost by itself: no place is where "most" is lost. For the film's line, the list and what stands under them. */
export const alongAt = (a: CompareAnswer, me: number, them: number): { ms: number; at: string }[] | null => { const gap = gapOf(a, me, them), x = gap >= 2 * lapMs(a, me, them) && !startAt(a, me, them) ? leadOf(a, me || them, me ? 1 : -1) : null; return x && (isThird(x) || Math.abs(x.ms) <= gap / 3) ? alikeIn(a, me, them) : null }
const MEAN_MS = 1.5 / 3.6
const COUNT = ['', '', 'two', 'three', 'four', 'five', 'six']
/** What the other does otherwise through several corners, in none of them enough by itself, in parts for whoever says it: `by` "2 to 3 km/h", `where` "into and out of the four corners". */
export interface How { by: string; where: string; most: string; brakes: string }
/** The same all through: that was the answer to "what does Robin do differently from C3 to C6?", and nothing said it (SRV-104.34). null: nothing is alike in them. */
export function howAt(a: CompareAnswer, [from, to]: readonly [number, number], me: number, them: number): How | null {
  const cs = a.corners.filter((c) => c.apex > from && c.apex < to), n = cs.length
  if (n < 2 || !a.laps[me]!.real || !a.laps[them]!.real || cs.some((c) => blind(a, c, me, them))) return null
  // A mean of n corners, each of them the same way: less than one corner asks for, and no less than 1.5 km/h: "about 1" is nothing to drive by. By a clock that is off, all of it: that puts the speed off alike in each.
  const one = speedLevel(a, me, them), level = Math.max(a.unsteady[me] ?? 0, a.unsteady[them] ?? 0) ? one : Math.max(one / Math.sqrt(n), MEAN_MS)
  const mean = (k: 'entry' | 'min' | 'exit'): number => { const d = cs.map((c) => c.laps[them]![k] - c.laps[me]![k]), m = d.reduce((s, v) => s + v, 0) / n; return d.every((v) => v > 0) && m >= level ? m : 0 }
  const got = ([['into', mean('entry')], ['through', mean('min')], ['out of', mean('exit')]] as const).filter(([, v]) => v), v = got.map(([, x]) => Math.round(Number(kmh(x)))), [lo, hi] = [Math.min(...v), Math.max(...v)]
  if (!got.length || !lo) return null
  // The one that stands out by itself is named with it: "out of all three" over a corner that says "Exit Level, Slowest −4" was dear to two of two.
  const top = cs.flatMap((c) => { const x = differsAt(a, c, them, me), r = c.laps[them]!, f = c.laps[me]!; return [{ n: c.n, by: x.min, says: `${by(r.min, f.min)} ${U.speed} slower at the slowest point` }, { n: c.n, by: x.exit, says: `${by(r.exit, f.exit)} ${U.speed} slower at the exit` }] }).sort((p, q) => q.by - p.by)[0]!
  // At the same places only where every one of them has a brake point of both, near enough to one another; that a later kart had slowed already is no "same place".
  const d = cs.map((c) => differsAt(a, c, them, me).brakeM), later = cs.filter((_, i) => d[i]! < 0).map((c) => `C${c.n}`), same = cs.every((c) => { const [p, q] = [c.laps[me]!.brakeM, c.laps[them]!.brakeM]; return p !== null && q !== null && Math.min(p, q) >= BRAKE_M && Math.abs(p - q) < brakeLimit(a, c, Math.max(p, q), p > q ? me : them, p > q ? them : me) })
  const words = got.map(([w]) => w), listed = (l: readonly string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]!)
  return { by: `about ${lo === hi ? lo : `${lo} to ${hi}`} ${U.speed}`, where: `${listed(words)} the ${COUNT[n] ?? n} corners`, most: top.by > 0 && Number(kmh(top.by)) > hi + 1 ? `in C${top.n} ${top.says}` : '',
    brakes: same ? 'You brake at the same places.' : later.length && d.every((x) => x <= 0) ? `They brake later in ${listed(later)}.` : '' }
}
/** Another lap of one's own. */
const OWN = /^(your|Lap \d+)\b/
/** "They" are another driver; of one's own two laps it is said of the lap. */
const howSays = (h: How | null, name: string): string | undefined => { const own = OWN.test(name); return h ? `You are on average ${h.by} slower ${own ? 'than on your other lap' : 'than they are'} ${h.where}${h.most && `, and ${h.most}`}.${h.brakes && ` ${own ? h.brakes.replace('They brake later', 'There you brake later') : h.brakes}`}` : undefined }

/** Where the time is of a lap that is behind and has no corner to begin with (SRV-104.26): several parts together, a way between two corners or a third of the lap, whatever of them GPS can tell; else that it is a
 *  little everywhere. "Nothing for you to try. No corner stands out" stood over 0.9 s behind. `at`: what can be played of it. null: not behind, or nothing certain is known. `name`: "your other lap", "Hopper Hex". */
export function whereAt(a: CompareAnswer, me: number, them: number, name: string): Where | null {
  const gap = gapOf(a, me, them), s = hundredths
  if (gap < lapMs(a, me, them) || a.corners.every((c) => blind(a, c, me, them)) || (me && them)) return null
  const alike = alongAt(a, me, them)
  if (alike) return { head: 'You lose all along the lap', says: `${alike.map((t) => `${s(t.ms)} s in ${t.at}`).join(', ')}.`, at: null, how: howSays(howAt(a, [0, 1], me, them), name) }
  const rows = rowsOf(a, me || them), x = leadOf(a, me || them, me ? 1 : -1), ms = Math.abs(x?.ms ?? 0), won = (me ? rows.gain : rows.lose).length > 0
  if (x) {
    const place = x.name.replace(/\bline\b/i, 'the line').replace(/^The /, 'the '), third = isThird(x), rest = third ? ' No one corner stands out.' : won || ms > 0.9 * gap ? '' : ' The rest is a little everywhere.'
    // Asked for in ninety seconds between two runs: "You lose most on the way from C3 to C4" was where, and what to do about it had to be worked out of two more tabs (SRV-104.46).
    const c = x.from === x.to ? a.corners.find((k) => k.part === x.from - 1) : undefined, tip = c && afterAt(a, c, me, them)?.tip
    if (c && tip) return { head: `Out of C${c.n}`, says: tip, at: { name: place, x: { ...x, ms } }, how: `${ms > 0.95 * gap ? 'Nearly all' : s(ms)} of the ${s(gap)} s against ${name} is on the way from ${place}.`, c }
    return { head: `You lose most ${placed(x)}`, says: ms > gap + 5 ? `${s(ms)} s against ${name}${elsewhere(gap, true, lapMs(a, me, them))}.${third ? rest : ''}` : `${!third && ms > 0.95 * gap ? 'Nearly all' : s(ms)} of the ${s(gap)} s against ${name}.${rest}`, at: { name: place, x: { ...x, ms } }, how: x.run ? howSays(howAt(a, x.run.span, me, them), name) : undefined }
  }
  const thin = thinIn(a, me, them)
  return thin ? { head: `You may lose it ${thin[0]}`, says: `${s(gap)} s against ${name}. ${s(thin[1])} s shows there, where GPS is sure only from ${s(thin[2])} s.` /* of a near one "GPS can tell from 0.07 s" stands above, of the lap */, at: null }
    : { head: 'You lose a little everywhere', says: `${s(gap)} s against ${name}, and no one place is enough for GPS to tell.`, at: null }
}
/** The stretch where `me` lost the most to `them` though GPS is sure of no part of it: the curve is red there, and "nowhere" alone was not believed (SRV-104.34). null: under what any two laps are apart by. */
function mayAt(a: CompareAnswer, me: number, them: number): string | null {
  let best = { ms: 0, from: 0, to: 0 }, ms = 0, from = 0
  const d = (k: number) => lossAt(a, k, me, them), s = hundredths
  a.parts.forEach((_, k) => { if (ms <= 0) { ms = 0; from = k } ms += d(k); if (ms > best.ms) best = { ms, from, to: k } })
  // Not from a part that has next to nothing of it.
  while (best.from < best.to && d(best.from) < 15) { best.ms -= d(best.from); best.from++ }
  while (best.to > best.from && d(best.to) < 15) { best.ms -= d(best.to); best.to-- }
  const ps = a.parts.slice(best.from, best.to + 1), c = ps.filter((p) => p.corner), name = (p: Part, i: number) => `${s(d(best.from + i))} s ${p.corner ? `in ${p.name}` : i ? 'on the way out' : `on the way from ${p.name.replace(/\bline\b/i, 'the line')}`}`
  if (best.ms < LEVEL || ps.some((p, i) => d(best.from + i) >= partLevel(p, me, them))) return null
  return ps.length === 1 ? `${name(ps[0]!, 0)}, too little for GPS to be sure of` : ps.length === 2 ? `${ps.map(name).join(' and ')}, each too little for GPS to be sure of` : `${s(best.ms)} s ${c.length > 1 ? `from ${c[0]!.name} to ${c.at(-1)!.name}` : `round ${c[0]!.name}`}, part by part too little for GPS to be sure of`
}
/** Of a lap that is not behind and has nothing to try: that the other is quicker nowhere, or where it is all the same. "Where is she quicker than I?" got "Nothing for you to try", and two read down seventeen rows of plus and
 *  minus (SRV-101). `theirs`: it is their lap that is looked at: a coach asks where they lose, and "quicker nowhere" answered something else (two of two). null: behind, or nothing certain is known. */
export function aheadAt(a: CompareAnswer, me: number, them: number, name: string, theirs = false): Where | null {
  const gap = gapOf(a, me, them), limit = lapMs(a, me, them), s = hundredths, Name = name[0]!.toUpperCase() + name.slice(1)
  if (gap >= limit || a.corners.every((c) => blind(a, c, me, them)) || (me && them)) return null
  const rows = rowsOf(a, me || them), [lost] = me ? rows.lose : rows.gain, [won] = me ? rows.gain : rows.lose
  if (lost) return { head: `${Name} is quicker ${placed(lost)}`, says: `${s(lost.ms)} s there${gap <= -limit ? `, and you are ${s(gap)} s ahead over the lap` : ''}.`, at: { name: plainOf(lost), x: { ...lost, ms: Math.abs(lost.ms) } }, how: lost.run ? howSays(howAt(a, lost.run.span, me, them), name) : undefined }
  // Won here and lost again on the way out: "nowhere" stood over a row that said so.
  const trade = [...rows.trades].sort((p, q) => Math.abs(q.of![0]!.ms) - Math.abs(p.of![0]!.ms))[0], first = trade && (me ? 1 : -1) * trade.of![0]!.ms > 0, part = trade?.of![first ? 0 : 1]
  const swap = part ? { where: first ? `in ${trade!.of![0]!.name}` : `on the way out of ${trade!.of![0]!.name}`, says: `${s(part.ms)} s there, which you ${first ? 'win back on the way out' : 'had won in the corner'}` } : null
  if (gap > -limit) return { head: 'Level all along the lap', says: swap ? `As far as GPS can tell, but for ${swap.says.replace(' there,', ` ${swap.where},`)}.` : won ? `As far as GPS can tell, but for ${s(won.ms)} s that you win ${placed(won)}.` : 'No part of it differs by more than GPS can tell.', at: null }
  // Who is ahead may be a coach, and looked for what to say (two of two).
  const may = swap ? null : mayAt(a, me, them), k = won ? heldCorner(a, won) : null, c = a.corners.find((y) => y.part === k), tip = c && !OWN.test(name) ? tryAt(a, c, them, me) : '', of = won ? `${s(won.ms)}${Math.abs(won.ms) < -gap + 5 ? ` of the ${s(gap)}` : ''} s` : ''
  const at = won ? { name: plainOf(won), x: won, won: true as const } : null, how = tip ? `For ${name} to try there: ${tip[0]!.toLowerCase()}${tip.slice(1)}` : undefined
  if (theirs && won) return { head: `${Name} loses most ${placed(won)}`, says: `${of} against you. They are quicker ${swap ? `${swap.where}: ${swap.says}` : `nowhere${may ? ' for sure' : ', as far as GPS can tell'}`}.`, at, how }
  return { head: swap ? `${Name} is quicker ${swap.where}` : `${Name} is quicker nowhere${may ? ' for sure' : ''}`, says: `${swap ? `${swap.says}.` : may ? `${may}.` : 'As far as GPS can tell.'} You win ${won ? `most ${placed(won)}, ${of}` : `the ${s(gap)} s a little everywhere`}.`, at, how }
}
