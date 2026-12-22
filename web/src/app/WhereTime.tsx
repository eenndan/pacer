// "Where the time is" (WEB-32): the desktop's coaching lines (studio/coaching.py, ported in
// analysis/coaching.ts) as a secondary panel, collapsed by default (WEB-1: the page leads with the
// fastest lap and its export). Open: the theme sentence, its "Start with" line, then at most three
// ranked corners; a row selects the fastest lap and puts the marker and the video at the corner's
// entry. The summary line says the headline, so a closed panel still says what is inside.

import type { Session } from '../contracts'
import { U } from './format'
import { scrubTo } from './marker'
import { store } from './store'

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

/** After the selection's effects (the lap-start marker, the Player showing the lap) have run. */
function afterEffects(fn: () => void): void {
  requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(() => setTimeout(fn, 0)), 0))
}

function goToCorner(s: Session, entryDist: number): void {
  const lapN = s.corners?.refLapN ?? s.summary.fastestN
  if (lapN == null) return
  const idx = sampleAtLapDist(s, lapN, entryDist)
  if (idx === null) return
  if (store.get().selectedLapN === lapN) scrubTo(idx)
  else {
    store.set({ selectedLapN: lapN })
    afterEffects(() => scrubTo(idx))
  }
}

export function WhereTime(props: { session: Session }) {
  const c = props.session.coaching
  if (!c) return null
  const s = props.session
  const head = c.empty ? c.empty.title : c.headline.replace(/^Whole session · /, '')
  return (
    <details class="where">
      <summary>
        <span class="where-title">Where the time is</span>
        <span class="where-head">{head}</span>
      </summary>
      <div class="where-body">
        {c.empty ? <p>{c.empty.body}</p> : null}
        {c.sentence ? <p class="where-sentence">{c.sentence}</p> : null}
        {c.cause ? <p class="where-cause">{c.cause}</p> : null}
        {c.start ? <p>{c.start}</p> : null}
        {c.rows.length ? (
          <ul class="where-rows" aria-label="Corners losing the most time vs your best lap">
            {c.rows.map((r) => (
              <li key={r.n}>
                <button type="button" onClick={() => goToCorner(s, r.entryDist)}
                  title={`Show C${r.n} on your fastest lap`}>
                  <span class="where-c">C{r.n}</span>
                  <span class="where-lost">{r.lost}</span>
                  <span class="where-done">matched on {r.doneIt}</span>
                  {r.reason ? <span class="where-reason">{(U.mph && r.mph || r).reason}</span> : null}
                  {r.brakeLine ? <span class="where-reason">{r.brakeLine}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {c.rows.length ? (
          <p class="note">Your typical pass through each corner (the median over your clean laps) against your best lap's.</p>
        ) : null}
      </div>
    </details>
  )
}
