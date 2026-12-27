// SRV-103: `npm run check -- runs`: what is said of a run beside the run before it, on 180 made-up pairs of one day whose truth is known (scripts/faults/make_day.py): a fault kept or mended,
// on a track that is as before, quicker or slower everywhere. The limits are what was counted, so that it gets no worse; they are no promise for a real driver.
import { readFileSync } from 'node:fs'
import { came, type Facts, judge, kindOf, saysOf } from './runs'

let failed = 0, held = 0
const is = (got: unknown, want: unknown, what: string) => { held++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`runs: ${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`) } }
interface Pair { id: string; kind: string; fault: number; size: number; corner: number | null; lap: number; brought: number; lead: [number, string] | null; f: Facts | null }
const all = JSON.parse(readFileSync(new URL('../../scripts/faults/pairs.json', import.meta.url), 'utf8')) as Pair[]
const n: Record<string, Record<string, number>> = {}, one = (g: string, k: string) => { (n[g] ??= {})[k] = (n[g]![k] ?? 0) + 1 }
for (const p of all) {
  one(p.kind, 'pairs')
  if (!p.f) { one(p.kind, 'not read'); continue }
  const x = judge(p.f), i = p.f.corners.findIndex((c) => c.n === p.corner), mended = p.kind.startsWith('mended'), says = saysOf(x, '09:00')
  // the lap: said quicker or slower, and is it so
  const u = Math.abs(x.usual) >= x.usualLevel ? Math.sign(x.usual) : 0
  one(p.kind, u === 0 ? 'lap: level' : u === Math.sign(p.lap) ? 'lap: right' : 'lap: WRONG')
  // where: a corner that did not change by itself, on a track that did not either
  for (const m of x.moved) if (m.n === p.corner) one(p.kind, mended && m.s < 0 ? 'corner found' : 'corner WRONG'); else one(p.kind, p.kind.includes(',') ? 'others moved' : 'others FALSE')
  if (!x.asked || i < 0 || p.lead?.[0] !== p.corner) { one(p.kind, 'no advice there'); continue }
  one(p.kind, `did: ${x.asked.did === null ? 'cannot tell' : x.asked.did === mended ? 'right' : 'WRONG'}`)
  const c = came(x)
  one(p.kind, `came: ${c}${c === 'gain' && !mended ? ' WRONG' : ''}`)
  if (process.argv.includes('--show')) console.log(p.id, p.kind, p.fault, p.size, p.brought, JSON.stringify(says))
  if (process.argv.includes('--wrong') && x.asked.did === !mended) console.log(p.id, p.kind, p.fault, p.size, p.lead[1].slice(0, 60), x.asked, p.f.asked!.was, p.f.asked!.is)
}
for (const [k, v] of Object.entries(n)) console.log(`runs: ${k.padEnd(22)}`, Object.entries(v).sort().map(([a, b]) => `${a} ${b}`).join(', '))
const sum = (k: string, of: (g: string) => boolean = () => true): number => Object.entries(n).filter(([g]) => of(g)).reduce((t, [, v]) => t + (v[k] ?? 0), 0), kept = (g: string) => g.startsWith('kept'), mended = (g: string) => !kept(g)
const most = (got: number, limit: number, what: string) => { held++; if (got > limit) { failed++; console.error(`runs: ${what}: ${got}, at most ${limit}`) } }
is(all.length, 180, 'the pairs are all there')
most(sum('came: gain WRONG'), 0, 'the advice is said to have brought time, and the fault is still there')
most(sum('lap: WRONG'), 0, 'quicker is said slower, or the other way round')
most(sum('others FALSE'), 0, 'a corner is named that nobody drove otherwise, on a track as before')
most(sum('did: WRONG', kept), 3, 'said to be done, and is not'); most(sum('did: WRONG', mended), 0, 'said not to be done, and is')
most(69 - sum('came: gain', mended), 0, 'of 84 mended whose advice was for that corner, fewer than 69 told what it brought, by'); most(75 - sum('did: right', mended), 0, 'fewer than 75 told that they did it, by'); most(49 - sum('did: right', kept), 0, 'fewer than 49 told that they did not, by')

// what an advice asks for is known by its own words (lead.ts whyOf)
is(["You are off both pedals ~0.90 s longer on the way in than on your best lap. Brake later, and go from the brake to the throttle without a wait.", 'You are off both pedals ~0.90 s longer on the way in than on your best lap. Go from the brake to the throttle without a wait.', 'You are off both pedals here ~0.90 s longer than on your best lap.',
  'You are still on the brakes in the corner, ~1.20 s longer than on your best lap, and 13.7 km/h slower at the slowest point. Be done with the brakes sooner, and let the kart roll.', 'You are on the brakes here ~0.35 s longer than on your best lap, and 8.4 km/h slower at the slowest point. Carry more speed there.', 'Carry more apex speed (−5.0 km/h).', 'Brake later, or for less long: you are on the brakes ~0.68 s longer than on your best lap — most of it on entry.',
  'Get back on the throttle sooner (~0.60 s longer off both pedals) — most of it on exit.', 'You usually leave it 9.2 km/h slower than on your best lap. Work on the way out.', "Take your best lap's line (its apex −3.0, exit +4.0 km/h).", 'Your passes here differ a lot: the middle half of them are spread over 0.73 s.', 'Your passes here differ: the middle half of them are spread over 0.10 s.'].map(kindOf),
  ['brake', 'wait', 'none', 'roll', 'apex', 'apex', 'brake', 'throttle', 'exit', 'line', 'same', 'none'], 'which advice it was')
// the words
const line = (f: Partial<Facts>, d?: Parameters<typeof judge>[1]) => { const { lap, where, advice, came } = saysOf(judge({ best: [50, 50], laps: [50.5, 0.05, 50.5, 0.05], wide: 0.07, corners: [1, 2, 3, 4, 5].map((n) => ({ n, of: [3, 3, 0.05, 0.05, 12, 12, 0.08] })), asked: null, ...f }, d), '09:00'); return [lap, advice, came, where].filter(Boolean).join(' ') }
const at = (...ms: number[]): Facts['corners'] => ms.map((v, i) => ({ n: i + 1, of: [3, 3 + v, 0.05, 0.05, 12, 12, 0.08] })), pass = (v: object) => ({ brake: 1, coast: 0, apex: 50, out: 70, onset: 60, n: 12, ...v })
const ask = (kind: NonNullable<Facts['asked']>['kind'], s: number, v: object, i = 1): Facts['asked'] => ({ i, kind, long: [3, 3 + s, 0.05, 0.05, 12, 12, 0.08], was: pass({}), is: pass(v) })
is(line({}), 'As quick as your last run (09:00), as far as GPS can tell.', 'the same')
is(line({ best: [50, 49.6], laps: [50.5, 0.05, 50.1, 0.05], corners: at(0, -0.2, 0, 0, 0), asked: ask('brake', -0.2, { onset: 42 }) }), 'Quicker than your last run (09:00): best lap by 0.40 s, usual lap by 0.40 s. Last time Pacer said: brake later in corner 2. You did: you braked ~18 m later, and gained about 0.2 s there.', 'done, and it helped: the corner has one figure')
is(line({ best: [50, 50.2], corners: at(0, 0, 0, 0.12, 0), asked: ask('exit', -0.34, { out: 79 }) }), 'Best lap 0.20 s slower than in your last run (09:00). Your usual lap is about the same. Last time Pacer said: work on the way out of corner 2. You did: you were 9 km/h faster on the way out, and gained about 0.3 s there. The lap is no quicker for it: about as much was lost elsewhere. Elsewhere slower in corner 4 (0.12 s).', 'gained there, and lost elsewhere')
is(line({ asked: ask('exit', -0.01, { out: 70.5 }) }), 'As quick as your last run (09:00), as far as GPS can tell. Last time Pacer said: work on the way out of corner 2. Not yet: you leave it no faster, and corner 2 takes as long as before.', 'not done')
is(line({ corners: at(-0.11, -0.12, -0.11, -0.12, -0.11), laps: [50.5, 0.05, 49.9, 0.05], asked: ask('brake', -0.12, { onset: 50 }) }).split('corner 2. ')[1], 'You did: you braked ~10 m later. You gained about 0.1 s there, but as much everywhere: what it is from can\u2019t be told. Elsewhere quicker almost everywhere, most in corner 4 (0.12 s).', 'the track came to everybody')
is(line({ corners: at(0, -0.2, 0, 0, 0), asked: ask('brake', -0.2, { onset: 42 }) }, [{ conditions: 'dry', updated: 1 }, { conditions: 'wet', updated: 1 }]).split('corner 2. ')[1], 'You did: you braked ~18 m later. What came of it can\u2019t be told, for the two runs were not alike: Dry vs Wet.', 'dry then, wet now')
is(line({ laps: [50.5, 0.05, 50.1, 0.05] }), 'Usual lap 0.40 s quicker than in your last run (09:00). Your best lap is about the same. No corner alone changed by more than GPS can tell: it is a little in many places.', 'nowhere by itself')
is(line({ asked: { ...ask('line', -0.2, {})!, long: null } }).split('(09:00), as far as GPS can tell. ')[1], 'Last time Pacer said: take your best lap\'s line in corner 2. GPS can\u2019t tell whether you did.  What came of it can\u2019t be told: too few laps can be compared there.'.replace('  ', ' '), 'what cannot be measured')
console.log(failed ? `runs: ${failed} of ${held} failed` : `runs: ${held} hold`)
process.exit(failed ? 1 : 0)
