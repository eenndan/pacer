// SRV-30: laps that are two in one. A receiver that drifts by more than the start line is long passes beside its end, and the two laps around that
// pass are cut as one, which the desktop leaves out as "off the session median" (studio/_signal.py). Which laps count stays the desktop's; here is
// what the page says of those left out, in a driver's words. On a real hour of driving six were such, and the best of twelve laps nobody was told of
// was among them. Pure, no DOM.
import type { Lap, Session } from '../contracts'
import { LAP_DIST_BAND_HI, LAP_DIST_BAND_LO } from './laps'
import { median } from './np'

export interface Joined { n: number; laps: number; timeS: number }
const MIN_LAPS = 3, MOST = 4

/** The usual lap of those that count, [s, m]; null under three of them. */
const usual = (laps: readonly Lap[]): [number, number] | null => {
  const of = laps.filter((l) => l.valid)
  return of.length < MIN_LAPS ? null : [median(of.map((l) => l.timeS)), median(of.map((l) => l.distanceM))]
}
const near = (v: number, of: number): boolean => v >= LAP_DIST_BAND_LO * of && v <= LAP_DIST_BAND_HI * of
/** The laps left out that are two, three or four usual ones by their time and by their length: a stop makes a lap longer only in time. */
export function joinedOf(laps: readonly Lap[]): Joined[] {
  const u = usual(laps)
  return !u ? [] : laps.flatMap((l) => {
    const k = Math.round(l.timeS / u[0])
    return !l.valid && !l.hand && k >= 2 && k <= MOST && near(l.timeS, k * u[0]) && near(l.distanceM, k * u[1]) ? [{ n: l.n, laps: k, timeS: l.timeS }] : []
  })
}
const COUNT = ['', '', 'two', 'three', 'four']
/** "6 of them are two laps in one: GPS missed the start line." for the line under the lap table, which counts those left out; '' with none. */
export function joinedNote(of: readonly Joined[]): string {
  if (!of.length) return ''
  const same = of.every((j) => j.laps === of[0]!.laps)
  return `${of.length === 1 ? 'One' : of.length} of them ${of.length === 1 ? 'is' : 'are'} ${same ? COUNT[of[0]!.laps] : 'several'} laps in one: GPS missed the start line.`
}
/** What the debrief says of them: how many laps have no time of their own, and whether one of those was as good as the best, which their mean proves:
 *  of two laps in 90 s one took 45 s or less. `time` prints a lap time. */
export function joinedSays(of: readonly Joined[], bestS: number, time: (s: number) => string): string {
  if (!of.length) return ''
  const missed = of.reduce((a, j) => a + j.laps - 1, 0), all = of.reduce((a, j) => a + j.laps, 0)
  const quick = of.reduce((a, j) => (j.timeS / j.laps < a.timeS / a.laps ? j : a)), mean = Math.ceil(1000 * (quick.timeS / quick.laps) - 1e-6) / 1000
  return `GPS missed the start line ${missed === 1 ? 'once' : missed === 2 ? 'twice' : `${missed} times`}, so ${all} laps have no time of their own.`
    + (mean <= bestS ? ` One of the ${COUNT[quick.laps]} in lap ${quick.n} took ${time(mean)} or less, as quick as your best.` : '')
}

/** Why lap `n` was left out, from the desktop's words for it (`why`, analysis/index.ts), as a driver would say it. */
export function plainOut(s: Pick<Session, 'laps'>, n: number, why: string): string {
  const j = joinedOf(s.laps).find((x) => x.n === n)
  if (j) return `${COUNT[j.laps]} laps in one: GPS missed the start line`
  if (why === 'the kart stopped during it') return 'you stopped during it'
  if (/heading the other way$/.test(why)) return 'part of a lap: it crossed the start line the other way'
  if (/^ends \d+ m from its start$/.test(why) || why === 'does not end where it started') return `not a whole lap: ${why}`
  const l = s.laps.find((x) => x.n === n), u = usual(s.laps)
  if (why !== 'off the session median' || !l || !u) return why
  if (!near(l.distanceM, u[1])) return `${l.distanceM > u[1] ? 'longer' : 'shorter'} than your other laps: ${l.distanceM.toFixed(0)} m, they are about ${u[1].toFixed(0)} m`
  return `much ${l.timeS > u[0] ? 'slower' : 'quicker'} than your other laps`
}
/** The same for the summary of all of them ("2 don't end where they started, 6 off the session median, 1 with a stop"). */
export function plainOuts(s: Pick<Session, 'laps'>, text: string): string {
  const k = joinedOf(s.laps).length
  return text.replace(/(\d+) off the session median/, (_, d: string) => [k ? `${k} of several laps in one, where GPS missed the start line` : '', +d > k ? `${+d - k} much longer or shorter than the rest` : ''].filter(Boolean).join(', '))
    .replace(/^laps? (.+) left the line the other laps drive/, (_, l: string) => `on ${/,| and /.test(l) ? 'laps' : 'lap'} ${l} you, or GPS, left the line the other laps drive`)
}
