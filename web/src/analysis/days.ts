// SRV-103: the words for a day that changed while one drove (alike.ts), and for a clock that cannot be right. Few recordings need them, so they come by themselves (app/DayLine.tsx).
import type { Session } from '../contracts'

const list = (n: readonly string[]): string => (n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0]!)
/** "laps 2 to 7", "laps 2, 3 and 5 to 8": as they are, and how many where that is a long list. */
export function lapsOf(of: readonly number[]): string {
  const n = [...of].sort((a, b) => a - b), runs: number[][] = []
  for (const k of n) if (runs.at(-1)?.at(-1) === k - 1) runs.at(-1)!.push(k); else runs.push([k])
  const all = runs.flatMap((r) => (r.length > 2 ? [`${r[0]} to ${r.at(-1)}`] : r.map(String)))
  return n.length === 1 ? `lap ${n[0]}` : all.length > 5 ? `${n.length} laps` : `laps ${list(all)}`
}
/** SRV-103: what changed while one drove, and of which laps the page is therefore, a line of each; `others`: those that can be looked at instead. None, as a rule. */
export function daySays(s: Pick<Session, 'laps' | 'days'>): { says: string; others: number[] }[] {
  const back = s.laps.filter((l) => l.back).map((l) => l.n), out: { says: string; others: number[] }[] = []
  if (back.length) out.push({ says: `${up(lapsOf(back))} ${back.length > 1 ? 'are' : 'is'} not counted: you drove the other way round in ${back.length > 1 ? 'them' : 'it'}, and that is another track.`, others: back })
  if (!s.days) return out
  const { changes, of, rest } = s.days, [one, two] = changes, by = (v: number): string => `${(v = Math.abs(v)) < 1 ? v.toFixed(2) : v.toFixed(1)} s`, way = (v: number): string => (v < 0 ? 'quicker' : 'slower'), whole = changes.reduce((t, c) => t + c.byS, 0)
  const each = (c: (typeof changes)[number]): string => `From lap ${c.n} on you ${c.road ? `took another road at one place${Math.abs(c.byS) >= 0.3 ? `, and were about ${by(c.byS)} ${way(c.byS)}` : ''}` : `were about ${by(c.byS)} ${way(c.byS)} a lap, as when ${c.byS >= 0 ? 'it rains' : c.n <= 5 ? 'tyres and brakes have warmed up, or a wet track dries' : 'a wet track dries'}`}.`
  // Out and back again: the laps between are the others, or the ones the page is of.
  const shower = changes.length === 2 && !one!.road && !two!.road && rest.length === 1 && Math.sign(one!.byS) !== Math.sign(two!.byS), mid = shower ? [of, rest[0]!].find((k) => k.includes(one!.n))! : []
  const what = shower ? `In ${lapsOf(mid)} you were about ${by(one!.byS)} ${way(one!.byS)} a lap${one!.byS > 0 ? ', as in a shower' : ''}.`
    : changes.length > 1 && changes.every((c) => !c.road && Math.sign(c.byS) === Math.sign(one!.byS)) ? `Your laps got ${way(whole)} and ${way(whole)}, ${by(whole)} in all, as when ${whole < 0 ? 'a wet track dries' : 'it begins to rain'}.`
    : changes.length > 3 ? `Your laps changed ${changes.length} times by several seconds, or went another road.` : changes.map(each).join(' ')
  out.push({ says: `${what} Corners and advice are from ${lapsOf(of)} alone.`, others: rest.length === 1 ? rest[0]! : [] })
  return out
}
/** No GoPro had GPS before. */
const CAMERA_MS = Date.UTC(2016, 0)
/** Its day cannot be the one that its clock says. */
export const clockSays = (s: Pick<Session, 'wrongClock'>): string[] => (s.wrongClock ? [`The clock in this recording says ${new Date(s.wrongClock).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}${s.wrongClock < CAMERA_MS ? ', which cannot be' : ': by the clock of this device that is still to come'}. It is kept under the day of its file.`] : [])
const up = (t: string): string => t[0]!.toUpperCase() + t.slice(1)
