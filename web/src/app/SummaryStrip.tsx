// Above the fold: the four numbers a driver wants first, each a large figure with its reason
// after it, and the page's one primary action on the right. The fastest lap is the largest
// thing on the page; on a phone the strip keeps it, two small facts and the export button.

import type { ComponentChildren, VNode } from 'preact'
import type { Session } from '../contracts'
import { MIN_SPREAD_LAPS } from '../analysis/stats'
import { gap, lapTime, seconds } from './format'
import { msText } from '../analysis/ideal'

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six']
const count = (n: number) => WORDS[n] ?? String(n)
import { useStore } from './store'

function Stat(props: { label: string; value: string; why?: ComponentChildren; cls?: string }) {
  return (
    <div class={props.cls ? `stat ${props.cls}` : 'stat'}>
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
      {' · '}PB {lapTime(pb.bestS)} ·{' '}
      <span class={pb.gapS < 0 ? 'faster' : pb.gapS > 0 ? 'slower' : undefined}>{gap(pb.gapS)}</span>
    </span>
  )
}

/** WEB-32: the ideal lap and how far under the fastest it is (the desktop's "on the table", a
 *  difference of printed times), where the desktop shows one; muted on provisional timing, as the
 *  desktop mutes its stitched targets. In the reason line, so it moves nothing. */
function IdealFact(props: { session: Session }) {
  const i = props.session.ideal
  if (!i) return null
  const prov = props.session.track.provisional
  return (
    <span class={prov ? 'ideal muted' : 'ideal'}
      title={'Ideal lap: your quickest time through each corner and each straight, stitched into one lap — '
        + `a target, not a lap you drove (${i.laps} clean laps, ${i.corners} corners).`
        + (prov ? ' Provisional timing: the start line was placed, not known.' : '')}>
      {' · '}ideal {lapTime(i.totalS)} · −{msText(i.gapMs, 2)}
    </span>
  )
}

/** Why there is no fastest lap (WEB-41): none found, or found and none passed the checks. */
function noLapWhy(lapCount: number): string {
  if (lapCount === 0) return 'no lap found'
  return lapCount === 1 ? '1 lap found, it did not pass the checks' : `${lapCount} laps found, none passed the checks`
}

export function SummaryStrip(props: { session: Session; exportSlot?: VNode }) {
  const { summary, laps } = props.session
  const timed = summary.fastestN !== null
  // A second timed lap exists only when there is a gap to it (summarize: the second best candidate).
  const gapWhy = summary.gapToSecondS !== null ? 'next-best lap' : timed ? 'only one timed lap' : 'no timed lap'
  return (
    <section class="strip" aria-label="Session summary">
      <Stat
        cls="hero"
        label="Fastest lap"
        value={timed ? lapTime(summary.fastestS) : 'No timed lap'}
        why={
          timed ? (
            <>
              {`lap ${summary.fastestN} of ${laps.length}`}
              <Pb />
              <IdealFact session={props.session} />
            </>
          ) : (
            noLapWhy(summary.lapCount)
          )
        }
      />
      <Stat label="Gap to 2nd" value={gap(summary.gapToSecondS)} why={gapWhy} />
      <Stat
        label="Laps"
        value={`${summary.cleanCount}/${summary.lapCount}`}
        why="clean / total"
      />
      <Stat
        cls="c-hide"
        label="Consistency"
        value={summary.spreadS === null ? '—' : seconds(summary.spreadS)}
        why={
          summary.spreadS === null ? (
            `needs ${count(MIN_SPREAD_LAPS)} clean laps`
          ) : (
            <>
              spread of clean laps{summary.sigmaS !== null ? <small> · σ {seconds(summary.sigmaS)}</small> : null}
            </>
          )
        }
      />
      {/* No timed lap, nothing to export (WEB-41): the slot stays, empty, so the strip holds. */}
      <div class="strip-action">
        {!timed
          ? null
          : (props.exportSlot ?? (
              <button class="primary" type="button" disabled title="Export arrives with WEB-17">
                Export fastest lap
              </button>
            ))}
      </div>
    </section>
  )
}
