// WEB-113: the marks band over the seek bar (studio/video_view.py _MarksBand) and the , / . keys
// (studio/app.py _jump_to_mark), with the derived marks of analysis/marks.ts and, over them, the
// driver's own (WEB-161, app/myMarks.ts). A lazy chunk of its own, fetched once the late message has them.
//
//   * runs(): `_MarksBand.runs` — [left, width, k] in CSS px of the bar's travel: a mark outside the
//     range is left out (a compare shows lap A), a range is cut to it and is never under 3 px.
//   * drawn in the 8 px at the top of the bar's box, over the ruler and under nothing: no layout moves
//     when it lands. On a resize, a new range and once at the start; never per frame.
//   * read, not pressed: a press there is the seek bar's. Over a mark the hover says what it is; beside
//     one the band's rows keep the lap ruler's hover.
//   * , and . seek to the previous / next mark (`marks.neighbour`: more than 0.05 s away) and say which.

import { pyFixed } from '../analysis/ideal'
import type { Mark, Marks } from '../analysis/marks'
import { type AnyMark, cap, clockOf, HUE, keyOf, merged, OWN, rangeText, summary } from '../analysis/ownMarks'
import { goTo, now, say, subscribe } from '../app/myMarks'
import { store } from '../app/store'
import { fmtClock, LABEL, MEANING } from './qualityTip'
import type { SeekBar } from './seekBar'
import type { VideoSync } from './videoSync'

export const INK_H = 8 // theme.SPACE_S
const PIN_W = 3, EPS_S = 0.05
const TYPE = ['GPS degraded', 'GPS dropout', 'Excluded lap']

/** Python's round(): half to even. */
const rint = (v: number): number => {
  const f = Math.floor(v), d = v - f
  return d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f
}

export function runs(marks: readonly AnyMark[], t0: number, t1: number, span: number): [number, number, number][] {
  if (span <= 0 || t1 <= t0) return []
  const px = (t: number): number => ((t - t0) / (t1 - t0)) * span
  return marks.flatMap(([, a, b], k): [number, number, number][] => {
    if (b < t0 || a > t1) return []
    const xa = px(Math.max(a, t0)), width = Math.max(rint(px(Math.min(b, t1)) - xa), PIN_W)
    // a moment is centred on its second
    return [[Math.min(Math.max(rint(xa) - (b <= a ? 1 : 0), 0), Math.max(span - width, 0)), width, k]]
  })
}

/** A mark's own words (`marks.auto_marks`' note). */
export function note(m: Mark): string {
  if (m[0] === 1) return `${pyFixed(m[3], 1)} s with no fix`
  if (m[0] === 2) return `lap left out of the times — ${m[3]}`
  const [cls, ...secs] = m[3], total = pyFixed(m[2] - m[1], 0)
  // _whole_seconds: whole seconds that add up to the printed length, by largest remainder
  const had = [0, 1, 2].filter((c) => secs[c] > 0), whole = had.map((c) => Math.floor(secs[c]))
  const spare = Number(total) - whole.reduce((a, b) => a + b, 0)
  had.map((c, k) => [secs[c] % 1, k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, Math.max(spare, 0)).forEach(([, k]) => whole[k]++)
  const parts = had.map((c, k): [number, number] => [c, whole[k]]).filter(([, s]) => s > 0)
  if (parts.length > 1) return `${total} s: ${parts.map(([c, s]) => `${s} s ${LABEL[c].toLowerCase()}`).join(', ')}`
  const c = parts[0]?.[0] ?? cls
  return `GPS ${LABEL[c].toLowerCase()} for ${total} s — ${MEANING[c]}`
}
/** One line for a mark: when, what kind, its words; a jump prints its start only. */
export const line = (m: AnyMark, startOnly = false): string =>
  `${startOnly ? fmtClock(m[1]) : rangeText(m)} · ${m[0] === OWN ? `${cap(m[3].type)} — ${summary(m[3])}` : `${TYPE[m[0]]} — ${note(m)}`}`
/** What the Marks page prints of a derived mark: its type, its words, its colour. */
export const words = (m: Mark): [string, string, string] => [TYPE[m[0]]!, note(m), colour(m)]
const colour = (m: AnyMark): string => (m[0] === OWN ? m[3].colour : m[0] === 0 && m[3][0] === 2 ? 'warn' : 'bad')

/** describe_at: every mark whose ink covers the pixel, a line each. */
export const describeAt = (marks: readonly AnyMark[], drawn: readonly [number, number, number][], x: number): string =>
  drawn.filter(([l, w]) => l <= Math.trunc(x) && Math.trunc(x) < l + w).map(([, , k]) => line(marks[k])).join('\n')

/** _refresh_tooltip, and the Marks page's line on the runs too short to mark. */
export function restTip({ list, short }: { list: readonly AnyMark[]; short: number }): string {
  const n = list.length, k = list.filter((m) => m[0] !== OWN).length
  return (n ? `Marks — hover one for what it says. ${n} mark${n === 1 ? '' : 's'} on this recording${k ? ` (${k} found by Pacer)` : ''}. B adds one at the playhead; , and . jump between them.` : '') +
    (n && short ? ' ' : '') + (short ? shortNote(short) : '')
}
/** marks_panel's note on the runs held back. */
export const shortNote = (n: number): string =>
  `${n} shorter stretch${n === 1 ? '' : 'es'} of degraded GPS (under 5 s) ${n === 1 ? 'is' : 'are'} not marked — they are drawn on the quality strip under the scrub bar.`

/** marks.neighbour: strictly beyond EPS_S of `t`; the first of several at one time. */
export function neighbour(marks: readonly AnyMark[], t: number, dir: number): AnyMark | null {
  let best: AnyMark | null = null
  for (const m of marks) if (dir > 0 ? m[1] > t + EPS_S && (!best || m[1] < best[1]) : m[1] < t - EPS_S && (!best || m[1] > best[1])) best = m
  return best
}

declare global {
  interface Window { __pacerMarks?: { cv: HTMLCanvasElement; marks: { list: AnyMark[]; short: number }; runs: [number, number, number][]; draws: number } }
}

/** Puts the band, its hover and its keys on `bar`; returns what takes them off. */
export function attach(bar: SeekBar, sync: VideoSync, marks: Marks): () => void {
  const el = bar.el, tip = el.querySelector<HTMLElement>('.qbar-tip')
  const cv = document.createElement('canvas')
  cv.className = cv.id = 'mband'
  cv.style.cssText = `position:absolute;left:0;top:0;width:100%;height:${INK_H}px;pointer-events:none`
  cv.setAttribute('role', 'img')
  el.insertBefore(cv, el.children[1] ?? null) // under the head
  const dbg = (window.__pacerMarks = { cv, marks: { list: [] as AnyMark[], short: marks.short }, runs: [] as [number, number, number][], draws: 0 })
  let list: AnyMark[] = []
  const draw = (): void => {
    const span = Math.round(bar.travel), dpr = devicePixelRatio || 1
    dbg.runs = runs(list, ...bar.range, span)
    dbg.draws++
    cv.width = Math.max(1, Math.round(span * dpr))
    cv.height = Math.round(INK_H * dpr)
    const g = cv.getContext('2d')
    if (!g) return
    g.scale(dpr, dpr)
    const css = getComputedStyle(cv), ink = (c: string): string => HUE[c]!.replace(/^var\(([\w-]+)(?:, )?(.*)\)$/, (_, v: string, or: string) => css.getPropertyValue(v).trim() || or || '#ff4d4d')
    // his over the derived ones, whatever their order
    for (const mine of [false, true]) for (const [x, w, k] of dbg.runs) {
      if ((list[k]![0] === OWN) !== mine) continue
      g.fillStyle = ink(colour(list[k]!))
      g.fillRect(x, 0, w, INK_H)
    }
  }
  let had: unknown = null
  /** The driver's own changed: the two lists as one, and the band of them. */
  const gather = (): void => {
    const own = now().marks, { session } = store.get()
    if (own === had || !session) return
    had = own
    dbg.marks.list = list = merged(marks.list, own, clockOf(session)).list
    cv.setAttribute('aria-label', restTip(dbg.marks))
    cv.hidden = !list.length
    draw()
  }
  const under = bar.onLayout
  const layout = (): void => { under?.(); draw() }
  bar.onLayout = layout
  // after the bar's own hover, in the same event: over a mark, its words take the tip
  const hover = (e: PointerEvent): void => {
    if (!tip || e.pointerType === 'touch' || e.buttons) return
    const r = el.getBoundingClientRect()
    const text = e.clientY < r.top + INK_H ? describeAt(list, dbg.runs, e.clientX - r.left) : ''
    if (!text) return
    tip.textContent = text
    tip.hidden = false
  }
  el.addEventListener('pointermove', hover)

  const jump = (dir: number): void => {
    const m = neighbour(list, sync.aimT, dir)
    if (m) goTo(m[1], line(m, true), keyOf(m))
    else say(dir > 0 ? 'no more marks ahead' : 'no marks before here')
  }
  const key = (e: KeyboardEvent): void => {
    const on = e.target as HTMLElement | null
    if ((e.key !== ',' && e.key !== '.') || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey ||
      on?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(on?.tagName ?? '') || !el.getClientRects().length) return
    e.preventDefault()
    jump(e.key === '.' ? 1 : -1)
  }
  addEventListener('keydown', key)
  addEventListener('pacer-units', draw)   // WEB-161: the palette changed
  gather()
  const off = subscribe(gather)
  return () => {
    off()
    removeEventListener('keydown', key)
    removeEventListener('pacer-units', draw)
    el.removeEventListener('pointermove', hover)
    if (bar.onLayout === layout) bar.onLayout = under
    cv.remove()
  }
}
