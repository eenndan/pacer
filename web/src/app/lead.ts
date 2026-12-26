// SRV-100: what a recording's first page says first. Ten made-up drivers with a known fault each (scripts/faults/) were told the wrong thing too often: one who braked early
// "get on the throttle sooner", one who was late out of a corner nothing at all, and most of those with nothing to mend were sent to the corner where their best lap had been
// luckiest. The figures and their order are analysis/coaching.ts's, as the desktop has them; here is which of them is said, and in what words. Held by `npm run check -- lead`.
import type { Session } from '../contracts'
import { plainWhy } from './plain'
import { type Phases, phasesOf } from './PhaseBar'

/** Under this a corner is not where to start: over ten drivers with nothing to mend the largest of a lap's gaps to the best was 0.08 s in the middle, for the best lap is
 *  the lucky one somewhere. It hides nothing: the corner is named with its figure, as not worth starting with. */
export const FLOOR_S = 0.1
/** An uneven corner: the middle half of its passes lie further apart than this, and than the loss is by so much. */
const UNEVEN_S = 0.15, UNEVEN = 1.2

export type Row = [n: number, lost: string, doneIt: string, why: string, ranked: 0 | 1]
export interface Lead {
  n: number; lostS: number
  /** What is lost there, to be read: "0.17 s". */ lost: string
  /** On the straight after it, not in it. */ exit: boolean
  /** Why, a sentence; '' where nothing is known. */ why: string
  /** Another reason than the coaching's own: what that says of the cause does not go with it. */ own: boolean
  /** The coaching's row, for what else the page says of it. */ row: Row | null
}
/** `none`: why there is no lead, '' where there is nothing to say of corners at all. `fades`: the laps got slower and slower, s a lap. */
export interface First { lead: Lead | null; none: string; fades: string }

const cap = (t: string): string => (t ? t[0]!.toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.') : '')
const secs = (lost: string): number => Number(/[\d.]+/.exec(lost)?.[0] ?? 0)

/** A corner's reason in words that send the driver the right way: where its time goes decides what the measured habit means. */
const rawOf = (row: Row): string => row[3].split('\n')[0]!.split('. It is to your second')[0]!
export function whyOf(row: Row, of: Phases | null, spreadS: number | null): string {
  const raw = rawOf(row), lostS = secs(row[1])
  if (spreadS !== null && spreadS >= UNEVEN_S && spreadS >= UNEVEN * lostS) return `Your passes here differ a lot: the middle half of them are spread over ${spreadS.toFixed(2)} s. Get the good one on every lap before you look for a quicker one.`
  // Off both pedals before the corner: that is braking early and waiting for it, and no throttle mends it.
  const wait = /^back to throttle sooner \(~([\d.]+ s) longer coasting\)(.*)$/.exec(raw)
  if (wait && (/entry$/.test(wait[2]!) || (of && of[0] > of[1] && of[0] > of[2] && of[0] >= 0.05))) return `You are off both pedals ~${wait[1]} longer on the way in than on your best lap. Brake later, and go from the brake to the throttle without a wait.`
  // Long on the brakes, and it is not the way in that costs: turned in late, or slowed too much. Braking later still would make it worse.
  const long = /^brake later \/ shorter \(~([\d.]+ s) longer on the brakes\)(.*)$/.exec(raw), late = of ? Math.max(of[1], of[2]) > of[0] : /carries to (exit|the apex)$/.test(long?.[2] ?? '')
  if (long && late) return `You are still on the brakes in the corner, ~${long[1]} longer than on your best lap, and the time goes ${(of ? of[2] >= of[1] : /exit$/.test(long[2]!)) ? 'on the way out' : 'at the apex'}. Be done with the brakes sooner, and let the kart roll.`
  return cap(plainWhy(raw))
}

/** A slow way out, as Stats ▸ Straights measures it (analysis/statsTables.ts straightsNote): one GPS can tell, by its seconds. */
function exitOf(s: Session, mph: boolean): Lead | null {
  const t = s.stats?.straights, m = /^Slow exit costing the most: C(\d+)\. Your usual exit is ([\d.]+ (?:km\/h|mph)) under your best lap's, and the .+? straight after it takes ([\d.]+) s longer than its best\./.exec(plainWhy((mph && t?.mph?.note) || t?.note || ''))
  return m && { n: Number(m[1]), lostS: Number(m[3]), lost: `${m[3]} s`, exit: true, why: `You usually leave it ${m[2]} slower than on your best lap. Work on the way out first.`, own: true, row: null }
}

/** The corners to start with, of the coaching's `top`: none that is under the floor, the lead before all. */
export const startsOf = ({ lead }: First, rows: readonly Row[], top: readonly number[]): number[] =>
  lead ? [...new Set([lead.n, ...top.filter((n) => rows.some((r) => r[0] === n && secs(r[1]) >= FLOOR_S))])].slice(0, 3) : []

export function firstOf(s: Session, rows: readonly Row[], mph = false): First {
  const top = rows.find((r) => r[4]), out = exitOf(s, mph), trend = s.stats?.pace?.rows?.find((r) => r.caption === 'trend · fading')?.value.replace('+', '').replace('/lap', '') ?? ''
  const k = top ? s.stats?.corners.findIndex((r) => r.n === top[0]) ?? -1 : -1, why = top ? whyOf(top, phasesOf(s, top[0]), s.stats?.cellTip?.crn?.[k]?.[2] ?? null) : ''
  const inside: Lead | null = top ? { n: top[0], lostS: secs(top[1]), lost: top[1].replace('+', ''), exit: false, why, own: why !== cap(plainWhy(rawOf(top))), row: top } : null
  const most = out && out.lostS > (inside?.lostS ?? 0) ? out : inside
  if (most && most.lostS >= FLOOR_S) return { lead: most, none: '', fades: trend }
  return { lead: null, fades: trend, none: most ? `No corner stands out. The most you lose is ${most.lost}, ${most.exit ? `on the straight after corner ${most.n}` : `in corner ${most.n}`}: one lucky lap makes as much.`
    : rows.length ? 'No corner stands out: nowhere are you usually much slower than on your best lap.' : '' }
}
