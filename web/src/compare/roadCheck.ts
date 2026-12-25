// Whether a corner is on the same road in two sessions (WEB-326, sameRoad.ts), against laps whose truth is known: on one track, by GPS as poor as a real
// recording's and by drivers of quite another pace, how many corners have no figure and how far off the others are; on another layout, how many changes
// are told that the road made. npm run check -- road is a cut of it (WEB-328), under 10 s: every kind of case, a third of the edits, each under one
// sky. Run by itself with --all: every edit under every sky, and beside it the rule before, no figure where the middle laps' lengths are over 2 % apart; with --seed n, other drivers.
import { readFileSync } from 'node:fs'
import { type Outcome, verdict } from '../analysis/focus'
import { interp } from '../analysis/lag'
import { loadCore } from '../core/index'
import { telemetryOfLap } from '../social/fromSession'
import { type Layout, backwards, chicane, elsewhere, esses, moved, sooner } from './layouts'
import { type Rec, changes, ctxOf, picksOf, quantile, recordingOf, since } from './partTruth'
import { classes, levelBetween, placed, usual } from './sameEdges'
import { type Circuit, type Driver, type Receiver, TRACKS, circuitOf, driveOf, placeAt, timeAt } from './truth'

const ALL = process.argv.includes('--all'), SEED = process.argv.includes('--seed') ? Number(process.argv[process.argv.indexOf('--seed') + 1]) : 0, OLD = 0.02
/** A change of this much that the road alone makes. The least step that is told is 0.08 s. */
const MADE_S = 0.08
const gps = (noise: number, driftS = 90): Receiver => ({ gps: 'GPS9', noise, driftS, lagS: 0.46 })
/** Of the earlier session and of the later one, and laps in each. */
const SKIES: Record<string, readonly [Receiver, Receiver, number]> = {
  'good': [gps(1.9), gps(1.9), 8], 'middling': [gps(4), gps(4), 8], 'GPS5': [{ ...gps(1.9), gps: 'GPS5' }, { ...gps(1.9), gps: 'GPS5' }, 8], 'poorest': [gps(14), gps(14), 20], 'poorest, drifting': [gps(14, 25), gps(14, 25), 20],
  'one poor, one poorest': [gps(8, 40), gps(18, 40), 20], 'the same, 7 laps': [gps(8, 40), gps(16, 40), 7],
}
const DRIVERS: Record<string, Partial<Driver>> = { alike: {}, '8 % quicker': { pace: 1.08 }, '7 % slower': { pace: 0.93 }, 'brakes harder': { brake: 1.2 }, 'another line': { pace: 1.06, brake: 1.2, swingM: 2.5, lineM: 1.5 } }
/** Where there is room for a chicane, and the corners that can come sooner: from, to, and their straights' length; and half a lap. */
const PLACES: Record<keyof typeof TRACKS, { straight: number[]; corner: [number, number, number][]; half: [number, number] }> = {
  club: { straight: [262, 380, 420, 520, 625, 660, 755, 865], corner: [[715, 751, 50], [566, 604, 40], [225, 260, 35]], half: [346, 822] },
  fast: { straight: [348, 480, 540, 680, 725, 820], corner: [[774, 813, 45], [391, 455, 40], [865, 902, 45]], half: [455, 902] },
  tight: { straight: [292, 325, 400, 440, 510], corner: [[362, 397, 60]], half: [221, 507] },
}
const KINDS = ['a chicane', 'esses', 'a corner 8 m or more sooner or later', 'a corner 4 or 6 m sooner or later', 'half a lap shared', 'the other way round'] as const
function layouts(c: Circuit, { straight, corner, half }: (typeof PLACES)['club']): [(typeof KINDS)[number], Layout][] {
  const every = <T,>(v: T[]) => (ALL ? v : v.filter((_, i) => i % 3 === SEED % 3))
  return [...every(straight.flatMap((s) => ([[40, 4], [40, 7], [45, 10], [45, 14]] as const).map(([w, by]) => ['a chicane', () => chicane(c, s, w, by)] as const))), ...every(straight.flatMap((s) => [4, 7].map((by) => ['esses', () => esses(c, s, 45, by)] as const))),
    ...every(corner.flatMap(([a, b, l]) => [8, 10, 15, 25, -10, -20].map((by) => [KINDS[2], () => sooner(c, a, b, by, l)] as const))), ...every(corner.flatMap(([a, b, l]) => [4, 6, -6].map((by) => [KINDS[3], () => sooner(c, a, b, by, l)] as const))),
    ...[0.7, 1.2, 2].map((k) => ['half a lap shared', () => elsewhere(c, half[0], half[1], k)] as const), ['the other way round', () => backwards(c)] as const].map(([k, f]) => [k, f()])
}
let failed = 0
/** One for each few recordings: it keeps all that it was given. */
const fresh = () => loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
const fail = (s: string) => { failed++; console.error(`road: ${s}`) }
const middle = (r: Rec) => quantile(r.s.laps.flatMap((l) => (l.valid && l.clean ? [l.distanceM] : [])), 0.5), clean = (r: Rec) => r.s.laps.filter((l) => l.valid && l.clean).length
const long = (a: Rec, b: Rec) => Math.abs(middle(b) / middle(a) - 1) > OLD, told = (o: Outcome | undefined) => o?.kind === 'improved' || o?.kind === 'slower'

interface Tally { of: number; none: number; road: number; err: number[]; still: number; asked: number }
const blank = (): Tally => ({ of: 0, none: 0, road: 0, err: [], still: 0, asked: 0 }), ms = (v: number[]) => [0.5, 0.9, 1].map((q) => (v.length ? (1000 * quantile(v, q)).toFixed(0) : '-')).join(' / ')
async function oneTrack(): Promise<void> {
  // The earlier session is the same one whoever drives the later.
  const first = new Map<string, Rec>()
  for (const [sky, [r1, r2, laps]] of Object.entries(SKIES)) for (const [who, as] of Object.entries(DRIVERS)) {
    if (who === 'alike') first.clear()
    // With --all alone: a driver of another pace by a poor sky, which is shown and not held, and two skies that lie between others.
    if (!ALL && (who !== 'alike' ? sky !== 'good' : sky === 'middling' || sky === 'poorest')) continue
    const was = blank(), now = blank(), apart: number[] = [], core = await fresh()
    for (const [track, legs] of Object.entries(TRACKS)) for (let k = 0; k < (ALL ? (who === 'alike' ? 16 : 4) : who === 'alike' ? 2 : 1); k++) {
      const c = circuitOf(legs), seed = SEED * 10_000 + 1000 * k, key = `${track} ${k}`, a = first.get(key) ?? recordingOf(core, c, seed + 21, r1, laps), b = recordingOf(core, c, seed + 22, r2, laps, 0, as), { all } = await changes(a, b), far = long(a, b)
      first.set(key, a)
      apart.push(Math.abs(middle(b) / middle(a) - 1))
      // Whatever else refuses it (an edge not found, too few laps, a corner that was not picked out) does so by both rules.
      for (const x of all) { const other = x.edges === null || (x.o.delta === null && x.o.detail !== 'road'); for (const [t, road] of [[was, far], [now, x.o.detail === 'road']] as const) { t.of++; if (other || road) { t.none++; if (!other) t.road++; continue } t.err.push(Math.abs(x.edges! - x.truth)); t.asked++; if (x.says(0, levelBetween(x.kind))) t.still++ } }
    }
    const say = (t: Tally) => `${t.none} (${t.road} for it); off by ${ms(t.err)} ms; unchanged but told ${t.still} of ${t.asked}`
    console.log(`road: one track, ${sky}, ${who}: middle laps ${apart.map((v) => 100 * v).sort((p, q) => p - q)[apart.length >> 1]!.toFixed(1)}, at most ${(100 * Math.max(...apart)).toFixed(1)} % apart; of ${now.of} corners without a figure, by the length: ${say(was)}; by the road: ${say(now)}`)
    // Drivers far apart in pace or line may be refused by a poor sky, and their usual passes vary more: that is shown and not held.
    if ((who === 'alike' || sky === 'good') && now.road > (laps < 8 ? 0.4 : sky.startsWith('poorest') || sky.startsWith('one') ? 0.25 : 0.12) * now.of) fail(`${sky}, ${who}: ${now.road} of ${now.of} corners of one road are refused as of two`)
    if (who === 'alike' && now.still > 0.05 * now.asked + 1) fail(`${sky}, ${who}: ${now.still} of ${now.asked} unchanged corners are told`)
  }
}
/** The start line put elsewhere on one road: within 10 m a corner is timed as ever, as its edges are places; further on there is no figure. */
async function lineMoved(): Promise<void> {
  for (const [sky, [r1, r2, laps]] of Object.entries(SKIES)) {
    if (!ALL && sky !== 'one poor, one poorest') continue
    const own = await fresh(), before = Object.values(TRACKS).map((legs) => { const c = circuitOf(legs); return [c, recordingOf(own, c, SEED * 10_000 + 41, r1, laps)] as const })
    for (const m of ALL ? [8, 20, 40] : [8, 20]) {
      const t = blank(), core = await fresh()
      let wrong = 0
      for (const [c, a] of before) for (const by of [m, -m]) {
        const { all } = await changes(a, recordingOf(core, c, SEED * 10_000 + 42, r2, laps, by))
        for (const x of all) { t.of++; if (x.o.delta === null) t.none++; else { t.err.push(Math.abs(x.o.delta - x.truth)); if (told(x.o) && x.o.delta * x.truth <= 0) wrong++ } }
      }
      console.log(`road: the start line ${m} m on or back, ${sky}: ${t.none} of ${t.of} corners without a figure; off by ${ms(t.err)} ms; told the wrong way ${wrong}`)
      if (wrong) fail(`a start line moved by ${m} m, ${sky}: ${wrong} corners are told the wrong way`)
    }
  }
}
const IDEAL: Driver = { pace: 1, brake: 1, lineM: 0, swingM: 0, wobble: 0 }
/** What the road alone changes in each corner picked in `a`: one driver, the same on both; s. */
function made(a: Rec, from: Circuit, to: Circuit, at: (s: number) => number): number[] {
  const l = a.s.laps.find((x) => x.n === a.s.corners!.refLapN)!, best = telemetryOfLap(a.s, l)!, n = best.t.length - 1, lap = Math.round((placeAt(a.drive, l.startT) - 170) / from.length) * from.length, [p, q] = [from, to].map((c) => driveOf(c, 1, IDEAL, 2)) as [ReturnType<typeof driveOf>, ReturnType<typeof driveOf>]
  const place = (f: number) => placeAt(a.drive, l.startT + interp([f * n], Float64Array.from(best.t.keys()), Float64Array.from(best.t))[0]!) - lap
  return picksOf(a).map(({ enter, exit }) => { const [s, e] = [place(enter), place(exit)]; return timeAt(q, at(e) + to.length) - timeAt(q, at(s) + to.length) - timeAt(p, e + from.length) + timeAt(p, s + from.length) })
}
/** What the rule before told of each corner. */
function byLength(then: Rec, now: Rec, items: ReturnType<typeof picksOf>): (Outcome | undefined)[] {
  const at = placed(then.s, now.s, items), u = usual(then.s, now.s, items), what = classes(then.s, now.s), far = long(then, now)
  return items.map((i, k) => { const p = at[k]!, v = u[k]!; return far || typeof p === 'string' || !v.then || !v.now ? undefined : verdict([{ ...i, ...v.then }], ctxOf(now.s, 1), [v.now], { rec0: { conditions: 'dry' } as never, rec1: { conditions: 'dry' } as never }, '2026-03-01', true, [{ levelS: levelBetween(what([i.enter, i.exit], p)) }]).outcomes[0] })
}
async function anotherLayout(): Promise<void> {
  const out = new Map(KINDS.map((k) => [k, { pairs: 0, of: 0, made: 0, was: 0, now: 0, same: 0, wasSame: 0, nowSame: 0 }]))
  const skies = Object.entries(SKIES).filter(([sky]) => ALL || sky === 'good' || sky === 'one poor, one poorest')
  for (const [nth, [, [r1, r2, many]]] of skies.entries()) {
    const laps = ALL ? many : Math.min(many, 12)
    for (const [name, legs] of Object.entries(TRACKS)) {
      let core = await fresh()
      const c = moved(circuitOf(legs), (_, p) => p).circuit, seed = SEED * 10_000, a = recordingOf(core, c, seed + 31, r1, laps)
      let turn = 0, edit = 0
      for (const [kind, l] of layouts(c, PLACES[name as keyof typeof PLACES])) {
        // Without --all one edit goes under the one sky and the next under the other, so that none is left out.
        if (++edit % 2 !== nth % 2 && !ALL) continue
        if (edit % 10 < 2) core = await fresh()
        const b = recordingOf(core, l.circuit, seed + 32, r2, laps), t = out.get(kind)!, inverse = (s: number) => { const w = Math.floor(s / l.circuit.length); let lo = 0, hi = c.length; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (l.to(m) < s - w * l.circuit.length) lo = m; else hi = m } return w * c.length + lo }
        // The layout is changed after the first session, or changed back.
        for (const back of ALL ? [false, true] : [turn++ % 2 === 1]) {
          const [then, now] = back ? [b, a] : [a, b]
          if (!then.s.corners || !now.s.corners || clean(then) < 3) continue
          const items = picksOf(then), by = kind === 'the other way round' ? items.map(() => Infinity) : back ? made(b, l.circuit, c, inverse) : made(a, c, l.circuit, l.to), o = await since(then, now, items), was = ALL ? byLength(then, now, items) : []
          t.pairs++
          items.forEach((_, k) => {
            const is = Math.abs(by[k]!) >= MADE_S, old = was[k]
            t.of++
            if (is) { t.made++; t.was += Number(told(old)); t.now += Number(told(o[k])) }
            else if (Math.abs(by[k]!) < 0.02) { t.same++; t.wasSame += Number(!old || old.delta === null); t.nowSame += Number(o[k]!.delta === null) }
          })
        }
      }
    }
  }
  for (const [kind, t] of out) {
    console.log(`road: ${kind}: ${t.pairs} pairs of sessions, ${t.of} corners; ${t.made} changed by the road itself, of them told as gained or lost${ALL ? ` by the length ${t.was}, by the road` : ''} ${t.now}; ${t.same} not changed, without a figure${ALL ? ` by the length ${t.wasSame}, by the road` : ''} ${t.nowSame}`)
    if (t.now > (kind === KINDS[3] ? 0.5 : kind === KINDS[2] ? 0.03 : 0) * t.made) fail(`${kind}: ${t.now} of ${t.made} changes that the road made are told as gained or lost`)
  }
}

oneTrack().then(lineMoved).then(anotherLayout).then(() => { if (failed) process.exit(1) }, (e: unknown) => { console.error(e); process.exit(1) })
