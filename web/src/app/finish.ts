// SRV-100: whether it matters where a lap begins, and where it could. A line that Pacer guessed was asked about on every first page, and seven of eight new people stopped at that and none
// answered. On 92 made-up drives at 46 tracks (docs/walks/2026-12-28-start-line.md) a guess on the right straight never moved the best lap by more than 0.042 s, wherever on it the
// line lies; on another straight it did by up to 0.34 s. So there is one thing to say, on which straight it is, and one press puts another right. Pure, no DOM.
import type { Session } from '../contracts'

export interface Straight { /** The corner before it and the one after it. */ from: number; to: number; /** Its middle, square to the way driven, in the Session's metres. */ line: [number, number, number, number]
  /** The middle of that line, and how long it is, m. */ x: number; y: number; lengthM: number; /** The best lap if the laps began there, s. */ bestS: number; /** The line lies on it now. */ here: boolean }
/** Shorter than this nobody puts a finish line on it. */
const LEAST_M = 40, HALVES_M = [12, 8, 5]
/** What GPS cannot tell of two laps. */
export const LEVEL_S = 0.07

/** The moments the drive passes the line, s of the GPS clock: either way, as the core cuts the laps. */
function passes(s: Session, [x0, y0, x1, y1]: Straight['line'], ux: number, uy: number, half: number): number[] {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, out: number[] = []
  for (let i = 1, was = NaN; i < s.x.length; i++) {
    const at = (s.x[i]! - cx) * ux + (s.y[i]! - cy) * uy
    if ((was < 0 && at >= 0) || (was >= 0 && at < 0)) {
      const f = was / (was - at), x = s.x[i - 1]! + f * (s.x[i]! - s.x[i - 1]!), y = s.y[i - 1]! + f * (s.y[i]! - s.y[i - 1]!)
      if (Math.hypot(x - cx, y - cy) <= half) out.push(s.t[i - 1]! + f * (s.t[i]! - s.t[i - 1]!))
    }
    was = at
  }
  return out
}
/** The straights a lap could begin on, in the order they are driven; none where the laps are too few to say. */
export function straightsOf(s: Session): Straight[] {
  const c = s.corners, best = s.laps.find((l) => l.n === c?.refLapN)
  if (!c || !best || s.laps.filter((l) => l.valid).length < 2 || c.list.length < 2 || !(c.refDistM > 0)) return []
  const d0 = s.dist[best.startIdx]!, whole = s.dist[best.endIdx]! - d0, k = whole / c.refDistM
  const place = (m: number): number => { const d = d0 + (((m * k) % whole) + whole) % whole; let i = best.startIdx; while (i < best.endIdx && s.dist[i]! < d) i++; return i }
  const usual = best.timeS
  return c.list.flatMap((a, i): Straight[] => {
    const b = c.list[(i + 1) % c.list.length]!, last = i === c.list.length - 1, end = last ? b.startDist + c.refDistM : b.startDist, lengthM = (end - a.endDist) * k
    // The one of now is as it is: where its line lies, with the best lap there is.
    if (last && lengthM >= LEAST_M) { const l = s.track.line; return [{ from: a.n, to: b.n, line: l as Straight['line'], x: (l[0]! + l[2]!) / 2, y: (l[1]! + l[3]!) / 2, lengthM, bestS: usual, here: true }] }
    if (lengthM < LEAST_M) return []
    const at = place((a.endDist + end) / 2), p = Math.max(best.startIdx, at - 3), q = Math.min(best.endIdx, at + 3), h = Math.hypot(s.x[q]! - s.x[p]!, s.y[q]! - s.y[p]!)
    if (!(h > 0)) return []
    const ux = (s.x[q]! - s.x[p]!) / h, uy = (s.y[q]! - s.y[p]!) / h, x = s.x[at]!, y = s.y[at]!
    // As wide as it can be without another piece of the track on it: there it would cut every lap in two.
    for (const w of HALVES_M) {
      const line: Straight['line'] = [x + uy * w, y - ux * w, x - uy * w, y + ux * w], t = passes(s, line, ux, uy, w), all = t.slice(1).map((v, j) => v - t[j]!), laps = all.filter((v) => v > 0.8 * usual)
      if (laps.length > 1 && all.length - laps.length <= laps.length / 5) return [{ from: a.n, to: b.n, line, x, y, lengthM, bestS: Math.min(...laps), here: false }]
    }
    return []
  })
}
/** The most the best lap would change by, were the line on another straight; 0: by nothing GPS can tell. */
export function matters(all: readonly Straight[]): number {
  const now = all.find((x) => x.here), by = now ? Math.max(0, ...all.map((x) => Math.abs(x.bestS - now.bestS))) : 0
  return by >= LEVEL_S ? by : 0
}

/** The laps begin elsewhere now, and with that every corner has another number and another place on the lap: for a place on the lap of before, the corner that lies there and its new place. */
export function follow(had: NonNullable<Session['corners']>, now: NonNullable<Session['corners']>): (spot: number, left: boolean) => { n: number; spot: number } | null {
  if (!(had.refDistM > 0 && now.refDistM > 0)) return () => null
  const to = had.list.flatMap((c) => { const n = now.list.find((x) => Math.hypot(x.x - c.x, x.y - c.y) < 15 && x.direction === c.direction); return n ? [{ was: c.apexDist / had.refDistM, left: c.direction === 'left', n: n.n, spot: n.apexDist / now.refDistM }] : [] })
  return (spot, left) => { const k = to.find((q) => q.left === left && Math.abs(q.was - spot) < 0.02); return k ? { n: k.n, spot: k.spot } : null }
}
