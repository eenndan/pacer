// What the page makes of an odd recording (odd.ts), beside its truth: for odd_check.ts and for a look by hand.
import type { Session } from '../contracts'
import type { Core } from '../core/index'
import { placeAt, timeAt } from '../compare/truth'
import { firstOf, hid, type Row } from '../app/lead'
import { analyzeDetailed } from './index'
import { joinedOf, joinedSays } from './joined'
import { type Odd, partAt } from './odd'
import type { TrackSeed } from './track'
import { clockSays, daySays } from './days'
import { roofed, stops, unalike, unseen, weakly } from './unseen'

export interface Found {
  s: Session
  /** Each lap that is in the list: how far its time is from the truth, s, how many rounds it is, and of which drive. */ laps: { n: number; timeS: number; off: number; rounds: number; part: number; counts: boolean; best: boolean }[]
  /** Whole laps that were driven. */ driven: number
  /** The page's corners as those of the circuit (-1: none is there), and what each truly costs a usual lap against the best one, s. */ corners: { n: number; q: number; lostS: number; /** And the straight after it. */ afterS: number }[]
  lead: { n: number; q: number; lostS: number; trueS: number; why: string } | null
  /** All that the first page says of the laps, and of the corners. */ line: string; none: string
}
/** Laps that differ by more were not driven on one day. */
const LIKE = 0.04
/** What the page names: 'right', a corner where at least so much of the most goes that goes in any; 'wrong'; 'silent', with that much to be named; 'calm', with nothing to be named and nothing said. */
export type Told = 'right' | 'wrong' | 'silent' | 'calm'
const NEAR = 0.6, SOME_S = 0.05, MUCH_S = 0.15
export function told({ corners, lead }: Pick<Found, 'corners' | 'lead'>): Told {
  const most = Math.max(...corners.map((c) => c.lostS).filter(Number.isFinite), 0)
  return lead ? lead.trueS >= Math.max(SOME_S, NEAR * most) ? 'right' : 'wrong' : most >= MUCH_S ? 'silent' : 'calm'
}
const median = (v: readonly number[]): number => { const a = [...v].sort((x, y) => x - y), k = a.length >> 1; return a.length % 2 ? a[k]! : (a[k - 1]! + a[k]!) / 2 }
export function look(core: Core, o: Odd, tracks: readonly TrackSeed[] = []): Found {
  const { session, analysis } = analyzeDetailed(o.raw, core, { key: 'k', name: 'n', bytes: 1 }, { gpsLagS: 0, deferG: true, tracks, now: o.now }), s = { ...session, ...analysis.late?.() } as Session
  const at = (m: number) => { const { drive, t } = partAt(o, m); return { drive, t, p: placeAt(drive, t), part: o.parts.findIndex((x) => x.drive === drive) } }
  const laps = s.laps.filter((l) => l.valid).map((l) => { const a = at(l.startMediaT), b = at(l.endMediaT), L = a.drive.circuit.length; return { n: l.n, timeS: l.timeS, off: l.timeS - (timeAt(a.drive, a.p + L) - a.t), rounds: a.drive === b.drive ? (b.p - a.p) / L : NaN, part: a.part, counts: l.clean, best: l.n === s.summary.fastestN } })
  const driven = o.parts.reduce((n, p) => n + p.drive.laps, 0)
  // Where the page's corners truly are, by its reference lap.
  const ref = s.laps.find((l) => l.n === s.corners?.refLapN), corners = !ref ? [] : s.corners!.list.map((c, i) => {
    const when = (d: number): number => { let i = ref.startIdx + 1; while (i < ref.endIdx && s.dist[i]! - s.dist[ref.startIdx]! < d) i++; return s.mediaT[i]! }
    const a = at(when(c.startDist)), z = at(when(c.endDist)), m = at(when(c.apexDist)), { drive } = a, L = drive.circuit.length, j = Math.floor(m.p / 0.5) % drive.circuit.near.length
    // What it costs, by the truth alone: of the laps of this very circuit that took about as long as the best, the middle one's pass against the best one's; and the way from there to the next corner.
    const own = laps.filter((l) => (l.counts || s.holed || !laps.some((x) => x.counts)) && o.parts[l.part]!.drive.circuit === drive.circuit && Math.abs(l.timeS / ref.timeS - 1) < LIKE)
    const lost = (a: number, z: number): number => { const from = ((a % L) + L) % L, to = from + (z - a), pass = own.map((l) => { const lap = s.laps.find((x) => x.n === l.n)!, x = at(lap.startMediaT), base = Math.floor(x.p / L) * L, k = base + from < x.p - 5 ? L : 0; return { best: l.n === ref.n, t: timeAt(x.drive, base + k + to) - timeAt(x.drive, base + k + from) } }), best = pass.find((x) => x.best)?.t; return best === undefined || pass.length < 2 ? NaN : median(pass.filter((x) => !x.best).map((x) => x.t)) - best }
    const next = s.corners!.list[i + 1]?.startDist ?? s.dist[ref.endIdx]! - s.dist[ref.startIdx]! - 2, after = at(when(next))
    return { n: c.n, q: Math.abs(drive.circuit.bend[j]!) > 0.002 ? drive.circuit.near[j]! : -1, lostS: lost(a.p, z.p), afterS: lost(z.p, Math.max(after.p, z.p + 1)) }
  })
  const f = firstOf(s, (s.coaching?.page?.rows ?? []) as Row[]), of = f.lead && corners.find((c) => c.n === f.lead!.n)
  const roof = roofed(s), weak = s.track.provisional ? '' : s.timing ? weakly(s.timing, roof) : ''
  const best = laps.find((l) => l.best), line = [weak, ...unseen(s.raw, s.laps, true, roof), ...stops(s), ...unalike(s), ...clockSays(s), ...(s.holed && f.lead ? [hid(s.holed)] : []), ...daySays(s).map((d) => d.says), joinedSays(joinedOf(s.laps), best?.timeS ?? 0, String), f.fades ? `Your laps got slower towards the end, each by about ${f.fades}.` : ''].filter(Boolean).join(' ')
  return { s, laps, driven, corners, line, none: f.none, lead: f.lead ? { n: f.lead.n, q: of?.q ?? -1, lostS: f.lead.lostS, trueS: !of ? NaN : f.lead.exit ? of.afterS + (f.lead.whole ? of.lostS : 0) : of.lostS, why: f.lead.why } : null }
}
