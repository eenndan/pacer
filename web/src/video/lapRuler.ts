// WEB-85: the desktop's lap ruler on the seek bar (studio/video_view.py `_LapRulerSlider`, fed by
// CentralView._push_lap_ruler and VideoView._apply_lap_ticks), in its own lazy chunk.
//
//   * TICKS: every valid lap's start and end, in ms on the bar's clock, each at the handle's own x
//     (QStyle.sliderPositionFromValue over the travel, `qtPos`), DECIMATED to the width (`plan`:
//     every 1st/2nd/5th/10th... boundary until they are 9 px apart, every 5th drawn tick a taller
//     major), and the lap the PLAYHEAD is in bracketed in the accent — only when a typical lap is
//     wider than the handle plus 18 px, so the bracket never hides under it.
//   * MARKS: ★ on the best lap and every lap printing its time (best_lap_mark_ids), withheld on
//     provisional timing; ▼ on each slow lap the Laps table cues ("▼ C5": story.culprit_cue over
//     the late message's stats.slow, WEB-90), the reduced tick where its lap is narrower than the
//     glyph, nothing narrower still nor where that tick would meet a ★; each on a plate on the
//     track, left out while it would touch the handle.
//   * TEXTS: the bar's resting tooltip (_refresh_tooltip: the keys, the span note a compare adds,
//     what the ticks mark, whether the bracket is drawn) and per lap its hover line ("Lap 7 ·
//     0:45.298 · ★ session best", a slow lap's "· ▼ slow lap" and its note on a line of its own),
//     shown above the bar while the pointer is on its upper half.
//   * A COMPARE clears the ruler (the bar spans lap A) and the tooltip says what the bar spans.
//   * SPEED: drawn on a data, width or range change, and when the playhead's PIXEL moves into
//     another lap's bracket or onto the ★ (one integer compare per frame otherwise) — never per frame.

import type { Session } from '../contracts'

/** One lap on the ruler: start ms, end ms, its mark ("★", "▼ C5" or ""), its hover line. */
export type RulerLap = [number, number, string, string]

export interface RulerPlan {
  step: number
  minor: number[]
  major: number[]
  current: [number, number] | null
  bracketable: boolean
}

export const SEEK_TIP = 'Seek — click or drag · ←/→ step 1 s · Shift+←/→ 5 s'
export const COMPARE_NOTE = 'this bar spans the compared lap, not the whole session'
const BEST_LAP_TIE_WORDS = (lap: number) => `level with the best lap (lap ${lap}) at the printed time`
const MIN_PITCH = 9
const MAJOR_EVERY = 5
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200]
const TICK_H = 10, MAJOR_H = 16, BRACKET_H = 18
/** RULER_SLOW_TICK, the reduced ▼, and its size (_SLOW_TICK_W × _SLOW_TICK_H on a plate 1 px wider). */
export const SLOW_TICK = 'tick'
const SLOW_W = 3, SLOW_H = 8
/** The mark font's metrics mark_plan reads: the ▼'s and the ★'s advance and the line height, px. */
export interface MarkFont { down: number; star: number; h: number }
const FONT: MarkFont = { down: 11, star: 11, h: 13 }
const U32 = 2 ** 32

/** QStyle::sliderPositionFromValue (not upside down), its unsigned integer arithmetic included. */
export function qtPos(min: number, max: number, v: number, span: number): number {
  if (span <= 0 || max <= min) return 0
  if (v < min) return 0
  if (v > max) return span
  const range = max - min, p = v - min
  if (range > Math.floor(2147483647 / 4096)) return Math.trunc(p * (span / range))
  if (range > span) return Math.floor(((2 * p * span + range) % U32) / (2 * range))
  const div = Math.floor(span / range), mod = span % range
  return p * div + Math.floor(((2 * p * mod + range) % U32) / (2 * range))
}

/** _x_for with x0 = 0: a value (ms) at the x the handle would take, clamped into [lo, hi]. */
export const xFor = (lo: number, hi: number, span: number, v: number): number =>
  qtPos(lo, hi, Math.min(Math.max(Math.trunc(v), lo), hi), span)

/** _tick_xs: every boundary as an x, de-duplicated, ascending. */
export function tickXs(ticks: number[], lo: number, hi: number, span: number): number[] {
  if (!ticks.length || hi <= lo) return []
  return [...new Set(ticks.map((v) => xFor(lo, hi, span, v)))].sort((a, b) => a - b)
}

/** tick_plan, given the boundaries' xs, the handle's width and the playhead's x. */
export function plan(xs: number[], handleW: number, vx: number): RulerPlan {
  const p: RulerPlan = { step: 1, minor: [], major: [], current: null, bracketable: false }
  if (!xs.length) return p
  const spans = xs.slice(1).map((b, i) => b - xs[i]!)
  const room = handleW + 2 * MIN_PITCH
  p.bracketable = spans.length > 0 && spans.slice().sort((a, b) => a - b)[spans.length >> 1]! >= room
  let cur: [number, number] | null = null
  if (p.bracketable)
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i]!, b = xs[i + 1]!
      if (a <= vx && vx <= b && b - a >= room) { cur = [a, b]; break }
    }
  p.current = cur
  let step = STEPS[STEPS.length - 1]!
  for (const cand of STEPS) {
    const kept = xs.filter((_x, i) => i % cand === 0)
    let ok = true
    for (let i = 1; i < kept.length; i++) if (kept[i]! - kept[i - 1]! < MIN_PITCH) { ok = false; break }
    if (ok) { step = cand; break }
  }
  p.step = step
  const drawn: number[] = []
  for (let i = 0; i < xs.length; i += step) {
    const x = xs[i]!
    if (drawn.length && x - drawn[drawn.length - 1]! < MIN_PITCH) continue
    if (cur && Math.min(Math.abs(x - cur[0]), Math.abs(x - cur[1])) < MIN_PITCH) continue
    drawn.push(x)
  }
  p.minor = drawn.filter((_x, i) => i % MAJOR_EVERY)
  p.major = drawn.filter((_x, i) => !(i % MAJOR_EVERY))
  return p
}

const ordinal = (n: number): string =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`

/** _refresh_tooltip: the bar's resting tooltip. */
export function restTip(note: string, hasTicks: boolean, p: RulerPlan): string {
  let tip = SEEK_TIP
  if (note) tip = `${tip} · ${note}`
  if (hasTicks) {
    tip = `${tip} · the ticks mark ${p.step === 1 ? 'every lap boundary' : `every ${ordinal(p.step)} lap boundary`}`
    if (p.bracketable) tip = `${tip}; the lap you are in is bracketed in amber`
  }
  return tip
}

/** _mark_rect's horizontal extent [left, right] of a mark's plate centred on x. */
export function plate(x: number, glyph: string, f: MarkFont = FONT): [number, number] {
  const w = glyph === SLOW_TICK ? SLOW_W + 2 : Math.max((glyph === '★' ? f.star : f.down) + 4, f.h)
  return [x - w / 2, x + w / 2]
}

/** mark_plan: every mark at the middle of its lap — ★ always, ▼ where its lap is wider than the
 *  glyph + 2 px, else the reduced tick down to a lap of its plate + 2 px, nothing narrower; a tick
 *  whose plate would meet a ★'s (QRectF.intersects, the ★'s widened by 1 px a side) left out. */
export function markPlan(laps: RulerLap[], lo: number, hi: number, span: number, f: MarkFont = FONT): [number, string][] {
  if (!laps.length || hi <= lo) return []
  const out: [number, string][] = []
  for (const l of laps) {
    if (!l[2]) continue
    let glyph = l[2].split(' ')[0]!
    const xa = xFor(lo, hi, span, l[0]), xb = xFor(lo, hi, span, l[1])
    if (glyph !== '★' && xb - xa < f.down + 2) {
      if (xb - xa < SLOW_W + 2 + 2) continue
      glyph = SLOW_TICK
    }
    out.push([Math.floor((xa + xb) / 2), glyph])
  }
  const stars = out.filter((m) => m[1] === '★').map(([x]) => plate(x, '★', f))
  return out.filter(([x, g]) => {
    if (g !== SLOW_TICK) return true
    const [a, b] = plate(x, g, f)
    return !stars.some(([sa, sb]) => a < sb + 1 && sa - 1 < b)
  })
}

/** segment_at: the lap under pixel x, or null between laps. */
export function segmentAt(laps: RulerLap[], lo: number, hi: number, span: number, x: number): RulerLap | null {
  for (const l of laps) if (xFor(lo, hi, span, l[0]) <= x && x <= xFor(lo, hi, span, l[1])) return l
  return null
}

/** _signal.printed_ms: the whole milliseconds fmt_time prints (here, not ideal.ts's: importing a
 * boot module's binding into this chunk would grow boot.js by its export). */
function printedMs(sec: number): number {
  const m = Math.floor(sec / 60)
  return m * 60000 + Math.round(Number((sec - 60 * m).toFixed(3)) * 1000)
}

/** _signal.fmt_time: m:ss.mmm, the seconds field formatted, its 60 carried. */
function fmtTime(sec: number): string {
  if (!Number.isFinite(sec)) return '—'
  const m = Math.floor(sec / 60), text = (sec - 60 * m).toFixed(3).padStart(6, '0')
  return text[0] === '6' ? `${m + 1}:00.000` : `${m}:${text}`
}

/** CentralView._push_lap_ruler over the web's laps: each VALID lap's window on the bar's clock
 * (chained media ms), its ★ (best_lap_mark_ids: the best lap and every lap printing its time, a ⚠
 * lap left out unless every lap is one; none on provisional timing) and its hover line. */
export function rulerLaps(s: Session): RulerLap[] {
  const valid = s.laps.filter((l) => l.valid)
  // LapTable.ruler_marks: each slow lap's culprit cue, the ★ over it; the hover's note is row_text
  const slow = new Map(((!s.estimate && s.stats?.slow?.notes) || []).filter((n) => n[1]).map((n) => [n[0], n]))
  const verified = !s.track.provisional
  const best = verified ? s.summary.fastestN : null
  const starred = new Set<number>()
  const bl = best === null ? undefined : valid.find((l) => l.n === best)
  if (best !== null) starred.add(best)
  if (bl && Number.isFinite(bl.timeS)) {
    const bms = printedMs(bl.timeS), clean = valid.some((l) => !l.excludedBy)
    for (const l of valid) if (Number.isFinite(l.timeS) && printedMs(l.timeS) === bms && !(l.excludedBy && clean)) starred.add(l.n)
  }
  return valid.map((l) => {
    const star = starred.has(l.n), cue = star ? undefined : slow.get(l.n)
    const head = star ? ` · ★ ${l.n === best ? 'session best' : BEST_LAP_TIE_WORDS(best!)}` : cue ? ' · ▼ slow lap' : ''
    return [Math.round(l.startMediaT * 1000), Math.round(l.endMediaT * 1000), star ? '★' : cue ? cue[1] : '',
      `Lap ${l.label ?? l.n} · ${s.estimate ? `${l.by && l.by !== 'drift' ? '' : '~'}${fmtTime(l.timeS).slice(0, (l.dp ?? s.estimate) - 3)}` : fmtTime(l.timeS)}${head}${verified ? '' : ' · provisional timing'}${cue ? `\n${cue[2]}` : ''}`]
  })
}

/** The ruler on a canvas over the seek bar: redrawn only when what it shows changes. */
export class LapRuler {
  readonly cv: HTMLCanvasElement
  private laps: RulerLap[] = []
  private ticks: number[] = []
  private note = ''
  private lo = 0
  private hi = 0
  private span = 0
  private xs: number[] = []
  private vx = -1
  private key = ''
  private font: MarkFont = FONT
  readonly draws: number[] = []
  /** The last plan drawn, its ★ xs and the handle's x: for the edge cases. */
  last: { plan: RulerPlan; marks: [number, string][]; vx: number; span: number; lo: number; hi: number; font: MarkFont } | null = null

  private handleW: number

  constructor(handleW: number) {
    this.handleW = handleW
    const cv = (this.cv = document.createElement('canvas'))
    cv.className = 'lruler'
    cv.setAttribute('aria-hidden', 'true')
  }

  /** New laps (null: a compare, the ruler cleared and the span note set). */
  setLaps(laps: RulerLap[] | null): void {
    this.laps = laps ?? []
    this.note = laps ? '' : COMPARE_NOTE
    this.ticks = [...new Set(this.laps.flatMap((l) => [l[0], l[1]]))].sort((a, b) => a - b)
    this.layout(this.lo / 1000, this.hi / 1000, this.span, true)
  }

  /** The bar's range (s) and travel (px). */
  layout(loS: number, hiS: number, travel: number, force = false): void {
    const lo = Math.round(loS * 1000), hi = Math.round(hiS * 1000), span = Math.round(travel)
    if (!force && lo === this.lo && hi === this.hi && span === this.span) return
    this.lo = lo; this.hi = hi; this.span = span
    this.xs = tickXs(this.ticks, lo, hi, span)
    this.key = ''
    this.at(this.vx < 0 ? lo / 1000 : this.vxT, true)
  }

  private vxT = 0

  /** The playhead (s), once per presented frame: one integer compare unless its pixel moved. */
  at(t: number, force = false): void {
    this.vxT = t
    const vx = xFor(this.lo, this.hi, this.span, Math.round(t * 1000))
    if (vx === this.vx && !force) return
    this.vx = vx
    const p = plan(this.xs, this.handleW, vx)
    const marks = this.painted(vx)
    const key = `${p.current}|${marks.map((m) => m[0]).join(',')}`
    if (key === this.key && !force) return
    this.key = key
    this.draw(p, marks)
  }

  /** painted_marks: the plates that do not touch the handle (centred on vx, handleW wide). */
  private painted(vx: number): [number, string][] {
    const h0 = vx - this.handleW / 2, h1 = vx + this.handleW / 2
    return markPlan(this.laps, this.lo, this.hi, this.span, this.font)
      .filter(([x, g]) => { const [a, b] = plate(x, g, this.font); return !(b >= h0 && a <= h1 + 1) })
  }


  rest(): string {
    return restTip(this.note, this.ticks.length > 0, plan(this.xs, this.handleW, this.vx))
  }

  /** The hover at x px of travel: the lap's line over the resting tooltip, or the tooltip. */
  hover(x: number): string {
    const seg = segmentAt(this.laps, this.lo, this.hi, this.span, Math.round(x))
    return seg ? `${seg[3]}\n${this.rest()}` : this.rest()
  }

  private draw(p: RulerPlan, marks: [number, string][]): void {
    const t0 = performance.now()
    const cv = this.cv, span = this.span, H = BRACKET_H + 8
    const dpr = window.devicePixelRatio || 1
    const W = Math.max(1, Math.round((span + 2) * dpr)), HH = Math.round(H * dpr)
    if (cv.width !== W) cv.width = W
    if (cv.height !== HH) cv.height = HH
    cv.hidden = !this.ticks.length
    const g = cv.getContext('2d')
    if (g) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, span + 2, H)
      const css = getComputedStyle(cv), cy = H / 2
      const dim = css.getPropertyValue('--dim').trim() || '#9aa1ad', acc = css.getPropertyValue('--acc').trim() || '#f5a524'
      // x + 0.5: the 1 px line on the pixel column, as Qt's cosmetic pen draws it
      const bars = (xs: number[], h: number, ink: string, alpha: number, w = 1): void => {
        g.globalAlpha = alpha
        g.fillStyle = ink
        for (const x of xs) g.fillRect(x + 1 - (w >> 1), cy - (h >> 1), w, (h >> 1) * 2 + 1)
      }
      bars(p.minor, TICK_H, dim, 0.55)
      bars(p.major, MAJOR_H, dim, 0.85)
      if (p.current) bars(p.current, BRACKET_H, acc, 1, 2)
      g.globalAlpha = 1
      if (marks.length) {
        g.font = `600 11px ${css.fontFamily}`
        // the plates' metrics in the mark font (the desktop's QFontMetrics), for the next plan
        this.font = { down: Math.round(g.measureText('▼').width), star: Math.round(g.measureText('★').width), h: 13 }
        const bg = css.getPropertyValue('--bg').trim() || '#0e1014', fg = css.getPropertyValue('--fg').trim() || '#e6e8eb'
        for (const [x, glyph] of marks) {
          const [a, b] = plate(x, glyph, this.font)
          // ruler_mark_colour: ★ the best-lap ink, ▼ and its reduced tick the text's; the tick on a
          // square-ended plate, the glyphs on a round one
          const tick = glyph === SLOW_TICK
          g.fillStyle = bg
          g.beginPath()
          g.roundRect(a + 1, cy - 6.5 + 1.5 * +tick, b - a, 13 - 3 * +tick, tick ? 0 : 6.5)
          g.fill()
          g.fillStyle = glyph === '★' ? acc : fg
          if (tick) { g.fillRect(a + 2, cy - SLOW_H / 2, b - a - 2, SLOW_H); continue }
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.fillText(glyph, x + 1, cy + 0.5)
        }
      }
    }
    this.last = { plan: p, marks, vx: this.vx, span, lo: this.lo, hi: this.hi, font: this.font }
    this.draws.push(performance.now() - t0)
  }
}
