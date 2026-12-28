// What each corner of a lap is worth, held against another lap (SRV-103, docs/walks/2026-12-28-lap-page.md): "85 km/h, 2.87 s" was no answer to "was my last corner good?" for eight of eight.
// Held against the quickest lap there: against the driver's own, GPS cannot tell in most corners, and against the best of everybody in each every corner is a loss. The figures and limits are Compare's. Pure.
import { isLevel, slotLevel } from '../compare/level'
import { lossesOf, lostCorners } from '../compare/say'
import { SPREAD, runName, runsOf } from '../compare/spread'
import { type CompareAnswer, partLevel, sumLevel } from '../compare/types'
import { besideSaid } from './quicker'

export interface Verdict { n: number; last: boolean; /** Of this lap against the other; blind: one has no GPS there. */ is: 'lose' | 'level' | 'gain' | 'blind'; ms: number; /** What goes with it: "8 km/h slower at the slowest point". */ why: string; /** Against the second lap, ms, where GPS can tell. */ since: number | null }
const s2 = (ms: number): string => `${(Math.abs(ms) / 1000).toFixed(2)}\u00a0s`, list = (a: readonly string[]): string => (a.length < 2 ? a.join() : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`)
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

/** The whole gap first, in the app's one way of saying it: without it a lap 0.37 s behind, a little in every corner, read "as quick in every corner". Then where it is, and the last corner by name, which is asked for.
 *  What is left over is not explained: only Compare can tell what of it lies together. `whom`: as in "slower than ..."; `itsS`, `otherS`: the two lap times. */
export function lapSaid(a: CompareAnswer, whom: string, itsS: number, otherS: number): string {
  const s = itsS - otherS
  const all = verdicts(a), by = lossesOf(a, 0, 1), lost = lostCorners(a, 0, 1), lose = new Set(lost.map((l) => l.part)), won = by.gain.filter((l) => l.corner), back = by.lose.filter((l) => l.corner && !lose.has(l.part)), level = all.filter((v) => v.is === 'level'), blind = all.filter((v) => v.is === 'blind'), last = all.at(-1)!
  const names = (of: readonly { corner?: number; lossMs: number }[]) => list([...of.slice(0, of.length === NAMED + 1 ? of.length : NAMED).map((l) => `C${l.corner} (${s2(l.lossMs)})`), ...(of.length > NAMED + 1 ? [`${of.length - NAMED} more`] : [])])
  // The ways between the corners: not where a lap has no GPS, nor a way out that pays for its corner, which is said with that.
  const unseen = by.blind.some((l) => !l.corner), ways = a.parts.reduce((s, p, k) => s + (p.corner || back.some((b) => b.part === k - 1) ? 0 : p.ms[0]! - p.ms[1]!), 0), limit = slotLevel(a, 0, 1), out = [`${besideSaid(s, limit, whom)}.`]
  if (lost.length) out.push(`Lost in ${names(lost)}.`)
  if (won.length) out.push(`Won in ${names(won)}.`)
  if (back.length) out.push(`Lost in ${names(back)} and won back on the way out.`)
  if (!unseen && Math.abs(ways) >= sumLevel(a, 'ways', 0, 1)) out.push(`${s2(ways)} ${ways > 0 ? 'lost' : 'won'} between the corners.`)
  if (out.length < 2 && !isLevel(s, limit)) {
    const run = runsOf(a, 0, 1).filter((r) => r.ms * s > 0).sort((p, q) => Math.abs(q.ms) - Math.abs(p.ms))[0]
    out.push(run ? `${s2(run.ms)} of it in ${runName(run)}.` : `${SPREAD}.`)
  }
  if (blind.length) out.push(`No GPS in ${list(blind.map((v) => `C${v.n}`))}.`)
  const one = level.length === 1
  if (level.length) out.push(`As quick in ${level.length === all.length ? 'every single corner' : one ? `C${level[0]!.n}` : `${level.length} of ${all.length} corners`}${last.is === 'level' && level.length < all.length ? `, the last${one ? '' : ' too'}` : ''}.`)
  return out.join(' ')
}
/** On a phone's first screen, in one line and a half: where the most is lost, and how the last corner was, which is asked for. The whole of it stands over the corners, one press further (`lapSaid`): five bold lines of
 *  seconds pushed what the driver had written off the screen (SRV-101). `gap`: the picture over it does not say how far the two are apart. */
export function shortSaid(a: CompareAnswer, whom: string, itsS: number, otherS: number, gap: boolean): string {
  const all = verdicts(a), s = itsS - otherS, lost = lostCorners(a, 0, 1), last = all.at(-1)!, named = lost.slice(0, NAMED), won = all.filter((v) => v.is === 'gain').sort((p, q) => p.ms - q.ms), out: string[] = gap ? [`${besideSaid(s, slotLevel(a, 0, 1), whom)}.`] : [], to = gap ? '' : ` to ${whom}`
  const at = (n: number | undefined) => `C${n}${n === last.n ? ', the last' : ''}`
  if (named.length) out.push(`Lost most in ${list(named.map((l) => `${at(l.corner)} (${s2(l.lossMs)})`))}${to}.`)
  else if (won.length) out.push(`Nowhere slower${gap ? '' : ` than ${whom}`}, and quicker in ${list(won.slice(0, NAMED).map((v) => `C${v.n} (${s2(v.ms)})`))}.`)
  else out.push(isLevel(s, slotLevel(a, 0, 1)) || s < 0 ? `As quick in every corner${gap ? '' : ` as ${whom}`}.` : `A little lost everywhere${to}, in no one corner.`)
  if (named.length && !named.some((l) => l.corner === last.n) && last.is !== 'blind') out.push(last.is === 'level' ? 'Last corner: as quick.' : last.is === 'gain' ? `Last corner: ${s2(last.ms)} quicker.` : lost.some((l) => l.corner === last.n) ? `Last corner: ${s2(last.ms)} slower.` : 'Last corner: slower, but quicker out.')
  return out.join(' ')
}
/** Under this two laps are equally quick in a corner; where the corners differ, from the least to the most. */
export function equalSaid(a: CompareAnswer): string {
  const all = a.corners.map((c) => partLevel(a.parts[c.part]!, 0, 1)), lo = Math.min(...all), hi = Math.max(...all)
  return `GPS can tell two laps apart in a corner from ${lo === hi ? s2(lo) : `${(lo / 1000).toFixed(2)} to ${s2(hi)}`}. Nearer than that counts as equally quick here, and several such can add up.`
}
