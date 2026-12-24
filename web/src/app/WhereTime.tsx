// "Where the time is" (WEB-32): the desktop's coaching lines (studio/coaching.py, ported in
// analysis/coaching.ts) as a secondary panel, collapsed by default (WEB-1: the page leads with the
// fastest lap and its export). The summary line says the headline, so a closed panel still says what is
// inside; the rest is ./WhereBody.tsx, a chunk of its own (WEB-150).

import type { Session } from '../contracts'
import { LazyWhere } from './lazySlots'

/** The sample of lap `lapN` (Session arrays) at `d` metres along its own odometer (the corners'
 *  frame: the lap's first chord, then the track's cumulative distance; analysis/delta.ts). */
export function sampleAtLapDist(s: Session, lapN: number, d: number): number | null {
  const k = s.laps.findIndex((l) => l.n === lapN)
  if (k < 0) return null
  const lap = s.laps[k]
  const cap0 = s.lapEdges && s.lapEdges.length >= 4 * (k + 1) ? s.lapEdges[4 * k] : 0
  const a = lap.startIdx, b = Math.max(a + 1, lap.endIdx)
  for (let i = a; i < b; i++) if (cap0 + (s.dist[i] - s.dist[a]) >= d) return i
  return b - 1
}

let open = false   // kept as a phone is turned: the panel moves in the page (WEB-191)
/** WEB-210: opens the coaching and brings it in sight (the debrief's first button). */
export function openWhere(): void {
  open = true
  const box = document.querySelector<HTMLDetailsElement>('details.where-time')
  if (box) box.open = true
  requestAnimationFrame(() => setTimeout(() => {
    box?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    box?.querySelector('summary')?.focus({ preventScroll: true })
  }, 60))
}
export function WhereTime(props: { session: Session }) {
  const c = props.session.coaching
  if (!c) return null
  const head = c.empty ? c.empty.title : c.headline.replace(/^Whole session · /, '')
  return (
    <details class="where where-time" open={open} onToggle={(e) => (open = e.currentTarget.open)}>
      <summary>
        <span class="where-title">Where the time is</span>
        <span class="where-head">{head}</span>
      </summary>
      <LazyWhere session={props.session} />
    </details>
  )
}
