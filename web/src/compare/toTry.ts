// The one thing to try at a corner (SRV-43): what the quicker of two laps did there that the other did not, as something to do, with its place on the
// track. Measured on that lap, not worked out by a model of the kart (refused: studio/docs/refused-2026-09.md §16), so whose it is stands beside it, and
// no gain is promised. Nothing where the loss, or what differs, is under what GPS can tell. Pure, no DOM; compare/check.ts holds it.
import { U, hundredths, kmh } from '../app/format'
import { backAt, slower as by, differsAt, elsewhere, gapOf, lapMs, longerM, lossAt, nearer, signed, speedsAt } from './say'
import { runName, thinIn } from './spread'
import { type CompareAnswer, type CornerCard, type Part, partLevel } from './types'
import { type Item, isThird, leadOf, rowsOf } from './walk'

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
  if (!after) return 'Level here, as far as GPS can tell.'
  return after.tip ? `${after.tip} Level in C${c.n} itself, but you lose ${signed(after.ms).slice(1)} s right after it.` : `Level in C${c.n} itself, as far as GPS can tell, but you lose ${signed(after.ms).slice(1)} s right after it.`
}
/** A corner that is level, with what is lost right after it. "Level here" stood under "Exit −7 km/h", and six of six asked whether there was something to do or not; "Leave it with 7 km/h more" did not say how (two of
 *  two). `tip`: what the other did otherwise in it, where they left it quicker, said as of a corner that is lost; ''. null: nothing is lost there. */
export function afterAt(a: CompareAnswer, c: CornerCard, me: number, them: number): { ms: number; tip: string } | null {
  const next = a.parts[c.part + 1], ms = next && !next.corner ? lossAt(a, c.part + 1, me, them) : 0
  if (!next || ms < partLevel(next, me, them) || holed(a, next, me, them) || blind(a, c, me, them) || Math.abs(lossAt(a, c.part, me, them)) >= partLevel(a.parts[c.part]!, me, them)) return null
  return { ms, tip: differsAt(a, c, them, me).exit > 0 ? asThey(a, c, me, them) : '' }
}
/** The same of all of them, where none is lost. */
export const noneIn = (a: CompareAnswer, me: number, them: number): string => (a.corners.every((c) => blind(a, c, me, them)) ? 'GPS says nothing certain of these two.' : 'No corner stands out, as far as GPS can tell.')
/** '': no one difference stands out. */
export function tryAt(a: CompareAnswer, c: CornerCard, me: number, them: number): string {
  return lostAt(a, c, me, them) === null ? '' : asThey(a, c, me, them)
}
/** What `them` did otherwise there, as something to do. */
function asThey(a: CompareAnswer, c: CornerCard, me: number, them: number): string {
  const d = differsAt(a, c, them, me), r = c.laps[them]!, f = c.laps[me]!, { onset } = speedsAt(a, c, them)
  const slowest = d.min > 0 ? `${by(r.min, f.min)} ${U.speed} more at the slowest point` : '', out = d.exit > 0 ? `${by(r.exit, f.exit)} ${U.speed} more at the exit` : ''
  const at = r.brakeM === null ? '' : `~${shownM(r.brakeM)} ${U.dist} before the apex`
  if (d.brakeM < 0) return `Brake ~${nearer(r.brakeM, f.brakeM)} ${U.dist} later: ${onset === null ? '' : `at ${kmh(onset)} ${U.speed}, `}${at}.`
  // Earlier is no gain by itself: only with the speed that came of it.
  if (d.brakeM > 0 && (slowest || out)) return `Brake ~${nearer(r.brakeM, f.brakeM)} ${U.dist} earlier: ${at}. Then ${slowest || out}.`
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

/** In a sentence: "from C3 to C5", "on the way from C4 to C5", "in C1 with the way out", "in the last third". */
const placed = (x: Item): string => { const place = x.name.replace(/\bline\b/i, 'the line').replace(/^The /, 'the '); return isThird(x) || (!x.run && !x.of && !/ to /.test(x.name)) ? `in ${place}` : !x.run && !x.of ? `on the way from ${place}` : x.run && !/ with | out of /.test(x.name) ? `from ${place}` : `in ${runName({ name: place })}` }
/** The corner to begin with on the whole lap: the one that costs most as the list counts it, with the way out where the two are one row. By the corner alone "Try in C8" stood under "You lose most in C1 and out of it", and
 *  "You lose most in C3 to C5" over "Try in C8" with no word why: three of three stopped at it (SRV-104.30). `why`: how much there is to win, and of what; or why it is not where the most is lost.
 *  `usual`: what the list has first, where it goes by what is usual. */
export function beginAt(a: CompareAnswer, me: number, them: number, usual?: Item | null): { c: CornerCard; ms: number; why: string } | null {
  if (me && them) { const x = startAt(a, me, them); return x && { ...x, why: '' } }
  const way = me ? 1 : -1, rows = rowsOf(a, me || them), told = [...rows.lose, ...rows.gain].flatMap((r) => (r.run ? r.of ?? [] : [r])), s = hundredths
  const all = a.corners.flatMap((c) => { const ms = lostAt(a, c, me, them), r = told.find((y) => y.from === c.part); return ms === null ? [] : [{ c, ms, all: r ? Math.max(0, way * r.ms) : ms, out: !!r?.of }] }).sort((p, q) => q.all - p.all || p.c.part - q.c.part)
  const x = usual ?? leadOf(a, me || them, way), most = all[0]
  if (!most) return null
  const { c, ms } = most, it = `${s(most.all)} s${most.out ? ' with the way out' : ''}`, there = !!x && (isThird(x) ? c.apex >= x.run!.span[0] && c.apex <= x.run!.span[1] : c.part >= x.from && c.part <= x.to)
  return { c, ms, why: !x || (usual && x.ms <= 0) || (there && (!x.run || usual)) ? '' : usual ? `You usually lose most ${placed(x)}; on this lap here, ${it}.`
    : there ? `${s(most.all)} of the ${s(x.ms)} s is in C${c.n}${most.out ? ' with the way out' : ''}.` : `You lose more ${placed(x)}${x.run ? ', but not in one place' : ''}. Of single corners this one costs most: ${it}.` }
}

/** Where the time is of a lap that is behind and has no corner to begin with (SRV-104.26): several parts together, a way between two corners or a third of the lap, whatever of them GPS can tell; else that it is a
 *  little everywhere. "Nothing for you to try. No corner stands out" stood over 0.9 s behind. `at`: what can be played of it. null: not behind, or nothing certain is known. `name`: "your other lap", "Hopper Hex". */
export function whereAt(a: CompareAnswer, me: number, them: number, name: string): { head: string; says: string; at: { name: string; x: Item } | null } | null {
  const gap = gapOf(a, me, them), s = hundredths
  if (gap < lapMs(a, me, them) || a.corners.every((c) => blind(a, c, me, them)) || (me && them)) return null
  const rows = rowsOf(a, me || them), x = leadOf(a, me || them, me ? 1 : -1), ms = Math.abs(x?.ms ?? 0), won = (me ? rows.gain : rows.lose).length > 0
  if (x) {
    const place = x.name.replace(/\bline\b/i, 'the line').replace(/^The /, 'the '), third = isThird(x), rest = third ? ' No one corner stands out.' : won || ms > 0.9 * gap ? '' : ' The rest is a little everywhere.'
    return { head: `You lose most ${placed(x)}`, says: ms > gap + 5 ? `${s(ms)} s against ${name}${elsewhere(ms, gap, true)}.${third ? rest : ''}` : `${!third && ms > 0.95 * gap ? 'Nearly all' : s(ms)} of the ${s(gap)} s against ${name}.${rest}`, at: { name: place, x: { ...x, ms } } }
  }
  const thin = thinIn(a, me, them)
  return thin ? { head: `You may lose it ${thin[0]}`, says: `${s(gap)} s against ${name}. ${s(thin[1])} s shows there, where GPS is sure only from ${s(thin[2])} s.` /* "GPS can tell from 0.07 s" stands above, of the lap */, at: null }
    : { head: 'You lose a little everywhere', says: `${s(gap)} s against ${name}, and no one place is enough for GPS to tell.`, at: null }
}
