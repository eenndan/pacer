// The map line's buckets on the behind → mid → ahead ramp (mapLine.ts), apart from it (SRV-38): the maps of shared laps need them and nothing else of a Session.
export const RAINBOW_N = 16                        // theme.MAP_RAINBOW_N
export const GAP_TIME_S = 0.35                     // gapfill.GAP_TIME_S

/** map_render.bucketize: ids 0..n-1 over [lo, hi] (default: the finite min / max), -1 for a
 *  non-finite value, the middle bucket for a degenerate range. Returns the ids and the limits. */
export function bucketize(v: Float64Array, n: number, lo?: number, hi?: number): { ids: Int8Array; lo: number; hi: number } {
  const ids = new Int8Array(v.length).fill(-1)
  let mn = Infinity, mx = -Infinity
  for (const x of v) if (Number.isFinite(x)) { if (x < mn) mn = x; if (x > mx) mx = x }
  if (mn === Infinity) return { ids, lo: NaN, hi: NaN }
  const l = lo ?? mn, h = hi ?? mx
  for (let i = 0; i < v.length; i++) {
    const x = v[i]!
    if (!Number.isFinite(x)) continue
    ids[i] = h <= l ? (n - 1) >> 1 : Math.min(n - 1, Math.max(0, Math.floor(((x - l) / (h - l)) * n)))
  }
  return { ids, lo: l, hi: h }
}

/** map_render._seg_buckets' values: the endpoint mean, NaN across a dropout. */
export function segValues(t: ArrayLike<number>, v: ArrayLike<number>): Float64Array {
  const out = new Float64Array(Math.max(0, v.length - 1))
  for (let i = 0; i < out.length; i++) out[i] = t[i + 1]! - t[i]! > GAP_TIME_S ? NaN : 0.5 * (v[i]! + v[i + 1]!)
  return out
}
