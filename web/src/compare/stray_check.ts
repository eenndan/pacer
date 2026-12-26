/// <reference types="node" />
// WEB-322: a lap that does not lie on the others is matched by distance alone, and has no corner on any page that names one (WEB-320): corner kings of a
// track, a club and friends, Progress, Goals, Recap and duels. The sample laps, and one of them bent out of its shape.   npm run check -- strays
import { registerHooks } from 'node:module'
import type { LapPost, LapTelemetry } from '../social/contracts'
import { SEED, worldInSteps } from '../social/synthetic'
import { compareMany } from './work'

// The worker, the store and the pages' own api are nothing here: the laps are handed over.
const none = 'data:text/javascript,const h = globalThis.__stray; export const api = { telemetry: async (id) => h.tele(id) }, askCompare = async (q) => h.ask(q), askAs = async (of, q) => h.ask(q), telemetryFor = async (x) => h.tele(x.key), outlineOf = async () => h.outline, outlineFor = async () => h.outline, collection = () => ({}), breath = async () => {}, reader = 0, lapsOf = 0, withOwn = 0, fits = 0, fromPost = 0, myBestBeside = 0, bestOfEach = 0, friendLaps = 0'
registerHooks({ resolve: (spec, ctx, next) => (/\/(ask|api|localApi|store|storeLaps|reader|letters)$/.test(spec) && !/synthetic/.test(ctx.parentURL ?? '') ? { url: none, shortCircuit: true } : next(spec, ctx)) })

let bad = 0
const fail = (s: string) => { bad++; console.error(`strays: ${s}`) }, same = (what: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${what}: ${JSON.stringify(a)?.slice(0, 200)}, not ${JSON.stringify(b)?.slice(0, 200)}`) }
const full = new Map<string, () => LapTelemetry>(), steps = worldInSteps(SEED, full)
let step = steps.next()
while (!step.done) step = steps.next()
const w = step.value, track = w.tracks[0]!, posts = w.posts.filter((p) => p.track.id === track.id).slice(0, 5)
// Quicker than all, and drawn by a GPS that had half of its height: the lap time is known, no place is.
const from = full.get(posts[0]!.id)!(), first = { ...posts[0]!, id: 'stray', author: { ...posts[0]!.author, id: 'stray' }, lapTimeS: posts[0]!.lapTimeS / 2 } as LapPost
const bent: LapTelemetry = { ...from, t: from.t.map((t) => t / 2), y: from.y.map((y) => y / 3) }, tele = (id: string): LapTelemetry => (id === 'stray' ? bent : full.get(id)!())
Object.assign(globalThis, { __stray: { tele, ask: compareMany, outline: track.outline } })

const { timesOf } = await import('../community/api/corners'), { kingsAt } = await import('../friends/group'), { cutsOf, deciderOf, faceOf } = await import('../duels/faceOff')
const { lostIn, partsFound } = await import('../social/strive'), { comparedOf } = await import('../social/learn')
const pair = (a: string, b: string) => compareMany({ laps: [tele(a), tele(b)], ref: 0, outline: track.outline })
if (pair(posts[0]!.id, 'stray').laps[1]!.real) fail('the bent lap is matched by place: this check says nothing')

// A track's corners, and a club's: without it, and to the millisecond what they are when it was never there.
const plain = await timesOf(track, posts, 'x'), with_ = await timesOf(track, [posts[0]!, first, ...posts.slice(1)], 'x')
if (!plain.ms.length || plain.laps.length !== posts.length) fail('the sample laps have no corners')
same('whose corners', with_.laps.map((p) => p.id), posts.map((p) => p.id))
same('their times', with_.ms, plain.ms)
same('their limits', with_.level, plain.level)
const led = await timesOf(track, [first, ...posts], 'x')   // as the record it would hold every corner, and leave the others none
same('whose corners, the record a stray', [led.laps.map((p) => p.id), led.ms], [posts.map((p) => p.id), plain.ms])
same('two that do not match', (await timesOf(track, [first, posts[0]!], 'x')).ms, [])
// Among friends: the places are those of the laps that were handed over.
const slot = (p: LapPost) => ({ key: p.id, post: p, tele: null }), kings = (await kingsAt(posts.map(slot))).map((k) => k.by), mixed = (await kingsAt([slot(first), ...posts.map(slot)])).map((k) => k.by)
if (!kings.length) fail('no kings among friends')
same('kings among friends', mixed, kings.map((by) => by.map((i) => i + 1)))
same('kings of two that do not match', await kingsAt([slot(first), slot(posts[0]!)]), [])
// Duels and Recap read the same cuts.
const good = await faceOf(tele(posts[0]!.id), tele(posts.at(-1)!.id), track.outline), off = await faceOf(tele(posts[0]!.id), bent, track.outline)
if (!cutsOf(good.answer).length) fail('two sample laps have no cuts')
same('the cuts of a duel', [cutsOf(off.answer), deciderOf(cutsOf(off.answer), 1)], [[], null])
// Progress and Goals: the lap time alone.
const laid = (a: string, b: string) => { const q = pair(a, b); return { compared: comparedOf(q, 1).compared, b: q.laps[1]! } }, lone = laid(posts[0]!.id, 'stray'), two = laid(posts.at(-1)!.id, posts[0]!.id)
same('Progress', partsFound(lone), [{ name: 'All of the lap', ms: lone.compared.lapMs }])
same('Goals', lostIn(lone), null)
if (!lostIn(two) || partsFound(two).length < 2) fail('two sample laps have no parts')
if (bad) process.exit(1)
console.log(`strays: ${plain.corners.length} corners, ${posts.length} laps and one that lies on none of them`)
