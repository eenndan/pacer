// The session view: the summary strip on top, then video / map / chart and the lap table.
// The map, chart, video and export come from other packages (WEB-15/16/17) and arrive as
// slots, all of them filled (boot.ts).

import type { VNode } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import './app.css'
import { installKeys } from './keys'
import { LapTable } from './LapTable'
import { useStore } from './store'
import { SummaryStrip } from './SummaryStrip'
import { WhereTime } from './WhereTime'
import { LazyGMeter, LazyStats } from './lazySlots'

export interface AppProps {
  mapSlot: VNode
  videoSlot: VNode
  chartSlot: VNode
  exportSlot: VNode
}

const phone = matchMedia('(max-width: 700px)')
const Slot = (props: { area: string; child: VNode }) => <div class={`slot slot-${props.area}`}>{props.child}</div>

function Scanning() {
  const scan = useStore((s) => s.scan)
  const files = useStore((s) => s.files)
  const pct = scan && scan.total > 0 ? Math.min(100, (100 * scan.done) / scan.total) : null
  return (
    <div class="scanning">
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
  const aside = useStore((s) => s.aside)
  useStore((s) => s.late)   // WEB-36: the late g-meter (and, rarely, coaching) re-renders the panels
  useStore((s) => s.sectorsRev)   // WEB-54: the Sectors / Splits tabs come and go with the lines

  useEffect(() => installKeys(), [])
  // WEB-191: on a phone the lost time comes right after the video, in the page's order too, so that the Tab key goes as the eye does.
  const [narrow, setNarrow] = useState(phone.matches)
  useEffect(() => { phone.onchange = () => setNarrow(phone.matches) }, [])

  // WEB-42: when a session view mounts, focus goes to its heading once — only if it was lost (on
  // the page body, or on a drop-screen control that is now hidden), never taken from a control.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const el = heading.current
    const a = document.activeElement as HTMLElement | null
    const lost = !a || a === document.body || !a.isConnected || a.offsetParent === null
    if (el && lost) el.focus({ preventScroll: true })
  }, [session])

  return (
    <main class="session">
      {/* WEB-42: the one live region of the view — the error line and the session's notice are
          announced from here, politely; it is always in the DOM so a change is heard. */}
      <div class="live" aria-live="polite">
      {error ? (
        <div class={session ? 'error' : 'error alone'}>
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
        <div class="notice video-only-line">
          <span>{session.notice}</span>
          <button type="button" class="again" onClick={() => location.reload()}>
            Choose another file
          </button>
        </div>
      ) : session?.notice ? (
        <div class="notice">
          <span>{session.notice}</span>
        </div>
      ) : null}
      {aside ? <div class="notice"><span>{aside}</span></div> : null}
      </div>
      {session?.videoOnly ? (
        // WEB-41: nothing to time (no GPS, or the kart never moved): the reason, the video, a way out.
        <div class="main video-only">
          <Slot area="video" child={props.videoSlot} />
        </div>
      ) : session ? (
        <>
          <header class="track">
            <h1 class="track-name" ref={heading} tabIndex={-1}>{session.track.name ?? 'Unknown track'}</h1>
            {session.track.provisional ? <span class="note">(provisional timing)</span> : null}
            <span class="note file">· {session.name}</span>
            {demo ? (
              <span class="demo-tag" title="Generated, not filmed: a simulated kart on a fictional circuit">
                Demo<span class="c-hide"> — synthetic data</span>
              </span>
            ) : null}
            <span class="track-end">
              {session.summary.fastestN !== null ? (
                <button type="button" class="debrief-btn" onClick={(e) => { const b = e.currentTarget; void import('./Debrief').then((m) => m.openDebrief(b)) }}>Debrief</button>
              ) : null}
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
            <Slot area="video" child={props.videoSlot} />
            {narrow && <WhereTime session={session} />}
            <Slot area="map" child={props.mapSlot} />
            <Slot area="chart" child={props.chartSlot} />
            <LapTable session={session} />
          </div>
          {/* The secondary panels, collapsed (WEB-1); WEB-36 adds the g-meter and Stats. */}
          <div class="secondary">
            {!narrow && <WhereTime session={session} />}
            <LazyStats session={session} />
            <LazyGMeter session={session} />
          </div>
        </>
      ) : error ? null : (
        <Scanning />
      )}
    </main>
  )
}
