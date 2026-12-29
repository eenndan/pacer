// Who was quicker of two, and by how much: said the same everywhere, in Compare too (SRV-97.6, 104.20). First a sentence with a name and one figure, "Ivo was 0.146 s quicker than you"; of two too near for GPS the same, "by the clock", and in the same sentence that this is not sure: "0.016 s apart" left all four who read it doing the sum themselves. No sign and
// no arrow beside a name: "−0.146" was asked "is that good for me?" by everybody who met it. A sign stands in one place alone, the column of a list in order of time, and there it is + for all but the first. Pure.
import { isLevel } from '../compare/level'

/** Whoever is this near is told so, by how much. */
export const NEAR_S = 2
export const secs = (s: number): string => `${Math.abs(s).toFixed(3)}\u00a0s`
/** The doubt is part of what is said, so that no page can leave it out. */
const UNSURE = 'too close for GPS to be sure'
const Of = (name: string): string => name[0]!.toUpperCase() + name.slice(1), same = (s: number): boolean => !Math.round(s * 1000)
/** `s`: the time of `a` less that of `b`; `level`: under it GPS cannot tell. A name, or "you". `near`: the doubt is still to be said, right under it (`sureSaid`). `whom`: false where both stand over it with their times, and it is to be one line. */
export function clockSaid(a: string, b: string, s: number, level?: number, { at = '', whom = true }: { at?: string; whom?: boolean } = {}): { says: string; near: boolean } {
  const there = at && ` at ${at}`
  if (same(s)) return { says: `${b === 'you' ? `You and ${a}` : `${Of(a)} and ${b}`}: the same time${there}`, near: false }
  const [first, other] = s < 0 ? [a, b] : [b, a], near = isLevel(s, level)
  return { says: `${near ? `By the clock ${first}` : Of(first)} ${first === 'you' ? 'were' : 'was'} ${secs(s)} quicker${whom ? ` than ${other}` : ''}${there}`, near }
}
/** In one sentence, with its doubt. */
export function whoSaid(a: string, b: string, s: number, level?: number, at = ''): string {
  const { says, near } = clockSaid(a, b, s, level, { at })
  return near ? `${says}, ${UNSURE}` : says
}
/** So many times over what GPS can tell nobody doubts it. "Sure: GPS can tell from 0.07 s", which is of the lap, stood over "0.076 s in C6, too close to tell", and was held against it in every round (SRV-101, SRV-104.35). */
const CLEAR = 2
/** How sure it is, once, in a line under it where two laps are compared: three of three looked for that of a gap that GPS can tell, and gave up (SRV-104.17). */
export function sureSaid(s: number, level: number): string {
  if (same(s)) return ''
  // To the thousandth where two figures would put it on the other side of the gap: "0.342 s, and it can tell from 0.34".
  const near = isLevel(s, level), from = `${level.toFixed(near === isLevel(s, Number(level.toFixed(2))) ? 2 : 3)}\u00a0s`
  // The doubt is the shorter of the two: where one takes the other's place it needs no more lines (SRV-83).
  return near ? `${Of(UNSURE)} (under ${from}).` : Math.abs(s) >= CLEAR * level ? 'Over the whole lap. GPS is sure of that.' : `Over the whole lap. GPS can tell from ${from}.`
}
/** Of the one a card or a row is about: "0.146 s quicker than you at Heath Loop"; of a near one with the doubt behind it. */
export const besideSaid = (s: number, level: number | undefined, whom: string, at = ''): string => `${same(s) ? `The same time as ${whom}` : `${secs(s)} ${s < 0 ? 'quicker' : 'slower'} than ${whom}`}${at && ` at ${at}`}${!same(s) && isLevel(s, level) ? `, ${UNSURE}` : ''}`
/** The figure of a lap beside another, where something else says whose. */
export const thanSaid = (s: number, level?: number): string => (same(s) ? 'Same time' : `${secs(s)} ${s < 0 ? 'quicker' : 'slower'}${isLevel(s, level) ? ', not sure' : ''}`)
