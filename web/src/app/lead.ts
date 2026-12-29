// SRV-100: what a recording's first page says first. Ten made-up drivers with a known fault each (scripts/faults/) were told the wrong thing too often: one who braked early
// "get on the throttle sooner", one who was late out of a corner nothing at all, and most of those with nothing to mend were sent to the corner where their best lap had been
// luckiest. The figures and their order are analysis/coaching.ts's, as the desktop has them; here is which of them is said, and in what words. Held by `npm run check -- lead`.
import { likeBest } from '../analysis/like'
import { MIN_LAPS } from '../analysis/coaching'
import { LEVEL_S } from '../analysis/quickest'
import type { Session } from '../contracts'
import { plainWhy, whole } from './plain'
import { type Phases, phasesOf } from './PhaseBar'

/** Under this a corner is not where to start: over ten drivers with nothing to mend the largest of a lap's gaps to the best was 0.08 s in the middle, for the best lap is
 *  the lucky one somewhere. It hides nothing: the corner is named with its figure, as not worth starting with. */
export const FLOOR_S = 0.1
/** Under this a corner is no place where time goes. */
const LITTLE_S = 0.03
/** An uneven corner: the middle half of its passes lie further apart than this, and than the loss is by so much. */
const UNEVEN_S = 0.15, UNEVEN = 1.2
/** So much longer on the brakes than on the best lap is said before the speed at the apex, which comes of it (SRV-103). Of 113 and 180 made-up drivers those who are too slow there and nothing
 *  else were 0.25 s longer on them at the most (0.35 s of the next 360), those who turned in late and braked into the corner 0.40 to 0.93 s, and were told to carry more speed. */
const BRAKES_S = 0.3
/** Two thirds of a corner nearer than this to each other lose the same: neither says where the time goes. */
const SAME_S = 0.03
/** A way out of a corner slower by less than this is not what a straight is lost by: that is braking early at its other end. */
const EXIT_KMH = 3, KMH = { 'km/h': 1, mph: 1.609344 } as const

export type Row = [n: number, lost: string, doneIt: string, why: string, ranked: 0 | 1]
export interface Lead {
  n: number; lostS: number
  /** What is lost there, to be read: "0.17 s". */ lost: string
  /** On the straight after it, not in it. */ exit: boolean
  /** SRV-100: what is lost in that corner is in it too: it was driven right once, on the best lap. The one figure stood beside the other's, and neither was both. */ whole?: true
  /** Why, a sentence; '' where nothing is known. */ why: string
  /** Another reason than the coaching's own: what that says of the cause does not go with it. */ own: boolean
  /** The coaching's row, for what else the page says of it. */ row: Row | null
}
/** `none`: why there is no lead, '' where there is nothing to say of corners at all. `fades`: the laps got slower and slower, s a lap. */
export interface First { lead: Lead | null; none: string; fades: string }

const cap = (t: string): string => (t ? t[0]!.toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.') : '')
const secs = (lost: string): number => Number(/[\d.]+/.exec(lost)?.[0] ?? 0)

const rawOf = (row: Row): string => row[3].split('\n')[0]!.split('. It is to your second')[0]!
/** The middle half of a corner's passes: as measured, or as the coaching says of one it does not rank for it. */
const spreadOf = (row: Row, of: number | null | undefined): number | null => of ?? (Number(/spread here — the middle half of your laps spans ([\d.]+) s/.exec(row[3])?.[1]) || null)
const isUneven = (lostS: number, spreadS: number | null): spreadS is number => spreadS !== null && spreadS >= UNEVEN_S && spreadS >= UNEVEN * lostS

/** A corner's reason in words that send the driver the right way. The habit is measured over the whole corner; which way it is mended hangs on where in it the time goes
 *  (`of`, or what the coaching's own sentence ends in before that is known), and on whether the laps braked later were the quicker ones. Where those do not agree it is
 *  said what was measured, and no more. */
export function whyOf(row: Row, of: Phases | null, spreadS: number | null, [, brakeS, coastS]: Habits = [0, 0, 0]): string {
  const raw = rawOf(row), half = spreadOf(row, spreadS), more = row[3].split('\n')[1] ?? ''
  if (isUneven(secs(row[1]), half)) return `Your passes here differ a lot: the middle half of them are spread over ${half.toFixed(2)} s. Get the good one on every lap before you look for a quicker one.`
  const slow = /^carry more apex speed \(−([\d.]+) (km\/h|mph)\)(.*)$/.exec(raw)
  if (slow && brakeS >= BRAKES_S) {
    const said = `~${brakeS.toFixed(2)} s longer than on your best lap, and ${whole(slow[1]!)} ${slow[2]} slower at the slowest point`, on = `You are on the brakes here ${said}.`, later = /^Braking later went/.test(more), sooner = /^Braking earlier went/.test(more)
    // The thirds come a moment later: until then what the coaching's sentence ends in, and else no more than what was measured, for that does not change.
    const [way, rest] = of ? [of[0], Math.max(of[1], of[2])] : /exit$/.test(slow[3]!) ? [0, 1] : /entry$/.test(slow[3]!) ? [1, 0] : [0, 0]
    // Nothing is lost on the way in: that is no braking early, but braking into the corner, and no speed is carried with the brakes on. Not for one who coasts as long.
    if (way < SAME_S && rest - way >= SAME_S && !later && coastS < brakeS) return `You are still on the brakes in the corner, ${said}. Be done with the brakes sooner, and let the kart roll.`
    if (way - rest >= SAME_S && !sooner) return `Brake later, or for less long: you are on the brakes ${said}.`
    return of ? `${on} Carry more speed there.` : on
  }
  const m = /^(back to throttle sooner|brake later \/ shorter) \(~([\d.]+ s) longer (?:coasting|on the brakes)\)(.*)$/.exec(raw)
  if (!m) return cap(plainWhy(raw))
  const [, habit, longer, tail] = m as unknown as [string, string, string, string], out = of ? Math.max(of[1], of[2]) - of[0] : /(?:exit|the apex)$/.test(tail) ? 1 : /entry$/.test(tail) ? -1 : 0
  const early = out <= -SAME_S, late = out >= SAME_S, better = /^Braking later went/.test(more) ? 1 : /^Braking earlier went/.test(more) ? -1 : 0
  if (habit === 'back to throttle sooner') {
    if (late) return cap(plainWhy(raw))
    // Off both pedals before the corner: that is braking early and waiting for it, and no throttle mends it.
    return early ? `You are off both pedals ~${longer} longer on the way in than on your best lap. ${better < 0 ? 'Go' : 'Brake later, and go'} from the brake to the throttle without a wait.` : `You are off both pedals here ~${longer} longer than on your best lap.`
  }
  // Long on the brakes, and it is not the way in that costs: turned in late, or slowed too much. Braking later still would make it worse.
  if (late && better <= 0) return `You are still on the brakes in the corner, ~${longer} longer than on your best lap, and the time goes ${(of ? of[2] >= of[1] : /exit$/.test(tail)) ? 'on the way out' : 'at the apex'}. Be done with the brakes sooner, and let the kart roll.`
  return !late && (better > 0 || (early && !better)) ? cap(plainWhy(raw)) : `You are on the brakes here ~${longer} longer than on your best lap.`
}

/** A slow way out, as Stats ▸ Straights measures it (analysis/statsTables.ts straightsNote): one that a straight is lost by, over as many laps as the coaching asks for.
 *  `next`: the corner that straight ends in; NaN where it ends at the line. */
function exitOf(s: Session, mph: boolean): (Lead & { next: number }) | null {
  const t = s.stats?.straights, m = /^Slow exit costing the most: C(\d+)\. Your usual exit is ([\d.]+) (km\/h|mph) under your best lap's, and the C\d+ → (?:C(\d+)|S\/F) straight after it takes ([\d.]+) s longer than its best\./.exec((mph && t?.mph?.note) || t?.note || '')
  if (!m || Number(m[2]) * KMH[m[3] as 'mph'] < EXIT_KMH || (s.laps && s.laps.filter((l) => l.clean).length < MIN_LAPS)) return null
  return { n: Number(m[1]), lostS: Number(m[5]), lost: `${m[5]} s`, exit: true, why: `You usually leave it ${whole(m[2]!)} ${m[3]} slower than on your best lap. Work on the way out.`, own: true, row: null, next: Number(m[4]) }
}
/** The straights' note as Stats prints it: its end says where the Coaching tab starts, by the desktop's rule and not by this page's. */
export const straightsSays = (note: string, { lead }: First): string => plainWhy(lead && !lead.exit && lead.row?.[4] ? note : note.replace(/ (?:The Coaching tab starts with|C\d+ is also where the Coaching tab starts).*$/, ''))

/** The corners to work on, of the coaching's `top`: none that is under the floor, the lead before all. A slow way out is not one: what is kept of a corner is its time from
 *  its entry to its exit, and a straight is in none (analysis/focus.ts). */
export const startsOf = ({ lead }: First, rows: readonly Row[], top: readonly number[]): number[] =>
  lead ? [...new Set([...(lead.exit ? [] : [lead.n]), ...top.filter((n) => rows.some((r) => r[0] === n && secs(r[1]) >= FLOOR_S))])].slice(0, 3) : []

/** What is measured there against the best lap, whatever the coaching's sentence says of it (contracts.ts Coaching.page.habits). */
type Habits = readonly [apex: number, brake: number, coast: number]
export const habitsOf = (s: Session, n: number): Habits | undefined => s.coaching?.page?.habits?.[n]
/** The brakes lead in one of the corners: the coaching's common cause, which counts it to the speed at the apex, says otherwise. */
export const recast = (s: Session, rows: readonly Row[]): boolean => rows.some((r) => !!r[4] && r[3].startsWith('carry more apex') && (habitsOf(s, r[0])?.[1] ?? 0) >= BRAKES_S)

/** With no corner to name: "No corner stands out" left somebody with one heat to go with nothing to do (SRV-101). */
export const NONE = 'No corner is weak beside your own best lap.'
export const MORE = 'Compare with a friend’s lap to find more.'
/** SRV-100: how far a usual lap is off the best, and in which corners most: with none to work on, "keep driving like this" was read as "nothing to find" (four of four asked where it goes). The Corners table's own figures. null: not known. */
export function usually(s: Pick<Session, 'laps' | 'summary' | 'corners' | 'days'>): { says: string; at: number[]; s: number } | null {
  const best = s.laps?.find((l) => l.n === s.summary?.fastestN), usual = s.summary?.spreadS, clean = s.laps?.filter((l) => l.clean && l !== best && l.corners && likeBest(s, l)) ?? []
  if (!best?.corners || !usual || usual < 0.02 || clean.length < MIN_LAPS - 1) return null
  const lost = (s.corners?.list ?? []).map((c, k) => { const was = best.corners![k]?.timeS ?? NaN, all = clean.flatMap((l) => l.corners![k]?.timeS ?? []).sort((a, b) => a - b), m = all.length >> 1; return { n: c.n, near: all.filter((t) => t - was < LEVEL_S).length, s: all.length ? (all.length % 2 ? all[m]! : (all[m - 1]! + all[m]!) / 2) - was : NaN } }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s)
  const says = `Your usual lap is ${usual.toFixed(2)} s off your best, `, [most] = lost
  if (!most || most.s < LITTLE_S) return { says: `${says}with no corner to name. `, at: [], s: 0 }
  const at = lost.filter((x) => most.s - x.s < 0.01).slice(0, 3).map((x) => x.n).sort((a, b) => a - b), many = at.length > 1
  return { says: `${says}the most in corner${many ? 's' : ''} ${many ? `${at.slice(0, -1).join(', ')} and ${at.at(-1)}` : at[0]}: ${most.s.toFixed(2)} s${many ? ' each' : ''}. ${most.s < FLOOR_S ? 'One lucky lap makes as much. ' : most.near ? `On ${most.near} other ${most.near === 1 ? 'lap' : 'laps'} you came near your best there. ` : 'No other lap came near your best there, so it may have been luck. '}`, at, s: most.s }
}
/** SRV-103: under a bridge the weak corner may be the very one that nobody saw. */
export const hid = (n: readonly number[]): string => `What you lose ${!n.length ? '' : `in corner${n.length > 1 ? 's' : ''} ${n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0]}, `}where GPS drops out${n.length ? ',' : ''} is not known.`
/** SRV-103: of 48 made-up drivers who are uneven and do not tire nine were told that they do: as many pairs of laps have to say so as chance does not make (Mann and Kendall, one in twenty). */
const TIRES = 1.65
function tires(laps: Session['laps'] | undefined): boolean {
  const t = laps?.filter((l) => l.clean).map((l) => l.timeS) ?? [], n = t.length
  if (!laps) return true
  let sum = 0
  t.forEach((v, i) => { for (let j = i + 1; j < n; j++) sum += Math.sign(t[j]! - v) })
  return n > 1 && sum / Math.sqrt((n * (n - 1) * (2 * n + 5)) / 18) >= TIRES
}
export function firstOf(s: Session, rows: readonly Row[], mph = false): First {
  const f = first(s, rows, mph)
  return s.holed && f.none ? { ...f, none: `${f.none.replace('Keep driving like this. ', '')} ${hid(s.holed)}` } : f
}
function first(s: Session, rows: readonly Row[], mph: boolean): First {
  const tip = (n: number): number | null => s.stats?.cellTip?.crn?.[s.stats.corners.findIndex((r) => r.n === n)]?.[2] ?? null
  const inside = (r: Row): Lead => { const why = whyOf(r, phasesOf(s, r[0]), tip(r[0]), habitsOf(s, r[0])); return { n: r[0], lostS: secs(r[1]), lost: r[1].replace('+', ''), exit: false, why, own: why !== cap(plainWhy(rawOf(r))), row: r } }
  // The coaching leaves out a corner whose loss lies inside the spread of its passes. Where that spread is what is the matter, it is where to start.
  const [top = null] = rows.filter((r) => r[4] || (/^Not ranked: .* lap-to-lap spread here/.test(r[3]) && isUneven(secs(r[1]), spreadOf(r, tip(r[0]))))).map(inside).sort((x, y) => y.lostS - x.lostS)
  // The straight before the lead is lost by braking early for it, not by the corner behind.
  const out = exitOf(s, mph), most = out && out.lostS > (top?.lostS ?? 0) && !(top && out.next === top.n && top.lostS >= FLOOR_S && /^(?:You are off both pedals|Brake later)/.test(top.why)) ? out : top
  // Lost in the corner as well as after it, and gained once: the coaching ranks no corner for one lap, and the way out alone is the smaller part.
  const once = most && most === out ? rows.find((r) => r[0] === most.n && !r[4] && secs(r[1]) >= FLOOR_S && /^Not ranked: only your best lap/.test(r[3])) : undefined, both = once && most!.lostS + secs(once[1])
  // "Slower towards the end" right under "Best lap: 7 of 8" was read twice by three of four (SRV-100): not where the best came in the last third.
  const valid = s.laps?.filter((l) => l.valid) ?? [], late = valid.length > 0 && valid.findIndex((l) => l.n === s.summary?.fastestN) >= (2 * valid.length) / 3
  const fades = late || s.days /* rain, and not the driver */ || !tires(s.laps) ? '' : s.stats?.pace?.rows?.find((r) => r.caption === 'trend · fading')?.value.replace('+', '').replace('/lap', '') ?? ''
  if (most && most.lostS >= FLOOR_S) return { lead: both ? { ...most, lostS: both, lost: `${both.toFixed(2)} s`, whole: true } : most, none: '', fades }
  const even = usually(s)
  // One it does not rank may have lost more than any that it does: it is said for what it is.
  const [left] = rows.filter((r) => !r[4] && secs(r[1]) >= FLOOR_S).sort((x, y) => secs(y[1]) - secs(x[1])), l = left?.[1].replace('+', '')
  return { lead: null, fades, none: left ? /^Not ranked: only your best lap/.test(left[3]) ? `${NONE} Once, on your best lap, you were ${l} quicker than usual in corner ${left[0]}; no other lap came near that. ${MORE}` : `You usually lose ${l} in corner ${left[0]}, but ${/could be matched/.test(left[3]) ? 'too few laps could be followed there' : 'your laps there differ too much'} to say why.`
    : even && !(most?.exit && most.lostS > even.s) ? `${even.says}${NONE} ${MORE}`
    : most ? `${NONE} The most you lose is ${most.lost}, ${most.exit ? `on the straight after corner ${most.n}` : `in corner ${most.n}`}: one lucky lap makes as much. ${MORE}`
    : rows.length ? `${NONE} ${fades ? '' : 'Keep driving like this. '}${MORE}` : '' }
}
