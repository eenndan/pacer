// SRV-103, `npm run check -- oneday`: what a driver's day is said to have been (day.ts), against 60 made-up days of four runs whose truth is known (scripts/faults/make_day.py --set
// days, packed in days.json): a fault mended at the third run, the same with worn tyres after it, one mended and another open to the end, one open all day, and none at all.
import { readFileSync } from 'node:fs'
import { dayOf, type Run, saysOfDay } from './day'
import type { Facts } from './runs'

let failed = 0, held = 0
const is = (got: unknown, want: unknown, what: string): void => { held++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`oneday: ${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`) } }
const at = (got: number, limit: number, what: string, most = true): void => { held++; if (most ? got > limit : got < limit) { failed++; console.error(`oneday: ${what}: ${got}, at ${most ? 'most' : 'least'} ${limit}`) } }
interface Made { id: string; kind: string; /** A run each: the first fault, the second, or none. */ what: string; corner: (number | null)[]; numbers: number[]; runs: Run[] }
const made = JSON.parse(readFileSync(new URL('../../scripts/faults/days.json', import.meta.url), 'utf8')) as Made[], n: Record<string, number> = {}, add = (k: string): void => { n[k] = (n[k] ?? 0) + 1 }
for (const x of made) {
  const d = dayOf(x.runs, x.numbers), [p, q] = x.corner, open = x.kind === 'open all day' ? p : x.kind === 'one mended, another open' ? q : null, next = d.next
  add(open ? (!next ? 'open: nothing said' : 'n' in next && next.n === open ? 'open: that one' : 'learned' in next ? 'open: another, learned' : 'open: another, WRONG') : p ? (next && 'learned' in next && next.learned.n === p ? 'mended: do it again' : next && 'n' in next ? 'mended: another to do' : 'mended: nothing said') : next ? 'none: something to do' : 'none: nothing said')
  for (const l of d.learned) add(l.n === p && x.what[l.run - 1] === '1' && x.what[l.run] !== '1' ? 'learned right' : 'learned WRONG')
  for (const m of d.moved) add(m.s < 0 ? (m.n === p && !x.what.endsWith('1') ? 'quicker right' : 'quicker otherwise') : m.n === q && x.what.endsWith('2') ? 'slower right' : 'slower otherwise')
}
console.log(`oneday: ${made.length} days: ${Object.entries(n).sort().map(([k, v]) => `${k} ${v}`).join(', ')}`)
at(n['learned WRONG'] ?? 0, 0, 'said to have been learned, and was not'); at(n['learned right'] ?? 0, 23, 'learned, and said', false); at(n['open: another, WRONG'] ?? 0, 0, 'sent to another corner than the one that is open'); at(n['open: that one'] ?? 0, 17, 'of 24 with one open, sent there', false)
at(n['mended: do it again'] ?? 0, 14, 'of 24 with one mended, told to do that again', false); at(n['none: something to do'] ?? 0, 3, 'of 12 with nothing the matter, sent somewhere'); at((n['quicker otherwise'] ?? 0) + (n['slower otherwise'] ?? 0), 17, 'corners said to be quicker or slower that nobody drove otherwise, of some 480, those where the track did change among them')

// in words, and by rule
const facts = (of: number[], k = 12): Facts => ({ best: [50, 50], laps: [50.5, 0.05, 50.5 + of.reduce((a, b) => a + b, 0), 0.05], wide: 0.07, clean: [12, k], asked: null, corners: of.map((v, i) => ({ n: i + 1, of: [3, 3 + v, 0.05, 0.05, 12, k, 0.08] })) })
const run = (hour: string, of: number[] | null, x: Partial<Run> = {}): Run => ({ at: hour, best: 50, clean: 12, facts: of && facts(of, x.clean), since: null, lead: null, ...x }), five = [1, 2, 3, 4, 5], lead = (n: number, kind: 'brake' | 'exit' | 'none' = 'brake'): Run['lead'] => ({ n, kind, why: '', lost: '0.20 s' })
const did = (i: number, s = -0.2): Run['since'] => ({ best: 0, usual: 0, level: 0.07, usualLevel: 0.07, moved: [], read: 5, differ: [], asked: { i, n: i + 1, kind: 'brake', to: 'brake later', did: true, how: 'you braked ~18 m later', s, own: s, level: 0.08 } })
const says = (runs: Run[]) => { const w = saysOfDay(dayOf(runs, five), runs); return [w.next[0], ...w.better, '/', ...w.not, w.note] }
const SPAN = 'in your last run (15:00) than in your first (09:00).', TOO = 'From one run to another the track and the tyres change too, not only your driving.'
const LAP = 'Your usual lap:', L2 = 'Corner 2: you braked ~18 m later from 12:00 on, about 0.2 s a lap.', QUICKEST = 'in your last run (15:00) than in your quickest there.'
is(says([run('09:00', [0, 0.2, 0, 0, 0], { lead: lead(2) }), run('12:00', [0, 0, 0, 0, 0], { since: did(1) }), run('15:00', null)]), ['Drive corner 2 as you did at 12:00', `${LAP} 0.20 s quicker ${SPAN}`, L2, '/', TOO], 'learned, and kept: said once')
is(says([run('09:00', [0, 0.2, 0, 0, 0], { lead: lead(2) }), run('12:00', null, { since: did(1) }), run('15:00', [0, 0.2, 0, 0, 0])]), ['Drive corner 2 as you did at 12:00', `${L2} By your last run that was gone again.`, '/', `${LAP} 0.20 s slower ${QUICKEST.slice(0, -7)}.`, TOO], 'learned, and lost: that is what to take home')
is(says([run('09:00', null, { lead: lead(4, 'exit') }), run('12:00', [0, 0, 0, 0, 0], { lead: lead(4, 'exit') }), run('15:00', [0, 0, 0, 0, 0], { lead: lead(4) })]), ['Brake later in corner 4', '/', 'Corner 4: the first thing to do at 09:00, and still at 15:00.', ''], 'open all day, with the last run\u2019s words')
is(says([run('09:00', null, { lead: lead(4) }), run('12:00', [0, 0, 0, 0, 0]), run('15:00', [0, 0, 0, 0, 0], { clean: 3 })]), ['No one corner to start with', '/', ''], 'what a later run had no more is not left to do')
is(says([run('09:00', null, { lead: lead(4) }), run('15:00', [0, 0, 0, 0, 0], { clean: 3 })]), ['Brake later in corner 4', '/', 'What changed over the day takes five clean laps in each of two runs.'], 'three laps at the end close nothing, and are not "still"')
is(says([run('09:00', null), run('12:00', [0, 0, 0, 0, 0]), run('15:00', [0.2, 0.2, 0.3, 0.2, 0.2])]), ['No one corner to start with', '/', `${LAP} 1.10 s slower ${QUICKEST.slice(0, -7)}.`, `Almost every corner slower ${QUICKEST.slice(0, -1)}, most of all corner 3 (0.30 s).`, TOO], 'worn tyres')
is(says([run('09:00', null), run('15:00', [0, 0, 0, 0, 0], { best: 49.7 })])[1], 'Your best lap: 0.30 s quicker at 15:00 than in your first run (09:00).', 'a best lap that came down, and no usual one')
is(says([run('09:00', null), run('15:00', [0, -0.3, 0, 0.15, 0])]), ['No one corner to start with', `Corner 2: 0.30 s quicker ${SPAN}`, '/', `Corner 4: 0.15 s slower ${QUICKEST}`, TOO], 'one of each')
is(says([run('09:00', null), run('12:00', [0, -0.3, 0, 0, 0]), run('15:00', [0, 0, 0, 0, 0], { clean: 3 })])[2], 'Corner 2: 0.30 s quicker in your run at 12:00 than in your first (09:00).', 'the last with laps enough is not called the last')
is(says([run('09:00', null, { lead: lead(4) }), run('12:00', [0, 0, 0, -0.3, 0], { lead: lead(4) })]).slice(0, -1).filter((t) => t.startsWith('Corner 4')).length, 1, 'a corner stands under one heading')
is(says([run('09:00', null, { diary: { conditions: 'dry', updated: 1 } as Run['diary'] }), run('15:00', [0, -0.3, 0, 0.5, 0], { diary: { conditions: 'wet', updated: 1 } as Run['diary'], none: 'Your laps there differ too much.' })]), ['No one corner to start with', '/', 'Your runs at 09:00 and 15:00 were not alike (Dry vs Wet): they are not held against each other.'], 'dry, then wet')
{ const r = [run('09:00', null), run('12:00', [0, 0, 0, 0, 0]), run('15:00', [0, 0, 0, 0, 0], { lead: { ...lead(4)!, lost: '0.11 s' } })], why = (x: Run[]) => saysOfDay(dayOf(x, five), x).next[1], twice = r.map((x, i) => (i ? { ...x, lead: r[2]!.lead } : x))
  is([why(r).split('15:00.')[1], why(twice).includes('chance'), why(r.slice(1)).includes('chance')], [' That is little, and only one run of 3 says so: it may be chance. Try it for a few laps.', false, false], 'how sure it is: one run of three, two of them, and with two runs there is no telling') }
{ const r = [run('09:00', [0, 0.2, 0, 0, 0], { lead: lead(2), best: 49.9 }), run('12:00', [0, 0, 0, 0, 0], { since: did(1) }), run('15:00', null)]
  is(saysOfDay(dayOf(r, five), r).next[1], 'You braked ~18 m later, and that brought you about 0.2 s a lap there. Do it from the first lap. Your best lap was at 09:00, but this corner was slower then.', 'why the example is not the run with the best lap') }
const d = dayOf([run('09:00', [0, 0.2, 0, 0, 0]), run('12:00', null, { best: 49.98 }), run('15:00', [0, 0.04, 0, 0, 0], { clean: 3 })], five)
is([d.best, d.alike, d.corners[1]!.cells.map((c) => c && [c.over.toFixed(2), c.top]), d.lap.map((c) => c && c.top)], [1, [0, 2], [['0.20', false], ['0.00', true], null], [false, true, null]], 'the best lap, those as good, and a run of three laps')
console.log(failed ? `oneday: ${failed} of ${held} failed` : `oneday: ${held} hold`)
if (failed) process.exit(1)
