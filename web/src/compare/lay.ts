// SRV-62: where two films place one lap on another (filmPlace.ts), small enough to go with a post: each half second or so of the first lap, how many cm further along the other the
// place lies than an even share of the way would have it, and how well that is known. Four letters a point, some 500 for a minute's lap. Pure: the server reads it too.
export interface Placed { /** At each of the first lap's samples, cm along the other. */ cm: number[]; /** cm, 1 sigma. */ sd: number[] }
/** A lap laid on another: by whom, where it is not the poster's own word for it. */
export interface Laid { on: string; lap: string; at: string; by?: string }

const EVERY_S = 0.5, LEAST = 33, MOST = 481, SD_CM = 4
/** How far past the line at either end a place may lie: no further than the films are searched. cm. */
const OVER = 1000
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const at = (v: readonly number[], x: number): number => { const i = Math.min(v.length - 2, Math.floor(x)); return v[i]! + (v[i + 1]! - v[i]!) * (x - i) }

/** `s`: how long the first lap took; `lengthM`: the other's. Null: it cannot be said so. */
export function pack({ cm, sd }: Placed, s: number, lengthM: number): string | null {
  const n = Math.min(MOST, Math.max(LEAST, Math.round(s / EVERY_S) + 1)), last = cm.length - 1
  if (last < 1 || sd.length !== cm.length) return null
  let out = '', most = -Infinity
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1)
    most = Math.max(most, at(cm, f * last))
    const v = Math.round(most - f * lengthM * 100) + 32768, w = v * 256 + Math.min(255, Math.ceil(Math.max(0, at(sd, f * last)) / SD_CM))
    if (!(v >= 0 && v < 65536)) return null
    for (let b = 18; b >= 0; b -= 6) out += ABC[(w >> b) & 63]
  }
  return points(out, lengthM) && out
}
/** What it says, point by point; null where it is not one, or no lap of that length can be laid so: every place on the lap, none before the one before it. */
function points(v: unknown, lengthM: number): Placed | null {
  if (typeof v !== 'string' || v.length % 4 || v.length < 4 * LEAST || v.length > 4 * MOST || !/^[\w-]+$/.test(v) || !(lengthM > 0)) return null
  const cm: number[] = [], sd: number[] = [], last = v.length / 4 - 1, end = lengthM * 100
  for (let i = 0; i <= last; i++) {
    let w = 0
    for (let k = 0; k < 4; k++) w = w * 64 + ABC.indexOf(v[4 * i + k]!)
    const x = Math.floor(w / 256) - 32768 + (i / last) * end
    if (x < -OVER || x > end + OVER || (i && x < cm[i - 1]! - 1.01)) return null
    cm.push(x)
    sd.push((w % 256) * SD_CM)
  }
  return { cm, sd }
}
export const isLaid = (v: unknown, lengthM: number): v is string => !!points(v, lengthM)
/** At each of the first lap's `n` samples. */
export function unpack(v: string, n: number, lengthM: number): Placed | null {
  const p = points(v, lengthM)
  if (!p) return null
  const last = p.cm.length - 1, of = (x: readonly number[]) => Array.from({ length: n }, (_, k) => Math.round(at(x, (k / (n - 1)) * last)))
  // Between two points an even share more, as from point to point.
  return { cm: of(p.cm), sd: of(p.sd) }
}
