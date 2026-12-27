// SRV-62: where two films place one lap on another (filmPlace.ts), small enough to go with a post: each half second or so of the first lap, how many cm further along the other the
// place lies than an even share of the way would have it, and how well that is known. Four letters a point, some 500 for a minute's lap. Pure: the server reads it too.
// SRV-95: of two laps of one recording a point follows, for more of a corner can be told of them (types.ts CompareAsk `one`); and after it, a letter for six of these places, whether the camera felt the
// road there well enough (onRoad.ts). A yes or a no each: what it felt, or where on earth, is not in it.
export interface Placed { /** At each of the first lap's samples, cm along the other. */ cm: number[]; /** cm, 1 sigma. */ sd: number[]; /** At which of them the camera felt the road all through the corner. */ sure?: boolean[] }
/** A lap laid on another: by whom, where it is not the poster's own word for it. */
export interface Laid { on: string; lap: string; at: string; by?: string }

const EVERY_S = 0.5, LEAST = 33, MOST = 481, SD_CM = 4
/** How far past the line at either end a place may lie: no further than the films are searched. cm. */
const OVER = 1000
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const at = (v: readonly number[], x: number): number => { const i = Math.min(v.length - 2, Math.floor(x)); return v[i]! + (v[i + 1]! - v[i]!) * (x - i) }

/** `s`: how long the first lap took; `lengthM`: the other's. Null: it cannot be said so. */
export function pack({ cm, sd, sure }: Placed, s: number, lengthM: number, one = false): string | null {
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
  if (one) out += '.'
  if (one && sure?.some(Boolean)) for (let i = 0; i < n; i += 6) { let w = 0; for (let k = i; k < i + 6; k++) w = w * 2 + +(k < n && !!sure[Math.round((k / (n - 1)) * last)]); out += ABC[w] }
  return points(out, lengthM) && out
}
/** Whether it says that both laps are of one recording. */
export const isOne = (v: string): boolean => v.includes('.')
/** What it says, point by point; null where it is not one, or no lap of that length can be laid so: every place on the lap, none before the one before it. */
function points(all: unknown, lengthM: number): Placed | null {
  if (typeof all !== 'string') return null
  const [v, felt = '', ...more] = all.split('.') as [string, string?]
  if (more.length || v.length % 4 || v.length < 4 * LEAST || v.length > 4 * MOST || !/^[\w-]+$/.test(v) || !(lengthM > 0) || (felt && (felt.length !== Math.ceil(v.length / 24) || !/^[\w-]+$/.test(felt)))) return null
  const cm: number[] = [], sd: number[] = [], last = v.length / 4 - 1, end = lengthM * 100
  for (let i = 0; i <= last; i++) {
    let w = 0
    for (let k = 0; k < 4; k++) w = w * 64 + ABC.indexOf(v[4 * i + k]!)
    const x = Math.floor(w / 256) - 32768 + (i / last) * end
    if (x < -OVER || x > end + OVER || (i && x < cm[i - 1]! - 1.01)) return null
    cm.push(x)
    sd.push((w % 256) * SD_CM)
  }
  return { cm, sd, ...(felt ? { sure: cm.map((_, i) => !!((ABC.indexOf(felt[Math.floor(i / 6)]!) >> (5 - (i % 6))) & 1)) } : {}) }
}
export const isLaid = (v: unknown, lengthM: number): v is string => !!points(v, lengthM)
/** At each of the first lap's `n` samples. */
export function unpack(v: string, n: number, lengthM: number): Placed | null {
  const p = points(v, lengthM)
  if (!p) return null
  const last = p.cm.length - 1, of = (x: readonly number[]) => Array.from({ length: n }, (_, k) => Math.round(at(x, (k / (n - 1)) * last)))
  // Between two points an even share more, as from point to point.
  return { cm: of(p.cm), sd: of(p.sd), ...(p.sure ? { sure: Array.from({ length: n }, (_, k) => p.sure![Math.round((k / (n - 1)) * last)]!) } : {}) }
}
