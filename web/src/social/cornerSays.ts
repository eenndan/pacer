// What each corner of a lap is worth, held against another lap (SRV-103, docs/walks/2026-12-28-lap-page.md): "85 km/h, 2.87 s" was no answer to "was my last corner good?" for eight of eight.
// Held against the quickest lap there: against the driver's own, GPS cannot tell in most corners, and against the best of everybody in each every corner is a loss. The figures and limits are Compare's. Pure.
import { lossesOf, lostCorners } from '../compare/say'
import { type CompareAnswer, partLevel, sumLevel } from '../compare/types'

export interface Verdict { n: number; last: boolean; /** Of this lap against the other; blind: one has no GPS there. */ is: 'lose' | 'level' | 'gain' | 'blind'; ms: number; /** What goes with it: "8 km/h slower at the slowest point". */ why: string; /** Against the second lap, ms, where GPS can tell. */ since: number | null }
const s2 = (ms: number): string => `${(Math.abs(ms) / 1000).toFixed(2)}\u00a0s`, list = (a: readonly string[]): string => (a.length < 2 ? a.join() : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`)
const NAMED = 3

/** This lap in slot 0, what it is held against in 1, and a second one in 2. */
export function verdicts(a: CompareAnswer): Verdict[] {
  const by = lossesOf(a, 0, 1), two = a.laps.length > 2 ? lossesOf(a, 0, 2) : null, lost = new Set(lostCorners(a, 0, 1).map((l) => l.part)), end = a.corners.at(-1)
  return a.corners.map((c): Verdict => {
    const find = (all: typeof by.lose) => all.find((l) => l.part === c.part), lose = find(by.lose), gain = find(by.gain), one = lose ?? gain ?? find(by.level), since = two && (find(two.lose) ?? find(two.gain))
    return { n: c.n, last: c === end, is: lose ? 'lose' : gain ? 'gain' : one ? 'level' : 'blind', ms: one?.lossMs ?? 0, why: lose ? (lost.has(c.part) ? lose.reason : 'won back on the way out') : '', since: since ? since.lossMs : null }
  })
}
/** `other`: whose lap, or "you". */
export const verdictSaid = (v: Verdict, other: string): string => (v.is === 'blind' ? 'No GPS here' : v.is === 'level' ? `As quick as ${other}` : `${s2(v.ms)} ${v.is === 'lose' ? 'slower' : 'quicker'}`)
export const sinceSaid = (v: Verdict, whom: string): string => (v.since === null ? '' : `${s2(v.since)} ${v.since < 0 ? 'quicker' : 'slower'} than ${whom}`)

/** All corners in two or three sentences, the last corner by name: that one is asked for. */
export function lapSaid(a: CompareAnswer, other: string): string {
  const all = verdicts(a), lost = lostCorners(a, 0, 1), won = lossesOf(a, 0, 1).gain.filter((l) => l.corner), level = all.filter((v) => v.is === 'level'), last = all.at(-1)
  const names = (of: readonly { corner?: number; lossMs: number }[]) => list([...of.slice(0, NAMED).map((l) => `C${l.corner} (${s2(l.lossMs)})`), ...(of.length > NAMED ? [`${of.length - NAMED} more`] : [])])
  const sum = (of: readonly { ms: readonly number[] }[]): number => of.reduce((s, p) => s + p.ms[0]! - p.ms[1]!, 0), ways = sum(a.parts.filter((p) => !p.corner)), rest = sum(a.parts) - [...lost, ...won].reduce((s, l) => s + l.lossMs, 0), out: string[] = []
  if (lost.length) out.push(`Time lost to ${other} in ${names(lost)}.`)
  if (won.length) out.push(`${lost.length ? 'Time won' : `Quicker than ${other}`} in ${names(won)}.`)
  if (Math.abs(ways) >= sumLevel(a, 'ways', 0, 1)) out.push(`${s2(ways)} ${ways > 0 ? 'lost' : 'won'} between the corners.`)
  // "0.27 and 0.17 are not 0.49: where is the rest?" (both coaches)
  else if (lost.length && lost.length <= NAMED && rest >= 20) out.push(`The other ${s2(rest)} is spread over the lap.`)
  if (level.length) out.push(`As quick${lost.length || won.length ? '' : ` as ${other}`} in ${level.length === all.length ? 'every corner' : level.length === 1 ? `C${level[0]!.n}` : `${level.length} of ${all.length}`}${last!.is === 'level' && level.length < all.length ? `, the last corner${level.length > 1 ? ' too' : ''}` : ''}.`)
  return out.join(' ')
}
/** Under this two laps are equally quick in a corner; where the corners differ, from the least to the most. */
export function equalSaid(a: CompareAnswer): string {
  const all = a.corners.map((c) => partLevel(a.parts[c.part]!, 0, 1)), lo = Math.min(...all), hi = Math.max(...all)
  return `GPS can tell two laps apart in a corner from ${lo === hi ? s2(lo) : `${(lo / 1000).toFixed(2)} to ${s2(hi)}`}. Nearer than that counts as equally quick.`
}
