// Two laps held against each other, in figures (WEB-204): the one place the community's words with a number in them come from. A worker does
// the sum (compare/ask.ts, as for the full comparison); each pair is asked once.
import { U, hundredths, kmh } from '../app/format'
import { askAs, wandered } from '../compare/ask'
import { type Run, runsOf } from '../compare/spread'
import { isLevel, lapLevel } from '../compare/level'
import { nameOf } from '../compare/names'
import { type Aligned, type CompareAnswer, type CompareAsk, type Part, partLevel } from '../compare/types'
import type { Lead } from '../compare/walk'
import { outlineOf } from './reader'
import { api } from '../social/api'
import type { LapPost } from '../social/contracts'
import { comparedOf, differsIn, takeaway, type Compared, type Corner, type CornerRow } from '../social/learn'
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
  /** Both laid on one's places (`base`), a first; and the lap in parts, `ms` in that order: what CompareCard.tsx draws. */
  laps: Aligned[]; parts: Part[]
  /** Parts that tell only together, b against a: the map has their colour too. */ runs: Run[]
  /** Where a loses at least the corner's level, the most first. */
  lost: CornerRow[]
  /** And where it gains that much. */
  won: CornerRow[]
  /** What it is all worked out of, for `leadCard` (compare/walk.ts). */ answer: CompareAnswer
  /** In one sentence. */
  line: string
}
const asked = new Map<string, Promise<Facts>>()
/** `of`: the post they are of, whose author may have had them by their films (SRV-62). */
export function factsOf(a: LapPost, b: LapPost, of?: string, /** On whose places it is laid: `b`'s, where the figures are to be those of Compare and of a post (SRV-104.31). */ base: 0 | 1 = 0): Promise<Facts> {
  const key = `${a.id} ${b.id} ${of ?? ''} ${base}`, was = asked.get(key)
  if (was) return was
  const drop = (): void => void asked.delete(key), now = work(a, b, of, drop, base)
  asked.set(key, now)
  now.catch(drop)
  if (asked.size > 60) asked.delete(asked.keys().next().value!)
  return now
}
/** `soon`: its author's films may yet be read, so it is asked anew the next time. */
async function work(a: LapPost, b: LapPost, of: string | undefined, soon: () => void, base: 0 | 1): Promise<Facts> {
  const [la, lb, outline] = await Promise.all([api.telemetry(a.id), api.telemetry(b.id), outlineOf(a.track.id)])
  const q: CompareAsk = { laps: [la, lb], ref: base, outline }, answer = await askAs(of, q, [a.id, b.id]), { laps, parts, ...more } = answer, { corners, compared } = comparedOf({ laps, parts, spans: more.spans, corners: more.corners, unsteady: more.unsteady, asks: more.asks }, 1)
  if (of && wandered(q, answer, 1 - base) && !laps[1 - base]!.lent) soon()
  const dS = Math.round((a.lapTimeS - b.lapTimeS) * 1000) / 1000, same = a.author.id === b.author.id, level = isLevel(dS, lapLevel(a, b))   // as Compare has it, of one driver's laps too
  return { a, b, dS, level, corners, compared, laps, parts, runs: runsOf(answer, 1), answer, lost: compared.rows.filter((r) => r.dMs >= r.levelMs).sort((p, q) => q.dMs - p.dMs), won: compared.rows.filter((r) => r.dMs <= -r.levelMs).sort((p, q) => p.dMs - q.dMs),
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

export const s2 = (ms: number) => `${hundredths(ms)} s`   // rounded as Compare does: 345 ms was 0.34 here and 0.35 there (SRV-104)
/** Why `slow` is slower through a corner than `quick`, in measured figures; '' where nothing measured stands out. */
export function why(r: CornerRow, slow: 'a' | 'b' = 'a'): string {
  const s = r[slow], q = r[slow === 'a' ? 'b' : 'a'], is = differsIn(r, slow), more = (k: 'min' | 'exit') => Number(kmh(q[k])) - Number(kmh(s[k]))
  if (is.brakeM > 0) return `brakes ~${Math.round(is.brakeM * U.m)} ${U.dist} earlier`
  if (is.min < 0) return `is ${more('min')} ${U.speed} slower at the slowest point`
  if (is.exit < 0) return `leaves ${more('exit')} ${U.speed} slower`
  return ''
}
/** "C4: 0.12 s, brakes 6 m earlier". */
export const cornerLine = (r: CornerRow): string => { const y = why(r, r.dMs > 0 ? 'a' : 'b'); return `C${r.n}: ${s2(r.dMs)}${y && `, ${y.replace(/^is /, '')}`}` }
const loses = (who: string, ms: number): string => `${who} ${who === 'You' ? 'lose' : 'loses'} ${s2(ms)}`
/** For a card that is sent with a corner: who loses it, and that it is the corner by itself, as Compare's list has the way out with it (SRV-104.18): "You lose 0.32 s in C5 alone: brakes ~4 m earlier". */
export function lossLine(f: Facts, r: CornerRow, names: readonly [a: string, b: string] = [nameOf(f.a), nameOf(f.b)]): string {
  const slow = r.dMs > 0 ? 'a' : 'b', y = why(r, slow).replace(/^is /, '')
  return Math.abs(r.dMs) < r.levelMs ? `C${r.n}: level, as far as GPS can tell` : `${loses(names[slow === 'a' ? 0 : 1], r.dMs)} in C${r.n} alone${y && `: ${y}`}`
}
/** The same of a way between two corners that was sent; null where it is none, or level. `at`: a place in it, as a part of the lap. */
export function wayLine(f: Facts, at: number, names: readonly [a: string, b: string] = [nameOf(f.a), nameOf(f.b)]): string | null {
  const p = f.parts.find((x) => at >= x.from && at <= x.to), ms = p ? p.ms[0]! - p.ms[1]! : 0, way = p?.name.replace(/\bline\b/i, 'the line')
  return !p || p.corner ? null : Math.abs(ms) < partLevel(p, 0, 1) ? `From ${way}: level, as far as GPS can tell` : `${loses(names[ms > 0 ? 0 : 1], ms)} on the way from ${way}`
}
/** What Compare's list has first of the slower one (compare/walk.ts `leadCard`: given by who shows it, as a review asks for facts and has no list), in a few words for a card; null when nothing stands out. */
export function keyLine(f: Facts, x: Lead | null, names: readonly [a: string, b: string] = [nameOf(f.a), nameOf(f.b)]): string | null {
  if (!x) return null
  // Why, where the corner itself goes the same way: lost there and more than won back after it, its reason would be of the other driver.
  const r = f.compared.rows.find((c) => c.n === x.n), y = r && Math.abs(r.dMs) >= r.levelMs && (r.dMs > 0) === (x.slow === 0) ? why(r, x.slow ? 'b' : 'a').replace(/^is /, '') : ''
  return `${loses(names[x.slow], x.ms)} ${x.place}${x.alone ? ' alone' : ''}${y && `: ${y}`}`
}
