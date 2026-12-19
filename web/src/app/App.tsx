// The session view: the summary strip on top, then video / map / chart and the lap table.
// The map, chart, video and export come from other packages (WEB-15/16/17) and arrive as
// slots; an unfilled slot shows a labelled placeholder box so the layout holds.

import type { VNode } from 'preact'
import { useEffect } from 'preact/hooks'
import './app.css'
import { installKeys } from './keys'
import { LapTable } from './LapTable'
import { useStore } from './store'
import { SummaryStrip } from './SummaryStrip'
import { WhereTime } from './WhereTime'

export interface AppProps {
  mapSlot?: VNode
  videoSlot?: VNode
  chartSlot?: VNode
  exportSlot?: VNode
}

function Slot(props: { area: string; label: string; child?: VNode }) {
  return (
    <div class={`slot slot-${props.area}`}>
      {props.child ?? <div class="placeholder">{props.label}</div>}
    </div>
  )
}

function Scanning() {
  const scan = useStore((s) => s.scan)
  const files = useStore((s) => s.files)
  const pct = scan && scan.total > 0 ? Math.min(100, (100 * scan.done) / scan.total) : null
  return (
    <div class="scanning" aria-live="polite">
      <div>{files.length ? files.map((f) => f.name).join(', ') : 'scanning…'}</div>
      <div class="note">reading GPS…</div>
      <div class={`bar${pct !== null ? ' determinate' : ''}`}>
        <i style={pct !== null ? { width: `${pct.toFixed(1)}%` } : undefined} />
      </div>
    </div>
  )
}

export function App(props: AppProps) {
  const session = useStore((s) => s.session)
  const error = useStore((s) => s.error)
  const demo = useStore((s) => !!s.demo)

  useEffect(() => installKeys(), [])

  return (
    <div class="session">
      {error ? (
        <div class={session ? 'error' : 'error alone'} role="alert" aria-live="polite">
          <span title={error}>{error}</span>
          {session ? null : (
            // Never a dead end: back to the drop screen (a reload is the simplest clean slate).
            <button type="button" class="again" onClick={() => location.reload()}>
              Choose another file
            </button>
          )}
        </div>
      ) : null}
      {session?.videoOnly ? (
        // WEB-41: nothing to time (no GPS, or the kart never moved): the reason, the video, a way out.
        <>
          <div class="notice video-only-line" role="status">
            <span>{session.notice}</span>
            <button type="button" class="again" onClick={() => location.reload()}>
              Choose another file
            </button>
          </div>
          <div class="main video-only">
            <Slot area="video" label="Video" child={props.videoSlot} />
          </div>
        </>
      ) : session ? (
        <>
          {session.notice ? (
            <div class="notice" role="status">
              <span>{session.notice}</span>
            </div>
          ) : null}
          <header class="track">
            <span class="track-name">{session.track.name ?? 'Unknown track'}</span>
            {session.track.provisional ? <span class="note">(provisional timing)</span> : null}
            <span class="note file">· {session.name}</span>
            {demo ? (
              <span class="demo-tag" title="Generated, not filmed: a simulated kart on a fictional circuit">
                Demo — synthetic data
              </span>
            ) : null}
            <span class="track-end">
              {/* Back to the drop screen: the page without its query is the clean slate (a real
                  session stays in the Recent list there). */}
              {demo ? (
                <a class="demo-own" href={location.pathname}>
                  Use your own file
                </a>
              ) : (
                <a class="open-other" href={location.pathname}>
                  Open another
                </a>
              )}
            </span>
          </header>
          <SummaryStrip session={session} exportSlot={props.exportSlot} />
          <div class="main">
            <Slot area="video" label="Video" child={props.videoSlot} />
            <Slot area="map" label="Track map" child={props.mapSlot} />
            <Slot area="chart" label="Speed chart" child={props.chartSlot} />
            <LapTable session={session} />
          </div>
          <WhereTime session={session} />
        </>
      ) : error ? null : (
        <Scanning />
      )}
    </div>
  )
}
