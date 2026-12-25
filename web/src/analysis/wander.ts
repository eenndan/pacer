// SRV-30: how far a recording's GPS wanders, by where the laps cross the start line. A receiver that is off by some metres across the road is off as
// much along it, and a lap's time then by that over the speed there; nothing else in a recording says so where every fix is "good". A kart passes the
// line within a metre or two of where it did a lap before (OWN_M, a judgement): what is beyond that is the receiver's. Pure, no DOM.
// Measured on the one real recording with a timer of its own in the picture: this says 0.6 s, the differences of two clean laps were within 0.56 s in 95 %
// (σ of a lap 0.21 s), and of pairs 0.17 to 0.45 s apart one in ten was the wrong way round, above that one in a hundred. One recording: no proof for others.
import type { Session } from '../contracts'
import { median } from './np'

const LEAST = 8, OWN_M = 2, STEP_S = 0.1, LOW_S = 0.25
/** Under this many seconds two laps' order is not known, by the wander; 0 where it is no more than a driver's own or there are too few laps. */
export function wanderLevel(s: Pick<Session, 'laps' | 'track' | 'x' | 'y' | 'speed'>): number {
  const [x1, y1, x2, y2] = s.track.line, len = Math.hypot(x2 - x1, y2 - y1), of = s.laps.filter((l) => l.clean)
  if (s.track.provisional || of.length < LEAST || !(len > 0)) return 0
  const across = (i: number): number => ((s.x[i]! - x1) * (x2 - x1) + (s.y[i]! - y1) * (y2 - y1)) / len, last = s.x.length - 1
  const step = 1.4826 * median(of.map((l) => Math.abs(across(Math.min(last, l.endIdx)) - across(l.startIdx)))), v = median(of.map((l) => s.speed[l.startIdx]!))
  if (!(step > OWN_M) || !(v > 1)) return 0
  const by = (2 * Math.SQRT2 * Math.sqrt(step ** 2 - OWN_M ** 2)) / v
  return by < LOW_S ? by : Math.round(by / STEP_S) / (1 / STEP_S)
}
