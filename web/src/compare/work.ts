// Two to four laps through every corner and every way between (WEB-205): one answer for every page that sets laps side by side.
// Pure, no DOM; compare/check.ts holds it. It runs in a worker (compare.worker.ts), and is
// imported by nothing on the page.
//
// Each lap is matched to the track by corner (align.ts), and measured on its own samples there: the times, the speeds, the
// brake points. What a corner is, its speeds and where a lap brakes for it are the analysis app's own.

import { BRAKE_MATCH_LEAD_M, brakeOnsetRows } from '../analysis/brakePoints'
import { type LapChannels, cornerWindows, lapChannels, projectOnLap, sessionTheta } from '../analysis/channels'
import { type Alignment, type CornerAnalysis, type LapArrays, type Trace, analyzeCorners, lapCornerStats } from '../analysis/corners'
import type { LapTelemetry, LapTrace, Track } from '../social/contracts'
import { interp } from '../analysis/lag'
import { atFraction, fractionAt } from '../social/maths'
import { driftless, lineOf, matchTo, resampled, strayM, traceOf, turned, warpBetween } from './align'
import { apartBy } from './apart'
import { apartMs, asksOf, besideLine, beyond, roughLess, roughOf } from './level'
import { FELT_MS, feltMs } from './onRoad'
import { releaseM, slowingOf } from './release'
import { speedInPlace } from './steady'
import { BRAKE_M, type CompareAnswer, type CompareAsk, type CornerCard, type Part, type Span, type Spans, type Third, type Through, levelOf } from './types'

const NOWHERE: Trace = { x: new Float64Array(0), y: new Float64Array(0), d: new Float64Array(0) }
const LINE = 0

const STEPS = 800   // of an outline as it is searched: ~1.3 m on a 1 km track, as a lap's telemetry
/** The outline through its points as a smooth line (Catmull-Rom). A lap's two ends do not quite meet, and the step
 *  that joins them is a corner that is not there: the last step goes straight on instead. */
export function lineOfOutline(o: Track['outline']): Trace {
  const n = o.length, on = (a: number, b: number): [number, number] => [2 * o[a]![0] - o[b]![0], 2 * o[a]![1] - o[b]![1]]
  const p = [on(0, 1), ...o, on(n - 1, n - 2)], end: [number, number] = [2 * p[n + 1]![0] - p[n]![0], 2 * p[n + 1]![1] - p[n]![1]]
  p.push(end)
  const x = new Float64Array(STEPS + 1), y = new Float64Array(STEPS + 1), d = new Float64Array(STEPS + 1)
  for (let k = 0; k <= STEPS; k++) {
    const s = (k / STEPS) * n, i = Math.min(n - 1, Math.floor(s)), u = s - i
    const at = (c: 0 | 1) => {
      const [q, r, v, w] = [p[i]![c], p[i + 1]![c], p[i + 2]![c], p[i + 3]![c]]
      return r + 0.5 * u * (v - q + u * (2 * q - 5 * r + 4 * v - w + u * (3 * (r - v) + w - q)))
    }
    x[k] = at(0)
    y[k] = at(1)
    d[k] = k ? d[k - 1]! + Math.hypot(x[k]! - x[k - 1]!, y[k]! - y[k - 1]!) : 0
  }
  return { x, y, d }
}

/** The corners of a line; null: it has none. */
export function cornersOn(line: Trace, clocks: readonly LapArrays[] = []): CornerAnalysis | null {
  const ca = analyzeCorners(LINE, [LINE], clocks.map((_, i) => i + 1), (id) => (id === LINE ? line : NOWHERE), (id) => clocks[id - 1]!)
  return ca?.list.length ? ca : null
}

const GAP_S = 0.35        // analysis/laps.ts GAP_TIME_S: what the app calls a dropout inside a lap
const LINE_M = 0.1, CLOCK_S = 0.0015, SPEED_MS = 0.011   // what the trace's rounding does to a straight line
const RUN = 5           // of the samples: fewer lie on a line by chance, in a hairpin
const SPEED_STEP = 0.08, TURN = 0.35                      // 8 %, 20°; half of it where the gap is LONG_S or more
const LONG_S = 0.8
/** Where the GPS was away: between two fixes a shared lap runs straight, by even steps of its clock, whatever its speed
 *  does. For longer than GAP_S, while the speed changes or the line turns by its two ends, no kart drives like that. (Steady
 *  on a straight one could, and there nothing is lost by the gap.) As parts of the lap. */
export function holesOf(l: LapTrace): Span[] {
  const { t, x, y, speed } = l, last = t.length - 1, out: Span[] = []
  const even = (v: number[], i: number, j: number, by: number) => {
    for (let k = i + 1; k < j; k++) if (Math.abs(v[k]! - v[i]! - ((v[j]! - v[i]!) * (k - i)) / (j - i)) > by) return false
    return true
  }
  const head = (i: number, j: number) => Math.atan2(y[j]! - y[i]!, x[j]! - x[i]!)
  const bend = (p: number, q: number) => Math.abs(Math.atan2(Math.sin(p - q), Math.cos(p - q)))
  for (let i = 0; i < last;) {
    let j = i + 1
    while (j < last && even(t, i, j + 1, CLOCK_S) && even(x, i, j + 1, LINE_M) && even(y, i, j + 1, LINE_M) && even(speed, i, j + 1, SPEED_MS)) j++
    if (j - i >= RUN && t[j]! - t[i]! > GAP_S) {
      const h = head(i, j), before = i >= 3 ? bend(h, head(i - 3, i)) : 0, after = j + 3 <= last ? bend(head(j, j + 3), h) : 0, k = t[j]! - t[i]! > LONG_S ? 0.5 : 1
      if (Math.abs(speed[j]! - speed[i]!) > k * SPEED_STEP * Math.min(speed[i]!, speed[j]!) || before + after > k * TURN) out.push([i / last, j / last])
      i = j
    } else i++
  }
  return out
}

/** The parts' names, in the track's order. */
const nameOf = (corners: readonly number[], k: number): string => {
  const i = k >> 1, c = (j: number) => `C${corners[j]}`
  return k % 2 ? c(i) : `${i ? c(i - 1) : 'Line'} to ${i < corners.length ? c(i) : 'line'}`
}

/** The corners, the line they are on in metres, and where each lap is on it: null, at the same fraction. */
interface Frame { total: number; list: CornerAnalysis['list']; on: Alignment[]; real: boolean[]; /** Two places a corner that cut it in three, metres of each lap. */ cuts: (number[] | null)[]; /** The laps as they were laid: with the drift of GPS, or without it. */ laps: LapTelemetry[] }
/** A corner in three, of equal length on the line. */
const cutsOf = (list: CornerAnalysis['list']) => list.flatMap((c) => [1, 2].map((k) => c.enter + (k * (c.exit - c.enter)) / 3))

function frameOf({ laps, ref, outline, one }: CompareAsk): Frame | null {
  const first = laps[ref]!, less = laps.map(driftless), drifted = less.some((l, i) => l !== laps[i])
  // The track's outline, unless it goes round the other way than the reference: its corners would be named backwards.
  const line = outline.length > 7 && !turned(lineOf(first), outline) ? lineOfOutline(outline) : null, ca = line && cornersOn(line)
  if (line && ca) {
    // SRV-40: without the drift of GPS a lap is laid where it lies nearer the line so: worked out of few laps of a very poor GPS, the drift is itself off by metres.
    // Of one recording it is all of them or none, whichever lies nearer together (SRV-95): the lap that brought the track is its line, drift and all, so that lap lay best with it, no corner was then
    // known to be without it, and what was told of two laps before they were posted was level after.
    const put = one ? together() : laps.map((l, i) => { const o = less[i]!; return o !== l && strayM(line, traceOf(o)) < strayM(line, traceOf(l)) ? o : l }), traces = put.map(traceOf), m = traces[ref]!.d.at(-1)!
    const edges = ca.list.flatMap((c) => [c.enter, c.exit]), cuts: Frame['cuts'] = traces.map(() => null), at = cutsOf(ca.list), on = traces.map((t, i) => matchTo(line, t, edges, { at, put: (v) => { cuts[i] = v } }))
    if (on.every((w) => w)) return { laps: put, total: ca.totalRef, list: ca.list, on, real: on.map(() => true), cuts }
    // Not all of them lie on it: its corners, where the reference has them, and the others on the reference's own line.
    const list = ca.list.map((c) => { const [enter, apex, exit] = projectOnLap([c.enter, c.apex, c.exit], ca.totalRef, m, on[ref]!); return { ...c, enter: enter!, apex: apex!, exit: exit! } })
    const by = onRef(together(), list)
    // Two that do not lie on one another either are paired by distance, each corner at the track's own fraction of both: the same
    // figures whichever of them is the reference.
    return laps.length > 2 || by.real.every((r) => r) ? by : { laps, total: ca.totalRef, list: ca.list, on: laps.map(() => null), real: laps.map((_, i) => i === ref), cuts: laps.map(() => null) }
  }
  const put = together(), mine = cornersOn(traceOf(put[ref]!))
  return mine && onRef(put, mine.list)

  /** With no line but their own, all of them without the drift, or none: whichever lies nearer together. */
  function together(): LapTelemetry[] {
    const apart = (v: readonly LapTelemetry[]) => { const on = traceOf(v[ref]!); return v.reduce((a, l, i) => a + (i === ref ? 0 : strayM(on, traceOf(l))), 0) }
    return drifted && laps.length > 1 && apart(less) < apart(laps) ? less : laps
  }
  function onRef(put: LapTelemetry[], list: CornerAnalysis['list']): Frame {
    const traces = put.map(traceOf), own = traces[ref]!, m = own.d.at(-1)!, edges = list.flatMap((c) => [c.enter, c.exit]), same: Alignment = [Float64Array.of(0, m), Float64Array.of(0, m)]
    const at = cutsOf(list), cuts: Frame['cuts'] = traces.map((_, i) => (i === ref ? at : null)), on = traces.map((t, i) => (i === ref ? same : matchTo(own, t, edges, { at, put: (v) => { cuts[i] = v } })))
    return { laps: put, total: m, list, on, real: on.map((w) => !!w), cuts }
  }
}

/** SRV-51: each lap laid where its film has the place (filmPlace.ts). The laps begin and end where they were timed: within PINNED_M of the line, or up to the corner nearest
 *  to it, what the films say of the line itself comes in by and by. Over all the road to the last corner it held the place back on that whole straight (SRV-59). */
const PINNED_M = 30
function byFilm(f: Frame | null, { film, ref }: CompareAsk): Frame | null {
  const own = f?.on[ref], first = f?.laps[ref]
  if (!f || !film || !own || !first) return f
  const n = first.t.length, line = interp(Array.from({ length: n }, (_, k) => (k / (n - 1)) * first.lengthM), own[1], own[0]), from = Math.min(PINNED_M, f.list[0]!.enter), to = Math.min(PINNED_M, f.total - f.list[f.list.length - 1]!.exit)
  const moved = f.on.map((w, i): Alignment => {
    const by = film[i], end = f.laps[i]!.lengthM
    if (!w || !by || by.length !== n || i === ref) return w
    const at = interp(line, w[0], w[1])
    // No place comes before the one before it, nor after the end.
    for (let k = 1; k < n - 1; k++) at[k] = Math.max(at[k - 1]!, Math.min(end, at[k]! + (by[k]! / 100) * Math.min(1, line[k]! / (from || 1), (f.total - line[k]!) / (to || 1))))
    return [line, at]
  })
  const cuts = f.cuts.map((c, i) => { const [w, m] = [f.on[i], moved[i]], at = cutsOf(f.list); return c && w && m && m !== w ? c.map((x, k) => x + interp([at[k]!], m[0], m[1])[0]! - interp([at[k]!], w[0], w[1])[0]!) : c })
  return { ...f, on: moved, cuts }
}

/** SRV-59: whether a receiver wandered is read from eight laps and more (analysis/wander.ts), so of a short recording nothing is said, and a corner was told as 0.35 s lost where it was 0.04. Two
 *  recordings show it between them. Of 50 pairs by a steady GPS two lay further apart than the first, m; by 2 to 4 m of drift 2σ of a corner is some 130 ms a metre, and the limits
 *  of the poorest clock are those of the second. */
const STEADY_M = 1.8, POOR_M = 2.3
/** Two brakings nearer than this, m, are at one place: a fix and a half of GPS, and a little (types.ts brakeLevel asks for 3 to 4 of steady receivers). */
const SAME_BRAKE_M = 4
const FAR_M = 120
export function compareMany(q: CompareAsk): CompareAnswer {
  // The clock and the holes are read from what the receiver wrote; every speed that is shown is put where the kart had it (WEB-354).
  const { ref } = q, wrote = q.laps, f = byFilm(frameOf(q), q), laps = (f?.laps ?? wrote).map(speedInPlace), first = laps[ref]!, n = first.t.length, none = (): Spans => ({ brake: [], coast: [], holes: [] })
  const of = laps.map((l): LapArrays => ({ d: traceOf(l).d, v: Float64Array.from(l.speed), elapsed: Float64Array.from(l.t) }))
  // SRV-83: and what the two lie apart by says how far they can be trusted, whether a recording knows of its drift or not. Of the lap's time that is so with films too.
  // SRV-95: nor does a recording of a few laps know that its GPS wandered. Two of its laps show it as two recordings do; not asked, 39 of 139 corners were told that were not so by half.
  const drifted = (i: number): boolean => !!(wrote[i]!.drift ?? wrote[ref]!.drift), lie = wrote.map((l, i) => (i === ref || (q.one && drifted(i)) || !f?.real[i] ? null : apartBy(wrote[ref]!, l))), offs = q.one ? lie.map(() => null) : lie, seen = (i: number): boolean => !!q.film?.[i]
  const roams = lie.map((x, i) => (x && !seen(i) && !drifted(i) && x.walked.roamM > STEADY_M ? x.walked.roamM : 0))
  const aligned = laps.map((l, i) => resampled(l, warpBetween(n, i === ref ? null : f?.on[ref] ?? null, first.lengthM, f?.on[i] ?? null, l.lengthM), i === ref || !!f?.real[i], first.lengthM)).map((a, i) => ({ ...a, ...(roams[i] ? { roamM: roams[i]! } : {}), ...(laps[i]!.drift || !wrote[i]!.drift ? {} : { driftless: true as const }), ...(laps[i]!.drift || roams[i] ? { drifts: true as const } : {}), ...(i !== ref && q.film?.[i]?.length === n && f?.on[i] && f.on[ref] ? { filmed: true as const } : {}) }))
  /** From a place on a lap to that on the reference. */
  const back = (i: number, [a, b]: readonly [number, number]): Span => [fractionAt(aligned[i]!.warp, a), fractionAt(aligned[i]!.warp, b)]
  const spans = wrote.map((l, i): Spans => ({ ...none(), holes: holesOf(l).map((h) => back(i, h)) }))
  const rough = wrote.map((l, i) => (roams[i] ? 3 : roughOf(l))), by = wrote.map(beyond), asks = wrote.map((l, i) => Math.max(asksOf(l), offs[i]?.lapS ?? 0))
  if (!f) return { laps: aligned, parts: [{ name: 'Lap', from: 0, to: 1, ms: laps.map((l) => Math.round(l.t[l.t.length - 1]! * 1000)), level: rough.map((r, i) => Math.round(by[i]! * levelOf(undefined, r))) }], corners: [], spans, unsteady: rough, asks, ...(ref ? { base: ref } : {}) }

  const ids = laps.map((_, i) => i)
  const ca: CornerAnalysis = { totalRef: f.total, list: f.list, apexXY: [], stats: new Map(), warps: new Map(), segs: new Map(), aligns: new Map(f.on.map((w, i) => [i, w])) }
  for (const i of ids) {
    const r = lapCornerStats(f.list, f.total, of[i]!, f.on[i]!)
    r.seg.edgeOk.fill(true)   // an edge between two that were matched has its place too
    ca.stats.set(i, r.stats)
    ca.segs.set(i, r.seg)
  }
  // One threshold for all the laps, the most willing of them, or the same foot would count on one lap only.
  const theta = Math.min(...of.map((l) => sessionTheta(l.elapsed, l.v.map((v) => v * 3.6)) ?? Infinity))
  const channels = new Map(ids.flatMap((i): [number, LapChannels][] => {
    const { d, v, elapsed } = of[i]!, c = lapChannels(d, v, elapsed, theta, cornerWindows(ca, i, d[d.length - 1]!))
    return c ? [[i, c]] : []
  }))
  const brakes = new Map(brakeOnsetRows({ dropout: new Set(), offLine: new Map(), best: ref, corners: ca, clean: ids, all: ids, changes: [], kinds: [], dim: null, arrays: (i) => of[i]!,
    cols: () => { throw new Error('no columns') } }, { thetaB: theta, laps: channels }))
  const places = laps.map((l, i) => { const p = projectOnLap(f.list.flatMap((c) => [c.enter, c.apex, c.exit]), f.total, l.lengthM, f.on[i]!); return f.list.map((_, k) => ({ enter: p[3 * k]!, apex: p[3 * k + 1]!, exit: p[3 * k + 2]! })) })
  const slows = new Map<number, Float64Array>(), slowing = (i: number) => slows.get(i) ?? slows.set(i, slowingOf(of[i]!)).get(i)!
  /** Read on the lap itself: laid on the other lap it was 1 km/h more or less by which of the two was first (SRV-104.40). */
  const speedAt = (i: number, d: number): number => interp([d], of[i]!.d, of[i]!.v)[0]!
  /** Where it gathers speed again. Read on the lap itself too: which of the two is told to be on the throttle sooner may not go by which is first. */
  const goes = (i: number, c: { enter: number; apex: number; exit: number }): number => {
    const { d, v } = of[i]!
    let at = 0, k = 0
    while (k < d.length && d[k]! < c.exit) { if (d[k]! >= c.enter && (!at || v[k]! < v[at]!)) at = k; k++ }
    for (k = at; k < d.length - 1 && v[k]! < v[at]! + 1;) k++
    return (k && v[k]! > v[k - 1]! ? d[k]! - ((v[k]! - v[at]! - 1) / (v[k]! - v[k - 1]!)) * (d[k]! - d[k - 1]!) : d[k]!) - c.apex
  }
  const through = (i: number, k: number): Through => {
    const s = ca.stats.get(i)![k]!, at = places[i]!, c = at[k]!, onset = brakes.get(i)?.get(f.list[k]!.cid)
    let from = onset === undefined ? undefined : (onset * laps[i]!.lengthM) / f.total
    // A dip in the speed at the apex itself is no braking for the corner (WEB-272): none is told, as "Brakes ~0 m", or set against another lap's.
    const near = c.apex - BRAKE_M
    // The app's onset is the last one in the corner. In a double corner that can be past the apex, and what is asked
    // here is the braking for it: the last before it.
    if (from !== undefined && from > near) {
      const after = Math.max(c.enter - BRAKE_MATCH_LEAD_M, at[k - 1]?.apex ?? -Infinity)
      from = channels.get(i)!.events.map((e) => e.onsetDist).filter((x) => x > after && x <= near).pop()
    }
    // It looks 30 m ahead of the corner; at the end of a long straight a kart brakes before that. On the way there from the
    // corner before, braking is for this one.
    from ??= channels.get(i)?.events.map((e) => e.onsetDist).filter((x) => x > Math.max(k ? at[k - 1]!.exit : 0, c.apex - FAR_M) && x <= near).pop()
    // The slowest sample, or an edge read between two of them, whichever is slower.
    return { entry: s.entrySpeed, min: Math.min(s.minSpeed, s.entrySpeed, s.exitSpeed), exit: s.exitSpeed, over: speedAt(i, c.apex), goM: goes(i, c), brakeM: from === undefined ? null : c.apex - from, ...(from === undefined ? {} : { onset: speedAt(i, from) }), offM: from === undefined ? null : releaseM(of[i]!, slowing(i), from, c.apex) }
  }
  // Each lap's own clock at every edge, in whole milliseconds: a part is the step between two, so the parts are the lap.
  const ms = ids.map((i) => { let t = 0, was = 0; return Array.from(ca.segs.get(i)!.times, (s) => { const at = Math.round((t += s) * 1000), step = at - was; was = at; return step }) })
  /** Of laps that brake at one place, one of them once more after it, that place is told of each: the first braking of the one was held against the second of the other, and "Brake ~31 m later" was to be tried where both had braked together
   *  (SRV-104.38: 41 of 583 differences between brake points of the sample, 18 of 254 tips). */
  const together = (all: readonly Through[], k: number): Through[] => {
    if (all.length !== 2) return [...all]   // of more a third would change what is told of two: spread.ts `differsAt` tells no difference between those
    const first = Math.max(...all.map((p) => p.brakeM ?? 0))
    return all.map((was, i) => {
      const { apex } = places[i]![k]!, p = first ? { ...was, first: speedAt(i, apex - first) } : was
      if (p.brakeM === null || first - p.brakeM < SAME_BRAKE_M) return p
      const from = channels.get(i)!.events.map((e) => e.onsetDist).find((x) => Math.abs(apex - x - first) < SAME_BRAKE_M)
      return from === undefined || from > apex - p.brakeM - 1 ? p : { ...p, brakeM: apex - from, onset: speedAt(i, from), offM: releaseM(of[i]!, slowing(i), from, apex) }
    })
  }
  const passes = f.list.map((_, k) => together(ids.map((i) => through(i, k)), k))
  // Those of a corner on each lap's clock, from the same whole milliseconds, so that they are the part's own.
  const upTo = ms.map((v) => { let t = 0; return v.map((x) => (t += x) - x) })
  const inside = (i: number, k: number): Third | null => {
    const p = places[i]![k]!, [a, b] = [f.cuts[i]?.[2 * k] ?? NaN, f.cuts[i]?.[2 * k + 1] ?? NaN], from = upTo[i]![2 * k + 1]!
    if (!(p.enter < a && a < b && b < p.exit)) return null
    const [u, w] = Array.from(interp([a, b], of[i]!.d, of[i]!.elapsed), (t) => Math.round(1000 * t) - from) as [number, number]
    return [u, w - u, ms[i]![2 * k + 1]! - w]
  }
  // SRV-40: between two places, neither of them the line. What the line is off by lies in the first and the last part, as the laps begin and end where they were timed.
  const known = !!q.one && aligned.every((a) => a.driftless)
  // SRV-51: and laid by the films, all that the lap time itself is off by.
  const placed = aligned.some((a) => a.filmed)
  /** And no nearer than the films knew both ends of it, 2 sigma, in ms: where they were not sure, or GPS had to stand in for them, a part is told less of (SRV-57). */
  const open = (i: number, from: number, to: number): number => {
    const sd = q.unsure?.[i], end = (at: number): number => { const k = Math.round(at * (n - 1)); return at <= 0 || at >= 1 ? 0 : sd![k]! / 100 / Math.max(4, aligned[i]!.lap.speed[k]!) }
    return sd?.length === n && aligned[i]!.filmed ? Math.round(2000 * Math.hypot(end(from), end(to))) : 0
  }
  // SRV-59: two recordings may have been timed at lines some metres apart: that much of the road beside the line is nobody's loss.
  /** Of two laps what lies between them is asked of both: of the second alone, a limit was another one with the two the other way round where one's clock is worse (SRV-104.40). */
  const pair = (i: number): number => (i === ref && ids.length === 2 ? ids.find((j) => j !== ref)! : i)
  const ends = 2 * f.list.length, road = (i: number, k: number) => (k ? laps[i]!.lengthM - places[i]!.at(-1)!.exit : places[i]![0]!.enter), aside = (n: number, k: number, i = pair(n)) => (k && k < ends ? 0 : (Math.abs(road(i, k) - road(ref, k)) * (ms[ref]![k]! / (road(ref, k) || 1) + ms[i]![k]! / (road(i, k) || 1))) / 2)   /* at the pace of both: at the reference's alone a way was told in one order of the two and level in the other (SRV-104.40) */
  const cids = f.list.map((c) => c.cid), edges = [0, ...places[ref]!.flatMap((p) => [p.enter / first.lengthM, p.exit / first.lengthM]), 1]
  /** SRV-78: a corner that has the line in it, as good as. */
  const byLine = (k: number): boolean => k % 2 === 1 && besideLine(edges[k]!, edges[k + 1]!, first.lengthM)
  /** SRV-83: what two recordings ask for between two places, where no films were read: they say for themselves how sure they are (open). */
  const two = (n: number, k: number): number => { const i = pair(n), x = lie[i], v = (f: number) => Math.min(...[ref, i].map((j) => atFraction(aligned[j]!.lap.speed, f))); return x && !seen(i) ? apartMs(x.placeM, v(edges[k]!), v(edges[k + 1]!)) : 0 }
  /** SRV-90: what a corner asks for where the camera felt the road all through it (onRoad.ts); of the reference too, once every lap beside it was. */
  const byRoad = (i: number, k: number): number => (!q.sure || !known || k % 2 === 0 || byLine(k) ? Infinity : i !== ref ? feltMs(q, i, edges[k]!, edges[k + 1]!, aligned[i]!.lap.speed) ?? Infinity : ids.every((j) => j === ref || byRoad(j, k) < Infinity) ? FELT_MS : Infinity)
  const parts = ms[ref]!.map((_, k): Part => ({ name: nameOf(cids, k), ...(k % 2 ? { corner: cids[k >> 1]! } : {}), from: edges[k]!, to: edges[k + 1]!, ms: ms.map((m) => m[k]!), level: ids.map((i) => { const min = k % 2 ? passes[k >> 1]![i]!.min : undefined, is = Math.round(Math.max(by[i]! * levelOf(min, rough[i]!), (levelOf(min, 3) * roams[i]!) / POOR_M, two(i, k)) + aside(i, k)); return Math.min(byRoad(i, k), Math.max(open(i, edges[k]!, edges[k + 1]!), known && k && k < ends && !byLine(k) ? Math.min(is, levelOf(min, roughLess(wrote[i]!))) : (placed && (!k || k === ends)) || byLine(k) ? Math.max(is, Math.round(1000 * asks[i]!)) : is)) }) }))
  ids.forEach((i) => { if (i !== ref && f.list.some((_, k) => byRoad(i, 2 * k + 1) < Infinity)) aligned[i]!.felt = true })
  const corners = f.list.map((c, k): CornerCard => ({ n: c.cid, left: c.direction > 0, turnDeg: c.turnDeg, enter: edges[2 * k + 1]!, apex: places[ref]![k]!.apex / first.lengthM, exit: edges[2 * k + 2]!, part: 2 * k + 1, laps: passes[k]!, thirds: ids.map((i) => inside(i, k)) }))
  ids.forEach((i) => {
    const c = channels.get(i), last = laps[i]!.t.length - 1
    if (!c) return
    const run = (a: number, b: number) => back(i, [Math.max(0, a - 0.5) / last, Math.min(last, b + 0.5) / last])
    for (let a = 0; a <= last; a++) if (c.on[a]) { const from = a; while (c.on[a + 1]) a++; spans[i]!.brake.push(run(from, a)) }
    // A brake point that is told has its bar: a short one is under what is smoothed for the bars, and was hatched as coasting beside "Brakes ~17 m" (SRV-104.40).
    const told = c.events.filter((e) => passes.some((v, k) => v[i]!.brakeM !== null && Math.abs(places[i]![k]!.apex - v[i]!.brakeM! - e.onsetDist) < 0.01)), at = (d: number) => { let j = 0; while (j < last && of[i]!.d[j]! < d) j++; return j }
    const short = told.flatMap((e) => { const from = at(e.onsetDist); let to = from; while (to < last && of[i]!.elapsed[to]! < e.onsetTime + e.duration) to++; for (let j = Math.max(0, from - 2); j <= from + 2; j++) if (c.on[j]) return []; while (c.on[to + 1]) to++; return [[from, to] as const] })
    for (const [a, b] of short) { const [f, t] = run(a, b); spans[i]!.brake = [...spans[i]!.brake.filter(([x, y]) => y < f || x > t), [f, t]] }   // what it was joined with is in it
    spans[i]!.brake.sort((p, q) => p[0] - q[0])
    spans[i]!.coast = c.coasts.flatMap((s) => { const out: Span[] = []; let from = s.i0; for (const [a, b] of short) if (a <= s.i1 && b >= from) { if (a - 1 > from) out.push(run(from, a - 1)); from = b + 1 } if (from < s.i1) out.push(run(from, s.i1)); return out })
  })
  return { laps: aligned, parts, corners, spans, unsteady: rough, asks, ...(ref ? { base: ref } : {}) }
}
