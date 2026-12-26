// SRV-66: official lap times read out of pasted text and laid on ours (official.ts): `npm run check -- official`. Made-up sheets in twelve layouts and text that means harm;
// then made-up sessions, with laps missing on either side, laps GPS ran together, slips of the hand, and sheets of another driver or another day. It may be unsure as often as
// it likes, and never pair two laps wrongly without a word. A few hundred sessions with every check; `npx tsx src/analysis/official_check.ts 20000` for more.
import { common, figures, layOn, lineOf, noteOf, type Piece, readSheet } from './official'

let failed = 0, held = 0
const holds = (ok: boolean, what: string) => { held++; if (!ok) { failed++; if (failed < 30) console.error(`official: ${what}`) } }
function dice(seed: number) {
  let a = seed >>> 0
  const u = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()), to: (k: number) => Math.floor(u() * k) }
}
type Dice = ReturnType<typeof dice>
/** One driver's laps: quicker as the tyres come in, a slow one now and then, an out lap. */
function session(d: Dice, n: number, lap = 47, own = 0.3): number[] {
  return Array.from({ length: n }, (_, i) => +(lap + (i ? 0 : 6 + 4 * d.u()) + 1.2 * Math.exp(-i / 4) + own * d.n() + (d.u() < 0.08 ? 1 + 4 * d.u() : 0)).toFixed(3))
}
interface Ours { pieces: Piece[]; /** Which true laps each piece is. */ of: number[][] }
/** The recording: `off` s of error at each pass of the line by GPS, that by film a tenth of it; `lost`: how often GPS misses a pass, so that two laps are one. */
function ours(d: Dice, laps: readonly number[], { off = 0.05, lost = 0, film = true, from = 0, to = laps.length } = {}): Ours {
  const pieces: Piece[] = [], of: number[][] = []
  let t = 100, last = 100, g = off * d.n() / Math.SQRT2, f = 0.1 * off * d.n() / Math.SQRT2, run: number[] = []
  for (let i = from; i < to; i++) {
    t += laps[i]!; run.push(i)
    if (i + 1 < to && d.u() < lost) continue
    const g2 = off * d.n() / Math.SQRT2, f2 = 0.1 * off * d.n() / Math.SQRT2, one = run.length === 1
    pieces.push({ name: one ? String(pieces.length + 1) : null, startT: last + f, endT: t + f2, by: one ? { gps: t + g2 - last - g, ...(film && d.u() < 0.9 ? { film: t + f2 - last - f } : {}) } : {} })
    of.push(run); run = []; last = t; g = g2; f = f2
  }
  return { pieces, of }
}
/** Pairs laid wrongly without a word, or null: it was not laid. `true_`: which of the true laps each line of the sheet is; -1: none. */
function wrong(text: string, o: Ours, true_: readonly number[], what: string): { bad: number; sure: number } | null {
  const c = layOn(readSheet(text), o.pieces)
  if (typeof c === 'string') return null
  const sure = c.rows.filter((r) => r.how === 'sure' || r.how === 'odd'), bad = sure.filter((r) => { const is = o.of[r.is!]!; return !(is.length === 1 && true_.some((k, i) => k === is[0] && Math.abs(times.get(text)![i]! - r.time) < 0.006)) })
  const one = c.rows.filter((r) => r.how === 'joined' && !(o.of[r.is!]!.length > 1 && true_.some((k, i) => o.of[r.is!]!.includes(k) && Math.abs(times.get(text)![i]! - r.time) < 0.006)))
  joined += c.rows.filter((r) => r.how === 'joined').length; falsely += one.length
  if (bad.length) holds(false, `${what}: ${bad.length} of ${sure.length} pairs wrong, lap ${bad[0]!.n} at ${o.pieces[bad[0]!.is!]!.name}`)
  return { bad: bad.length, sure: c.off.length }
}
const times = new Map<string, number[]>()
let joined = 0, falsely = 0

// ---- the layouts
const mm = (v: number, dp = 3): string => `${Math.floor(v / 60)}:${(v % 60).toFixed(dp).padStart(3 + dp, '0')}`, de = (v: number) => v.toFixed(3).replace('.', ',')
const LAYOUTS: Record<string, (l: readonly number[], d: Dice) => string> = {
  'one a line': (l) => l.map((v) => v.toFixed(3)).join('\n'),
  'minutes, hundredths': (l) => l.map((v) => mm(v, 2)).join('\r\n'),
  'typed, all kinds': (l) => l.map((v, i) => [`${i + 1}) ${v.toFixed(3)}`, `${i + 1}. ${mm(v)}`, `Lap ${i + 1} - ${v.toFixed(3)}s`, `L${i + 1}: 0'${v.toFixed(3).replace('.', "''")}`][i % 4]).join('\n'),
  'a web table: lap, time, gap, sectors, speed': (l, d) => `Lap\tTime\tGap\tS1\tS2\tS3\tkm/h\n${l.map((v, i) => { const a = 0.31 * v + 0.05 * d.n(), b = 0.35 * v + 0.05 * d.n(); return `${i + 1}\t${mm(v)}\t${i % 5 ? `+${(v - 46).toFixed(3)}` : ''}\t${a.toFixed(3)}\t${b.toFixed(3)}\t${(v - a - b).toFixed(3)}\t${(80 + 4 * d.u()).toFixed(1)}` }).join('\n')}\nBest\t${mm(Math.min(...l))}`,
  'CSV, positions first, the time of day': (l, d) => `"Pos","Lap","Time of day","Lap time","Diff"\n${l.map((v, i) => `"${1 + d.to(9)}","${i + 1}","14:${String(10 + i).padStart(2, '0')}:22.${100 + d.to(899)}","${v.toFixed(3)}","${(v - 46).toFixed(3)}"`).join('\n')}`,
  'decimal commas, semicolons': (l) => `Runde;Zeit;Abstand\n${l.map((v, i) => `${i + 1};${de(v)};+${de(v - 46)}`).join('\n')}\nSchnitt;${de(l.reduce((a, b) => a + b) / l.length)}`,
  'a PDF, a cell to a line': (l, d) => `Kart 14\nLap\nPos\nTime\nGap\n${l.map((v, i) => `${i + 1}\n${1 + d.to(9)}\n${v.toFixed(3)}\n+${(v - 46).toFixed(3)}`).join('\n')}`,
  'a PDF, blocks beside each other': (l) => { const h = Math.ceil(l.length / 2); return Array.from({ length: h }, (_, i) => [i, i + h].filter((k) => k < l.length).map((k) => `${k + 1}   ${v3(l[k]!)}`).join('     ')).join('\n') },
  'the last lap on top': (l) => l.map((v, i) => `${i + 1}\t${v.toFixed(3)}`).reverse().join('\n'),
  'a kart timer, the last on top, no numbers': (l) => [...l].reverse().map((v) => v.toFixed(2)).join('\n'),
  'ranked by time, with the lap': (l) => l.map((v, i) => [v, i + 1] as const).sort((a, b) => a[0] - b[0]).map(([v, n], r) => `P${r + 1}\tLap ${n}\t${mm(v)}`).join('\n'),
  'all drivers beside each other': (l, d) => { const a = [0, 1, 2].map(() => session(d, l.length)); return `Lap\tA\tB\tC\tD\n${l.map((v, i) => [i + 1, v3(a[0]![i]!), v3(a[1]![i]!), v3(v), v3(a[2]![i]!)].join('\t')).join('\n')}` },
  'driver after driver': (l, d) => [session(d, l.length), l, session(d, l.length - 2)].map((x, k) => `Driver ${k + 1}\n${x.map((v, i) => `${i + 1} ${v3(v)} ${(v / 3).toFixed(3)}`).join('\n')}`).join('\n\n'),
}
function v3(v: number): string { return v.toFixed(3) }
let least = 99
for (const [k, [name, of]] of Object.entries(LAYOUTS).entries()) for (let seed = 0; seed < 4; seed++) {
  const d = dice(1000 * k + seed), laps = session(d, 18), o = ours(d, laps, { off: 0.05, from: seed, to: 18 - (seed & 1) }), text = of(laps, d)
  times.set(text, laps)
  const w = wrong(text, o, laps.map((_, i) => i), name)
  holds(!!w && w.sure >= o.pieces.length - (/number|one a line|minutes/.test(name) ? 6 : 0), `${name}, ${seed}: ${w ? `${w.sure} of ${o.pieces.length} pairs` : layOn(readSheet(text), o.pieces)}`)
  if (w) least = Math.min(least, w.sure)
}

// ---- text that means harm, or nothing
{
  const d = dice(5), laps = session(d, 18), o = ours(d, laps), good = laps.map(v3).join('\n')
  const texts: [string, string][] = [
    ['nothing', ''], ['words', 'hello\n\n<img src=x onerror=alert(1)>'], ['one digit, very often', '1'.repeat(3e6)], ['dots', '1.'.repeat(1e6)], ['colons', '1:'.repeat(1e6)], ['tabs', '\t'.repeat(3e6)], ['times in one line', '47.384 '.repeat(4e5)],
    ['lines', '47.384\n'.repeat(4e5)], ['quotes', '\'"'.repeat(1e6)], ['minutes', '1 m '.repeat(1e6)], ['spaces', `1${' '.repeat(2e6)}m`], ['a lap of a billion', `1 47.3\n2 47.4\n9999 47.5\n${good}`], ['ligatures that grow', '\ufdfa'.repeat(2e5)], ['half a pair', '\ud800'.repeat(1e5)],
    ['a table of times', Array.from({ length: 4000 }, (_, i) => Array.from({ length: 40 }, (_, k) => v3(46 + ((i * 7 + k * 13) % 29) / 10)).join('\t')).join('\n')], ['numbers and times', Array.from({ length: 4000 }, (_, i) => Array.from({ length: 24 }, (_, k) => `${(i * (k + 1)) % 301}\t${v3(46 + ((i * 7 + k * 13) % 29) / 10)}`).join('\t')).join('\n')],
    ['nothing after the point', '47.\n48.\n.5\n0:0\n::\n99:99.999'], ['names of its own', '__proto__\t47.3\nconstructor\t47.4\ntoString\t47.5'],
  ]
  // It is worked out while the page stands still. Its own time at work, not the clock's: thirty other checks run beside this one.
  const BEAR = 2000, timed = (text: string, p: readonly Piece[]) => { const t = process.cpuUsage(), c = layOn(readSheet(text), p), { user, system } = process.cpuUsage(t); return { c, ms: (user + system) / 1000 } }
  {
    const e = dice(6), long = session(e, 120), l = ours(e, long), all = Array.from({ length: 20 }, (_, k) => (k === 9 ? long : session(e, 120))), { c, ms } = timed(long.map((_, i) => [i + 1, ...all.map((a) => v3(a[i]!))].join('\t')).join('\n'), l.pieces)
    holds(ms < BEAR && typeof c !== 'string' && c.off.length > 100, `an endurance race, twenty drivers beside each other: ${ms.toFixed(0)} ms, ${typeof c === 'string' ? c : c.off.length}`)
  }
  for (const [what, text] of texts) {
    const { c, ms } = timed(text, o.pieces)
    holds(ms < BEAR, `${what}: ${ms.toFixed(0)} ms`)
    if (process.argv[2]) console.log(what, typeof c === 'string' ? c : `${c.off.length} laid`, `${ms.toFixed(0)} ms`)
    holds(what === 'a lap of a billion' || typeof c === 'string', `${what}: laid`)
  }
  holds(layOn(readSheet([...laps].sort((a, b) => a - b).map(v3).join('\n')), o.pieces) === 'sorted', 'sorted by time, and no word of it')
  holds(layOn(readSheet(good), []) === 'far' || layOn(readSheet(good), []) === 'few', 'a recording without laps')
  // A slip of the hand is left out, and said.
  const slip = [...laps]; slip[7] = 74.38
  const c = layOn(readSheet(slip.map(v3).join('\n')), o.pieces)
  if (process.argv[2]) console.log(typeof c === 'string' ? c : c.rows.map((r) => r.how).join(' '))
  holds(typeof c !== 'string' && c.rows[7]!.how === 'odd' && c.off.length >= 15 && c.off.every((x) => x.row.n !== 8), 'a slip of the hand')
}

// ---- the figures, and what is saved
{
  const d = dice(9), laps = session(d, 30), o = ours(d, laps, { off: 0.3 }), c = layOn(readSheet(laps.map(v3).join('\n')), o.pieces)
  if (typeof c === 'string') holds(false, `thirty laps with a film: ${c}`)
  else {
    const g = figures(c.off, 'gps')!, f = figures(c.off, 'film')!, e = c.off.map((x) => o.pieces[x.row.is!]!.by.gps! - laps[x.row.n - 1]!)
    holds(Math.abs(g.most) === Math.max(...e.map(Math.abs)) && Math.abs(g.spread - 0.3) < 0.12 && f.spread < 0.05 && g.n === c.off.length && f.n < g.n, `figures: ${JSON.stringify([g, f])}`)
    holds(common(c.off).length === f.n && figures(c.off, 'drift') === null, 'the laps all have')
    const note = noteOf(c, null, { laps: 30, wanderS: 0.6, film: [true, false] })
    holds(!laps.some((v) => note.includes(v3(v)) || note.includes(v.toFixed(2))) && /^[\x20-\x7e\n]*$/.test(note) && !/NaN|undefined|Infinity/.test(note), 'what is saved has a lap time in it, or no figure')
    if (process.argv[2]) console.log(note)
  }
}
// ---- a loop that is not where the driver has the line: speeds along the lap differ from lap to lap, both sides time their own laps
for (const [off, must] of [[0, false], [0.25, true], [0.6, true], [0.9, true]] as const) for (let seed = 0; seed < 5; seed++) {
  const d = dice(77 + seed), t: number[] = [], dist: number[] = [], PARTS = 40, N = 24
  let at = 100
  for (let i = 0; i < N * PARTS; i++) { t.push(at); dist.push((i * 1000) / PARTS); at += (45 / PARTS) * (1 + 0.06 * d.n()) }
  const cross = (k: number, f: number) => { const x = (k + f) * PARTS, i = Math.floor(x); return t[i]! + ((t[i + 1] ?? at) - t[i]!) * (x - i) }
  const pieces: Piece[] = Array.from({ length: N - 1 }, (_, k) => { const a = cross(k, 0) , b = cross(k + 1, 0); return { name: String(k + 1), startT: a, endT: b, by: { film: b - a } } })
  const o = Array.from({ length: N - 2 }, (_, k) => cross(k + 1, off) - cross(k, off) + 0.01 * d.n()), c = layOn(readSheet(o.map(v3).join('\n')), pieces)
  if (typeof c === 'string') { holds(off !== 0, `the line, ${off}: ${c}`); continue }
  const l = lineOf(c, pieces, { t: Float64Array.from(t), dist: Float64Array.from(dist) } as never)
  holds(!!l && l.elsewhere === must && (!must || Math.abs(((l.at - off + 1.5) % 1) - 0.5) < 0.06), `a loop ${off} of a lap on: ${JSON.stringify(l)}`)
}

// ---- many sessions
const N = Number(process.argv[2]) || 400, told: Record<string, [number, number, number]> = {}
for (let k = 0; k < N; k++) {
  const d = dice(31337 + k), n = 7 + d.to(34), own = [0.1, 0.2, 0.3, 0.6][d.to(4)]!, laps = session(d, n, 47, own), off = [0.02, 0.05, 0.12, 0.36, 0.6][d.to(5)]!, film = d.u() < 0.5
  const from = d.to(3), to = n - d.to(3), o = ours(d, laps, { off, lost: d.u() < 0.4 ? 0.12 : 0, film, from, to: Math.max(from + 3, to) })
  const kind = ['whole', 'lines missing', 'a slip', 'another day', 'another driver, one race', 'extra lines'][k % 6]!, name = Object.keys(LAYOUTS)[d.to(kind === 'whole' ? 13 : 2)]!
  let is = laps.map((_, i) => i), show = [...laps]
  if (kind === 'lines missing') { const keep = is.filter(() => d.u() > 0.1); is = keep; show = keep.map((i) => laps[i]!) }
  if (kind === 'a slip') { const i = d.to(n); show[i] = +(show[i]! + [-10, 10, 0.9, -0.9, 27][d.to(5)]!).toFixed(3) }
  if (kind === 'another day') { show = session(d, n, 47 + 0.3 * d.n(), own); is = show.map(() => -1) }
  if (kind === 'another driver, one race') { const slow = laps.map((v, i) => (v > 49 && i ? v - 47 : 0)); show = session(d, n, 47, own).map((v, i) => +(v + slow[i]! * (0.8 + 0.4 * d.u())).toFixed(3)); is = show.map(() => -1) }
  if (kind === 'extra lines') { const at = d.to(show.length); show.splice(at, 0, +(47 + d.n()).toFixed(3)); is.splice(at, 0, -1) }
  if (show.length < 3) continue
  const text = LAYOUTS[name]!(show, d)
  times.set(text, show)
  const w = wrong(text, o, is, `${kind}, ${name}, seed ${k}, ${n} laps, own ${own}, off ${off}, film ${film}`), row = (told[`${kind}${film ? ', film' : ''}`] ??= [0, 0, 0])
  row[0]++; if (w) { row[1]++; if (w.bad) row[2]++ }
  times.delete(text)
}
if (process.argv[2]) for (const [k, [n, laid, bad]] of Object.entries(told).sort()) console.log(`${k.padEnd(34)} ${n} sessions, laid ${laid}, wrong ${bad}`)
holds(falsely <= joined / 100, `${falsely} of ${joined} laps are said to be one with another, and are not`)
if (process.argv[2]) console.log(`${joined} laps said to be one with another, ${falsely} wrongly`)
const all = Object.values(told).reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]] as [number, number, number], [0, 0, 0])
console.log(failed ? `official: ${failed} of ${held} failed (${all[2]} of ${all[0]} sessions paired wrongly)` : `official: ${held} hold; ${Object.keys(LAYOUTS).length} layouts, at least ${least} laps each; of ${all[0]} sessions ${all[1]} laid, none wrongly`)
process.exit(failed ? 1 : 0)
