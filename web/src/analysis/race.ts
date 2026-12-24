// WEB-181: the lap race's core: the TypeScript port of studio/lap_race.py, of Session.race_tracks (which laps are raced, and why the
// others are not) and of what studio/race_controller.py and race_ladder.py say of it. Every clean lap leaves the start line at once,
// each on its own lap clock: at race time t a lap is where it was t seconds into itself. An interval is the compare badge's Δ
// (./compare.ts) to the lap furthest along: now, minus when that lap was at this lap's place, read through both laps' warps. Pure, no
// DOM; check.mjs holds it to dump_race.py's fixture.
//
// PACKS. Laps within the timing's own error of a pack's FIRST lap are one pack, and only that first lap has a position: 0.10 s while
// either lap runs (0.07 s of lap time and 0.03 s for matching the place), 0.07 s between two that have finished, 0.15 s for both on an
// estimated clock. On an unconfirmed start line the dots run and nothing is ranked.

import type { Lap, Session } from '../contracts'
import { bestLap, cols, isReal, type Warp, warpToBest } from './compare'
import { interpAt } from './lag'
import { pyFixed } from './ideal'
import { lapLine } from './mapLine'

export const RACE_TIE_S = 0.1, FINISH_TIE_S = 0.07, ESTIMATED_CLOCK_TIE_S = 0.15, MIN_FIELD = 2, COLOURED_LAPS = 5, PACKS_SHOWN = 5
export const CAPTION = 'each clean lap on its own clock from the start line'
export const NO_RACE = 'Needs at least two clean laps placed on track — the race lines up every clean lap on its own clock, and this recording has fewer.'
export const UNRANKED = 'The start/finish line is not confirmed, so lap times are provisional: the race is drawn but not ranked.'

export interface RaceLap { n: number; timeS: number; t: Float64Array; dist: Float64Array; x: Float64Array; y: Float64Array; warp: Warp }
/** `laps`: the field, quickest first; `out`: [lap, why it is not raced], in lap order. */
export interface Field { laps: RaceLap[]; best: RaceLap; out: [number, string][]; ranked: boolean; estimated: boolean; logger?: boolean; raceTie: number; finishTie: number }
export interface Pack { laps: number[]; position: number; intervalS: number; spreadS: number }
/** `x`, `y`, `done`, `toBest`: per lap, as Field.laps. */
export interface RaceState { t: number; x: number[]; y: number[]; done: boolean[]; toBest: number[] | null; packs: Pack[]; over: boolean }

/** One word for one, another for more. */
const WHY: Record<string, [string, string]> = {
  dropout: ['GPS dropout', 'GPS dropouts'], 'off-line': ['off the line', 'off the line'],
  'missing-chapter': ['timed across a missing chapter', 'timed across a missing chapter'],
  unclean: ['not a clean lap', 'not clean'], unmatched: ['no on-track match', 'with no on-track match'],
}

function raceLap(s: Session, lap: Lap, warp: Warp): RaceLap | null {
  const l = lapLine(s, lap)
  return l && { n: lap.n, timeS: lap.timeS, t: l.t, dist: l.dist, x: l.x, y: l.y, warp }
}
/** Session.race_tracks: the field, or null when fewer than two laps can be raced. */
export function fieldOf(s: Session): Field | null {
  const best = bestLap(s), bw = best && warpToBest(s, best, best), b = best && bw && raceLap(s, best, bw)
  if (!b) return null
  const laps: RaceLap[] = [], out: [number, string][] = []
  for (const lap of s.laps) {
    if (!lap.valid) { out.push([lap.n, 'unclean']); continue }
    if (!lap.clean && (lap !== best || lap.excludedBy === 'dropout')) { out.push([lap.n, lap.excludedBy ?? 'dropout']); continue }
    const w = cols(s, lap) && warpToBest(s, lap, best), l = w && (lap === best || isReal(w)) ? raceLap(s, lap, w) : null
    if (l) laps.push(l)
    else out.push([lap.n, 'unmatched'])
  }
  if (laps.length < MIN_FIELD) return null
  laps.sort((p, q) => p.timeS - q.timeS || p.n - q.n)
  const estimated = !!s.timing?.media
  return { laps, best: b, out, ranked: !s.track.provisional, estimated, ...(s.timing?.logger ? { logger: true } : {}), raceTie: estimated ? ESTIMATED_CLOCK_TIE_S : RACE_TIE_S, finishTie: estimated ? ESTIMATED_CLOCK_TIE_S : FINISH_TIE_S }
}
export const durationOf = (f: Field): number => f.laps[f.laps.length - 1]!.timeS

const at = (x: number, xp: Float64Array, fp: Float64Array): number => interpAt(x, xp, fp, { j: -1 })
/** When `lap` was at the best lap's odometer `place`: seconds into it. */
const passed = (lap: RaceLap, place: number): number => at(at(place, lap.warp.best, lap.warp.lap), lap.dist, lap.t)

/** lap_race.race_state: the race `t` seconds after the start. */
export function raceState(f: Field, t: number): RaceState {
  const now = f.laps.map((l) => Math.min(Math.max(t, 0), l.timeS)), done = f.laps.map((l) => t >= l.timeS)
  const x = f.laps.map((l, k) => at(now[k]!, l.t, l.x)), y = f.laps.map((l, k) => at(now[k]!, l.t, l.y)), over = done.every(Boolean)
  if (!f.ranked) return { t, x, y, done, toBest: null, packs: [], over }
  const place = f.laps.map((l, k) => at(at(now[k]!, l.t, l.dist), l.warp.lap, l.warp.best))
  // Those that finished first, by their times; then the others, the furthest along first. At the start the quickest lap leads.
  const rank = (k: number) => (done[k] ? f.laps[k]!.timeS - 1e9 : -place[k]!)
  const order = f.laps.map((_, k) => k).sort((a, b) => rank(a) - rank(b)), lead = order[0]!
  const gap = f.laps.map((l, k) => (k === lead ? 0 : done[k] ? l.timeS - f.laps[lead]!.timeS : now[k]! - passed(f.laps[lead]!, place[k]!)))
  const packs: number[][] = []
  for (const k of order) {
    const head = packs[packs.length - 1]?.[0]
    if (head !== undefined && gap[k]! - gap[head]! < (done[k] && done[head] ? f.finishTie : f.raceTie)) packs[packs.length - 1]!.push(k)
    else packs.push([k])
  }
  let ahead = 0
  return { t, x, y, done, over, toBest: f.laps.map((_, k) => now[k]! - passed(f.best, place[k]!)),
    packs: packs.map((p) => ({ laps: p.map((k) => f.laps[k]!.n), position: (ahead += p.length) - p.length + 1, intervalS: gap[p[0]!]!, spreadS: gap[p[p.length - 1]!]! - gap[p[0]!]! })) }
}

/** A row of the card: `chips` the laps it names (those with a colour, and the selected one), `more` how many it only counts. */
export interface Row extends Pack { chips: number[]; more: number; selected: boolean }
/** race_controller.pack_rows: the first packs, and the selected lap's wherever it is; and how many are left out. */
export function rowsOf(f: Field, st: RaceState, selected: number | null, shown = PACKS_SHOWN): [Row[], number] {
  const mine = st.packs.findIndex((p) => selected !== null && p.laps.includes(selected)), keep = st.packs.map((_, k) => k).slice(0, shown)
  if (mine >= shown) keep.push(mine)
  return [keep.map((k) => {
    const p = st.packs[k]!, chips = f.laps.flatMap((l, i) => (p.laps.includes(l.n) && (i < COLOURED_LAPS || l.n === selected) ? [l.n] : []))
    return { ...p, chips, more: p.laps.length - chips.length, selected: k === mine }
  }), st.packs.length - keep.length]
}
export const signed = (v: number, d: number): string => { const s = pyFixed(Math.abs(v), d); return Number(s) ? `${v < 0 ? '−' : '+'}${s}` : s }
/** As lapTable.ts has it: imported from there it would be split off into a file of its own. */
const printedMs = (s: number): number => Math.round(Number(pyFixed(s, 3)) * 1000)
/** _signal.PrintedGap: the gap of two printed times, to the hundredth, a half away from zero. */
export const printedGap = (a: number, b: number): number => { const ms = printedMs(a) - printedMs(b); return Math.sign(ms) * Math.round(Math.abs(ms) / 10) / 100 }
/** race_ladder.interval_text: while it runs, the pack's gap to the leader; at the end the winner's time, and gaps of printed times. */
export function intervalText(f: Field, r: Row, over: boolean, time: (s: number) => string): string {
  const s = f.laps.find((l) => l.n === r.laps[0])!.timeS
  if (r.position === 1) return over ? time(s) : 'leader'
  return over ? `${signed((printedMs(s) - printedMs(f.laps[0]!.timeS)) / 1000, 3)} s` : `+${pyFixed(r.intervalS, 2)} s`
}
export const spreadText = (r: Row): string => (r.laps.length === 1 ? '' : `${pyFixed(r.spreadS, 2)} s`)
/** race_controller.readout_text: the selected lap against the best one, which never changes while the leader does; [text, its sign: 0 for a
 *  gap that the timing cannot tell from none]. */
export function readout(f: Field, st: RaceState, selected: number | null): [string, number] | null {
  if (selected === null || !st.toBest) return null
  if (selected === f.best.n) return [`L${selected} is the best lap: every other lap's reference`, 0]
  const k = f.laps.findIndex((l) => l.n === selected)
  if (k < 0) return null
  const ms = printedMs(f.laps[k]!.timeS) - printedMs(f.best.timeS), d = st.done[k] ? ms / 1000 : st.toBest[k]!, near = Math.abs(d) < (st.done[k] ? f.finishTie : f.raceTie)
  return [`L${selected} vs best L${f.best.n}: ${near ? '≈ ' : ''}${signed(st.done[k] ? printedGap(f.laps[k]!.timeS, f.best.timeS) : d, 2)} s`, near ? 0 : Math.sign(d)]
}
/** race_controller.excluded_line; `listed`: the laps the Laps table and its strip name, any other being a crossing too brief to be a lap. */
export function outLine(f: Field, listed: ReadonlySet<number>): string | null {
  const by = new Map<string, number[]>(), laps = f.out.filter(([n]) => listed.has(n)), brief = f.out.length - laps.length
  for (const [n, why] of laps) by.set(why, [...by.get(why) ?? [], n])
  const parts = [...by].sort((a, b) => b[1].length - a[1].length).map(([why, ns]) =>
    `${ns.length} ${WHY[why]![ns.length === 1 ? 0 : 1]} (${ns.slice(0, 3).map((n) => `L${n}`).join(', ')}${ns.length > 3 ? ` +${ns.length - 3}` : ''})`)
  return [laps.length ? `${laps.length} lap${laps.length === 1 ? '' : 's'} not raced: ${parts.join(', ')}.` : '',
    brief ? `${brief} other start/finish crossing${brief === 1 ? ' was' : 's were'} too brief to count as a lap.` : ''].filter(Boolean).join(' ') || null
}
/** The laps the table and the strip under it list. */
export const listedOf = (s: Session): Set<number> => new Set([...s.laps.filter((l) => l.valid).map((l) => l.n),
  ...(s.stats?.lapsTbl?.excl?.map((r) => r[0]) ?? s.laps.filter((l) => !l.valid && l.timeS >= 5).map((l) => l.n))])
export const clockLine = (f: Field): string | null => (f.estimated ? `${f.logger ? "Another logger's clock" : 'Timing from the video clock'}: ties within ${pyFixed(f.raceTie, 2)} s` : null)
