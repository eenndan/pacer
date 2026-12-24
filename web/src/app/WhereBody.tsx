// "Where the time is", opened (WEB-32, WEB-34, WEB-210): the theme sentence, its cause and its "Start with" line, then every corner the
// desktop's Coaching page lists (WEB-150) — the ranked ones first, then the ones it does not rank, each with the reason it gives
// (coaching.page_text, the rows the HTML report prints too). A row says what the corner costs, in which third of it (PhaseBar), why, and
// plays it over and over; its name puts the marker and the video at the corner's entry. A chunk of its own.

import { coachPass, coachTip } from '../analysis/typical'
import type { Session } from '../contracts'
import './coaching.css'
import { U } from './format'
import { scrubTo } from './marker'
import { PhaseBar, phasesOf } from './PhaseBar'
import { store, useStore } from './store'
import { sampleAtLapDist } from './WhereTime'

/** After the selection's effects (the lap-start marker, the Player showing the lap) have run. */
function afterEffects(fn: () => void): void {
  requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(() => setTimeout(fn, 0)), 0))
}

export function goToCorner(s: Session, entryDist: number): void {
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

export type Row = [n: number, lost: string, doneIt: string, why: string, ranked: 0 | 1]
/** The page's rows; a session kept before they were has its ranked ones only. */
export const rowsOf = (s: Session): Row[] => {
  const c = s.coaching
  return (U.mph && c?.page?.mph || c?.page)?.rows
    ?? c?.rows.map((r): Row => [r.n, r.lost, r.doneIt, [(U.mph && r.mph || r).reason, r.brakeLine].filter(Boolean).join('\n'), 1]) ?? []
}

function Corner({ s, row: [n, lost, done, why, ranked] }: { s: Session; row: Row }) {
  const c = s.corners?.list.find((x) => x.n === n), pass = ranked ? coachPass(s, n) : null, of = phasesOf(s, n), best = s.corners?.refLapN ?? s.summary.fastestN
  return (
    <li class={ranked ? 'co-row' : 'co-row quiet'}>
      <button type="button" class="co-go" disabled={!c} onClick={() => goToCorner(s, c!.startDist)} title={`Show C${n} on your fastest lap`}>
        <b>C{n}</b>
        <span class="co-lost">{lost}</span>
        <span class="co-done">{done === 'level' ? 'level with your best' : `matched on ${done}`}</span>
      </button>
      {of ? <PhaseBar of={of} /> : null}
      {why ? <p class="co-why">{why.split('\n').map((t) => <span key={t}>{t[0]?.toUpperCase()}{t.slice(1)}</span>)}</p> : null}
      <div class="co-acts">
        <button type="button" disabled={best == null || !c} aria-label={`Play C${n} of your best lap, over and over`} title="Your best lap through here, over and over"
          onClick={(e) => { if (e.detail) e.currentTarget.blur(); void import('./pass').then((m) => { m.loopLapPass(s, best!, n); if (innerWidth <= 700) document.querySelector('.slot-video')?.scrollIntoView({ block: 'start' }) }) }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg>Play
        </button>
        {/* WEB-155: the desktop's Compare; one that has nothing to show says why */}
        <button type="button" aria-label={`Compare at C${n}`} aria-disabled={!pass} title={coachTip(n, pass, !!ranked)}
          onClick={(e) => {
            if (e.detail) e.currentTarget.blur() // pressed with the pointer: Space is the two videos'
            void import('./atPass').then((m) => m.compareCorner(s, n, lost, why, !!ranked))
          }}>Compare</button>
      </div>
    </li>
  )
}

export default function WhereBody({ session: s }: { session: Session }) {
  useStore((x) => x.late)   // the thirds come with the late message
  const c = s.coaching
  if (!c) return null
  const rows = rowsOf(s)
  return (
    <div class="where-body coach">
      {c.empty ? <p>{c.empty.body}</p> : null}
      {c.sentence ? <p class="co-say">{c.sentence}</p> : null}
      {c.cause || c.start ? <p class="co-more">{[c.cause, c.start].filter(Boolean).join(' ')}</p> : null}
      {rows.length ? <ul class="co-rows" aria-label="Corners by the time lost against your best lap">{rows.map((r) => <Corner key={r[0]} s={s} row={r} />)}</ul> : null}
    </div>
  )
}
