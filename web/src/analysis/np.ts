// The few numpy reducers the desktop's lap pipeline uses, with numpy's semantics where the result
// can differ (median of an even count, percentile's linear interpolation, ddof=1 σ). Pure, no DOM.

export type Num = ArrayLike<number>

function sorted(a: Num): Float64Array {
  return Float64Array.from(a).sort()
}

/** np.median: the middle value, or the mean of the two middle values. NaN for an empty input. */
export function median(a: Num): number {
  const n = a.length
  if (n === 0) return NaN
  const s = sorted(a)
  const m = n >> 1
  return n % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** np.percentile(a, p) with numpy's default 'linear' method, including its two-sided lerp. */
export function percentile(a: Num, p: number): number {
  const s = sorted(a)
  const n = s.length
  if (n === 0) return NaN
  const pos = (p / 100) * (n - 1)
  const lo = Math.floor(pos)
  const hi = Math.min(lo + 1, n - 1)
  const t = pos - lo
  const x = s[lo], y = s[hi]
  const d = y - x
  // numpy's _lerp: a + (b-a)*t, but b - (b-a)*(1-t) from t >= 0.5 (monotone at both ends).
  return t >= 0.5 ? y - d * (1 - t) : x + d * t
}

export function mean(a: Num): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]
  return s / a.length
}

/** Sample standard deviation (ddof=1) of the finite values, or null below two of them. */
export function sigma(values: Num): number | null {
  const f: number[] = []
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i])) f.push(values[i])
  if (f.length < 2) return null
  const m = mean(f)
  let ss = 0
  for (const v of f) ss += (v - m) ** 2
  return Math.sqrt(ss / (f.length - 1))
}

/** Population standard deviation (np.std, ddof=0). */
export function std(a: Num): number {
  const m = mean(a)
  let ss = 0
  for (let i = 0; i < a.length; i++) ss += (a[i] - m) ** 2
  return Math.sqrt(ss / a.length)
}

/** np.diff */
export function diff(a: Num): Float64Array {
  const out = new Float64Array(Math.max(0, a.length - 1))
  for (let i = 0; i < out.length; i++) out[i] = a[i + 1] - a[i]
  return out
}

/**
 * The desktop's edge-corrected boxcar (_signal._boxcar_core): np.convolve(a, ones(w), "same")
 * divided by how many real samples each window holds. "same" keeps full-convolution entries
 * (w-1)//2 .. n+(w-1)//2-1, so output i sums a[i-(w-1)//2 .. i+w//2] clipped to the array.
 * Needs 1 <= w <= a.length.
 */
export function boxcar(a: Num, w: number): Float64Array {
  const n = a.length
  const out = new Float64Array(n)
  const back = (w - 1) >> 1
  for (let i = 0; i < n; i++) {
    const k = i + back                   // full-convolution index
    const lo = Math.max(0, k - w + 1)
    const hi = Math.min(n - 1, k)
    let s = 0
    for (let j = lo; j <= hi; j++) s += a[j]
    out[i] = s / (hi - lo + 1)
  }
  return out
}

/**
 * np.median over each centred window of 2k+1 values of `a` padded k each side with its edge
 * values (np.pad mode="edge" + sliding_window_view): the running median.
 */
export function runningMedianEdge(a: Num, k: number): Float64Array {
  const n = a.length
  const out = new Float64Array(n)
  const w = new Float64Array(2 * k + 1)
  for (let i = 0; i < n; i++) {
    for (let j = -k; j <= k; j++) w[j + k] = a[Math.min(n - 1, Math.max(0, i + j))]
    out[i] = median(w)
  }
  return out
}
