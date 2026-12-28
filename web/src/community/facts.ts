// Two laps held against each other, in figures (WEB-204): the one place the community's words with a number in them come from. A worker does
// the sum (compare/ask.ts, as for the full comparison); each pair is asked once.
import { U, hundredths, kmh } from '../app/format'
import { askAs, wandered } from '../compare/ask'
import { type Run, SPREAD, runsOf } from '../compare/spread'
import { heldCorner, rowsOf } from '../compare/walk'
import { isLevel, lapLevel } from '../compare/level'
import { nameOf } from '../compare/names'
import type { Aligned, CompareAsk, Part } from '../compare/types'
import { outlineOf } from './reader'
import { api } from '../social/api'
import type { LapPost } from '../social/contracts'
import { comparedOf, differsIn, takeaway, type Compared, type Corner, type CornerRow } from '../social/learn'
import { dice } from './scenes'
import { secs } from '../social/quicker'

/** `a` is the learner. */
export interface Facts {
  a: LapPost; b: LapPost
  /** a − b, seconds: above 0, a is slower. */
  dS: number
  /** Under what GPS can tell (compare/level.ts) between two people's laps nothing is said to be quicker (docs/ACCURACY.md). */
  level: boolean
  corners: Corner[]
  compared: Compared
  /** Both laid on a's places, a first; and the lap in parts, `ms` in that order: what CompareCard.tsx draws. */
  laps: Aligned[]; parts: Part[]
  /** Parts that tell only together, b against a: the map has their colour too. */ runs: Run[]
  /** Where a loses at least the corner's level, the most first. */
  lost: CornerRow[]
  /** And where it gains that much. */
  won: CornerRow[]
  /** The corner Compare puts first for a, with its way out: a card named another one than the page it was sent from (SRV-104.26). */
  first?: number | undefined
  /** In one sentence. */
  line: string
}
const asked = new Map<string, Promise<Facts>>()
/** `of`: the post they are of, whose author may have had them by their films (SRV-62). */
export function factsOf(a: LapPost, b: LapPost, of?: string): Promise<Facts> {
  const key = `${a.id} ${b.id} ${of ?? ''}`, was = asked.get(key)
  if (was) return was
  const drop = (): void => void asked.delete(key), now = work(a, b, of, drop)
  asked.set(key, now)
  now.catch(drop)
  if (asked.size > 60) asked.delete(asked.keys().next().value!)
  return now
}
/** `soon`: its author's films may yet be read, so it is asked anew the next time. */
async function work(a: LapPost, b: LapPost, of: string | undefined, soon: () => void): Promise<Facts> {
  const [la, lb, outline] = await Promise.all([api.telemetry(a.id), api.telemetry(b.id), outlineOf(a.track.id)])
  const q: CompareAsk = { laps: [la, lb], ref: 0, outline }, answer = await askAs(of, q, [a.id, b.id]), { laps, parts, ...more } = answer, { corners, compared } = comparedOf({ laps, parts, spans: more.spans, corners: more.corners, unsteady: more.unsteady, asks: more.asks }, 1)
  if (of && wandered(q, answer, 1) && !laps[1]!.lent) soon()
  const dS = Math.round((a.lapTimeS - b.lapTimeS) * 1000) / 1000, same = a.author.id === b.author.id, level = isLevel(dS, lapLevel(a, b))   // as Compare has it, of one driver's laps too
  const top = rowsOf(answer, 1).gain[0], part = top ? heldCorner(answer, top) : null
  return { a, b, dS, level, corners, compared, laps, parts, runs: runsOf(answer, 1), first: answer.corners.find((c) => c.part === part)?.n, lost: compared.rows.filter((r) => r.dMs >= r.levelMs).sort((p, q) => q.dMs - p.dMs), won: compared.rows.filter((r) => r.dMs <= -r.levelMs).sort((p, q) => p.dMs - q.dMs),
    line: level ? `${secs(dS)} apart, too close for GPS to be sure.` : takeaway(compared, { is: 'a', name: same ? 'this lap' : a.author.name, other: same ? 'the other' : b.author.name }) }
}
/** How far over a corner's own limit it must be to be what a comparison is shown for, and how many such corners make one worth opening first. */
const CLEARLY = 1.3, ENOUGH = 2
/** Of these pairs, the slower lap first, the first in which two corners say clearly where the time went; else the one with most to say, by corners
 *  clearly lost, then lost, then won. What a page opens on by itself is to have an answer. */
export async function clearest(all: readonly (readonly [LapPost, LapPost])[], most = 6): Promise<readonly [LapPost, LapPost] | null> {
  let best: { p: readonly [LapPost, LapPost]; says: number } | null = null
  for (const p of all.slice(0, most)) {
    const f = await factsOf(...p), clear = f.lost.filter((r) => r.dMs >= CLEARLY * r.levelMs).length, says = 100 * clear + 10 * f.lost.length + f.won.length
    if (clear >= ENOUGH) return p
    if (!best || says > best.says) best = { p, says }
  }
  return best?.p ?? null
}

const s2 = (ms: number) => `${hundredths(ms)} s`   // rounded as Compare does: 345 ms was 0.34 here and 0.35 there (SRV-104)
/** Why `slow` is slower through a corner than `quick`, in measured figures; '' where nothing measured stands out. */
export function why(r: CornerRow, slow: 'a' | 'b' = 'a'): string {
  const s = r[slow], q = r[slow === 'a' ? 'b' : 'a'], is = differsIn(r, slow), more = (k: 'min' | 'exit') => Number(kmh(q[k])) - Number(kmh(s[k]))
  if (is.brakeM > 0) return `brakes ${Math.round(is.brakeM * U.m)} ${U.dist} earlier`
  if (is.min < 0) return `is ${more('min')} ${U.speed} slower at the slowest point`
  if (is.exit < 0) return `leaves ${more('exit')} ${U.speed} slower`
  return ''
}
/** "C4: 0.12 s, brakes 6 m earlier". */
export const cornerLine = (r: CornerRow): string => { const y = why(r, r.dMs > 0 ? 'a' : 'b'); return `C${r.n}: ${s2(r.dMs)}${y && `, ${y.replace(/^is /, '')}`}` }
/** For a card of the two: who loses it, and that it is the corner by itself, as Compare's list has the way out with it (SRV-104.18): "You lose 0.32 s in C5 alone: brakes 4 m earlier". */
export function lossLine(f: Facts, r: CornerRow, names: readonly [a: string, b: string] = [nameOf(f.a), nameOf(f.b)]): string {
  const slow = r.dMs > 0 ? 'a' : 'b', who = names[slow === 'a' ? 0 : 1], y = why(r, slow).replace(/^is /, '')
  return `${who} ${who === 'You' ? 'lose' : 'loses'} ${s2(r.dMs)} in C${r.n} alone${y && `: ${y}`}`
}
/** The corner that says most, in a few words for a card; null when no corner stands out. */
export const keyCorner = (f: Facts, names?: readonly [string, string]): string | null => (f.lost[0] ? lossLine(f, f.lost.find((r) => r.n === f.first) ?? f.lost[0], names) : !f.level && f.dS < 0 && f.won[0] ? lossLine(f, f.won[0], names) /* the first is the quicker one: "Spread over the lap" stood on a card where the page had the corner (SRV-97.11) */ : !f.level && f.dS > 0 && f.compared.run ? `${f.compared.run.name[0]!.toUpperCase()}${f.compared.run.name.slice(1)}: ${s2(f.compared.run.ms)}` : null)

// ---- voices ----------------------------------------------------------------------------------------------

export type Voice = 'coach' | 'rival' | 'newcomer' | 'joker'
/** How a sample driver talks: always the same one. */
export const voiceOf = (userId: string): Voice => (({ 's-10': 'coach', 's-2': 'rival', 's-5': 'rival', 's-6': 'joker', 's-11': 'joker', 's-9': 'newcomer', 's-7': 'newcomer' }) as Record<string, Voice>)[userId] ?? dice(userId).pick(['coach', 'rival', 'newcomer', 'joker'] as const)
/** One remark about a comparison. `n`: another one of the same voice. */
export function say(voice: Voice, f: Facts, n = 0): string {
  const top = f.lost[0], c = top ? `C${top.n}` : '', y = top ? why(top) : '', t = top ? s2(top.dMs) : s2(f.dS * 1000), slow = f.a.author.name.split(' ')[0]!, quick = f.b.author.name.split(' ')[0]!
  if (f.level) return { coach: 'These two are level. Look at the line, not at the clock.', rival: 'Nothing between us. Again?', newcomer: 'They look the same to me. Which one would you copy?', joker: 'Call it a draw and get the kettle on.' }[voice]
  if (!top && f.dS > 0 && f.compared.run) return { coach: `Look at ${f.compared.run.name}: ${s2(f.compared.run.ms)} goes there.`, rival: `${s2(f.compared.run.ms)} in ${f.compared.run.name}. Nice.`, newcomer: `Is it one long thing, ${f.compared.run.name}?`, joker: `A little here, a little there: ${s2(f.compared.run.ms)} in ${f.compared.run.name}.` }[voice]
  if (!top) return { coach: `${SPREAD}: no one corner to start with.`, rival: `${t} and not one corner to blame. Nice.`, newcomer: 'Where would you start with this one?', joker: `${t}, evenly spread, like good butter.` }[voice]
  const all: Record<Voice, string[]> = {
    coach: [`Start with ${c}: ${t} is there.${y ? ` ${slow} ${y}.` : ''}`, `I would leave the rest alone and only work on ${c}.`],
    rival: [`${t} in ${c} alone. I'll take that.`, `${quick} owns ${c}. For now.`],
    newcomer: [`How do you find ${t} in one corner?${y ? ` I see that ${slow} ${y}, but why?` : ''}`, `Is ${c} the one after the straight? I lose time there too.`],
    joker: [`${c}: where ${t} goes to retire.`, `I also brake for ${c}. Sometimes twice.`],
  }
  return all[voice][n % all[voice].length]!
}
