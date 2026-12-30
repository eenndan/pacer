// One corner of two laps is said the same wherever it is said (SRV-97, docs/walks/2026-12-29-one-corner.md): npm run check -- corner
// First five laps whose truth is given, on the edges where rounding turns, then five of the sample, each pair in both orders and both units: every place that makes words of a corner is asked, and each figure in them is
// held against the truth, worked out here by itself. Then the sources: whoever makes such words elsewhere is found by what they are made of, and is to be added to SAYS or to have a reason in OTHERS.
import { readFileSync, readdirSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { U, setUnits } from '../app/format'
import type { LapPost, LapTelemetry } from '../social/contracts'
import { SEED, worldInSteps } from '../social/synthetic'
import type { CompareAnswer, CornerCard, Through } from './types'
import { compareMany } from './work'

const stub = 'data:text/javascript,export const api = {}, askCompare = null, askAs = null, telemetryFor = null, outlineOf = null, wandered = null, collection = () => ({}), touch = null, visible = null'
registerHooks({ resolve: (spec, ctx, next) => (/\/(ask|api|localApi|store|storeLaps|reader|letters)$/.test(spec) && !/synthetic/.test(ctx.parentURL ?? '') ? { url: stub, shortCircuit: true } : next(spec, ctx)) })
const { cornerLine, lossLine, why } = await import('../community/facts'), { factsIn } = await import('../reviews/facts'), { comparedOf, takeaway } = await import('../social/learn'), lesson = await import('../social/lesson')
const { verdictSaid, verdicts } = await import('../social/cornerSays'), { cornerFacts } = await import('../analyses/model'), { didAt, tryAt } = await import('./toTry'), { differsAt, longerM, lossesOf, partSays } = await import('./say'), { partLevel } = await import('./types')

/** What each place says of corner `c` of two laps, Owl's in slot 0 and Kim's in slot 1; `of`: whose doing its words are where they name nobody. */
type Say = (a: CompareAnswer, c: CornerCard) => { of: 0 | 1; text: string }
const row = (a: CompareAnswer, c: CornerCard) => comparedOf(a, 1).compared.rows.find((r) => r.n === c.n)!, turned = (a: CompareAnswer): CompareAnswer => ({ ...a, laps: [a.laps[1]!, a.laps[0]!], spans: [a.spans[1]!, a.spans[0]!], unsteady: [a.unsteady[1]!, a.unsteady[0]!], asks: [a.asks[1]!, a.asks[0]!],
  parts: a.parts.map((p) => ({ ...p, ms: [p.ms[1]!, p.ms[0]!], level: [p.level[1]!, p.level[0]!] })), corners: a.corners.map((c) => ({ ...c, laps: [c.laps[1]!, c.laps[0]!] })) })
/** The lap with nothing in it but that corner. */
const alone = (a: CompareAnswer, c: CornerCard): CompareAnswer => ({ ...a, parts: a.parts.map((p, k) => (k === c.part ? p : { ...p, ms: [0, 0] })), corners: a.corners.filter((x) => x === c) })
const at = (a: CompareAnswer, c: CornerCard) => a.corners.find((x) => x.n === c.n)!, facts = (a: CompareAnswer) => ({ compared: comparedOf(a, 1).compared }) as Parameters<typeof lossLine>[0]
const SAYS: Record<string, Say> = {
  'Compare, the list': (a, c) => { const l = lossesOf(a, 1), x = [...l.lose, ...l.gain, ...l.level].find((r) => r.part === c.part); return { of: 1, text: x ? `${x.reason}` : '' } },
  'Compare, a corner in a sentence': (a, c) => { const t = partSays(a, c.part, { names: ['Owl', 'Kim'], focus: 1 }); return { of: a.parts[c.part]!.ms[1]! > a.parts[c.part]!.ms[0]! ? 0 : 1, text: t } },
  'Compare, what to try': (a, c) => ({ of: 0, text: tryAt(a, c, 1, 0) }),
  'Compare, what became of it': (a, c) => ({ of: 1, text: didAt(a, c, 1, 0) }),
  'a review': (a, c) => ({ of: 0, text: factsIn(row(a, c)).map((f) => f.text).join('; ') }),
  'a card in a message': (a, c) => { const r = row(a, c); return { of: r.dMs > 0 ? 0 : 1, text: lossLine(facts(a), r, ['Owl', 'Kim']) } },
  'a line of a talk': (a, c) => { const r = row(a, c); return { of: r.dMs > 0 ? 0 : 1, text: cornerLine(r) } },
  'the lap\'s page': (a, c) => { const t = turned(a), v = verdicts(t).find((x) => x.n === c.n)!; return { of: 1, text: `${verdictSaid(v, 'Owl')}; ${v.why}` } },
  'the line under the table, the page\'s lap learns': (a, c) => ({ of: 1, text: takeaway(comparedOf(alone(a, c), 1).compared, { is: 'a', name: 'Owl', other: 'Kim' }) }),
  'the line under the table, the other learns': (a, c) => ({ of: 0, text: takeaway(comparedOf(alone(a, c), 1).compared, { is: 'b', name: 'Kim', other: 'Owl' }) }),
  'Learn this lap': (a, c) => { const r = row(a, c), where: Record<string, string> = { Slowest: ' at the slowest point', Exit: ' on the way out', Entry: ' on the way in' }; return { of: 1, text: `${lesson.leadOf(r, 40, 'Kim')} ${lesson.factsOf(r, 40, 'Kim').filter((f) => f.what !== 'Time').map((f) => `${f.text.replace(/, (\d+) (quicker|slower)$/, `, $1 ${U.speed} $2`)}${where[f.what] ?? ''}`).join('. ')}` } },
  'an analysis': (a, c) => ({ of: 1, text: cornerFacts(a, c).map((f) => `${f.says}${f.what === 'Slowest' ? ' at the slowest point' : f.what === 'Exit' ? ' on the way out' : ''}`).join('; ') }),
}
/** Files that hold `brakeM` or a difference of a corner and a unit, and are not asked above. */
const OTHERS: Record<string, string> = {
  'compare/spread.ts': 'the words themselves, asked through whoever says them', 'compare/say.ts': 'asked', 'compare/toTry.ts': 'asked', 'reviews/facts.ts': 'asked', 'social/lesson.ts': 'asked', 'analyses/model.ts': 'asked',
  'compare/Why.tsx': 'cells of the same figures: nearer, slower, signed', 'compare/CornerCards.tsx': 'a table of both laps\' own figures, its differences by nearer and slower', 'compare/stops.ts': 'where a film stops, one lap by itself',
  'compare/Inside.tsx': 'the corner in thirds', 'compare/LossList.tsx': 'the list\'s own reasons, and `slower` of a way', 'compare/CornerPanel.tsx': '`partSays`, and how far apart all the brake points are', 'community/voices.ts': '`why`, of made-up drivers', 'community/facts.ts': 'asked', 'social/learn.ts': 'asked', 'community/api/reviews.ts': 'what a made-up review advises, by `why`', 'compare/OwnBrakes.tsx': 'one driver\'s own brake points', 'analyses/told.ts': 'what `tryAt` says, for a phone', 'social/LearnLap.tsx': 'both laps\' own figures', 'social/Corners.tsx': 'a table of both laps\' own figures',
  'social/Driven.tsx': 'both laps\' own figures, and `verdictSaid`', 'pages/PuzzlePage.tsx': 'one lap\'s own figures',
}

const bad = new Map<string, string[]>(), asked = new Map<string, number>()
const fail = (what: string, eg: string) => { const v = bad.get(what) ?? bad.set(what, []).get(what)!; v.push(eg) }
/** Half up in whole numbers: 345 ms is 0.35. */
const cents = (ms: number) => Math.floor((Math.abs(ms) + 5) / 10), shown = (m: number) => Math.round(m * U.m), v = (x: number) => Math.round(x * U.kmh)
function hold(a: CompareAnswer, c: CornerCard, id: string): void {
  const p = a.parts[c.part]!, ms = p.ms[1]! - p.ms[0]!, level = Math.abs(ms) < partLevel(p, 0, 1), [o, k] = [c.laps[0]!, c.laps[1]!], is = differsAt(a, c, 1, 0), longer = longerM(a, c, 1, 0)
  const truth = { s: cents(ms), m: Math.abs(shown(k.brakeM ?? 0) - shown(o.brakeM ?? 0)), min: Math.abs(v(k.min) - v(o.min)), exit: Math.abs(v(k.exit) - v(o.exit)), entry: Math.abs(v(k.entry) - v(o.entry)), longer: shown(Math.abs(longer)) }
  for (const [place, say] of Object.entries(SAYS)) {
    const { of, text } = say(a, c)
    const t = text.replace(/\u00a0/g, ' '), said = (what: string, got: number, want: number) => { asked.set(place, (asked.get(place) ?? 0) + 1); if (got !== want) fail(`${place}: ${what}`, `${id} C${c.n}: ${got}, not ${want}: "${t}"`) }
    const way = (what: string, sign: number, up: boolean) => { if ((sign * (of ? 1 : -1) > 0) !== up) fail(`${place}: ${what}, the wrong way round`, `${id} C${c.n}: "${t}"`) }
    for (const [, n] of t.matchAll(/(\d+\.\d\d)(?!\d) s\b/g)) said('seconds', Math.round(100 * Number(n)), truth.s)
    // Who loses: by name, by a sign, or as the one it is said of.
    const loses = (who: 0 | 1) => { asked.set(`${place}: who`, (asked.get(`${place}: who`) ?? 0) + 1); if ((ms > 0 ? 1 : 0) !== who) fail(`${place}: the time is the other's`, `${id} C${c.n}, ${ms} ms: "${t}"`) }, slot = (name: string): 0 | 1 => (name === 'Kim' ? 1 : 0), other = (s: 0 | 1): 0 | 1 => (s ? 0 : 1)
    for (const [, name] of t.matchAll(/(Kim|Owl) loses \d/g)) loses(slot(name!))
    for (const [, name] of t.matchAll(/the \S+ s (Kim|Owl) loses/g)) loses(slot(name!))
    for (const [, name] of t.matchAll(/(Kim|Owl) is \d+\.\d\d s quicker/g)) loses(other(slot(name!)))
    if (!/(?:Kim|Owl) is \d+\.\d\d s/.test(t)) for (const [, w] of t.matchAll(/\d\.\d\d s (slower|quicker)/g)) loses(w === 'slower' ? of : other(of))
    for (const [, sign] of t.matchAll(/([+−])\d+\.\d\d s/g)) loses(sign === '+' ? of : other(of))
    for (const [, n, w] of t.matchAll(/(\S+) (?:m|ft) (earlier|later|longer|shorter|sooner)/g)) {
      const brakes = w === 'earlier' || w === 'later', by = brakes ? is.brakeM : longer
      if (n![0] !== '~') fail(`${place}: no "~"`, `${id}: "${t}"`)
      said(brakes ? 'brakes' : 'on the brakes longer', Number(n!.replace('~', '')), brakes ? truth.m : truth.longer)
      if (!by) fail(`${place}: a difference in braking that GPS can't tell`, `${id} C${c.n}: "${t}"`); else way(brakes ? 'brakes' : 'on the brakes longer', by, w === 'earlier' || w === 'longer')
    }
    for (const [key, where] of [['min', 'at the slowest point'], ['exit', '(?:on the way out|at the exit)'], ['entry', 'on the way in']] as const) for (const [, n, w = 'quicker' /* "5 km/h quicker at the slowest point and 4 on the way out" */] of t.matchAll(new RegExp(`\\b(\\d+)(?: (?:km/h|mph) (slower|quicker|more|less))? ${where}`, 'g'))) { said(key, Number(n), truth[key]); if (!is[key]) fail(`${place}: a speed that GPS can't tell`, `${id} C${c.n}: "${t}"`); else way(key, is[key], w === 'quicker' || w === 'more') }
    if (/\bfaster\b/.test(t)) fail(`${place}: "faster"`, t)
    if (level && /\b(?:loses?|wins?)\b/.test(t) && !place.startsWith('the line under the table') /* that is of the lap */) fail(`${place}: a level corner is lost or won`, `${id} C${c.n}: "${t}"`)
  }
  // What to aim for in Learn is a speed of the quicker lap that differs, and no other.
  const goal = lesson.aim(row(a, c), 'Owl'), key = goal && (/never drops/.test(goal) ? 'min' : /leaves/.test(goal) ? 'exit' : 'entry')
  if (goal && key) { asked.set('what to aim for', (asked.get('what to aim for') ?? 0) + 1); if (level || ms < 0 || is[key] >= 0 || Number(/(\d+) (?:km|mph)/.exec(goal)?.[1]) !== v(o[key])) fail('what to aim for is no difference of the two', `${id} C${c.n}: "${goal}"`) }
  // The reason is one wherever one is given.
  if (!level && ms > 0) { const r = lossesOf(a, 1).lose.find((x) => x.part === c.part); if (r) { const w = why(row(a, c), 'b'); asked.set('one reason', (asked.get('one reason') ?? 0) + 1); if (w !== r.reason) fail('the reason is another in a message', `${id} C${c.n}: "${w}", not "${r.reason}"`); if (r.reason && !new RegExp(r.reason.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(factsIn({ ...row(turned(a), at(turned(a), c)) }).map((f) => f.text).join('; '))) fail('the reason is not in the review', `${id} C${c.n}: ${r.reason}`) } }
}

// Five laps of one track with one corner each kind: the truth is what is written here. 345 and 125 ms, brake points of 31.81 and 39.36 m, speeds of 57.4 and 60.6 km/h are where two ways of rounding part.
const LAPS: { ms: number[]; through: Partial<Through>[] }[] = [
  { ms: [0, 0, 0], through: [{ brakeM: 31.81, min: 60.6 / 3.6, exit: 80.5 / 3.6 }, { brakeM: 20, offM: 16.6 }, { entry: 84.5 / 3.6 }] },
  { ms: [345, 125, 5], through: [{ brakeM: 39.36, min: 57.4 / 3.6, exit: 80.4 / 3.6 }, { brakeM: 21, offM: 3.4, min: 47 / 3.6 }, { entry: 80 / 3.6 }] },
  { ms: [215, 905, 255], through: [{ brakeM: 48.5, min: 50.49 / 3.6 }, { brakeM: 34.5, min: 44.5 / 3.6 }, { entry: 71.49 / 3.6, exit: 60.5 / 3.6 }] },
  { ms: [80, 235, 345], through: [{ brakeM: 27.49, exit: 71.5 / 3.6 }, { brakeM: null }, { entry: 77.5 / 3.6 }] },
  { ms: [-175, -285, 135], through: [{ brakeM: 22.5 }, { brakeM: 12.4, offM: 2 }, { entry: 84.4 / 3.6, min: 41.5 / 3.6 }] },
]
const known = (i: number, j: number): CompareAnswer => {
  const two = [LAPS[i]!, LAPS[j]!], n = 7, ms = two.map((l) => Array.from({ length: n }, (_, k) => 5000 + (k % 2 ? l.ms[(k - 1) / 2]! : 0)))
  const lap = (m: number[]): LapTelemetry => { const t = [0]; for (let k = 0; k < n; k++) for (let s = 1; s <= 10; s++) t.push(t[10 * k]! + (m[k]! * s) / 1e4); return { lengthM: 100 * n, t, speed: t.map(() => 20), x: t.map((_, k) => 10 * k), y: t.map(() => 0), minSpeed: 20, maxSpeed: 20 } }
  const parts = ms[0]!.map((_, k) => ({ name: k % 2 ? `C${(k + 1) / 2}` : `way ${k / 2}`, ...(k % 2 ? { corner: (k + 1) / 2 } : {}), from: k / n, to: (k + 1) / n, ms: ms.map((m) => m[k]!), level: [70, 70] }))
  return { unsteady: [0, 0], asks: [0.07, 0.07], laps: ms.map((m) => ({ lap: lap(m), warp: [], real: true })), parts, spans: ms.map(() => ({ brake: [], coast: [], holes: [] })),
    corners: parts.flatMap((p, k) => (p.corner ? [{ n: p.corner, left: true, turnDeg: 90, enter: p.from, apex: (p.from + p.to) / 2, exit: p.to, part: k, laps: two.map((l) => ({ entry: 22, min: 12, exit: 18, brakeM: 20, offM: 4, ...l.through[p.corner! - 1] })), thirds: [null, null] }] : [])) } as CompareAnswer
}
const full = new Map<string, () => LapTelemetry>(), steps = worldInSteps(SEED, full)
let step = steps.next()
while (!step.done) step = steps.next()
const world = step.value, tracks = world.tracks.map((t) => ({ t, posts: world.posts.filter((p) => p.track.id === t.id) })).filter((x) => x.posts.length >= 5)
let corners = 0
for (const mph of [false, true]) {
  setUnits(mph)
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if (i !== j) {
    const a = known(i, j)
    for (const c of a.corners) { corners++; hold(a, c, `given ${i} ${j}`) }
    for (const { t, posts } of tracks) { const [p, q] = [posts[i], posts[j]] as [LapPost, LapPost], x = compareMany({ laps: [full.get(p.id)!(), full.get(q.id)!()], ref: 0, outline: t.outline }); if (x.laps[1]!.real) for (const c of x.corners) { corners++; hold(x, c, `${p.id}/${q.id}`) } }
  }
}
setUnits(false)
const SILENT = ['Compare, the list', 'Compare, what to try', 'Compare, what became of it']   // no seconds in their words
for (const place of [...Object.keys(SAYS), 'what to aim for', 'one reason', ...Object.keys(SAYS).filter((p) => !SILENT.includes(p) && p !== 'a line of a talk').map((p) => `${p}: who`)]) if (!(asked.get(place)! > 20)) fail('a place that says nothing', `${place}: ${asked.get(place) ?? 0}`)
// A page keeps what was worked out, and the unit is another by then.
{ const a = known(1, 0), kept = row(a, a.corners[1]!); setUnits(true); const now = row(a, a.corners[1]!); if (why(kept, 'a') !== why(now, 'a') || factsIn(kept)[1]!.text !== factsIn(now)[1]!.text || !/ ft longer/.test(why(kept, 'a'))) fail('the unit is changed, and the figure is of the old one', `"${why(kept, 'a')}", "${why(now, 'a')}"`); setUnits(false) }
// Said by made-up drivers it is still a sentence.
{ const { say } = await import('../community/voices'), said = [known(0, 1), known(0, 2), known(1, 0)].flatMap((a) => a.corners.map((c) => row(turned(a), c)).filter((r) => r.dMs >= r.levelMs).map((r) => say('coach', { a: { author: { name: 'Kim K' } }, b: { author: { name: 'Owl O' } }, lost: [r], level: false } as unknown as Parameters<typeof say>[1])))
  if (said.length < 4 || said.some((s) => / Kim /.test(s) && !/ Kim (?:brakes|is) /.test(s))) fail('a made-up driver speaks no sentence', said.join(' | ')) }

// The sources: a new place is found by what it is made of.
const src = fileURLToPath(new URL('..', import.meta.url)), web = join(src, '..'), files = ['src', 'online'].flatMap((d) => readdirSync(join(web, d), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !/check|truth/i.test(f)).map((f) => join(web, d, f)))
for (const f of files) {
  const name = f.startsWith(src) ? f.slice(src.length) : f.slice(web.length + 1), t = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '$1')
  if (name !== 'app/format.ts' && /\/ 10(?:00\)|\) \/ 100\))\.toFixed\(2\)/.test(t) && name !== 'boards/words.ts' /* a column of times adds up as printed */) fail('ms are rounded by hand: `hundredths` (app/format.ts), or 345 ms is 0.34 in one place and 0.35 in another', name)
  if (/kmh\(Math\.abs\(/.test(t)) fail('a difference of speeds is rounded by itself: `slower` (compare/spread.ts)', name)
  if (/(?:km\/h|mph|U\.speed\}|\}|\bno) faster\b|\bfaster (?:at|than)\b/.test(t.replace(/analysis\//g, '')) && !name.startsWith('analysis/') && name !== 'app/chartInk.ts') fail('"faster": of a lap and of a speed it is "quicker"', name)
  if (/\bbyS\)?\.toFixed\(2\)/.test(t)) fail('seconds are rounded by themselves where `hundredths` has them from ms', name)
  if (/differsAt|differsIn|longerM|brakeM|reasonOf|sharedOf|\bwhy\b[^\n]*from '[./]*(?:community\/)?facts'/.test(t) && !/^cards\// /* their own `why` is of a picture that failed */.test(name) && /U\.(?:dist|speed)|\b(?:metres|kmh|slower|why|reasonOf|sharedOf)\(/.test(t) && !OTHERS[name]) fail('a new place that says how two laps differ in a corner: into SAYS with it, or into OTHERS with why not (corner_check.ts)', name)
}
for (const name of Object.keys(OTHERS)) if (!files.some((f) => f === join(src, name))) fail('gone, and still in OTHERS', name)
for (const [what, eg] of bad) console.error(`corner: ${what} (${eg.length})\n    ${eg.slice(0, 4).join('\n    ')}`)
if (bad.size) process.exit(1)
console.log(`ok   one corner said the same in ${Object.keys(SAYS).length} places: ${corners} corners, ${[...asked.values()].reduce((s, n) => s + n, 0)} figures`)
