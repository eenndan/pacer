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
const drawn = new WeakMap<Outline['outline'], Line>()
/** N places evenly along the closed line, about its middle, and which way it goes there. A lap is held against many: its line is laid out once. */
function lineOf({ outline: o }: Outline): Line {
  const had = drawn.get(o)
  if (had) return had
  const n = o.length, m = 8 * Math.max(N, n), px = new Float64Array(m + 1), py = new Float64Array(m + 1), d = new Float64Array(m + 1)
  for (let k = 0; k <= m; k++) {
    const s = ((k % m) / m) * n, i = Math.floor(s), u = s - i, a = o[(i - 1 + n) % n]!, b = o[i % n]!, c = o[(i + 1) % n]!, e = o[(i + 2) % n]!
    px[k] = b[0] + 0.5 * u * (c[0] - a[0] + u * (2 * a[0] - 5 * b[0] + 4 * c[0] - e[0] + u * (3 * (b[0] - c[0]) + e[0] - a[0])))
    py[k] = b[1] + 0.5 * u * (c[1] - a[1] + u * (2 * a[1] - 5 * b[1] + 4 * c[1] - e[1] + u * (3 * (b[1] - c[1]) + e[1] - a[1])))
    if (k) d[k] = d[k - 1]! + Math.hypot(px[k]! - px[k - 1]!, py[k]! - py[k - 1]!)
  }
  const x = new Float64Array(N), y = new Float64Array(N)
  for (let i = 0, k = 0; i < N; i++) { const s = (i / N) * d[m]!; while (k < m - 1 && d[k + 1]! < s) k++; const u = (s - d[k]!) / (d[k + 1]! - d[k]! || 1); x[i] = px[k]! + u * (px[k + 1]! - px[k]!); y[i] = py[k]! + u * (py[k + 1]! - py[k]!) }
  const mx = x.reduce((a, b) => a + b, 0) / N, my = y.reduce((a, b) => a + b, 0) / N, hx = new Float64Array(N), hy = new Float64Array(N)
  for (let i = 0; i < N; i++) { const p = (i + N - 1) % N, q = (i + 1) % N, dx = x[q]! - x[p]!, dy = y[q]! - y[p]!, l = Math.hypot(dx, dy) || 1; hx[i] = dx / l; hy[i] = dy / l }
  const line = { x: x.map((v) => v - mx), y: y.map((v) => v - my), hx, hy }
  drawn.set(o, line)
  return line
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
    // This loop and the one over `near` go over 7,000 and 26,000 pairs of places in each round, for each pair of laps: what stays the same within a row is taken out of it, and no more than that.
    for (let i = 0; i <= N; i++) {
      const p = i % N, x = a.x[p]!, y = a.y[p]!, hx = a.hx[p]!, hy = a.hy[p]!, tx = ox[p]!, ty = oy[p]!
      let c = i * W, q = w(i - band), beside = Infinity
      for (let k = 0; k < W; k++, c++) {
        const dx = b.x[q]! - x - tx, dy = b.y[q]! - y - ty, here = dx * dx + dy * dy + WAY_COST * (1 - hx * b.hx[q]! - hy * b.hy[q]!)
        let best = Infinity, by = 0
        if (i) { const both = cost[c - W]!, own = k < W - 1 ? cost[c - W + 1]! + STEP_COST : Infinity; if (both < best) { best = both; by = 1 } if (own < best) { best = own; by = 2 } } else if (Math.abs(k - band) <= slack) best = 0
        if (beside < best) { best = beside; by = 3 }
        cost[c] = best + here; from[c] = by
        beside = cost[c]! + STEP_COST
        if (++q === N) q = 0
      }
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
      for (let j = 0; j < N; j++) { const g = near[j < i ? i - j : j - i]!, u = -a.hy[j]!, v = a.hx[j]!, o = off[j]!, gu = g * u, gv = g * v; xx += gu * u; xy += gu * v; yy += gv * v; sx += gu * o; sy += gv * o }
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
