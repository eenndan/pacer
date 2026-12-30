// Which laps of a recording may be held against each other (SRV-103). A usual lap is the middle one of all that count, and every figure of a corner is that one against the best. Where it begins to rain in lap 8, a
// track dries or a chicane is put in, that is one day against another: on made-up recordings with one known weak corner the page named another, told the driver to work on the way out of it, and called him tired.
// The laps before such a change and after it are parts of their own, and corners and advice are of the part that has the best lap. Not the desktop's; where nothing changes all is as it was, to the digit.
import { DRIFT_STATIONS, sessionGeometry, type Trace } from './corners'
import { median } from './np'

/** What changed with lap `n`: how long a lap takes (`byS`, below 0 quicker), or the road, at one place. */
export interface Change { n: number; byS: number; road?: true }
/** So many laps on either side: two slow ones are traffic, and three with quick ones on both sides may be. By so much of a lap at the least, and so many times what one lap differs from the next: a kart that warms up or a driver who tires stays below. */
const LAPS = 3, SHOWER = 4, BY = 0.04, TIMES = 4, CALM = 0.004
/** Nearly every lap before is on one side of nearly every lap after. */
const APART = 0.93
/** The road: further to the side than a wet line is from a dry one, for so long, and at a part of the lap: all of it is the receiver. */
const ASIDE_M = 5.5, FOR_M = 12, PART = 0.5, SURE = 5

const mean = (v: readonly number[]): number => v.reduce((x, y) => x + y, 0) / v.length
const apart = (a: readonly number[], b: readonly number[]): number => { let up = 0; for (const p of a) for (const q of b) if (q > p) up++; return Math.max(up, a.length * b.length - up) / (a.length * b.length) }
/** Where the times step, places in `t`: a shower in the middle has two ends, rain that stays one. The largest first, and then within each piece. */
export function steps(t: readonly number[], from = 0): number[] {
  const n = t.length, order = [...t].sort((a, b) => a - b)
  // Most recordings are done with here: three quicker laps and three slower ones are no further apart than laps are.
  if (n < 2 * LAPS || order[n - 1 - (LAPS >> 1)]! - order[LAPS >> 1]! < BY * order[0]!) return []
  // From one lap to the next, less what they gain or lose steadily: a track that dries goes on doing so.
  const by1 = t.slice(1).map((v, i) => v - t[i]!), way = median(by1), calm = Math.max(CALM * median(t), (1.4826 * median(by1.map((v) => Math.abs(v - way)))) / Math.SQRT2)
  const sums = t.reduce((a, v) => { a.push(a.at(-1)! + v); return a }, [0])
  let at: number[] = [], most = 0
  for (let a = 0; a + LAPS <= n; a++) for (let b = a + LAPS; b <= n; b++) {
    const k = b - a, both = a > 0 && b < n
    if (n - k < LAPS || (a && a < LAPS) || (b < n && n - b < LAPS) || (both && k < SHOWER) || (!a && b < n) /* its other side does */) continue
    // By the means, which one lap on the wrong side changes, and it does not a middle one.
    const inside = (sums[b]! - sums[a]!) / k, outside = (sums[n]! - sums[b]! + sums[a]!) / (n - k), w = Math.abs(inside - outside) * Math.sqrt((k * (n - k)) / n)
    if (w <= most || Math.abs(inside - outside) < (BY / 2) * order[0]!) continue
    const p = t.slice(a, b), q = [...t.slice(0, a), ...t.slice(b)], x = median(p), y = median(q), by = Math.abs(x - y)
    if (by < BY * Math.min(x, y) || by < TIMES * calm || apart(p, q) < APART) continue
    // Two laps in traffic with an ordinary one on either side are no shower: each lap of it is of that day.
    if (both && p.some((v) => Math.sign(v - y) !== Math.sign(x - y) || Math.abs(v - y) < (BY / 2) * y)) continue
    most = w; at = both ? [a, b] : [a]
  }
  if (!at.length) return []
  const ends = [0, ...at, n]
  return ends.slice(1).flatMap((e, i) => [...steps(t.slice(ends[i], e), from + ends[i]!), ...(e < n ? [from + e] : [])])
}
/** Where the road goes another way, of `ids` in their order. Nobody puts a chicane in while they drive: between the two is a lap with a stop, or one that is out for another reason. So what lies between two such
 *  is held against the road before it. */
export function roads(ids: readonly number[], trace: (id: number) => Trace): number[] {
  const at = ids.flatMap((id, i) => (i && id - ids[i - 1]! > 1 ? [i] : [])), cuts: number[] = []
  if (ids.length < 2 * LAPS || !at.length) return cuts
  const g = sessionGeometry(trace(ids[0]!), new Map(ids.map((id) => [id, trace(id)])))
  if (!g) return cuts
  const { nx, ny } = g.frame, off = ids.map((id) => { const [x, y] = g.shift.get(id)!; return g.lapOffsets.get(id)!.map((v, i) => v - nx[i]! * x - ny[i]! * y) }), run = Math.ceil(FOR_M / (g.totalRef / DRIFT_STATIONS))
  let from = 0
  for (const [i, k] of at.entries()) {
    // As far as the next stop, and over it where that is too soon.
    const to = [...at.slice(i + 1), ids.length].find((e) => e - k >= LAPS)
    if (k - from < LAPS || !to) continue
    if (other(off.slice(from, k), off.slice(k, to), run)) { cuts.push(k); from = k }
  }
  return cuts
}
/** Whether two groups of laps, by how far each lies to the side at every station, went another way at one place. */
function other(was: readonly Float64Array[], is: readonly Float64Array[], run: number): boolean {
  let longest = 0, all = 0, from = -1
  const by = new Float64Array(DRIFT_STATIONS), rough = new Float64Array(DRIFT_STATIONS)
  for (let i = 0; i <= DRIFT_STATIONS; i++) {
    const at = (of: readonly Float64Array[]): number[] => (i < DRIFT_STATIONS ? of.map((o) => o[i]!).filter(Number.isFinite) : []), a = at(was), b = at(is)
    if (a.length >= LAPS && b.length >= LAPS && Math.abs(median(b) - median(a)) >= ASIDE_M && apart(a, b) >= APART) {
      by[i] = Math.abs(mean(b) - mean(a))
      rough[i] = [a, b].reduce((t, v) => { const m = mean(v); return t + v.reduce((u, x) => u + (x - m) ** 2, 0) }, 0) / (a.length + b.length - 2)
      if (from < 0) from = i
      continue
    }
    // Under trees the laps lie metres apart for no reason but the receiver: there a road is another one only by many times that.
    const n = from < 0 ? 0 : i - from
    if (n >= run && mean(Array.from(by.subarray(from, i))) >= SURE * Math.sqrt(mean(Array.from(rough.subarray(from, i))))) { longest = Math.max(longest, n); all += n }
    from = -1
  }
  return longest >= run && all < PART * DRIFT_STATIONS
}

/** Two parts whose middle laps are no further apart than this are of one kind: before a shower, and long after it. */
const LIKE = 0.02
/** The laps that count, `ids` in their order, by kinds: which can be held against each other; and what changed between them. One kind, as a rule. */
export function alike(ids: readonly number[], trace: (id: number) => Trace, timeS: (id: number) => number): { kinds: number[][]; changes: Change[] } {
  const road = roads(ids, trace), of = (cuts: readonly number[]): [number, number][] => [0, ...cuts].map((a, i) => [a, cuts[i] ?? ids.length])
  const cuts = [...new Set([...road, ...of(road).flatMap(([a, b]) => steps(ids.slice(a, b).map(timeS), a))])].sort((p, q) => p - q), all = of(cuts).map(([a, b]) => ids.slice(a, b)), mid = all.map((p) => median(p.map(timeS)))
  // Only on one road: after another one nobody is back on the first.
  const on = cuts.map((c) => road.filter((r) => r <= c).length), roadOf = (i: number): number => (i ? on[i - 1]! : 0), kinds: { at: number; of: number[] }[] = []
  all.forEach((p, i) => { const k = kinds.find((x) => roadOf(x.at) === roadOf(i) && Math.abs(mid[i]! / mid[x.at]! - 1) < LIKE); if (k) k.of.push(...p); else kinds.push({ at: i, of: [...p] }) })
  return { kinds: kinds.map((k) => k.of), changes: all.slice(1).map((p, i) => ({ n: p[0]! + 1, byS: mid[i + 1]! - mid[i]!, ...(road.includes(cuts[i]!) ? { road: true as const } : {}) })) }
}

/** Places on a lap that are looked at, and the share of them that has to go the other way. */
const PLACES = 40, BACK = 0.8, NEAR_M = 20
/** Whether lap `b` goes round the other way than `a`: at nearly every place of it `a` came by near there, and went the other way. */
export function turned(a: Pick<Trace, 'x' | 'y'>, b: Pick<Trace, 'x' | 'y'>): boolean {
  const n = b.x.length, m = a.x.length
  let back = 0, seen = 0
  for (let p = 0; p < PLACES; p++) {
    const i = 1 + Math.floor(((p + 0.5) / PLACES) * (n - 2)), ux = b.x[i]! - b.x[i - 1]!, uy = b.y[i]! - b.y[i - 1]!
    let j = -1, least = NEAR_M ** 2
    for (let q = 1; q < m; q += 2) { const d = (a.x[q]! - b.x[i]!) ** 2 + (a.y[q]! - b.y[i]!) ** 2; if (d < least) { least = d; j = q } }
    if (j < 0) continue
    seen++
    if ((a.x[j]! - a.x[j - 1]!) * ux + (a.y[j]! - a.y[j - 1]!) * uy < 0) back++
    // An ordinary lap is done with after a few.
    if (p === 7 && !back) return false
  }
  return seen >= PLACES / 2 && back >= BACK * seen
}
/** Of laps that go both ways round those that go the way fewer went; of as many each, the later ones. */
export function otherWay(ids: readonly number[], of: (id: number) => Pick<Trace, 'x' | 'y'>): number[] {
  const back = ids.length < 2 ? [] : ids.filter((id) => id !== ids[0] && turned(of(ids[0]!), of(id)))
  return back.length > ids.length - back.length ? ids.filter((id) => !back.includes(id)) : back
}
