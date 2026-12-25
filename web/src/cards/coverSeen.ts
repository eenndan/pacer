// How much there is to see in a picture (SRV-32), apart from cover.ts, so that it is checked without a browser.
export const COVER_W = 64, COVER_H = 80
/** What is above the wheel. */
const ABOVE = 48

/** How much there is to see in one, from its RGBA at COVER_W x COVER_H (the 4:5 middle). Kerbs, karts and grass have edges and colour; bare road, a blur and a
 *  head turned down have neither. */
export function seen(px: Uint8ClampedArray): number {
  const n = COVER_W * ABOVE, light = new Float32Array(n)
  let dark = 0, sky = 0, colour = 0, edges = 0
  for (let i = 0; i < n; i++) {
    const r = px[i * 4]!, g = px[i * 4 + 1]!, b = px[i * 4 + 2]!, most = Math.max(r, g, b), of = most - Math.min(r, g, b)
    light[i] = 0.3 * r + 0.59 * g + 0.11 * b
    if (most < 60) dark++
    if (light[i]! > 165 && of < 30) sky++
    if (of > 40 && most > 70) colour++
  }
  for (let y = 1; y < ABOVE - 1; y++) for (let x = 1; x < COVER_W - 1; x++) { const i = y * COVER_W + x; edges += Math.abs(4 * light[i]! - light[i - 1]! - light[i + 1]! - light[i - COVER_W]! - light[i + COVER_W]!) }
  return edges / n / 50 + (4 * colour) / n - 2 * Math.max(0, dark / n - 0.3) - 2 * Math.max(0, sky / n - 0.45)
}
