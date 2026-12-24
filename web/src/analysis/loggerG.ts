// The sideways g another logger measured (WEB-285), which its file may carry beside its positions (demux/logger.ts). DOM-free.

const G = 9.80665
/** The g-meter's note where it is used: what of the two is measured. */
export const OWN_G = "Cornering g from the logger's own sensor; braking and accelerating g from GPS speed."
/** On the file's own times, seconds from its first position, in the file's own unit and sign. */
export interface LoggerG { t: Float64Array; across: Float64Array }

/** The g a logger measured, on a g-meter's own times, where it is what the driven line says too: its unit and its sign are found by that, and one
 *  that does not go along with it is left alone. The same limits as the camera's accelerometer has (analysis/gmeter.ts). */
export function measuredG(g: LoggerG, times: Float64Array, lat: Float64Array): Float64Array | null {
  const n = times.length, m = g.t.length
  if (n < 100 || m < 100) return null
  // A tenth and a half of a second's mean at each of the meter's times.
  const out = new Float64Array(n), sum = new Float64Array(m + 1)
  for (let i = 0; i < m; i++) sum[i + 1] = sum[i]! + g.across[i]!
  let a = 0, b = 0, xy = 0, xx = 0, yy = 0, k = 0
  for (let i = 0; i < n; i++) {
    while (a < m && g.t[a]! < times[i]! - 0.075) a++
    while (b < m && g.t[b]! <= times[i]! + 0.075) b++
    if (b > a) out[i] = (sum[b]! - sum[a]!) / (b - a)
    else if (a > 0 && a < m && g.t[a]! - g.t[a - 1]! < 0.35) { const f = (times[i]! - g.t[a - 1]!) / (g.t[a]! - g.t[a - 1]!); out[i] = g.across[a - 1]! + (g.across[a]! - g.across[a - 1]!) * f }
    else return null   // a hole in it: one instrument for the whole of it, or the line's
    if (Math.abs(lat[i]!) > 0.05) { xy += out[i]! * lat[i]!; xx += out[i]! ** 2; yy += lat[i]! ** 2; k++ }
  }
  const r = k > 100 && xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 0, gain = Math.sqrt(xx / yy)
  if (!(Math.abs(r) >= 0.7)) return null
  const unit = gain / G >= 0.8 && gain / G <= 1.25 ? G : gain >= 0.8 && gain <= 1.25 ? 1 : 0
  return unit ? out.map((v) => (Math.sign(r) * v) / unit) : null
}
