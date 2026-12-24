// The picture of a lap, a session or two laps (WEB-128), and what stands still in an upright clip. Drawn at the size it is
// saved at, 1080 px wide; a phone shows it at about a third of that, so nothing is written smaller than MIN_PX.

import { isLevel, lapLevel } from '../compare/level'
import { THEME } from '../app/canvas'
import { U, gap, kmh, lapTime } from '../app/format'
import { artCanvas } from '../kit/TrackArt'
import { heatOf, inkOf } from '../app/ink'
import { font } from '../export/overlay'
import { CLIP_H, CLIP_W, type Look } from '../export/vertical'
import type { LapTrace } from '../social/contracts'
import { drawDay, drawMap, placeOn } from '../social/draw'
import { countLaps } from '../social/sessionLaps'
import type { Facts } from './facts'

export const W = 1080
export const SHAPES = { '1:1': 1080, '4:5': 1350, '9:16': 1920 } as const
export type Shape = keyof typeof SHAPES
export const PARTS = { track: 'Track', tags: 'Class and conditions', driver: 'Driver', record: 'Gap to the record', scale: 'Speed scale', thirds: 'Thirds' } as const
export type Part = keyof typeof PARTS
export type Shown = Record<Part, boolean>

const MIN_PX = 36, M = 72, BG = '#0b0b0d', MAP_K = 3, LINE = 4.5
type Ctx = CanvasRenderingContext2D

/** What may be left out: not that it is the demo's. */
export const optional = (f: Facts) => (p: Part): boolean => p !== 'tags' || !f.demo
/** The parts there is something to say of. */
export const partsOf = (f: Facts): Part[] => (Object.keys(PARTS) as Part[]).filter((p) => ({
  track: !!f.track, tags: f.tags.length > 0, driver: !!(f.a.name || f.b?.name), record: f.kind !== 'pair' && !!f.record, scale: f.kind !== 'strip', thirds: f.kind === 'lap' && !!f.sectorsS,
})[p])

/** One line on the baseline `y`, made smaller to fit and then cut. Returns its width. */
export function line(c: Ctx, text: string, x: number, y: number, most: number, px: number, ink: string, weight = 700, align: CanvasTextAlign = 'left'): number {
  c.textAlign = align
  c.textBaseline = 'alphabetic'
  c.fillStyle = ink
  const wide = (s: string, p: number) => { c.font = font(p, weight); return c.measureText(s).width }
  let p = px
  if (wide(text, p) > most) p = Math.max(Math.min(px, MIN_PX), Math.floor((p * most) / wide(text, p)))
  let s = text
  while (wide(s, p) > most && s.length > 1) s = `${s.replace(/…$/, '').slice(0, -1).trimEnd()}…`
  c.fillText(s, x, y)
  return wide(s, p)
}

/** The mark: the dial of the app's icon and its name, `right` its right edge, 48 px high about `y`. */
export function mark(c: Ctx, right: number, y: number): number {
  const w = line(c, 'Pacer', right, y + 14, 200, 40, THEME.fg, 650, 'right'), x = right - w - 62
  c.save()
  c.translate(x, y - 27)
  c.scale(1.6, 1.6)
  c.lineWidth = 3
  c.lineCap = 'round'
  for (const [d, ink] of [['M7 23a10 10 0 1 1 18 0', THEME.accent], ['M16 19l5-7', THEME.fg]] as const) {
    c.strokeStyle = ink
    c.stroke(new Path2D(d))
  }
  c.restore()
  return x
}

interface Box { x: number; y: number; w: number; h: number }
/** The lap's line by speed, as on its page, three times as large. */
function map(c: Ctx, lap: LapTrace, b: Box): void {
  c.save()
  c.translate(b.x, b.y)
  c.scale(MAP_K, MAP_K)
  c.lineJoin = c.lineCap = 'round'
  drawMap(c, { w: b.w / MAP_K, h: b.h / MAP_K, dpr: 1 }, lap, LINE)
  c.restore()
}
/** The line's colours, and the speeds at their two ends. */
function scale(c: Ctx, lap: LapTrace, y: number, whose: string | null): void {
  const ramp = heatOf(inkOf(c.canvas), 32), w = 300, x = whose ? M + 100 : (W - w) / 2
  ramp.forEach((ink, i) => { c.fillStyle = ink; c.fillRect(x + (i * w) / ramp.length, y - 20, Math.ceil(w / ramp.length), 14) })
  line(c, kmh(lap.minSpeed), x - 20, y, 200, MIN_PX, THEME.dim, 600, 'right')
  line(c, `${kmh(lap.maxSpeed)} ${U.speed}${whose ? ` · ${whose}` : ''}`, x + w + 20, y, W - M - x - w - 20, MIN_PX, THEME.dim, 600)
}

const recordLine = (r: NonNullable<Facts['record']>): string => (r.byS > 0 ? `${gap(r.byS)} to the ${r.of} record` : `${r.of} record`)

/** Paints the whole picture, `h` px high. */
export function paintCard(c: Ctx, h: number, f: Facts, show: Shown): void {
  const has = new Set(partsOf(f).filter((p) => show[p])), inner = W - 2 * M
  // Upright, the apps put their own words over the top and the bottom.
  const tall = h > 1700, top = tall ? 220 : M, end = h - (tall ? 320 : M)
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.clearRect(0, 0, W, h)
  if (f.strip) return f.strip(c)
  const lit = (head: number, foot: number, lap: LapTrace) => {
    // The line under floodlights, over the whole picture, its middle between what is written above and below.
    const H = head + foot, wide = 17, pad = wide * 2 + Math.min(W, H) * 0.09, of = (a: number[]) => { let lo = Infinity, hi = -Infinity; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v) } return Math.max(1, hi - lo) }
    const X = of(lap.x), Y = of(lap.y), k = Math.min((W - 2 * pad) / X, (H - 2 * pad) / Y), fits = Math.min((W - 2 * pad) / X, (foot - head - 2 * wide) / Y)
    c.globalCompositeOperation = 'destination-over'
    c.drawImage(artCanvas({ line: lap, foot: 1 - H / h, width: wide, zoom: fits / k }, W, h), 0, 0)
    c.globalCompositeOperation = 'source-over'
  }
  const edge = mark(c, W - M, top + 26)
  let y = top
  if (has.has('track')) { y += 48; line(c, f.track!, M, y, edge - M - 32, 60, THEME.fg) }
  if (has.has('tags')) { y += 56; line(c, f.tags.join(' · '), M, y, edge - M - 32, 40, THEME.dim, 600) }
  const head = Math.max(y, top + 48) + 36

  // From the bottom up: what is last on the picture is placed first.
  let b = end
  const up = (px: number) => { const at = b; b -= px; return at }
  const quick = f.b && f.b.lapTimeS < f.a.lapTimeS ? f.b : f.a
  if (f.kind === 'pair') {
    const d = Math.round(Math.abs(f.a.lapTimeS - f.b!.lapTimeS) * 1000) / 1000, named = has.has('driver') && quick.name
    line(c, d ? isLevel(d, lapLevel(f.a, f.b)) ? `Level, ${d.toFixed(3)} s apart` : named ? `${quick.name} by ${d.toFixed(3)} s` : `${d.toFixed(3)} s apart` : 'Level', W / 2, up(84), inner, 52, THEME.fg, 700, 'center')
    const half = inner / 2 - 20, t = up(116)
    for (const [s, x, align] of [[f.a, M, 'left'], [f.b!, W - M, 'right']] as const) line(c, lapTime(s.lapTimeS), x, t, half, 112, d && !isLevel(d, lapLevel(f.a, f.b)) && s === quick ? THEME.accent : THEME.fg, 750, align)
    if (has.has('driver')) {
      const n = up(60)
      for (const [s, x, align] of [[f.a, M, 'left'], [f.b!, W - M, 'right']] as const) if (s.name) line(c, s.name, x, n, half, 44, THEME.fg, 600, align)
    }
  } else {
    if (has.has('driver')) line(c, f.a.name!, M, up(64), inner, 46, THEME.fg, 600)
    if (has.has('thirds')) {
      const t = up(60)
      f.sectorsS!.forEach((s, i) => line(c, `S${i + 1} ${s.toFixed(3)}`, M + (i * inner) / 3, t, inner / 3 - 16, 40, THEME.dim, 600))
    }
    if (f.session) {
      const { medianS } = countLaps(f.session)
      line(c, `Best of ${f.session.laps.length} laps · typical ${lapTime(medianS)}`, M, up(64), inner, 44, THEME.dim, 600)
    }
    if (has.has('record')) line(c, recordLine(f.record!), M, up(68), inner, 48, f.record!.byS > 0 ? THEME.fg : THEME.accent)
    line(c, lapTime(f.a.lapTimeS), M - 6, up(178), inner, 184, THEME.fg, 750)
    if (f.session) {
      const ph = Math.min(260, Math.round(h * 0.13))
      b -= ph
      c.save()
      c.translate(M, b)
      c.scale(MAP_K, MAP_K)
      drawDay(c, { w: inner / MAP_K, h: ph / MAP_K }, f.session, 3)
      c.restore()
      b -= 24
    }
  }
  if (has.has('scale')) { b -= 12; scale(c, quick.trace, up(56), f.kind === 'pair' && has.has('driver') ? quick.name : null) }
  lit(head, b, quick.trace)
}

// ---- the upright clip ----------------------------------------------------------------------------------------

export type Layout = 'over' | 'below' | 'map'
export const CLIP_PARTS = ['track', 'tags', 'driver', 'record'] as const
export interface ClipShown extends Record<(typeof CLIP_PARTS)[number], boolean> { map: boolean; speed: boolean }

/** Where everything of a clip is, and the still picture of what does not move: clear where the video shows. `part`: the corner's name. */
export function layOut(f: Facts, layout: Layout, show: ClipShown, part: string | null): { still: HTMLCanvasElement; look: Omit<Look, 'crop'> } {
  const still = document.createElement('canvas'), lap = f.a.trace
  still.width = CLIP_W
  still.height = CLIP_H
  const c = still.getContext('2d')!, has = (p: (typeof CLIP_PARTS)[number]) => show[p] && partsOf(f).includes(p)
  const box = layout === 'map' ? null : layout === 'over' ? { y: 0, h: CLIP_H } : { y: 0, h: 1140 }
  c.fillStyle = BG
  if (!box) c.fillRect(0, 0, CLIP_W, CLIP_H)
  else if (layout === 'below') c.fillRect(0, box.h, CLIP_W, CLIP_H - box.h)
  else for (const [from, to] of [[0, 480], [CLIP_H, 1080]] as const) {
    const g = c.createLinearGradient(0, from, 0, to)
    g.addColorStop(0, 'rgba(10, 12, 16, 0.85)')
    g.addColorStop(1, 'rgba(10, 12, 16, 0)')
    c.fillStyle = g
    c.fillRect(0, Math.min(from, to), CLIP_W, Math.abs(to - from))
  }
  let y = layout === 'below' ? box!.h + 34 : 170
  const edge = mark(c, W - M, y + 26), most = edge - M - 32
  const say = (text: string, px: number, ink: string, weight: number) => { y += Math.round(px * 1.2); line(c, text, M, y, most, px, ink, weight) }
  if (has('track')) say(f.track!, 52, THEME.fg, 700)
  const who = [...(has('driver') ? [f.a.name!] : []), ...(has('tags') ? [f.tags.join(' · ')] : [])].join(' · ')
  if (who) say(who, 40, THEME.fg, 600)
  if (part || has('record')) say([part, has('record') ? recordLine(f.record!) : null].filter(Boolean).join(' · '), 40, THEME.accent, 600)
  const at: Box | null = layout === 'map' ? { x: M, y: 420, w: W - 2 * M, h: 760 } : show.map ? layout === 'over' ? { x: 640, y: 1190, w: 384, h: 384 } : { x: 640, y: 1330, w: 384, h: 270 } : null
  if (at) map(c, lap, at)
  const place = at && placeOn({ w: at.w / MAP_K, h: at.h / MAP_K }, lap, LINE), n = lap.t.length - 1
  const points = place ? lap.t.map((_, i) => place(i / n)) : []
  const low = layout === 'map' ? 1390 : 1450
  return {
    still,
    look: {
      box, clock: { x: M, y: low, px: 120 }, speed: show.speed ? { x: M, y: low + 130, px: 110 } : null,
      dot: at && { x: points.map((p) => at.x + MAP_K * p[0]), y: points.map((p) => at.y + MAP_K * p[1]), r: layout === 'map' ? 20 : 15 },
    },
  }
}
