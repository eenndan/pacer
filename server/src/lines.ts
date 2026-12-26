// The line of a lap (LapTrace: 201 places, each with its time and speed) as it goes to the page (SRV-85). As numbers in JSON it is 5 KB and nine tenths of a list of laps; written as
// how each number differs from what the ones before let expect it is under 1, and comes out as the very numbers that went in, so the pictures are the same at any size. One that would
// not (more digits than a lap keeps) goes as it is. Pure: the server writes, the page (web/online/wire.ts) reads.

/** The header of a page that reads lines so: every other page, one opened before included, is sent the numbers. */
export const ASKS_LINES = 'x-lines'
/** Whole steps in which each column is kept: ms, cm/s, dm. */
const STEPS = { t: 1000, speed: 100, x: 10, y: 10 } as const
type Column = keyof typeof STEPS
const COLUMNS = Object.keys(STEPS) as Column[]
/** Every sign that stands for itself in JSON. */
const SIGNS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).filter((c) => c !== '"' && c !== '\\').join(''), N = SIGNS.length
/** Below ONE one sign says it; below that the first says there is another; the last sign says there are three more. */
const ONE = 69, TWO = ONE + (N - 1 - ONE) * N, FOUR = N ** 3
const VALUE = new Map([...SIGNS].map((c, i) => [c.charCodeAt(0), i]))

function signs(v: number): string | null {
  const n = v < 0 ? -2 * v - 1 : 2 * v
  if (n < ONE) return SIGNS[n]!
  if (n < TWO) return SIGNS[ONE + Math.floor((n - ONE) / N)]! + SIGNS[(n - ONE) % N]!
  return n < FOUR ? SIGNS[N - 1]! + SIGNS[Math.floor(n / N / N)]! + SIGNS[Math.floor(n / N) % N]! + SIGNS[n % N]! : null
}
/** `smooth`: a number is expected to go on as the two before it did, else to be the one before it. */
function written(v: readonly number[], step: number, smooth: boolean): string | null {
  let out = '', a = 0, b = 0
  for (const x of v) {
    const n = Math.round(x * step), s = n / step === x ? signs(n - (smooth ? 2 * b - a : b)) : null
    if (s === null) return null
    out += s
    a = b
    b = n
  }
  return out
}
type Numbers = Partial<Record<Column, unknown>> & { line?: unknown }
/** With `line` in place of the four columns; the same again where that says it no shorter or not exactly. */
export function packed<T extends object>(trace: T): T | object {
  const { t, speed, x, y, ...rest } = trace as Numbers, all = { t, speed, x, y } as Record<Column, number[]>, parts: string[] = []
  if ('line' in rest || !COLUMNS.every((c) => Array.isArray(all[c]) && all[c].length === all.t.length && all[c].every((v) => typeof v === 'number'))) return trace
  for (const c of COLUMNS) {
    const two = [false, true].map((smooth) => written(all[c], STEPS[c], smooth))
    if (two[0] === null || two[1] === null) return trace
    parts.push(two[1]!.length < two[0]!.length ? `1${two[1]}` : `0${two[0]}`)
  }
  return { ...rest, line: [all.t.length, ...parts.map((p) => p.length)].join(' ') + ' ' + parts.join('') }
}
export function unpacked(trace: { line: string }): object {
  const { line, ...rest } = trace, head = /^(\d+) (\d+) (\d+) (\d+) (\d+) /.exec(line)
  if (!head) throw new Error('A line that cannot be read.')
  let i = head[0].length
  const next = (): number => VALUE.get(line.charCodeAt(i++))!, n = Number(head[1]), out: Partial<Record<Column, number[]>> = {}
  for (const c of COLUMNS) {
    const smooth = next() === VALUE.get(49), v = new Array<number>(n)
    for (let k = 0, a = 0, b = 0; k < n; k++) {
      const s = next(), m = s < ONE ? s : s < N - 1 ? ONE + (s - ONE) * N + next() : (next() * N + next()) * N + next(), w = (smooth ? 2 * b - a : b) + (m % 2 ? -(m + 1) / 2 : m / 2)
      v[k] = w / STEPS[c]
      a = b
      b = w
    }
    out[c] = v
  }
  return { ...rest, ...out }
}
/** In an answer about to be written. JSON.stringify asks this of every value, and goes into what it is given: so not into the columns. */
export const packing = (key: string, v: unknown): unknown => (key === 'trace' && v && typeof v === 'object' ? packed(v) : v)
/** An answer that came, with every line in it as it was. In place. One that has its numbers goes as it is, whatever else somebody wrote into it. */
export function unpackedIn<T>(v: T): T {
  if (!v || typeof v !== 'object') return v
  // A list of numbers has no lap in it.
  if (Array.isArray(v)) { if (typeof v[0] === 'object') for (const x of v) unpackedIn(x); return v }
  const o = v as Record<string, unknown>
  for (const k in o) { const x = o[k]; if (k === 'trace' && x && typeof x === 'object' && typeof (x as { line?: unknown }).line === 'string' && !('t' in x)) o[k] = unpacked(x as { line: string }); else unpackedIn(x) }
  return v
}
