// Whether two laps, or a lap and a track's outline, went round by one road (SRV-55). To ask how far apart they run at equal shares of their length, and
// whether they are as long as each other within 3 %, refused 385 of the 1326 pairs of laps of one real recording: a receiver's drift puts metres into a lap
// and takes them out again, and all that comes after is held against another place. Here the two are walked together, each step to where the road goes
// the same way, and what sets them apart is split in two. What changes over hundreds of metres is the receiver, and no kart; what leaves and comes
// back within a corner or two is the road. How much of the first there is says how little of the second can be told. Pure, no DOM; road_check.ts holds it.

const N = 160                              // places on each lap: about 6 m on a kart track
const BAND = 0.13, SLACK = 0.05            // of a lap: how far the two may be from equal shares, and at the line
const STEP_COST = 1, WAY_COST = 60         // m²: for a place passed over; for a road that goes across, twice that for one that comes back
const REACHES = [400, 200, 100, 100, 100]  // m, one round each: over how much road what they are apart by is taken for the receiver's
const HOLD = 3                             // places in weight: what little road there is says nothing of a direction it does not turn to
const HELD = 5                             // so many steps of the walk in a row, about 30 m, are a road; one or two are a stray fix

export interface Outline { lengthM: number; outline: readonly (readonly [number, number])[] }
interface Line { x: Float64Array; y: Float64Array; hx: Float64Array; hy: Float64Array }
/** N places evenly along the closed line, about its middle, and which way it goes there. */
function lineOf({ outline: o }: Outline): Line {
  const n = o.length, m = 8 * Math.max(N, n), at = (k: number, c: 0 | 1) => {
    const s = (k / m) * n, i = Math.floor(s), u = s - i, [q, r, v, w] = [-1, 0, 1, 2].map((d) => o[(i + d + n) % n]![c]) as [number, number, number, number]
    return r + 0.5 * u * (v - q + u * (2 * q - 5 * r + 4 * v - w + u * (3 * (r - v) + w - q)))
  }
  const px = Float64Array.from({ length: m + 1 }, (_, k) => at(k % m, 0)), py = Float64Array.from({ length: m + 1 }, (_, k) => at(k % m, 1)), d = new Float64Array(m + 1)
  for (let k = 1; k <= m; k++) d[k] = d[k - 1]! + Math.hypot(px[k]! - px[k - 1]!, py[k]! - py[k - 1]!)
  const x = new Float64Array(N), y = new Float64Array(N)
  for (let i = 0, k = 0; i < N; i++) { const s = (i / N) * d[m]!; while (k < m - 1 && d[k + 1]! < s) k++; const u = (s - d[k]!) / (d[k + 1]! - d[k]! || 1); x[i] = px[k]! + u * (px[k + 1]! - px[k]!); y[i] = py[k]! + u * (py[k + 1]! - py[k]!) }
  const mx = x.reduce((a, b) => a + b, 0) / N, my = y.reduce((a, b) => a + b, 0) / N, hx = new Float64Array(N), hy = new Float64Array(N)
  for (let i = 0; i < N; i++) { const p = (i + N - 1) % N, q = (i + 1) % N, dx = x[q]! - x[p]!, dy = y[q]! - y[p]!, l = Math.hypot(dx, dy) || 1; hx[i] = dx / l; hy[i] = dy / l }
  return { x: x.map((v) => v - mx), y: y.map((v) => v - my), hx, hy }
}

export interface Walked {
  /** How far apart the road itself takes them where it does so the most, over some 30 m, m. */ roadM: number
  /** How far the receiver took one from the other, about its middle over the lap, m. */ roamM: number
  /** How far into the one the other begins, m. */ lagM: number
  /** All that is left between them, m. */ leftM: number
}
/** The two walked together from their lines on. */
export function walk(p: Outline, q: Outline): Walked {
  const [one, two] = p.lengthM < q.lengthM || (p.lengthM === q.lengthM && p.outline[0]![0] <= q.outline[0]![0]) ? [p, q] : [q, p]   // one answer, whichever is asked first
  const a = lineOf(one), b = lineOf(two), long = (one.lengthM + two.lengthM) / 2, step = long / N, band = Math.ceil(BAND * N), slack = Math.ceil(SLACK * N), W = 2 * band + 1
  const ox = new Float64Array(N), oy = new Float64Array(N), pi: number[] = [], pj: number[] = [], cost = new Float64Array((N + 1) * W), from = new Uint8Array((N + 1) * W), off = new Float64Array(N), w = (j: number): number => ((j % N) + N) % N
  for (const reach of REACHES) {
    // The cheapest walk: at each place of the one, a place of the other within the band; from either on by itself, or both.
    for (let i = 0; i <= N; i++) for (let k = 0; k < W; k++) {
      const c = i * W + k, j = i + k - band, p = i % N, q = w(j), dx = b.x[q]! - a.x[p]! - ox[p]!, dy = b.y[q]! - a.y[p]! - oy[p]!, here = dx * dx + dy * dy + WAY_COST * (1 - a.hx[p]! * b.hx[q]! - a.hy[p]! * b.hy[q]!)
      let best = i === 0 && Math.abs(j) <= slack ? 0 : Infinity, by = 0
      if (i) { const both = cost[c - W]!, own = k < W - 1 ? cost[c - W + 1]! + STEP_COST : Infinity; if (both < best) { best = both; by = 1 } if (own < best) { best = own; by = 2 } }
      if (k) { const other = cost[c - 1]! + STEP_COST; if (other < best) { best = other; by = 3 } }
      cost[c] = best + here; from[c] = by
    }
    let k = band - slack
    for (let q = k; q <= band + slack; q++) if (cost[N * W + q]! < cost[N * W + k]!) k = q
    pi.length = pj.length = 0
    for (let i = N; ;) { const by = from[i * W + k]!; if (i < N) { pi.push(i); pj.push(i + k - band) } if (!by) break; if (by === 1) i--; else if (by === 2) { i--; k++ } else k-- }
    // How far the other lies to the side of the one there; along the road nobody can say.
    const of = new Float64Array(N)
    off.fill(0)
    pi.forEach((i, n) => { const q = w(pj[n]!); off[i]! += (b.y[q]! - a.y[i]!) * a.hx[i]! - (b.x[q]! - a.x[i]!) * a.hy[i]!; of[i]!++ })
    for (let i = 0; i < N; i++) off[i]! /= of[i]! || 1
    const nx = new Float64Array(N), ny = new Float64Array(N), near = Float64Array.from({ length: N }, (_, d) => Math.exp(-(((d * step) / reach) ** 2) / 2))
    for (let i = 0; i < N; i++) {
      let xx = HOLD, xy = 0, yy = HOLD, sx = HOLD * ox[i]!, sy = HOLD * oy[i]!
      for (let j = 0; j < N; j++) { const g = near[Math.abs(j - i)]!, u = -a.hy[j]!, v = a.hx[j]!; xx += g * u * u; xy += g * u * v; yy += g * v * v; sx += g * u * off[j]!; sy += g * v * off[j]! }
      const det = xx * yy - xy * xy
      nx[i] = (yy * sx - xy * sy) / det; ny[i] = (xx * sy - xy * sx) / det
    }
    ox.set(nx); oy.set(ny)
  }
  // Each step of the walk: how far to the side of the other's way there, by both.
  const left = pi.map((i, n) => { const q = w(pj[n]!), dx = b.x[q]! - a.x[i]! - ox[i]!, dy = b.y[q]! - a.y[i]! - oy[i]!; return ((dy * a.hx[i]! - dx * a.hy[i]!) ** 2 + (dy * b.hx[q]! - dx * b.hy[q]!) ** 2) / 2 })
  const mx = ox.reduce((s, v) => s + v, 0) / N, my = oy.reduce((s, v) => s + v, 0) / N, lag = pj.map((j, n) => (j - pi[n]!) * step).sort((p, q) => p - q)
  let most = 0
  for (let i = 0; i + HELD <= left.length; i++) { let sum = 0; for (let k = 0; k < HELD; k++) sum += left[i + k]!; most = Math.max(most, sum / HELD) }
  return { roadM: Math.sqrt(most), roamM: Math.sqrt(ox.reduce((s, v, i) => s + (v - mx) ** 2 + (oy[i]! - my) ** 2, 0) / N), lagM: Math.abs(lag[lag.length >> 1]!), leftM: Math.sqrt(left.reduce((s, v) => s + v, 0) / left.length) }
}
