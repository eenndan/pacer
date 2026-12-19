// Above the fold: the four numbers a driver wants first, each a large figure with its reason
// after it, and the page's one primary action on the right.

import type { ComponentChildren, VNode } from 'preact'
import type { Session } from '../contracts'
import { gap, lapTime, seconds } from './format'
import { useStore } from './store'

function Stat(props: { label: string; value: string; why?: ComponentChildren }) {
  return (
    <div class="stat">
      <div class="stat-label">{props.label}</div>
      <div class="stat-value">{props.value}</div>
      {props.why ? <div class="stat-why">{props.why}</div> : null}
    </div>
  )
}

/** The track's personal best (WEB-20), kept in IndexedDB: a badge, or the standing PB and the
 *  gap. Inline in the fastest lap's reason line, so its late arrival moves nothing. */
function Pb() {
  const pb = useStore((s) => s.pb)
  if (!pb) return null
  return pb.kind === 'pb' ? (
    <>
      {' · '}
      <span class="pb-badge" title="Best clean lap ever on this track">PB</span>
    </>
  ) : (
    <span class="pb" title="Your best clean lap ever on this track, and this session's gap to it">
      {' · '}PB {lapTime(pb.bestS)} · {gap(pb.gapS)}
    </span>
  )
}

export function SummaryStrip(props: { session: Session; exportSlot?: VNode }) {
  const { summary, laps } = props.session
  return (
    <section class="strip" aria-label="Session summary">
      <Stat
        label="Fastest lap"
        value={lapTime(summary.fastestS)}
        why={
          <>
            {summary.fastestN !== null ? `lap ${summary.fastestN} of ${laps.length}` : 'no timed lap'}
            <Pb />
          </>
        }
      />
      <Stat
        label="Gap to 2nd"
        value={gap(summary.gapToSecondS)}
        why={summary.gapToSecondS === null ? 'only one timed lap' : 'next-best lap'}
      />
      <Stat
        label="Laps"
        value={`${summary.cleanCount}/${summary.lapCount}`}
        why="clean / total"
      />
      <Stat
        label="Consistency"
        value={summary.spreadS === null ? '—' : seconds(summary.spreadS)}
        why={
          summary.spreadS === null ? (
            'needs two clean laps'
          ) : (
            <>
              spread of clean laps{summary.sigmaS !== null ? <small> · σ {seconds(summary.sigmaS)}</small> : null}
            </>
          )
        }
      />
      <div class="strip-action">
        {props.exportSlot ?? (
          <button class="primary" type="button" disabled title="Export arrives with WEB-17">
            Export fastest lap
          </button>
        )}
      </div>
    </section>
  )
}
