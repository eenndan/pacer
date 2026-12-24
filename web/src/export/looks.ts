// WEB-208: the looks an exported lap can have: Classic (overlay.ts, unchanged), Broadcast (studio/overlay/broadcast.py: a timing tower,
// a Δ bar, a big speed, a larger map with its corners named) and Clean (the web's own: one quiet line along the bottom, no map); and
// the corner cards, which go over any of them. Every figure is telemetry.ts's, only drawn differently. DOM-free: the worker's and the preview's.
import { U } from '../app/format'
import { ACCENT, burnt, clockOf, deltaName, deltaTone, drawMap, drawOverlay, drawTabular, fmtDelta, fmtLapTime, font, HALO, tabularWidth, TEXT, type OverlayFrame } from './overlay'
import { paintBar, paintDial, type Box } from './overlayMore'

export type LookName = 'classic' | 'broadcast' | 'clean' | 'none'
/** A corner just left: shown for two seconds from `at`, media seconds. `delta`: none on the best lap itself. */
export interface Card { at: number; label: string; speed: string; delta: string | null; tone: -1 | 0 | 1 }
export interface Extras {
  look: LookName
  /** The best lap, by its own seconds: the ring on the map. */
  ghost?: { t: Float64Array; x: Float64Array; y: Float64Array } | null
  cards?: Card[]
  /** The track and the day. */
  title?: string
  /** The corners, named on the Broadcast map. */
  corners?: { n: number; x: number; y: number }[]
}
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

const DIM = '#C9D0DA', STAMP = 'GPS timing · Pacer', HOLD_S = 2, FADE_S = 0.2
const hex = (a: number): string => a.toString(16).padStart(2, '0')

/** `clear`: what is kept free at the frame's top and bottom, px. */
export function paintLook(ctx: Ctx, w: number, h: number, frame: OverlayFrame, extras?: Extras, clear: [number, number] = [0, 0]): void {
  const look = extras?.look ?? 'classic'
  if (look === 'none') return
  const H = h - clear[0] - clear[1], k = Math.min(w, H) / 1080
  ctx.save()
  ctx.translate(0, clear[0])
  let card: [number, number]   // the left and the bottom edge of a corner card
  if (look === 'broadcast') card = broadcast(ctx, w, H, k, frame, extras!)
  else if (look === 'clean') card = clean(ctx, w, H, k, frame, extras!, clear[1])
  else {
    drawOverlay(ctx, w, H, frame, extras)
    card = [48 * k, H - 176 * k]
  }
  if (extras?.cards?.length && frame.at !== undefined) paintCard(ctx, card, k, extras.cards, frame.at)
  ctx.restore()
}

function plate(ctx: Ctx, x: number, y: number, w: number, h: number, k: number, alpha = 230): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 8 * k)
  ctx.fillStyle = HALO + hex(alpha)
  ctx.fill()
  ctx.strokeStyle = TEXT + hex(45)
  ctx.lineWidth = k
  ctx.stroke()
}
/** One run on the baseline `y`; answers its width. */
function run(ctx: Ctx, text: string, x: number, y: number, px: number, ink: string, halo: number, align: 'left' | 'right' | 'center' = 'left', weight = 700): number {
  ctx.font = font(px, weight)
  return drawTabular(ctx, text, x, y, ink, halo, align)
}
const wide = (ctx: Ctx, text: string, px: number, weight = 700): number => { ctx.font = font(px, weight); return tabularWidth(ctx, text) }
const speedOf = (f: OverlayFrame): string => (Number.isFinite(f.speedMs) ? String(Math.round(f.speedMs * U.kmh)) : '—')
const hasDelta = (f: OverlayFrame): boolean => !f.isBest && f.deltaS != null && Number.isFinite(f.deltaS)

// ---- Broadcast: layout.py's table, in 1080ths of the short side ------------------------------------------------------------------
const M = 24, GAP = 15, PAD = 17, HEAD = 40, LINE = 4, TIME = 70, DELTA = 46, SPEED = 108, MAP = 324, DIAL = 281, BAR_H = 54

function broadcast(ctx: Ctx, w: number, h: number, k: number, f: OverlayFrame, x: Extras): [number, number] {
  const m = M * k, pad = PAD * k, thin = 1.4 * k
  let below = m
  let towerR = m
  if (f.lapN !== null) {
    // as wide as the widest it will say, so that it stands still
    const [clock, done] = clockOf(f), pass = !!f.pass
    const tail = f.isBest ? '★ BEST' : hasDelta(f) ? `${deltaName(f)} ${fmtDelta(f.deltaS!)}` : ''
    const tw = 2 * pad + Math.max(wide(ctx, pass ? clock : '00:00.000', 56 * k), wide(ctx, `${deltaName(f)} −00.00`, 30 * k), f.tag ? wide(ctx, `LAP ${f.lapN}  ⚠ not counted`, 25 * k) : 0)
    const th = (HEAD + LINE + TIME + (pass ? 8 : DELTA)) * k
    plate(ctx, m, m, tw, th, k)
    const lw = run(ctx, `LAP ${f.lapN}`, m + pad, m + 29 * k, 25 * k, TEXT, thin)
    if (f.tag) run(ctx, '⚠ not counted', m + pad + lw + 14 * k, m + 29 * k, 20 * k, DIM, thin)
    const part = pass ? (done ? 1 : 0) : f.lapTimeS > 0 ? Math.max(0, Math.min(1, f.lapElapsedS / f.lapTimeS)) : 0
    ctx.fillStyle = TEXT + hex(40)
    ctx.fillRect(m, m + HEAD * k, tw, LINE * k)
    ctx.fillStyle = ACCENT
    ctx.fillRect(m, m + HEAD * k, tw * part, LINE * k)
    run(ctx, clock, m + pad, m + (HEAD + LINE + 56) * k, 56 * k, done ? ACCENT : TEXT, thin)
    if (tail && !pass) run(ctx, tail, m + pad, m + (HEAD + LINE + TIME + 31) * k, 30 * k, f.isBest ? ACCENT : deltaTone(f), thin)
    below = m + th
    towerR = m + tw
  }
  if (f.last) {
    const { last } = f, y = below + 7 * k, text = fmtLapTime(last.timeS)
    const gap = last.best ? '★' : last.gapS === null ? '' : `Δbest ${last.gapS < 0 ? '−' : '+'}${Math.abs(last.gapS).toFixed(3)}`
    const lw = 2 * pad + wide(ctx, 'LAST', 19 * k) + 12 * k + wide(ctx, text, 25 * k) + (gap ? 14 * k + wide(ctx, gap, 22 * k) : 0)
    plate(ctx, m, y, lw, 44 * k, k)
    let at = m + pad
    at += run(ctx, 'LAST', at, y + 30 * k, 19 * k, DIM, thin) + 12 * k
    at += run(ctx, text, at, y + 30 * k, 25 * k, TEXT, thin) + 14 * k
    if (gap) run(ctx, gap, at, y + 30 * k, 22 * k, last.best ? ACCENT : last.gapS === null ? TEXT : deltaTone({ deltaS: Math.abs(last.gapS) < 0.0695 ? 0 : last.gapS, flagged: last.flagged }), thin)
    below = y + 44 * k
  }
  // the honesty stamp, and where and when, on one plate under the tower
  const lines = [STAMP, ...(x.title ? [x.title] : [])], sw = 2 * pad + Math.max(...lines.map((l) => wide(ctx, l, 21 * k, 600))), sh = (14 + 27 * lines.length) * k
  plate(ctx, m, below + 7 * k, sw, sh, k)
  lines.forEach((l, i) => run(ctx, l, m + pad, below + (7 + 28 + 27 * i) * k, 21 * k, i ? TEXT : DIM, thin, 'left', 600))
  below += 7 * k + sh

  const dialX = w - m - DIAL * k
  if (f.dial) paintDial(ctx, [dialX, m, DIAL * k, DIAL * k], Math.max(0.5, k), f.dial)
  if (f.bar) {
    const bw = 389 * k, mid = (w - bw) / 2, fits = mid - GAP * k > towerR && (!f.dial || mid + bw + GAP * k < dialX)
    const box: Box = fits ? [mid, m, bw, BAR_H * k] : [m + 8 * k, Math.max(below, f.dial ? m + DIAL * k : 0) + GAP * k, w - 2 * m - 16 * k, BAR_H * k]
    paintBar(ctx, box, k, f, f.bar)
    ctx.globalAlpha = 1
  }

  // the big speed: the middle of the bottom edge, or its left corner where the map is in the way or the picture stands upright
  const speed = speedOf(f), nw = wide(ctx, '000', 90 * k), uw = wide(ctx, U.speed, 28 * k), pw = 2 * 22 * k + nw + 8 * k + uw
  const sx = h > w || (w + pw) / 2 + GAP * k > w - m - MAP * k ? m : (w - pw) / 2, sy = h - m - SPEED * k
  plate(ctx, sx, sy, pw, SPEED * k, k)
  run(ctx, speed, sx + 22 * k + nw, sy + 86 * k, 90 * k, TEXT, 2 * k, 'right')
  run(ctx, U.speed, sx + 22 * k + nw + 8 * k, sy + 86 * k, 28 * k, DIM, thin)

  drawMap(ctx, w - m - MAP * k, h - m - MAP * k, MAP * k, k, f, x)
  return [m, sx < m + 660 * k ? sy - 12 * k : h - m]   // a card is up to 640 wide: beside the speed where it fits, else over it
}

// ---- Clean -----------------------------------------------------------------------------------------------------------------------
function clean(ctx: Ctx, w: number, h: number, k: number, f: OverlayFrame, x: Extras, under: number): [number, number] {
  const m = 48 * k, halo = 2 * k, base = h - 52 * k
  const shade = ctx.createLinearGradient(0, h - 260 * k, 0, h)
  shade.addColorStop(0, HALO + '00')
  shade.addColorStop(1, HALO + 'b0')
  ctx.fillStyle = shade
  ctx.fillRect(0, h - 260 * k, w, 260 * k + under)
  // how far round the lap, as a hairline along the foot
  if (f.lapN !== null && !f.pass && f.lapTimeS > 0) {
    ctx.fillStyle = TEXT + hex(70)
    ctx.fillRect(m, h - 28 * k, w - 2 * m, 4 * k)
    ctx.fillStyle = ACCENT
    ctx.fillRect(m, h - 28 * k, (w - 2 * m) * Math.max(0, Math.min(1, f.lapElapsedS / f.lapTimeS)), 4 * k)
  }
  if (f.lapN !== null) {
    const [clock, done] = clockOf(f)
    const cw = run(ctx, clock, m, base, 74 * k, done ? ACCENT : TEXT, halo)
    let at = m
    at += run(ctx, `LAP ${f.lapN}`, at, base - 76 * k, 27 * k, DIM, halo) + 16 * k
    if (f.tag) at += run(ctx, '⚠ not counted', at, base - 76 * k, 27 * k, TEXT, halo) + 16 * k
    if (x.title) run(ctx, x.title, at, base - 76 * k, 27 * k, DIM, halo, 'left', 600)
    if (f.isBest) run(ctx, '★ BEST', m + cw + 22 * k, base, 38 * k, ACCENT, halo)
    else if (hasDelta(f) && !f.pass) {
      run(ctx, deltaName(f), m + cw + 22 * k, base - 38 * k, 21 * k, DIM, halo)
      run(ctx, fmtDelta(f.deltaS!), m + cw + 22 * k, base, 38 * k, deltaTone(f), halo)
    }
  }
  const uw = wide(ctx, U.speed, 30 * k)
  run(ctx, U.speed, w - m, base, 30 * k, DIM, halo, 'right')
  run(ctx, speedOf(f), w - m - uw - 10 * k, base, 96 * k, TEXT, halo, 'right')
  run(ctx, STAMP, w - m, base - 92 * k, 21 * k, DIM, halo, 'right', 600)
  const dialX = w - m - DIAL * k
  if (f.dial) paintDial(ctx, [dialX, m, DIAL * k, DIAL * k], Math.max(0.5, k), f.dial)
  if (f.bar) {
    const bw = 389 * k, mid = (w - bw) / 2, left = !!f.dial && mid + bw + GAP * k > dialX
    paintBar(ctx, [left ? m : mid, m, bw, BAR_H * k], k, f, f.bar)
    ctx.globalAlpha = 1
  }
  return [m, base - 122 * k]
}

// ---- the corner cards ------------------------------------------------------------------------------------------------------------
function paintCard(ctx: Ctx, [x, bottom]: [number, number], k: number, cards: Card[], t: number): void {
  let c: Card | undefined
  for (const q of cards) if (q.at <= t) c = q
  if (!c || t >= c.at + HOLD_S) return
  const px = 29 * k, pad = 20 * k, ink = c.tone ? burnt()[c.tone < 0 ? 0 : 1] : TEXT
  const runs: [string, number, string, number][] = [[c.label, 32 * k, ACCENT, 14 * k], [`min ${c.speed}`, px, TEXT, 6 * k], [U.speed, 20 * k, DIM, 14 * k], ...(c.delta ? [['·', px, DIM, 14 * k], [c.delta, px, ink, 0]] as [string, number, string, number][] : [])]
  const w = 2 * pad + runs.reduce((a, [text, size, , gap], i) => a + wide(ctx, text, size) + (i < runs.length - 1 ? gap : 0), 0), h = 60 * k
  ctx.globalAlpha = Math.max(0.02, Math.min(1, (t - c.at) / FADE_S, (c.at + HOLD_S - t) / FADE_S))
  plate(ctx, x, bottom - h, w, h, k, 200)
  let at = x + pad
  for (const [text, size, color, gap] of runs) at += run(ctx, text, at, bottom - 20 * k, size, color, 1.8 * k) + gap
  ctx.globalAlpha = 1
}
