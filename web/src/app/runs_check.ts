// SRV-103: `npm run check -- runs`: what is said of a run beside the run before it, on 180 made-up pairs of one day whose truth is known (scripts/faults/make_day.py): a fault kept or mended,
// on a track that is as before, quicker or slower everywhere. The limits are what was counted, so that it gets no worse; they are no promise for a real driver.
import { readFileSync } from 'node:fs'
import { alike, came, daysBefore, factsOf, type Facts, judge, kindOf, kindSaid, rained, runsBefore, saysOf } from './runs'
import { didSays } from './onBest'

let failed = 0, held = 0
const is = (got: unknown, want: unknown, what: string) => { held++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`runs: ${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`) } }
interface Pair { id: string; kind: string; fault: number; size: number; corner: number | null; lap: number; brought: number; lead: [number, string] | null; f: Facts | null }
const all = JSON.parse(readFileSync(new URL('../../scripts/faults/pairs.json', import.meta.url), 'utf8')) as Pair[]
const n: Record<string, Record<string, number>> = {}, one = (g: string, k: string) => { (n[g] ??= {})[k] = (n[g]![k] ?? 0) + 1 }
for (const p of all) {
  one(p.kind, 'pairs')
  if (!p.f) { one(p.kind, 'not read'); continue }
  const x = judge(p.f), i = p.f.corners.findIndex((c) => c.n === p.corner), mended = p.kind.startsWith('mended'), says = saysOf(x, '09:00', true)
  // the lap: said quicker or slower, and is it so
  const u = Math.abs(x.usual!) >= x.usualLevel ? Math.sign(x.usual!) : 0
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
most(69 - sum('came: gain', mended), 0, 'of 84 mended whose advice was for that corner, fewer than 69 told what it brought, by'); most(74 - sum('did: right', mended), 0, 'fewer than 74 told that they did it, by'); most(49 - sum('did: right', kept), 0, 'fewer than 49 told that they did not, by')

// what an advice asks for is known by its own words (lead.ts whyOf)
is(["You are off both pedals ~0.90 s longer on the way in than on your best lap. Brake later, and go from the brake to the throttle without a wait.", 'You are off both pedals ~0.90 s longer on the way in than on your best lap. Go from the brake to the throttle without a wait.', 'You are off both pedals here ~0.90 s longer than on your best lap.',
  'You are still on the brakes in the corner, ~1.20 s longer than on your best lap, and 13.7 km/h slower at the slowest point. Be done with the brakes sooner, and let the kart roll.', 'You are on the brakes here ~0.35 s longer than on your best lap, and 8.4 km/h slower at the slowest point. Carry more speed there.', 'Carry 5 km/h more at the slowest point.', 'Brake later, or for less long: you are on the brakes ~0.68 s longer than on your best lap — most of it on entry.',
  'Get back on the throttle sooner (~0.60 s longer off both pedals) — most of it on exit.', 'You usually leave it 9.2 km/h slower than on your best lap. Work on the way out.', "Take your best lap's line (its apex −3.0, exit +4.0 km/h).", 'Your passes here differ a lot: the middle half of them are spread over 0.73 s.', 'Your passes here differ: the middle half of them are spread over 0.10 s.'].map(kindOf),
  ['brake', 'wait', 'none', 'roll', 'apex', 'apex', 'brake', 'throttle', 'exit', 'line', 'same', 'none'], 'which advice it was')
// the words
const at = (...ms: number[]): Facts['corners'] => ms.map((v, i) => ({ n: i + 1, of: [3, 3 + v, 0.05, 0.05, 12, 12, 0.08] })), pass = (v: object) => ({ brake: 1, coast: 0, apex: 50, out: 70, onset: 60, n: 12, ...v })
const line = (f: Partial<Facts>, d?: Parameters<typeof judge>[1], told = true) => { const { lap, where, advice, came } = saysOf(judge({ best: [50, 50], laps: [50.5, 0.05, 50.5, 0.05], clean: [12, 12], wide: 0.07, corners: at(0, 0, 0, 0, 0), asked: null, ...f }, d), '09:00', told); return [lap, advice, came, where].filter(Boolean).join(' ') }
const ask = (kind: NonNullable<Facts['asked']>['kind'], s: number, v: object, i = 1): Facts['asked'] => ({ i, kind, long: [3, 3 + s, 0.05, 0.05, 12, 12, 0.08], was: pass({}), is: pass(v) }), after = (t: string): string => t.split('corner 2. ')[1] ?? t
const helped: Partial<Facts> = { best: [50, 49.6], laps: [50.5, 0.05, 50.1, 0.05], corners: at(0, -0.2, 0, 0, 0), asked: ask('brake', -0.2, { onset: 42 }) }
is(line({}), 'As quick as the run before (09:00), as far as GPS can tell.', 'the same')
is(line(helped), 'Quicker than the run before (09:00): best lap by 0.40 s, usual lap by 0.40 s. Last time Pacer said: brake later in corner 2. You did: you braked ~18 m later, and gained about 0.2 s there.', 'done, and it helped: the corner has one figure')
is(line(helped, undefined, false).split('usual lap by 0.40 s. ')[1], 'In the run before, corner 2 cost you most. This time you braked ~18 m later, and gained about 0.2 s there.', 'of files opened in the evening nobody had been told anything')
is(line({ best: [50, 50.2], corners: at(0, 0, 0, 0.12, 0), asked: ask('exit', -0.34, { out: 79 }) }), 'Best lap 0.20 s slower than in the run before (09:00). Your usual lap is about the same. Last time Pacer said: work on the way out of corner 2. You did: you were 9 km/h quicker on the way out, and gained about 0.3 s there. About as much was lost again elsewhere: tyres and track change over a day. Keep corner 2 like this. Elsewhere slower in corner 4 (0.12 s).', 'gained there, and lost elsewhere')
is(after(line({ asked: ask('exit', -0.01, { out: 70.5 }) })), 'Not yet: you leave it no quicker, and corner 2 takes as long as before.', 'not done')
is(after(line({ corners: at(-0.11, -0.12, -0.11, -0.12, -0.11), laps: [50.5, 0.05, 49.9, 0.05], asked: ask('brake', -0.12, { onset: 50 }) })), 'You did: you braked ~10 m later. You gained about 0.1 s there, but you are quicker elsewhere too: how much is from this can\u2019t be told. Elsewhere quicker almost everywhere, most in corner 4 (0.12 s).', 'the track came to everybody')
is(after(line({ corners: at(-0.11, -0.12, -0.11, -0.12, -0.11), laps: [50.5, 0.05, 49.9, 0.05], asked: ask('none', -0.12, {}) }, undefined, false).split('most. ')[1]!), 'This time you gained about 0.1 s there, but you are quicker elsewhere too: how much is from this can\u2019t be told. Elsewhere quicker almost everywhere, most in corner 4 (0.12 s).', 'and where the advice was none, too')
for (const f of [helped, { ...helped, asked: null }]) is([line(f, [{ conditions: 'dry', updated: 1 }, { conditions: 'wet', updated: 1 }]), saysOf(judge({ laps: null, clean: [3, 3], wide: 0.07, best: [50, 49], corners: [], asked: null, ...f } as Facts, [{ kart_no: '7', updated: 1 }, { kart_no: '9', updated: 1 }]), '09:00', true).tone],
  ['Quicker than the run before (09:00): best lap by 0.40 s, usual lap by 0.40 s. The two runs were not alike (Dry vs Wet), so what is from your driving can\u2019t be told.', 'even'], 'dry then, wet now, with an advice and without')
is(line({ laps: [50.5, 0.05, 50.1, 0.05] }), 'Usual lap 0.40 s quicker than in the run before (09:00). Your best lap is about the same. No corner alone changed by more than GPS can tell: it is a little in many places.', 'nowhere by itself')
is(after(line({ asked: { ...ask('line', -0.2, {})!, long: null } })), 'GPS can\u2019t tell whether you did. What came of it can\u2019t be told: too few laps can be compared there.', 'what cannot be measured')
is([line({ laps: null, best: [50, 49.8] }), line({ laps: null })], ['Best lap 0.20 s quicker than in the run before (09:00). Too few laps to say more.', 'Best lap as quick as in the run before (09:00), as far as GPS can tell. Too few laps to say more.'], 'three laps')
is(line({ laps: [50.5, 0.1, 50.1, 0.1], clean: [5, 5] }), 'As quick as the run before (09:00), as far as GPS can tell.', 'what twelve laps would tell five do not')
is(line({ corners: at(0, -0.2, -0.3, 0, 0).map((c, i) => ({ ...c, n: [1, 2, 2, 3, null][i]! })) }), 'As quick as the run before (09:00), as far as GPS can tell. Quicker in corner 2 (0.30 s).', 'two corners that are one now, and one that is none')
is(line({ corners: at(-0.12, -0.12, -0.12, -0.12, 0.3, 0.3, 0.3) }).split('tell. ')[1], 'Quicker in corners 1 (0.12 s), 2 (0.12 s), 3 (0.12 s) and 1 more, slower in corners 5 (0.30 s), 6 (0.30 s) and 7 (0.30 s).', 'more of them quicker is not everywhere')
is(after(line({ laps: [50.5, 0.15, 50.45, 0.15], corners: at(0, -0.2, 0, 0, 0), asked: ask('brake', -0.2, { onset: 42 }) })), 'You did: you braked ~18 m later, and gained about 0.2 s there. The rest of the lap was probably slower, a little in many places: tyres and track change over a day. Keep corner 2 like this.', 'a loss elsewhere that GPS cannot tell is not claimed as one')
is(line({ corners: at(0, 0, 0.3, 0, 0).map((c, i) => ({ ...c, n: [1, 2, 2, 3, 4][i]! })), asked: ask('brake', 0, { onset: 42 }) }).split('tell. ')[1], 'Slower in corner 2 (0.30 s).', 'the corner of the advice is one with the next now')
is(after(line({ corners: at(-0.04, -0.1, -0.04, -0.04, -0.04), asked: ask('brake', -0.1, { onset: 50 }) })), 'You did: you braked ~10 m later. You gained about 0.1 s there, but how much of it is from this can\u2019t be told.', 'elsewhere nothing that GPS can tell')
// the run before
const hour = 3_600_000, run = (wall: number | undefined, s = 600, cached = true) => ({ wall, cached, lapTimes: [s] }), day = (ms: number) => String(Math.floor(ms / (24 * hour)))
is(runsBefore([run(9 * hour), run(11 * hour), run(13 * hour), run(12 * hour - 700_000), run(-2 * hour), run(undefined), run(10 * hour, 600, false)], 12 * hour, day).map((r) => r.wall / hour), [11, 9], 'the last that had ended two minutes before; no later one, no other day\u2019s, none without a clock or its laps')
is(daysBefore([run(9 * hour), run(-2 * hour), run(-30 * hour), run(undefined), run(-5 * hour, 600, false), run(40 * hour)], 12 * hour, day).map((r) => r.wall / hour), [-2, -30], 'the last time on another day (SRV-100)')
{ const { lap, advice, came, where } = saysOf(judge({ ...helped, clean: [12, 12], wide: 0.07 } as Facts), '27 Dec', false, true)
  is([lap, advice, came, where], ['Quicker than last time here (27 Dec): best lap by 0.40 s, usual lap by 0.40 s.', 'Last time, corner 2 cost you most.', 'This time you braked ~18 m later, and gained about 0.2 s there.', ''], 'beside another day') }
is(saysOf(judge({ best: [50, 50], laps: [50.5, 0.05, 50.5, 0.05], clean: [12, 12], wide: 0.07, corners: at(0, 0, 0), asked: null } as Facts), '27 Dec', false, true).lap, 'As quick as last time here (27 Dec), as far as GPS can tell.', 'the same on another day')
// the weather, and a coach's words (SRV-97.24)
{ const d = (id: string, conditions?: 'dry' | 'wet') => ({ id, ...(conditions ? { diary: { conditions, updated: 0 } } : {}) }), all = [d('15', 'wet'), d('8'), d('1', 'dry')], ids = (x: { id: string }[]) => x.map((r) => r.id).join()
  is([ids(alike(all, null)), ids(alike(all, { conditions: 'wet', updated: 0 })), ids(alike(all, { conditions: 'dry', updated: 0 }))], ['8,1,15', '15,8,1', '8,1,15'], 'a day of the same weather first, and what nobody wrote down was dry')
  const f = (best: [number, number], laps: Facts['laps'] = null) => rained({ best, laps } as Facts)
  is([f([45.8, 48.3]), f([45.8, 48.3], [46, .1, 48.8, .1]), f([45.8, 48.3], [46, .1, 46.2, .1]), f([45.8, 46.9]), f([48.3, 45.8])], [true, true, false, false, false], 'much slower, best and usual lap, is asked about; a slow day and a quicker one are not')
  is(['Stay on C4. Later braking works: off the brake sooner', 'Go 3 m later first. You brake 19 m before the apex, I brake later', 'Let it roll, 58 km/h at the slowest point', 'On the throttle by the kerb', 'Look up at the exit', 'Brake sooner in the wet', 'Brake a bit earlier, apex later', 'Don’t brake later here', 'Do not carry more speed in', 'Off the throttle sooner', 'Later on the brake, and off the brake sooner'].map(kindSaid), ['brake', 'brake', 'apex', 'throttle', 'none', 'none', 'none', 'none', 'none', 'none', 'brake'], 'what a coach asked for, by their words') }
// what the best lap did otherwise in a corner (onBest.ts): as it was, and as something to do; nothing where it is the same drive
is([didSays({ later: 12, apex: 8, out: 4 }, 5), didSays({ later: 1, apex: 0.5, out: 5 }, 5)?.[0], didSays({ later: 1, apex: 4, out: 11 }, 5)?.[1], didSays({ later: -9, apex: 4, out: 4 }, 5)?.[1], didSays({ later: 2, apex: 2, out: 4 }, 5), didSays({ later: 1, apex: 1, out: 2 }, 5)],
  [['On lap 5 you braked ~12 m later and were 8 km/h quicker at the slowest point. Do that every lap.', 'Brake ~12 m later and carry 8 km/h more at the slowest point, as on your best lap'], 'On lap 5 you left it 5 km/h quicker, with no more speed at the slowest point: be on the throttle sooner, as you were there.', 'Be on the throttle sooner: 11 km/h more on the way out, as on your best lap', 'Carry 4 km/h more at the slowest point, as on your best lap', null, null], 'the best lap in a corner')
{ // Read whole: the committed recording beside itself. Three laps: no more than the best is said.
  const { analyzeDetailed } = await import('../analysis/index'), { groupRecordings, readRecording } = await import('../demux/index'), { loadCore } = await import('../core/index'), dir = new URL('../demux/fixtures/', import.meta.url)
  const files = ['GX019001.MP4', 'GX029001.MP4'].map((n) => ({ file: new File([readFileSync(new URL(n, dir))], n), name: n })), core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
  const { session: s } = analyzeDetailed(await readRecording(groupRecordings(files)[0]!, undefined, { imu: true }), core, { key: 'k', name: 'n', bytes: 1 }), f = await factsOf(s, s, null)
  is(f && [f.laps, f.best[1] - f.best[0], f.corners.map((c) => c.n), f.corners.every((c) => !c.of || c.of[0] === c.of[1])], [null, 0, s.corners!.list.map((c) => c.n), true], 'a recording beside itself')
  const xs = Float64Array.from(s.x).sort(), mid = xs[xs.length >> 1]!, four = { ...s, laps: [0, 1, 2, 3].flatMap((k) => s.laps.map((l) => ({ ...l, n: l.n + 10 * k }))) }, aside = { ...four, y: s.y.map((v, i) => v + 12 * Math.exp(-(((s.x[i]! - mid) / 25) ** 2))) }
  is([!!(await factsOf(four, four, null)), await factsOf(four, aside, null)], [true, null], 'one that went another way for a while is another layout')
}
console.log(failed ? `runs: ${failed} of ${held} failed` : `runs: ${held} hold`)
process.exit(failed ? 1 : 0)
