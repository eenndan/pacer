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
/** The shorter of the two ways, which its first sign names; null: not exactly. */
function column(v: readonly number[], step: number): string | null {
  const [level, smooth] = [written(v, step, false), written(v, step, true)]
  return level === null || smooth === null ? null : smooth.length < level.length ? `1${smooth}` : `0${level}`
}
/** `n` numbers from the sign at `i` on, and where the next begin. */
function columnIn(line: string, i: number, n: number, step: number): [number[], number] {
  const next = (): number => VALUE.get(line.charCodeAt(i++))!, smooth = next() === VALUE.get(49), v = new Array<number>(n)
  for (let k = 0, a = 0, b = 0; k < n; k++) {
    const s = next(), m = s < ONE ? s : s < N - 1 ? ONE + (s - ONE) * N + next() : (next() * N + next()) * N + next(), w = (smooth ? 2 * b - a : b) + (m % 2 ? -(m + 1) / 2 : m / 2)
    v[k] = w / step
    a = b
    b = w
  }
  return [v, i]
}
/** One column by itself, as a row of the store keeps it (short.ts): how many, and the signs. Null: not exactly. */
export function columnOf(v: readonly unknown[], step: number): string | null { const s = v.every((x) => typeof x === 'number') ? column(v as number[], step) : null; return s === null ? null : `${v.length} ${s}` }
export function columnFrom(s: string, step: number): number[] { const n = Number.parseInt(s, 10); return columnIn(s, `${n} `.length, n, step)[0] }

type Numbers = Partial<Record<Column, unknown>> & { line?: unknown }
/** With `line` where the four columns stood; the same again where that says it no shorter or not exactly. */
export function packed<T extends object>(trace: T): T | object {
  const all = trace as unknown as Record<Column, number[]>, parts: string[] = []
  if ('line' in (trace as Numbers) || !COLUMNS.every((c) => Array.isArray(all[c]) && all[c].length === all.t.length && all[c].every((v) => typeof v === 'number'))) return trace
  for (const c of COLUMNS) {
    const s = column(all[c], STEPS[c])
    if (s === null) return trace
    parts.push(s)
  }
  const line = [all.t.length, ...parts.map((p) => p.length)].join(' ') + ' ' + parts.join('')
  return Object.fromEntries(Object.entries(trace).flatMap(([k, v]) => (k === 't' ? [['line', line]] : k in STEPS ? [] : [[k, v]])))
}
export function unpacked(trace: { line: string }): object {
  const { line } = trace, head = /^(\d+) (\d+) (\d+) (\d+) (\d+) /.exec(line)
  if (!head) throw new Error('A line that cannot be read.')
  let i = head[0].length
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(trace)) {
    if (k !== 'line') out[k] = v
    else for (const c of COLUMNS) [out[c], i] = columnIn(line, i, Number(head[1]), STEPS[c])
  }
  return out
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

// ---- a telemetry in full (LapTelemetry) ---------------------------------------------------------------------------------
// 801 places, and the g at each: 20 to 30 KB as numbers, and Home asks for those of several laps (SRV-99). The four columns go as above, the two of g the same way, in cg. A page that was opened before
// reads lines and not these, so a page says that it reads both; and an answer that has them says so beside its value, where nobody but the server writes.
export const READS_WHOLE = '2'
const G_STEP = 100
type Forces = { across?: unknown; along?: unknown; line?: unknown }
const isColumn = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number')
/** `packed`, and its g so too where that says it exactly. */
export function packedWhole(tele: object): object {
  const out = packed(tele) as { g?: Forces }, g = out.g, n = Array.isArray(g?.across) ? g.across.length : -1
  if (!g || 'line' in g || !isColumn(g.across, n) || !isColumn(g.along, n)) return out
  const { across, along, ...rest } = g, parts = [across, along].map((v) => column(v, G_STEP))
  return parts.includes(null) ? out : { ...out, g: { ...rest, line: `${n} ${parts.join('')}` } }
}
function unpackedWhole(v: { line?: unknown; t?: unknown; g?: Forces }): object {
  const out = (typeof v.line === 'string' && !v.t ? unpacked(v as { line: string }) : v) as { g?: Forces }, g = out.g
  if (typeof g?.line !== 'string' || g.across) return out
  const { line, ...rest } = g as { line: string }, n = parseInt(line)
  const [across, i] = columnIn(line, line.indexOf(' ') + 1, n, G_STEP), [along] = columnIn(line, i, n, G_STEP)
  return { ...out, g: { ...rest, across, along } }
}
/** A telemetry's clock by itself, in ms (`social/lapClocks`: three hundred of them, 2 MB as numbers, for one figure of a lap's page). Null: not exactly. */
export const clockOf = (t: readonly number[]): string | null => columnOf(t, STEPS.t)
/** `whole`: the value is one telemetry; 'each': by id; 'clocks': a list, and the `t` of each is such a clock. As text, `{"value":...}`. */
export const wholeAnswer = (value: string, whole: 'one' | 'each' | 'clocks'): string => `{"value":${value},"whole":"${whole}"}`
/** An answer as it came, all lines in it as they were. */
export function answerIn<T extends { value?: unknown; whole?: unknown }>(a: T): T {
  const v = a.value as Record<string, object>
  if (a.whole === 'clocks') { for (const x of a.value as { t: unknown }[]) if (typeof x.t === 'string') x.t = columnFrom(x.t, STEPS.t); return a }
  if (a.whole === 'one') a.value = unpackedWhole(v)
  else if (a.whole === 'each') for (const k in v) v[k] = unpackedWhole(v[k]!)
  return unpackedIn(a)
}
