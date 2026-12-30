// What each corner of a lap is worth, held against another lap (SRV-103, docs/walks/2026-12-28-lap-page.md): "85 km/h, 2.87 s" was no answer to "was my last corner good?" for eight of eight.
// Held against the quickest lap there: against the driver's own, GPS cannot tell in most corners, and against the best of everybody in each every corner is a loss. The figures and limits are Compare's. Pure.
import { hundredths } from '../app/format'
import { isLevel, slotLevel } from '../compare/level'
import { lossesOf, lostCorners } from '../compare/say'
import { restOn, runName, runsOf } from '../compare/spread'
import { type CompareAnswer, partLevel, sumLevel } from '../compare/types'
import { besideSaid } from './quicker'

/** A sentence. "Kev F." at its end has the stop already. */
const ended = (s: string): string => (s.endsWith('.') ? s : `${s}.`)
export interface Verdict { n: number; last: boolean; /** Of this lap against the other; blind: one has no GPS there. */ is: 'lose' | 'level' | 'gain' | 'blind'; ms: number; /** What goes with it: "8 km/h slower at the slowest point". */ why: string; /** Against the second lap, ms, where GPS can tell. */ since: number | null }
const s2 = (ms: number): string => `${hundredths(ms)}\u00a0s`, list = (a: readonly string[]): string => (a.length < 2 ? a.join() : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`)
const NAMED = 2

/** This lap in slot 0, what it is held against in 1, and a second one in 2. */
export function verdicts(a: CompareAnswer): Verdict[] {
  const by = lossesOf(a, 0, 1), two = a.laps.length > 2 ? lossesOf(a, 0, 2) : null, lost = new Set(lostCorners(a, 0, 1).map((l) => l.part)), end = a.corners.at(-1)
  return a.corners.map((c): Verdict => {
    const find = (all: typeof by.lose) => all.find((l) => l.part === c.part), lose = find(by.lose), gain = find(by.gain), one = lose ?? gain ?? find(by.level), since = two && (find(two.lose) ?? find(two.gain))
    return { n: c.n, last: c === end, is: lose ? 'lose' : gain ? 'gain' : one ? 'level' : 'blind', ms: one?.lossMs ?? 0, why: lose ? (lost.has(c.part) ? lose.reason : BACK) : '', since: since ? since.lossMs : null }
  })
}
/** What it says of a corner that costs nothing in the end: said with the loss itself, for in small grey letters under it the loss was believed alone (SRV-101). */
export const BACK = 'won back on the way out'
/** `other`: whose lap, or "you". */
export const verdictSaid = (v: Verdict, other: string): string => (v.is === 'blind' ? 'No GPS here' : v.is === 'level' ? `As quick as ${other}` : `${s2(v.ms)} ${v.is === 'lose' ? 'slower' : 'quicker'}`)
export const sinceSaid = (v: Verdict, whom: string): string => (v.since === null ? '' : `${s2(v.since)} ${v.since < 0 ? 'quicker' : 'slower'} than ${whom}`)

/** How good one corner is, while it goes round: under the lap's time. `by`, `second`: whose laps it is held against, in slots 1 and 2. */
export function judgedSaid(a: CompareAnswer, n: number, by: string, second?: string): string {
  const v = verdicts(a).find((x) => x.n === n)
  return v ? [second ? sinceSaid(v, second) : '', `${verdictSaid(v, by)}${v.is === 'lose' || v.is === 'gain' ? ` than ${by}` : ''}${v.why === BACK ? `, ${BACK}` : ''}`].filter(Boolean).join(', ') : ''
}

/** The whole gap first, in the app's one way of saying it: without it a lap 0.37 s behind, a little in every corner, read "as quick in every corner". Then where it is, and the last corner by name, which is asked for.
 *  What is left over is not explained: only Compare can tell what of it lies together. `whom`: as in "slower than ..."; `itsS`, `otherS`: the two lap times. */
export function lapSaid(a: CompareAnswer, whom: string, itsS: number, otherS: number): string {
  const s = itsS - otherS
  const all = verdicts(a), by = lossesOf(a, 0, 1), lost = lostCorners(a, 0, 1), lose = new Set(lost.map((l) => l.part)), won = by.gain.filter((l) => l.corner), back = by.lose.filter((l) => l.corner && !lose.has(l.part)), level = all.filter((v) => v.is === 'level'), blind = all.filter((v) => v.is === 'blind'), last = all.at(-1)!
  const names = (of: readonly { corner?: number; lossMs: number }[]) => list([...of.slice(0, of.length === NAMED + 1 ? of.length : NAMED).map((l) => `C${l.corner} (${s2(l.lossMs)})`), ...(of.length > NAMED + 1 ? [`${of.length - NAMED} more`] : [])])
  // The ways between the corners: not where a lap has no GPS, nor a way out that pays for its corner, which is said with that.
  const unseen = by.blind.some((l) => !l.corner), ways = a.parts.reduce((s, p, k) => s + (p.corner || back.some((b) => b.part === k - 1) ? 0 : p.ms[0]! - p.ms[1]!), 0), limit = slotLevel(a, 0, 1), out = [ended(besideSaid(s, limit, whom))]
  if (lost.length) out.push(`Lost in ${names(lost)}.`)
  if (won.length) out.push(`Won in ${names(won)}.`)
  if (back.length) out.push(`Lost in ${names(back)} and won back on the way out.`)
  if (!unseen && Math.abs(ways) >= sumLevel(a, 'ways', 0, 1)) out.push(`${s2(ways)} ${ways > 0 ? 'lost' : 'won'} between the corners.`)
  if (out.length < 2 && !isLevel(s, limit)) {
    const run = runsOf(a, 0, 1).filter((r) => r.ms * s > 0).sort((p, q) => Math.abs(q.ms) - Math.abs(p.ms))[0]
    out.push(run ? `${s2(run.ms)} of it in ${runName(run)}.` : `${restOn(a, 0, 1)}.`)
  }
  if (blind.length) out.push(`No GPS in ${list(blind.map((v) => `C${v.n}`))}.`)
  const one = level.length === 1
  if (level.length) out.push(`As quick in ${level.length === all.length ? 'every single corner' : one ? `C${level[0]!.n}` : `${level.length} of ${all.length} corners`}${last.is === 'level' && level.length < all.length ? `, the last${one ? '' : ' too'}` : ''}.`)
  return out.join(' ')
}
/** On a phone's first screen, in one line and a half: where the most is lost, and how the last corner was, which is asked for. The whole of it stands over the corners, one press further (`lapSaid`): five bold lines of
 *  seconds pushed what the driver had written off the screen (SRV-101). `gap`: the picture over it does not say how far the two are apart. */
export function shortSaid(a: CompareAnswer, whom: string, itsS: number, otherS: number, gap: boolean): string {
  const all = verdicts(a), by = lossesOf(a, 0, 1), s = itsS - otherS, near = isLevel(s, slotLevel(a, 0, 1)), last = all.at(-1)!, blind = all.filter((v) => v.is === 'blind'), out: string[] = gap ? [ended(besideSaid(s, slotLevel(a, 0, 1), whom))] : []
  if (blind.length === all.length) return [...out, 'No GPS in its corners.'].join(' ')
  const lost = lostCorners(a, 0, 1), back = all.filter((v) => v.why === BACK), won = all.filter((v) => v.is === 'gain').sort((p, q) => p.ms - q.ms).slice(0, NAMED), to = gap ? '' : ` to ${whom}, the quickest here`, than = gap ? '' : ` than ${whom}`, as = gap ? '' : ` as ${whom}`
  // A way between two corners is told where more went there than in any corner: "most" was said of 0.12 s in C1 while 0.6 s went on a straight.
  const way = by.lose.filter((l) => !l.corner && !back.some((v) => a.corners.find((c) => c.n === v.n)!.part === l.part - 1)).sort((p, q) => q.lossMs - p.lossMs)[0], from = way && a.corners.filter((c) => c.part < way.part).at(-1), first = way && way.lossMs > (lost[0]?.lossMs ?? 0) ? `${from ? `after C${from.n}` : 'before C1'} (${s2(way.lossMs)})` : ''
  const named = lost.slice(0, first ? 1 : NAMED), corners = named.length ? `in ${list(named.map((l) => `C${l.corner}${l.corner === last.n ? ', the last' : ''} (${s2(l.lossMs)})`))}` : '', most = [first, corners].filter(Boolean).join(' and '), quicker = list(won.map((v) => `C${v.n} (${s2(v.ms)})`))
  let told = named.some((l) => l.corner === last.n)
  if (most) out.push(`Lost most ${most}${to}.`)
  else if (s > 0 && !near) out.push(`A little lost all along the lap${to}${won.length ? `, but quicker in ${quicker}` : ', in no one corner'}.`)
  else if (won.length) out.push(back.length || blind.length || by.lose.length ? `Quicker${than} in ${quicker}.` : `Nowhere slower${than}, and quicker in ${quicker}.`)
  else if (back.length) out.push(`As quick${as} in the end.`)
  else { out.push(`As quick${as} in every corner${blind.length ? ' with GPS' : ''}.`); told = true }
  told ||= !most && won.some((v) => v.n === last.n)
  if (!told || last.is === 'blind') out.push(last.is === 'blind' ? 'Last corner: no GPS.' : last.is === 'level' ? 'Last corner: as quick.' : last.is === 'gain' ? `Last corner: ${s2(last.ms)} quicker.` : last.why === BACK ? 'Last corner: slower, but quicker out.' : `Last corner: ${s2(last.ms)} slower.`)
  return out.join(' ')
}
/** Under this two laps are equally quick in a corner; where the corners differ, from the least to the most. */
export function equalSaid(a: CompareAnswer): string {
  const all = a.corners.map((c) => partLevel(a.parts[c.part]!, 0, 1)), lo = Math.min(...all), hi = Math.max(...all)
  return `GPS can tell two laps apart in a corner from ${lo === hi ? s2(lo) : `${hundredths(lo)} to ${s2(hi)}`}. Nearer than that counts as equally quick here, and several such can add up.`
}
