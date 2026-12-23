// WEB-82: the quality bar's hover texts (video_view._QualityStrip.describe_at and
// _refresh_tooltip), string-equal to the desktop's: fetched on the first hover of the bar.

import { pyFixed } from '../analysis/ideal'
import type { QualityBar } from '../analysis/quality'

const NO_FIX = 0, UNREPORTED = 4
export const LABEL = ['No fix', 'Poor', 'Moderate', 'Good', 'Not reported']
export const MEANING = [
  'no GPS fix arrived here at all',
  'every fix here was rejected — no 3D lock, or DOP above 10',
  'usable but degrading — DOP above 5, or some fixes here rejected',
  '3D lock, DOP inside the GNSS good band (at or under 5)',
  'this camera writes no per-sample GPS quality — the GPS5-era stream carries neither a fix type nor a DOP, so there is nothing to grade',
]
const HOLE = 'a GPS dropout runs through here — no usable fix across it'
const SHAPES = 'Full bar: good · lower half: moderate · hatched: poor · gap: no fix.'

/** _signal.fmt_clock: m:ss (h:mm:ss from an hour), truncated after rounding to the millisecond. */
export function fmtClock(sec: number): string {
  const s = Number.isFinite(sec) ? Math.max(Math.floor(Math.round(sec * 1000) / 1000), 0) : 0
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The resting tooltip: what the band is, plus this recording's one-line verdict. */
export function restTip(b: QualityBar): string {
  if (!b.cls.length) return ''
  return 'GPS quality, one cell per second of recording — hover for the numbers.\n' + (b.reports ? SHAPES + '\n' : '') + b.summary
}

/** describe_at for the CSS pixel `px` of a travel `span` px wide over [t0, t1] (x0 = 0). The
 *  printed span is the cells' own seconds: the bar's axis is the footage clock (WEB-82.2). */
export function describeAt(b: QualityBar, t0: number, t1: number, span: number, x: number): string {
  const n = b.cls.length
  if (!n || span <= 0 || t1 <= t0) return ''
  const px = Math.min(Math.max(Math.trunc(x), 0), span - 1)
  const a = t0 + ((t1 - t0) * px) / span, bb = t0 + ((t1 - t0) * (px + 1)) / span
  const spanS = n * b.cellS
  if (a < 0 || a >= spanS) return ''
  // stats_between(a, min(b, span_s)) over _bounds
  let lo = a, hi = Math.min(bb, spanS)
  if (hi < lo) [lo, hi] = [hi, lo]
  const i0 = Math.min(Math.max(Math.floor(lo / b.cellS), 0), n - 1)
  const i1 = Math.min(Math.max(Math.ceil(hi / b.cellS), i0 + 1), n)
  let cls = 9, hole = false, fixes = 0, dropped = 0, dop = NaN
  for (let i = i0; i < i1; i++) {
    if (b.cls[i] < cls) cls = b.cls[i]
    if (b.cls[i] === NO_FIX && b.n[i] > 0) hole = true
    fixes += b.n[i]
    dropped += b.drop[i]
    if (Number.isFinite(b.dop[i]) && !(b.dop[i] <= dop)) dop = b.dop[i]
  }
  const isHole = cls === NO_FIX && hole
  const head = `${fmtClock(i0 * b.cellS)}–${fmtClock(i1 * b.cellS)} · ${LABEL[cls]} — ${isHole ? HOLE : MEANING[cls]}`
  if (cls === NO_FIX) return isHole ? `${head} (${plural(fixes, 'fix', 'fixes')} around it)` : head
  const f = plural(fixes, 'fix', 'fixes')
  if (cls === UNREPORTED) return `${head} (${f})`
  const bits = [f]
  if (Number.isFinite(dop)) bits.push(`worst DOP ${pyFixed(dop, 1)}`)
  bits.push(dropped ? `${dropped} rejected` : 'none rejected')
  return `${head} · ${bits.join(' · ')}`
}
