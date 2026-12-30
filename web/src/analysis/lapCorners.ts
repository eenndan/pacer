// WEB-150: the selected lap's corners (studio/lap_table.CornerTable, the Laps panel's Corners view), built
// from the stored Session: per detected corner its time, apex, entry and exit on that lap against the best
// lap's, and the grip it used. Every cell, mark, colour, caption and hover is held to the real widget by
// check.mjs (dump_parity.py, fixtures/parity.json; against another recording's lap dump_cross.py, fixtures/cross.json).
// DOM-free; app/LapCorners.tsx draws it.

import { likeBest } from './like'
import type { Lap, Session } from '../contracts'
import { lapColumnsOf } from './delta'
import { pyFixed } from './ideal'
import { interp } from './lag'
import { gripEnvelope, lapTimes } from './mapLineModes'
import { unitOf } from './mph'
import { percentile } from './np'

export const LAP_CORNER_COLUMNS = ['Corner', 'Time', 'Δbest', 'Apex', 'Δapex', 'Entry', 'Exit', 'Grip (est)'] as const
// Copies, not imports, of statsTables.ts's printers (held to the desktop's cells by check.mjs): importing them made the
// build split them into a chunk of their own that the Stats page would then wait for.
const DASH = '—'
function fmtSigned(v: number, d: number): string {
  const text = pyFixed(Math.abs(v), d)
  return Number(pyFixed(v, d)) !== 0 ? (v > 0 ? '+' : '−') + text : text
}
function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60), text = (sec - 60 * m).toFixed(3).padStart(6, '0')
  return text[0] === '6' ? `${m + 1}:00.000` : `${m}:${text}`
}

const STAR = ' ★', STEP_S = 0.07, GAIN_GATE_KMH = 1.75, GRIP_CLIP = 1.1

/** A cell as the desktop sets it: `tone` 1 behind (red), −1 ahead (green), both bold; `muted` read off an edge not
 *  matched on track; `best` the session's quickest pass. */
export interface LapCornerCell { text: string; tone?: 1 | -1; muted?: true; best?: true; tip?: string }
/** WEB-171: the lap of another recording the Δ columns are against while one is loaded (app/reference.tsx). */
export interface CornerRef { label: string; corners: readonly { timeS: number; minSpeed: number }[] | null }
export interface LapCornerView {
  /** The columns' heads: "Δref" while a reference is loaded. */
  heads: readonly string[]
  caption: string
  /** The best lap itself: which lap the Δ columns are dashed for. */
  self: string | null
  tips: string[]
  rows: { n: number; direction: 'left' | 'right'; cells: LapCornerCell[] }[]
}

/** One lap's grip through each corner (driving_channels.corner_grip): the median combined g in the corner's window over
 *  the session's envelope, as statsTables.gripCells takes it over the clean laps; null with no g. */
function grips(s: Session, lap: Lap): number[] | null {
  const g = s.g, L = lapColumnsOf(s, lap), c = s.corners
  if (!g?.t.length || !L || !c) return null
  const t = lapTimes(s, lap, L.dist.length), lg = interp(t, g.t, g.long), la = interp(t, g.t, g.lat), env = gripEnvelope(s, g)
  const total = L.dist[L.dist.length - 1]!, w = lap.warpToBest
  const at = (d: number) => (w ? interp([d], w.best, w.lap)[0]! : d * (total / c.refDistM))
  return c.list.map((k) => {
    const a = at(k.startDist), b = at(k.endDist), v: number[] = []
    for (let i = 0; i < L.dist.length; i++) if (L.dist[i]! >= a && L.dist[i]! <= b) v.push(Math.hypot(la[i]!, lg[i]!))
    return v.length ? Math.min(percentile(v, 50) / env, GRIP_CLIP) : 0
  })
}

const printed = (v: number, d: number): number => Number(fmtSigned(v, d).replace('−', '-'))
/** lap_table._apex_prints_past_gate, in the unit's own figures. */
const pastGate = (v: number, k: number): boolean => Math.abs(v) - 0.05 >= GAIN_GATE_KMH * k - 1e-9

/** The view of lap `lapN`; null where it has no corner times (a ⊘ lap, or a session with no corners). */
export function lapCorners(s: Session, lapN: number, ref?: CornerRef | null): LapCornerView | null {
  const lap = s.laps.find((l) => l.n === lapN), best = s.laps.find((l) => l.n === s.corners?.refLapN)
  const list = s.corners?.list ?? [], mine = lap?.corners
  if (!lap || !best?.corners || !mine?.length || !list.length) return null
  const [unit, kU] = unitOf(s), kmh = (v: number) => v * 3.6, sp = (v: number) => kmh(v) * kU
  const datum = ref?.corners?.length === list.length ? ref.corners : null, self = !datum && lap === best, grip = grips(s, lap)
  /** CornerModel.lap_edge_resolved: an edge the lap's warp kept as a knot; the best lap is matched to itself. */
  const edge = (l: Lap, d: number): boolean => l === best ? !muted(l).has(d) : !!l.warpToBest && l.warpToBest.best.includes(d)
  // the best lap's own unmatched corners are in the grid only (its warp is not stored)
  const muted = (l: Lap): Set<number> => new Set(s.stats?.byLap?.rows.find((r) => r.n === l.n)?.muted.flatMap((m, i) => (m ? [list[i]!.startDist, list[i]!.endDist] : [])) ?? [])
  const whole = (l: Lap, i: number) => edge(l, list[i]!.startDist) && edge(l, list[i]!.endDist)
  // CornerModel.corner_session_bests: the quickest matched pass of the clean laps (the best lap always among them)
  const bests = list.map((_, i) => Math.min(...s.laps.flatMap((l) => (((l.clean && likeBest(s, l)) || l === best) && l.corners?.[i] && whole(l, i) ? [l.corners[i]!.timeS] : []))))
  const verified = !s.track.provisional
  const rows = list.map((c, i) => {
    const m = mine[i]!, b = (datum ?? best.corners!)[i]!, ok = whole(lap, i), label = `C${c.n}`
    const d = m.timeS - b.timeS, da = kmh(m.minSpeed) - kmh(b.minSpeed)
    const star = ok && Number(pyFixed(m.timeS, 2)) <= Number(pyFixed(bests[i]!, 2)) // is_best_at_print
    const cells: LapCornerCell[] = [{ text: label },
      star ? { text: pyFixed(m.timeS, 2) + STAR, best: true, tip: BEST_TIP } : { text: pyFixed(m.timeS, 2) },
      { text: self ? DASH : fmtSigned(d, 2) }, { text: pyFixed(sp(m.minSpeed), 1) }, { text: self ? DASH : fmtSigned(da * kU, 1) },
      { text: pyFixed(sp(m.entrySpeed), 1) }, { text: pyFixed(sp(m.exitSpeed), 1) }, { text: grip ? pyFixed(grip[i]! * 100, 0) : '–' }]
    cells.forEach((q, k) => {
      if (!k) return
      const at = k === 5 ? 'entry' : k === 6 ? 'exit' : ''
      if (at ? edge(lap, at === 'entry' ? c.startDist : c.endDist) : ok) return
      q.muted = true
      q.tip = at ? edgeTip(label, at, unit) : cornerTip(label)
    })
    if (!self && ok && !lap.excludedBy) { // a ⚠ lap's gap is no gain or loss (data_quality.gap_is_neutral)
      if (Math.abs(printed(d, 2)) >= STEP_S) cells[2]!.tone = d > 0 ? 1 : -1
      if (pastGate(printed(da * kU, 1), kU)) cells[4]!.tone = da > 0 ? -1 : 1
    }
    return { n: c.n, direction: c.direction, cells }
  })
  return { caption: `Times in seconds · speeds in ${unit} · grip %`, rows, tips: tips(unit, datum && ref!.label),
    heads: datum ? LAP_CORNER_COLUMNS.map((c) => (c === 'Δbest' ? 'Δref' : c)) : LAP_CORNER_COLUMNS,
    self: !self ? null : verified ? `Lap ${lapN} is the session best — Δ is against itself.`
      : `The best lap, ${fmtTime(lap.timeS)}, is this lap — Δ is against itself.` }
}

const BEST_TIP = '★ Session best — no lap matched on track at this corner\'s entry and exit took it quicker.'
// lap_table.UNMATCHED_CORNER_TIP, UNMATCHED_EDGE_TIP
const cornerTip = (c: string) => `Not counted: on this lap, ${c}'s entry or exit could not be matched to your best lap's line on track, so its window is ` +
  'interpolated between the neighbouring corners and can be tenths of a second out. Shown, but never starred, and left out of the Stats page\'s CORNERS table.'
const edgeTip = (c: string, edge: string, unit: string) => `Not counted: on this lap, ${c}'s ${edge} could not be matched to your best lap's line on track, so it is ` +
  `interpolated between the neighbouring corners and the speed read there can be several ${unit} out. Shown, but left out of the Stats page's STRAIGHTS speeds.`

/** lap_table._corner_col_tips; `ref`: the label of the reference loaded. */
function tips(u: string, ref: string | null): string[] {
  const bold = 'A bold figure is a gap past the step; a regular one is level.', [gate, first] = u === 'mph' ? ['1.09', '1.2'] : ['1.75', '1.8']
  return ['Detected corner in track order, with an arrow for its direction — anticlockwise is a left-hander, clockwise a right. ' +
    'Click a row to play this lap\'s pass through that corner (and ring it on the map).',
  `Time spent in the corner (seconds). ${BEST_TIP} ` +
    'Muted italic, in any column: that value was read off a corner edge not matched on track, so it is interpolated (hover it).',
  ref ? `Δ vs the same corner on the reference recording's lap — ${ref} (seconds; − is faster). ${bold} A gap under 0.07 s is not coloured as a ` +
    'difference. From the GPS alone, on the cleanest recording measured, a lap\'s corner time and another recording\'s can differ by up to 0.06 s, inside ' +
    'this 0.07 s step; on a noisier recording by more: up to 0.12 s at the middle published recording\'s noise, 0.21 s at the noisiest.'
    : `Δ vs the best lap's same corner (seconds; − is faster). ${bold} A gap under 0.07 s is inside timing precision, so it is not coloured as a ` +
    'difference. From the GPS alone, on the cleanest recording measured, two passes through a corner can differ by up to 0.06 s, inside this 0.07 s ' +
    'step; on a noisier recording by more: up to 0.12 s at the middle published recording\'s noise, 0.20 s at the noisiest.',
  `Apex (minimum) speed through the corner (${u})`,
  `Δ apex speed vs the ${ref ? `reference recording's lap — ${ref}` : 'best lap'} (${u}; + is faster). ${bold} A gap under ${gate} ${u} is not coloured: two speed readings differ by up to that ` +
    `from the GPS alone (measured on a real recording), the same threshold the speed chart shades from. So the first coloured figure is ${first} ${u}.`,
  `Corner entry speed (${u})`, `Corner exit speed (${u})`,
  'Grip utilisation (ESTIMATED): median combined |g| in the corner vs the session friction-circle envelope (%). Estimated from the clean ' +
    'GPS-derived longitudinal + IMU lateral g; ~100% = at the session\'s grip limit. Normalised session-wide so a slower lap reads lower. ' +
    'Compare it lap to lap within the same corner, not corner to corner: a lower reading does not mean that corner has more grip to spare.']
}
