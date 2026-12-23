// "Where the time is", opened (WEB-32, WEB-34): the theme sentence, its cause and its "Start with" line, then every corner
// the desktop's Coaching page lists (WEB-150) — the ranked ones first, then the ones it does not rank, each with the
// reason it gives (coaching.page_text, the rows the HTML report prints too). A row selects the fastest lap and puts the
// marker and the video at the corner's entry. A chunk of its own: the closed panel shows none of it.

import { coachPass, coachTip } from '../analysis/typical'
import type { Session } from '../contracts'
import { U } from './format'
import { scrubTo } from './marker'
import { store } from './store'
import { sampleAtLapDist } from './WhereTime'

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

export default function WhereBody({ session: s }: { session: Session }) {
  const c = s.coaching
  if (!c) return null
  // [corner, time lost, done it?, why, ranked]; a session kept before the page's rows were has its ranked ones only
  const rows = (U.mph && c.page?.mph || c.page)?.rows
    ?? c.rows.map((r): [number, string, string, string, 0 | 1] => [r.n, r.lost, r.doneIt, [(U.mph && r.mph || r).reason, r.brakeLine].filter(Boolean).join('\n'), 1])
  const entry = (n: number) => s.corners?.list.find((x) => x.n === n)?.startDist ?? null
  return (
    <div class="where-body">
      {c.empty ? <p>{c.empty.body}</p> : null}
      {c.sentence ? <p class="where-sentence">{c.sentence}</p> : null}
      {c.cause ? <p class="where-cause">{c.cause}</p> : null}
      {c.start ? <p>{c.start}</p> : null}
      {rows.length ? <>
        <ul class="where-rows" aria-label="Corners by the time lost against your best lap">
          {rows.map(([n, lost, done, why, ranked]) => {
            const [reason, brake] = why.split('\n'), at = entry(n), pass = ranked ? coachPass(s, n) : null
            return (
              <li key={n} style={{ display: 'flex', gap: 'var(--s1)' }}>
                <button type="button" style={{ flex: 1, minWidth: 0 }} disabled={at === null} onClick={() => goToCorner(s, at!)} title={`Show C${n} on your fastest lap`}>
                  <span class="where-c">C{n}</span>
                  <span class="where-lost" style={ranked ? undefined : { color: 'var(--dim)' }}>{lost}</span>
                  <span class="where-done">{done === 'level' ? 'level with your best' : `matched on ${done}`}</span>
                  {reason ? <span class="where-reason">{reason}</span> : null}
                  {brake ? <span class="where-reason">{brake}</span> : null}
                </button>
                {/* WEB-155: the desktop's Compare; one that has nothing to show says why */}
                <button type="button" class="where-cmp" style={{ width: 'auto', flex: 'none' }} aria-label={`Compare at C${n}`} aria-disabled={!pass} title={coachTip(n, pass, !!ranked)}
                  onClick={(e) => {
                    if (e.detail) e.currentTarget.blur() // pressed with the pointer: Space is the two videos'
                    void import('./atPass').then((m) => m.compareCorner(s, n, lost, why, !!ranked))
                  }}><span style={pass ? undefined : { opacity: 0.5 }}>Compare</span></button>
              </li>
            )
          })}
        </ul>
        <p class="note">Your typical pass through each corner (the median over your clean laps) against your best lap's. A corner only your best lap
          reached is measured to your second-quickest pass there instead.</p>
      </> : null}
    </div>
  )
}
