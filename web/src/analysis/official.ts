// SRV-66: lap times from a results sheet or a kart's own timer, as they were pasted, laid on a recording's laps, and how far each way of timing is from them. The text is
// a stranger's: what is read of it is numbers, and never more than so many. Every column, block and order that could be laps is a guess; the recording's own laps say which
// it is. The odds of all ways to lay it are added up (forward and backward over laps that either side may lack, or have as one), against the chance that the sheet is of
// some other session: a pair counts from 999 in 1000. A sheet that does not come through so is not laid at all. Pure, no DOM.
import type { Session } from '../contracts'
import { median } from './np'
import type { SteadyLaps } from './steadyLaps'

// ---- the text
const CHARS = 200_000, LINES = 4000, LINE = 1000, CELLS = 48, LAPS = 400, GUESSES = 24
type Cell = { v: number; is: 'time' | 'int' | 'no'; dp: number }
/** The times of laps in the order they were driven; NaN: a number the sheet leaves out. */
export interface Guess { times: number[]; ns: (number | null)[]; /** Its coarsest decimals. */ dp: number }
export interface Sheet { guesses: Guess[]; /** Lines with a time in them. */ rows: number; /** It was too long: the rest was not read. */ cut: boolean; /** From the quickest to the slowest: the order is lost. */ sorted: boolean }

function cell(run: string): Cell {
  let m: RegExpExecArray | null
  if (/^\d{1,4}$/.test(run)) return { v: +run, is: 'int', dp: 0 }
  if ((m = /^(?:(\d{1,2})[:'])?(\d{1,3})[.,"](\d{1,3})$/.exec(run)) || (m = /^(\d{1,2})[:'.](\d{2})[.,:"](\d{3})$/.exec(run))) {
    const v = 60 * +(m[1] ?? 0) + +`${m[2]}.${m[3]}`
    if (!m[1] || +m[2]! < 60) return { v, is: 'time', dp: m[3]!.length }
  }
  return { v: NaN, is: 'no', dp: 0 }      // a time of day, a date
}
function cellsOf(line: string): Cell[] {
  const out: Cell[] = []
  for (const m of line.matchAll(/[+\-−–]?\d[\d.,:'"]*/g)) {
    const gap = /^\D/.test(m[0]) && !/[\p{L}\d]$/u.test(line.slice(Math.max(0, m.index - 1), m.index))      // "+0.512" is a gap; "1-47.384" and "1 - 47.384" are none
    out.push(gap ? { v: NaN, is: 'no', dp: 0 } : cell(m[0].replace(/^\D|\D+$/g, '')))
    if (out.length === CELLS) break
  }
  return out
}
const NONE: Cell = { v: NaN, is: 'no', dp: 0 }
/** A summary's line: its word comes before any number. */
const SUM = /^\P{Nd}*(best|fastest|average|avg|mean|total|ideal|theor|gesamt|schnitt|beste|meilleur|moyen|mejor|media|promedio)/iu

/** One cell a line, as a PDF gives a table: rows are where a number goes up, or down, by one each so many cells. */
function reflow(all: Cell[]): Cell[][] | null {
  let best = 5, is: Cell[][] | null = null
  for (let p = 2; p <= 16; p++) for (let r = 0; r < Math.min(40, all.length); r++) for (const by of [1, -1]) {
    let k = 0
    while (all[r + k * p]?.is === 'int' && all[r + k * p]!.v === all[r]!.v + by * k) k++
    if (k > best && k * p > 0.7 * (all.length - r)) { best = k; is = Array.from({ length: k }, (_, i) => all.slice(r + i * p, r + (i + 1) * p)) }
  }
  return is
}

export function readSheet(raw: string): Sheet {
  const text = raw.slice(0, CHARS).normalize('NFKC').slice(0, CHARS).replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[′’‘´`]/g, "'").replace(/[″”“]|''/g, '"')
  const every = text.split(/\r\n?|\n/), lines = every.slice(0, LINES).map((l) => l.slice(0, LINE).replace(/(\d)\s?m(?:in)?\s?(?=\d)/g, '$1:')).filter((l) => /\d/.test(l))
  const dots = lines.filter((l) => /\d\.\d{1,3}(?!\d)/.test(l)).length, commas = lines.filter((l) => /\d,\d{1,3}(?!\d)/.test(l) && !/\d\.\d{1,3}(?!\d)/.test(l)).length
  // by its cells where it has them, so that an empty one keeps its place; else by what stands in the line, numbers and times counted apart
  let rows = lines.filter((l) => !SUM.test(l)).map((l) => {
    const cut = /[\t;|]/.test(l) ? /[\t;|]/ : dots >= commas && dots && /\d"?,/.test(l) ? /,/ : null
    if (cut) return l.split(cut, CELLS).map((c) => { const a = cellsOf(c); return a.find((x) => x.is === 'time') ?? a[0] ?? NONE })
    return cellsOf(l)
  })
  const loose = lines.length > 0 && !lines.some((l) => /[\t;|]/.test(l)) && !(dots >= commas && dots && lines.some((l) => /\d"?,/.test(l)))
  if (loose && rows.filter((r) => r.length <= 1).length > 0.8 * rows.length) { const by = reflow(rows.flat()); if (by) rows = by }
  const timed = rows.filter((r) => r.some((c) => c.is === 'time'))
  /** The k-th of its kind in a line, or the k-th cell. */
  const get = (r: Cell[], is: 'time' | 'int', k: number): Cell | undefined => (loose ? r.filter((c) => c.is === is)[k] : r[k]?.is === is ? r[k] : undefined)
  const wide = Math.min(CELLS, timed.reduce((a, r) => Math.max(a, r.length), 0)), guesses: Guess[] = [], seen = new Set<string>()
  let sorted = false
  const add = (of: { n: number | null; c: Cell }[]): void => {
    if (guesses.length >= GUESSES || of.length < 3) return
    const g: Guess = { times: [], ns: [], dp: 3 }
    for (const { n, c } of of) {
      const was = g.ns.at(-1)
      if (n !== null && was != null) { if (n === was) continue; for (let k = was + 1; k < n && g.times.length < LAPS; k++) { g.times.push(NaN); g.ns.push(k) } }
      if (g.times.length >= LAPS) break
      g.times.push(c.v); g.ns.push(n); g.dp = Math.min(g.dp, c.dp)
    }
    const key = g.times.join()
    if (!seen.has(key)) { seen.add(key); guesses.push(g) }
  }
  const dense = (v: number[]): boolean => v.length > 2 && new Set(v).size === v.length && Math.max(...v) - Math.min(...v) < 1.5 * v.length + 3
  // laps in blocks beside each other: 1 47.3 | 11 47.2
  const beside = timed.flatMap((r) => r.flatMap((c, i) => (c.is === 'time' && r[i - 1]?.is === 'int' ? [{ n: r[i - 1]!.v, c }] : [])))
  if (beside.length > 1.3 * timed.length && dense(beside.map((b) => b.n))) add([...beside].sort((a, b) => a.n - b.n))
  for (let k = 0; k < wide; k++) {
    const at = timed.flatMap((r) => { const c = get(r, 'time', k); return c ? [{ r, c }] : [] })
    if (at.length < 3) continue
    let numbered = false
    for (let i = 0; i < wide && guesses.length < GUESSES; i++) {
      const of = at.flatMap(({ r, c }) => { const n = get(r, 'int', i); return n ? [{ n: n.v, c }] : [] })
      if (of.length < 0.7 * at.length) continue
      const last = new Map<string, number>(), same = of.filter((a, j) => { const k = `${a.n} ${a.c.v}`, was = last.get(k); last.set(k, j); return was === undefined || j - was > 200 })      // pasted twice
      if (dense(same.map((a) => a.n))) { numbered = true; add([...same].sort((a, b) => a.n - b.n)); continue }
      // driver after driver: the numbers begin anew
      const steps = of.filter((a, j) => j && Math.abs(a.n - of[j - 1]!.n) === 1).length
      if (steps < 0.7 * (of.length - 1)) continue
      numbered = true
      const up = of.filter((a, j) => j && a.n - of[j - 1]!.n === 1).length * 2 >= steps, block: typeof of = []
      for (const a of [...of, null]) {
        if (a && (!block.length || (up ? a.n > block.at(-1)!.n : a.n < block.at(-1)!.n) && Math.abs(a.n - block.at(-1)!.n) < 50)) { block.push(a); continue }
        add([...block].sort((x, y) => x.n - y.n)); block.length = 0
        if (a) block.push(a)
      }
    }
    const as = at.map(({ c }) => ({ n: null, c })), v = as.map((a) => a.c.v)
    if (v.length > 5 && v.every((x, j) => !j || x >= v[j - 1]!)) { sorted = true; continue }
    add(as)
    if (!numbered) add([...as].reverse())
  }
  return { guesses, rows: timed.length, cut: raw.length > CHARS || every.length > LINES, sorted }
}

// ---- the recording's side
export type Way = 'gps' | 'drift' | 'film'
export const WAYS: readonly Way[] = ['gps', 'drift', 'film']
/** What lies between two passes of the line, in the order of the clock, nothing left out. */
export interface Piece { /** null: no lap that is timed. */ name: string | null; startT: number; endT: number; /** s, by each way that has it. */ by: Partial<Record<Way, number>> }
export function piecesOf(s: Session, drift: SteadyLaps | null, film: SteadyLaps | null): Piece[] {
  const base = film ?? drift, out: Piece[] = [], own = new Map(s.laps.filter((l) => l.valid).map((l) => [l.n, l])), dry = new Map(drift?.view.laps.map((l) => [l.n, l]))
  for (const l of base ? base.view.laps : s.laps) {
    const was = out.at(-1)
    if (was && l.startT - was.endT > 1) out.push({ name: null, startT: was.endT, endT: l.startT, by: {} })
    const by: Piece['by'] = {}, g = base?.found.has(l.n) ? undefined : own.get(l.n), d = dry.get(l.n)
    if (g) by.gps = g.timeS
    if (d) by.drift = d.endT - d.startT      // as printed it is to a tenth
    if (film && l.by === 'film') by.film = l.endMediaT - l.startMediaT
    out.push({ name: Object.keys(by).length ? l.label ?? String(l.n) : null, startT: l.startT, endT: l.endT, by })
  }
  return out
}
const timeOf = (p: Piece): number => p.by.film ?? p.by.drift ?? p.by.gps ?? p.endT - p.startT

// ---- which is which
const NOISE = [0.01, 0.03, 0.08, 0.2, 0.45], JOIN = 0.02, SPLIT = 0.005, ODD = 0.01, MOST = 4
/** How often a line is missing or too many inside the laps, and laps end where neither side does: with numbers beside them hardly ever. */
const SLIP = [2e-3, 1e-6] as const, EDGE = [1e-3, 1e-5] as const
/** Of 1000 how many: from there a pair is one. And the least pairs, and how much more alike the two rows must go up and down than two sessions do by chance. */
const SURE = 0.999, LEAST = 7, ALIKE = 3.6, BESIDE = 3
const t4 = (r: number, s: number): number => { const a = 1 + (r / s) ** 2 / 4; return 0.375 / s / (a * a * Math.sqrt(a)) }, wide = (r: number, s: number): number => 1 / (Math.PI * s * (1 + (r / s) ** 2))
const near = (v: readonly number[], i: number, by = 2): number => { const a: number[] = []; for (let k = i - by; k <= i + by; k++) if (k !== i && v[k]! > 0) a.push(v[k]!); return a.length ? median(a) : NaN }
/** How likely each time is with no regard to the recording: about as those beside it, or as the usual one. */
function alone(o: readonly number[]): number[] {
  const all = o.filter((v) => v > 0), mid = median(all), off = o.map((v, i) => v - near(o, i)), sc = (v: number[]) => Math.max(0.05, 1.4826 * median(v.filter((x) => !Number.isNaN(x)).map(Math.abs))), a = sc(off), b = sc(all.map((v) => v - mid))
  return o.map((v, i) => (Number.isNaN(v) ? 1 : 0.45 * t4(Number.isNaN(off[i]!) ? v - mid : off[i]!, a) + 0.45 * t4(v - mid, b) + 0.1 * wide(v - mid, 4 * b)))
}
interface Join { j: number; k: number; l: number; w: number }
interface Laid { /** of [their lap][ours]; and of theirs that several are one of ours */ pair: Float64Array; one: Float64Array }
/** What is less likely than the best by more than this, ln, changes no answer: it is not worked out any further. */
const NIL = 30
/** ln of how much better the two explain each other than each alone, by the forward run alone; and, when asked, how likely each pair is: that takes twice as long again. */
function lay(o: readonly number[], u: readonly number[], less: readonly boolean[], step: number, numbered: 0 | 1): { odds: number; pairs: () => Laid } {
  const n = o.length, m = u.length, W = m + 1, q = alone(o), runs: { odds: number; pairs: () => Laid }[] = [], slip = SLIP[numbered], edge = EDGE[numbered]
  for (const s0 of NOISE) {
    const s = Math.hypot(s0, step / 3), at = less.map((is) => (is ? Math.hypot(s, 0.3) : s)), f = (r: number, s: number) => (1 - ODD) * t4(r, s) + ODD * wide(r, 1)
    const M = new Float64Array((n + 1) * W), J = new Map<number, Join[]>(), from = new Map<number, Join[]>()      // by where they end, and by where they begin
    const join = (i: number, j: number, k: number, l: number, w: number): void => { const x = { j, k, l, w }; for (const [of, at] of [[J, i * W + j], [from, (i - k) * W + j - l]] as const) { const a = of.get(at); if (a) a.push(x); else of.set(at, [x]) } }
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      M[i * W + j] = Number.isNaN(o[i - 1]!) ? 1 : f(o[i - 1]! - u[j - 1]!, at[j - 1]!) / q[i - 1]!
      if (Number.isNaN(o[i - 1]!)) continue
      for (let k = 2, sum = o[i - 1]!, qs = q[i - 1]!; k <= MOST && i - k >= 0; k++) { sum += o[i - k]!; qs *= q[i - k]!; if (!(sum < u[j - 1]! + 3)) break; if (Math.abs(sum - u[j - 1]!) < 3) join(i, j, k, 1, (JOIN * t4(sum - u[j - 1]!, at[j - 1]!)) / qs) }
      for (let l = 2, sum = u[j - 1]!; l <= MOST && j - l >= 0; l++) { sum += u[j - l]!; if (sum > o[i - 1]! + 3) break; if (Math.abs(sum - o[i - 1]!) < 3) join(i, j, 1, l, (SPLIT * t4(sum - o[i - 1]!, s)) / q[i - 1]!) }
    }
    // Forward: what leads to (i, j), i of theirs and j of ours done with; each row on a scale of its own. It may begin where either side does, anywhere else only at a price.
    const F = new Float64Array((n + 1) * W), lnF = new Float64Array(n + 1), c = 1 / (n + m), open = (i: number, j: number) => (i === 0 || j === 0 ? c : c * edge), shut = (i: number, j: number) => (i === n || j === m ? 1 : edge)
    for (let i = 1; i <= n; i++) {
      lnF[i] = lnF[i - 1]!
      const rel = (k: number) => Math.exp(lnF[i - k]! - lnF[i]!), fresh = Math.exp(-lnF[i]!), r1 = rel(1), y = i * W, x1 = y - W      // the same for a whole row: worked out in each cell, they took most of the time
      let top = 0
      for (let j = 1; j <= m; j++) {
        let v = M[y + j]! * (F[x1 + j - 1]! * r1 + (i === 1 || j === 1 ? c : c * edge) * fresh) + F[x1 + j]! * r1 * slip + F[y + j - 1]! * slip
        if (J.size) for (const x of J.get(y + j) ?? []) v += x.w * (F[(i - x.k) * W + j - x.l]! * rel(x.k) + open(i - x.k, j - x.l) * fresh)
        F[y + j] = v
        if (v > top) top = v
      }
      if (top > 1e20) { for (let j = 0; j <= m; j++) F[y + j]! /= top; lnF[i]! += Math.log(top) }
    }
    let lnZ = -Infinity
    const plus = (a: number, b: number) => (a > b ? a + Math.log1p(Math.exp(b - a)) : b === -Infinity ? a : b + Math.log1p(Math.exp(a - b)))
    for (let i = 1; i <= n; i++) { let z = 0; for (let j = 1; j <= m; j++) z += F[i * W + j]! * shut(i, j); if (z > 0) lnZ = plus(lnZ, Math.log(z) + lnF[i]!) }
    runs.push({ odds: lnZ, pairs: () => {
      const B = new Float64Array((n + 1) * W), lnB = new Float64Array(n + 2)
      for (let i = n; i >= 0; i--) {
        lnB[i] = i < n ? lnB[i + 1]! : 0
        const rel = (k: number) => Math.exp(lnB[i + k]! - lnB[i]!), end = Math.exp(-lnB[i]!), r1 = i < n ? rel(1) : 0, y = i * W, x1 = y + W
        let top = 0
        for (let j = m; j >= 0; j--) {
          let b = shut(i, j) * end
          if (i < n && j < m) b += M[x1 + j + 1]! * B[x1 + j + 1]! * r1
          if (i < n) b += slip * B[x1 + j]! * r1
          if (j < m) b += slip * B[y + j + 1]!
          if (from.size) for (const x of from.get(y + j) ?? []) b += x.w * B[(i + x.k) * W + x.j]! * rel(x.k)
          B[y + j] = b
          if (b > top) top = b
        }
        if (top > 1e20) { for (let j = 0; j <= m; j++) B[y + j]! /= top; lnB[i]! += Math.log(top) }
      }
      const P = new Float64Array(n * m), O = new Float64Array(n * m)
      for (let i = 1; i <= n; i++) {
        const to = (k: number) => Math.exp(lnF[i - k]! + lnB[i]! - lnZ), t = to(1), fresh = Math.exp(lnB[i]! - lnZ)
        for (let j = 1; j <= m; j++) P[(i - 1) * m + j - 1] = M[i * W + j]! * (F[(i - 1) * W + j - 1]! * t + open(i - 1, j - 1) * fresh) * B[i * W + j]!
        if (J.size) for (let j = 1; j <= m; j++) for (const x of J.get(i * W + j) ?? []) if (x.k > 1) { const p = x.w * (F[(i - x.k) * W + x.j - 1]! * to(x.k) + open(i - x.k, x.j - 1) * fresh) * B[i * W + x.j]!; for (let k = 0; k < x.k; k++) O[(i - 1 - k) * m + x.j - 1]! += p }
      }
      return { pair: P, one: O }
    } })
  }
  const best = Math.max(...runs.map((r) => r.odds)), w = runs.map((r) => Math.exp(r.odds - best)), all = w.reduce((a, b) => a + b, 0)
  return { odds: best + Math.log(all / NOISE.length), pairs: () => {
    const pair = new Float64Array(n * m), one = new Float64Array(n * m)
    runs.forEach((r, k) => { if (r.odds < best - NIL) return; const by = w[k]! / all, of = r.pairs(); for (let i = 0; i < pair.length; i++) { pair[i]! += by * of.pair[i]!; one[i]! += by * of.one[i]! } })
    return { pair, one }
  } }
}

export interface Row { /** Its number on the sheet, or which it is. */ n: number; time: number; /** The piece of ours. */ is: number | null; how: 'sure' | 'unsure' | 'joined' | 'odd' | 'absent' }
export interface Checked { rows: Row[]; dp: number; /** What each way is off by, s, of the rows that are sure. */ off: { row: Row; by: Partial<Record<Way, number>> }[] }
/** 'gaps': lines are missing, and no numbers say where. */
export type Why = 'empty' | 'few' | 'sorted' | 'far' | 'gaps' | 'unsure'
const ranks = (v: readonly number[]): number[] => v.map((a) => v.reduce((k, b) => k + (b < a ? 1 : b === a ? 0.5 : 0), 0))
/** How alike two rows go up and down from lap to lap, in units of chance. By ranks, so that no single slow lap makes it. */
function alike(a: readonly number[], b: readonly number[]): number {
  const x = ranks(a), y = ranks(b), n = x.length, mid = n / 2
  let xy = 0, xx = 0, yy = 0
  for (let i = 0; i < n; i++) { xy += (x[i]! - mid) * (y[i]! - mid); xx += (x[i]! - mid) ** 2; yy += (y[i]! - mid) ** 2 }
  return n > 3 && xx && yy ? Math.atanh(Math.min(0.99999, xy / Math.sqrt(xx * yy))) * Math.sqrt((n - 3) / 1.4) : 0
}

export function layOn(sheet: Sheet, pieces: readonly Piece[]): Checked | Why {
  const use = pieces.slice(0, LAPS), u = use.map(timeOf), filmed = use.filter((p) => p.by.film !== undefined).length > use.length / 2, less = use.map((p) => filmed && p.by.film === undefined)      // among laps by the film, one by GPS is known less well
  const own = pieces.filter((p) => p.name).map(timeOf), usual = own.length ? median(own) : 0
  if (!sheet.guesses.length) return sheet.sorted ? 'sorted' : sheet.rows ? 'few' : 'empty'
  const fit = sheet.guesses.filter((g) => { const m = median(g.times.filter((v) => v > 0)); return m > 0.6 * usual && m < 1.6 * usual })
  if (!fit.length) return sheet.sorted ? 'sorted' : 'far'
  if (own.length < LEAST || fit.every((g) => g.times.filter((v) => v > 0).length < LEAST)) return 'few'
  const rank = ({ g, l }: { g: Guess; l: { odds: number } }): number => l.odds + (g.ns[0] === null ? 0 : 5)      // of the same laps, those with their numbers
  const laid = fit.map((g) => ({ g, l: lay(g.times, u, less, 10 ** -g.dp, g.ns[0] === null ? 0 : 1) })).sort((a, b) => rank(b) - rank(a)), g = laid[0]!.g, { odds } = laid[0]!.l, l = laid[0]!.l.pairs(), m = u.length
  const to = (x: Laid, g: Guess) => g.times.map((_, i) => { let j = 0; for (let k = 1; k < m; k++) if (x.pair[i * m + k]! > x.pair[i * m + j]!) j = k; return { j, p: x.pair[i * m + j]! } })
  const mine = to(l, g), has = new Map(mine.flatMap(({ j, p }, i) => (p > SURE && g.times[i]! > 0 ? [[j, g.times[i]!] as const] : [])))
  // Another column or order of the sheet that is as likely, and would give a lap of ours another time; and that it is no sheet of this session.
  const rival = laid.slice(1).reduce((a, r) => (r.l.odds > odds - NIL && to(r.l.pairs(), r.g).some(({ j, p }, i) => p > 0.01 && has.has(j) && Math.abs(has.get(j)! - r.g.times[i]!) > 0.0005) ? a + Math.exp(r.l.odds - odds) : a), Math.exp(-odds))
  const where = new Map<Row, number>(), at = (r: Row): number => where.get(r)!
  const rows = g.times.flatMap((time, i): Row[] => {
    if (Number.isNaN(time)) return []
    const n = g.ns[i] ?? i + 1, { j, p } = mine[i]!, name = pieces[j]!.name
    if (p > SURE) return [{ n, time, is: j, how: !name ? 'absent' : Math.min(...Object.values(pieces[j]!.by).map((v) => Math.abs(v - time))) > 2 ? 'odd' : 'sure' }]
    let k = 0
    for (let x = 1; x < m; x++) if (l.one[i * m + x]! > l.one[i * m + k]!) k = x
    if (l.one[i * m + k]! > SURE) return [{ n, time, is: k, how: 'joined' }]
    let any = 0
    for (let x = 0; x < m; x++) any += l.pair[i * m + x]! + l.one[i * m + x]!
    return [{ n, time, is: null, how: any < 1 - SURE ? 'absent' : 'unsure' }]
  })
  { let i = 0; for (const r of rows) { while (Number.isNaN(g.times[i])) i++; where.set(r, i++) } }
  // Where a line or a lap is missing or too many, the laps beside it are where the odds are most often wrong: they do not count.
  const laidOn = rows.filter((r) => r.is !== null), whole = laidOn.length, spots = new Map(laidOn.map((r) => [r, r.is!])), breaks: number[] = laidOn.length && rows[0]!.is === null && laidOn[0]!.is! > 0 ? [rows.indexOf(laidOn[0]!)] : []
  let gaps = false
  laidOn.forEach((r, i) => {
    const b = laidOn[i + 1], x = rows.indexOf(r), y = b ? rows.indexOf(b) : rows.length - 1
    if (b && g.ns[0] === null && b.is! - r.is! > at(b) - at(r)) gaps = true
    if (b ? b.is! - r.is! !== (b.is === r.is ? 0 : at(b) - at(r)) : r.is! < m - 1 && y > x) for (let k = x; k <= y; k++) breaks.push(k)
  })
  // Near an end nothing beyond holds a lap in its place: without numbers, one that is further off than the others may be the next one's and the very last
  // may be so by chance.
  const off = (r: Row): number => Math.abs(r.time - u[r.is!]!), pairs = laidOn.filter((r) => r.how !== 'joined'), usually = median(pairs.map(off))
  if (g.ns[0] === null) for (const end of [pairs.slice(0, BESIDE), pairs.slice(-BESIDE).reverse()]) end.forEach((r, i) => {
    if (off(r) > Math.max(0.02, 4 * usually) + (less[r.is!] ? 0.4 : 0)) breaks.push(rows.indexOf(r))
    else if (!i) { r.how = 'unsure'; r.is = null }
  })
  const doubt = new Set(breaks.flatMap((b) => rows.slice(Math.max(0, b - BESIDE), b + BESIDE + 1)))
  for (const r of doubt) if (r.how === 'sure') { r.how = 'unsure'; r.is = null }
  if (gaps) return 'gaps'
  const sure = rows.filter((r) => r.how === 'sure')
  if (sure.length < LEAST) return sure.length + rows.filter((r) => r.how === 'joined').length >= rows.length - 1 ? 'few' : 'unsure'
  if (whole < 0.7 * Math.min(rows.length, m) || rival > 1 - SURE) return 'unsure'
  // By their ordinary laps: in one race a slow lap is slow for others too.
  const slips = new Set(rows.filter((r) => r.how === 'odd').map(at)), beside = (r: Row): number[] => [-2, -1, 1, 2].filter((d) => g.times[at(r) + d]! > 0 && !slips.has(at(r) + d) && use[spots.get(r)! + d]?.name)      // the same laps on both sides
  const ups = pairs.filter((r) => r.how !== 'odd' && beside(r).length).map((r) => { const d = beside(r); return [r.time - median(d.map((x) => g.times[at(r) + x]!)), u[spots.get(r)!]! - median(d.map((x) => u[spots.get(r)! + x]!))] as const }), far = [0, 1].map((k) => 4.5 * median(ups.map((v) => Math.abs(v[k]!)))), plain = ups.filter((v) => Math.abs(v[0]) <= far[0]! && Math.abs(v[1]) <= far[1]!)
  if (alike(plain.map((v) => v[0]), plain.map((v) => v[1])) < ALIKE) return 'unsure'
  return { rows, dp: g.dp, off: sure.map((row) => ({ row, by: Object.fromEntries(Object.entries(pieces[row.is!]!.by).map(([w, v]) => [w, v - row.time])) })) }
}

// ---- how each did
export interface Figures { n: number; /** s: the middle one, regardless of its sign; σ; the largest, and which lap. */ median: number; spread: number; most: number; at: number; mean: number }
export function figures(of: Checked['off'], w: Way): Figures | null {
  const v = of.flatMap((o) => (o.by[w] === undefined ? [] : [{ e: o.by[w]!, n: o.row.n }]))
  if (v.length < 2) return null
  const mean = v.reduce((a, x) => a + x.e, 0) / v.length, worst = v.reduce((a, x) => (Math.abs(x.e) > Math.abs(a.e) ? x : a))
  return { n: v.length, median: median(v.map((x) => Math.abs(x.e))), spread: Math.sqrt(v.reduce((a, x) => a + (x.e - mean) ** 2, 0) / (v.length - 1)), most: worst.e, at: worst.n, mean }
}
/** The laps that all ways which have any have. */
export function common(off: Checked['off']): Checked['off'] {
  const ways = WAYS.filter((w) => off.some((o) => o.by[w] !== undefined))
  return off.filter((o) => ways.every((w) => o.by[w] !== undefined))
}

/** Where on the lap the official times fit best, as a part of it after our line (before it: under 0), and the mean error at our line and there. The timing loop need not be where the
 *  driver drew the line; then the two time different laps, and no way is to blame. */
export function lineOf({ rows }: Checked, pieces: readonly Piece[], { t, dist }: Pick<Session, 't' | 'dist'>): { at: number; here: number; there: number; elsewhere: boolean } | null {
  const look = (from: ArrayLike<number>, to: ArrayLike<number>, v: number): number => { let a = 0, b = from.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (from[m]! <= v) a = m; else b = m } return to[a]! + ((to[b]! - to[a]!) * (v - from[a]!)) / (from[b]! - from[a]! || 1) }
  const cross = (p: Piece, f: number): number => { const a = look(t, dist, p.startT), b = look(t, dist, p.endT); return f ? look(dist, t, a + f * (b - a)) : p.startT }
  const use = rows.filter((r) => { const a = pieces[r.is ?? -1], b = pieces[(r.is ?? -1) + 1], c = pieces[(r.is ?? 0) - 1]; return r.how === 'sure' && a && b?.name && c?.name && Math.abs(b.startT - a.endT) < 0.01 && Math.abs(a.startT - c.endT) < 0.01 && b.endT - b.startT < 1.5 * r.time && c.endT - c.startT < 1.5 * r.time })
  if (use.length < 8) return null
  // Past half a lap it is the lap before that begins there.
  const off = (f: number): number => { const e = use.map((r) => { const p = pieces[r.is!]!, [a, b] = f <= 0.5 ? [p, pieces[r.is! + 1]!] : [pieces[r.is! - 1]!, p]; return Math.abs(cross(b, f) - cross(a, f) - r.time) }).sort((x, y) => x - y), k = Math.ceil(0.9 * e.length); return e.slice(0, k).reduce((x, y) => x + y, 0) / k }
  const here = off(0)
  let at = 0, there = here
  for (let k = 1; k < 40; k++) { const v = off(k / 40); if (v < there) { there = v; at = k / 40 } }
  return { at: at > 0.5 ? at - 1 : at, here, there, elsewhere: there < 0.55 * here && here > 0.03 }
}

const NAME: Record<Way, string> = { gps: 'gps', drift: 'drift-out', film: 'film' }, s3 = (v: number): string => v.toFixed(3)
/** What may be kept of it and laid beside others: figures alone. No lap time and no number of a lap, as a results page could be found by them. */
export function noteOf(c: Checked, line: ReturnType<typeof lineOf>, more: { laps: number; wanderS: number; film: readonly boolean[] | null }): string {
  const count = (how: Row['how']) => c.rows.filter((r) => r.how === how).length
  const table = (of: Checked['off']) => WAYS.flatMap((w) => { const f = figures(of, w); return f ? [[NAME[w].padEnd(10), String(f.n).padStart(4), ...[f.median, f.spread, Math.abs(f.most), f.mean].map((v) => s3(v).padStart(8))].join('')] : [] })
  const head = `${'way'.padEnd(10)}laps  median  spread   worst    mean`
  return [
    'Pacer, lap times against official ones (1)', 'Seconds, ours less official. median: regardless of sign; spread: one standard deviation.', '',
    `official: ${c.rows.length} laps, to ${10 ** -c.dp} s`, `compared ${count('sure')}, unsure ${count('unsure')}, joined in ours ${count('joined')}, not timed by us ${count('absent')}, over 2 s off and left out ${count('odd')}`,
    `ours: ${more.laps} laps, GPS tells laps apart from ${more.wanderS ? `${more.wanderS.toFixed(2)} s` : 'its usual'}, film ${more.film ? `sure of ${more.film.filter(Boolean).length} of ${more.film.length} passes` : 'not read'}`,
    line ? `line: mean error ${s3(line.here)} at ours, least ${s3(line.there)} at ${(100 * line.at).toFixed(1)} % of a lap from it` : 'line: too few laps to tell', '',
    'each on the laps it has', head, ...table(c.off), '', 'on the laps that all have', head, ...table(common(c.off)), '',
    `lap by lap: ${WAYS.map((w) => NAME[w]).join(' ')}`, ...c.off.map((o) => WAYS.map((w) => (o.by[w] === undefined ? '-' : s3(o.by[w]!)).padStart(8)).join('')), '',
  ].join('\n')
}
