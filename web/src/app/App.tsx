// The session view: a head, then the video, the map and the chart, and beside them one column with everything else in tabs
// (WEB-209; before, most of it lay in closed panels under the page). On a phone the video stays on top and the map with the
// chart is a tab too. The map, chart, video and export come from other packages and arrive as slots (boot.ts).

import { TEXT } from '../kit/textSize'
import { gently } from '../kit/theme'
import type { ComponentChildren, VNode } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import './app.css'
import type { Session } from '../contracts'
import { Head, IconButton, PickerHost } from './Head'
import { Icon } from './icons'
import { installKeys } from './keys'
import { LapTable } from './LapTable'
import { AllOf, Room, unkeptSays } from './Others'
import { LazyNewer, LazyPutIn, LazyShortcuts, LazyStats, LazyWhere } from './lazySlots'
import { applySizes, type Area, limitsOf, panels, phone, setPanels, setSize, showTab, sizeOf, type Sizes, type Tab, TABS, toggleMax, usePanels } from './panels'
import { unseen } from '../analysis/unseen'
import { useStore } from './store'
import { ownLap } from '../social/ownLap'

export interface AppProps {
  mapSlot: VNode
  videoSlot: VNode
  chartSlot: VNode
  exportSlot: VNode
}

const Slot = (props: { area: string; child: VNode }) => <div class={`slot slot-${props.area}`}>{props.child}</div>

function Scanning() {
  const scan = useStore((s) => s.scan)
  const files = useStore((s) => s.files)
  const pct = scan && scan.total > 0 ? Math.min(100, (100 * scan.done) / scan.total) : null
  return (
    <div class="scanning">
      <div>{files.length ? files.map((f) => f.name).join(', ') : 'scanning…'}</div>
      <div class="note">Reading GPS…</div>
      <div class={`bar${pct !== null ? ' determinate' : ''}`}>
        <i style={pct !== null ? { width: `${pct.toFixed(1)}%` } : undefined} />
      </div>
    </div>
  )
}

function MaxButton({ area, name }: { area: Area; name: string }) {
  const on = usePanels().max === area
  return <IconButton n={on ? 'min' : 'max'} class="small max" label={on ? 'Back to all panels (Esc)' : `Make the ${name} fill the page`} pressed={on} onClick={() => toggleMax(area)} />
}
/** A panel's own line: its name, what can be done with it. A double click makes it fill the page. */
function PaneHead(props: { area: Area; title: string; children?: ComponentChildren }) {
  return (
    <div class="pane-head" onDblClick={(e) => { if (!(e.target as Element).closest('button')) toggleMax(props.area) }}>
      <h2>{props.title}</h2>
      {props.children}
      <MaxButton area={props.area} name={props.title.toLowerCase()} />
    </div>
  )
}

/** What is dragged between two panels. `k` is the size it sets; `flow`: which way it moves. */
function Splitter({ k, flow, label }: { k: keyof Sizes; flow: 'x' | 'y'; label: string }) {
  const el = useRef<HTMLDivElement>(null), [now, set] = useState(sizeOf(k))
  const main = (): HTMLElement => el.current!.parentElement!
  const put = (v?: number): void => { setSize(main(), k, v); set(sizeOf(k)) }
  const drag = (e: PointerEvent): void => {
    const b = el.current!
    if (e.button || !b) return
    e.preventDefault()
    b.setPointerCapture(e.pointerId)
    b.classList.add('on')
    const r = main().getBoundingClientRect(), stacked = getComputedStyle(main()).getPropertyValue('--stacked').trim() === '1'
    const move = (m: PointerEvent): void => {
      if (k === 'side') put(r.right - m.clientX)
      else if (flow === 'y') put((m.clientY - r.top) / r.height)
      else put((m.clientX - r.left) / (r.width - (stacked ? 0 : sizeOf('side'))))
    }
    const up = (): void => { b.classList.remove('on'); b.removeEventListener('pointermove', move); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up) }
    b.addEventListener('pointermove', move)
    b.addEventListener('pointerup', up)
    b.addEventListener('pointercancel', up)
  }
  const key = (e: KeyboardEvent): void => {
    const way = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
    if (e.altKey || (!way && e.key !== 'Home')) return
    e.preventDefault()
    e.stopPropagation()
    if (!way) put()
    else put(sizeOf(k) + (k === 'side' ? -way * 24 : way * 0.03))
  }
  const [lo, hi] = limitsOf(k), at = Math.round((100 * (now - lo)) / (hi - lo))
  return <div ref={el} class={`split split-${k}`} role="separator" tabIndex={0} aria-orientation={flow === 'x' ? 'vertical' : 'horizontal'} aria-label={label} aria-valuenow={at} aria-valuemin={0} aria-valuemax={100}
    title="Drag to resize; double-click for the first size" onPointerDown={drag} onKeyDown={key} onDblClick={() => put()} />
}

function Side({ session, view }: { session: Session; view?: Session | null | undefined }) {
  const { tab: asked, max } = usePanels()
  const [narrow, setNarrow] = useState(phone.matches)
  useEffect(() => { phone.onchange = () => setNarrow(phone.matches) }, [])
  const tab: Tab = (asked === 'track' && !narrow) || (view && asked !== 'track') ? 'laps' : asked
  // a tab once opened stays as it was left
  const [seen, see] = useState<Tab[]>([tab])
  useEffect(() => { if (!seen.includes(tab)) see([...seen, tab]) }, [tab])
  // SRV-35: the other tabs are of the measured laps
  const list = TABS.filter(([t]) => (t !== 'track' || narrow) && (!view || t === 'track' || t === 'laps') && (t !== 'coach' || session.coaching) && (t === 'laps' || t === 'track' || session.laps.length))
  const key = (e: KeyboardEvent): void => {
    if (e.altKey) return   // the next corner's: who had pressed "Corners" came to "Coaching" with the keys that stand under the film (SRV-103)
    const i = list.findIndex(([t]) => t === tab), n = list.length
    const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    e.stopPropagation()
    showTab(list[to]![0])
    document.getElementById(`side-tab-${list[to]![0]}`)?.focus()
  }
  useEffect(() => { document.getElementById(`side-tab-${tab}`)?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [tab])
  const pane = (t: Tab, child: ComponentChildren) => (
    <div key={t} class={`side-panel side-${t}`} role="tabpanel" id={`side-panel-${t}`} aria-labelledby={`side-tab-${t}`} hidden={t !== tab}>{child}</div>
  )
  const live = (t: Tab): boolean => t === tab || seen.includes(t)
  return (
    <section class="pane pane-side" aria-label="Laps and figures">
      <div class="side-head" onDblClick={(e) => { if (!(e.target as Element).closest('button')) toggleMax('side') }}>
        <div class="side-tabs" role="tablist" aria-label="Laps, corners, coaching, figures and marks" onKeyDown={key}>
          {list.map(([t, name]) => (
            <button type="button" role="tab" key={t} id={`side-tab-${t}`} aria-selected={t === tab} aria-controls={`side-panel-${t}`} tabIndex={t === tab ? 0 : -1}
              onClick={() => { if (t === tab && phone.matches) scrollTo({ top: 0, behavior: gently() }); showTab(t) }}>{name}</button>
          ))}
        </div>
        <MaxButton area="side" name="tabs" />
      </div>
      <div class="side-body" data-max={max === 'side' ? '' : undefined}>
        {pane('laps', <LapTable session={view ?? session} />)}
        {pane('corners', live('corners') ? <LazyStats session={session} part="corners" shown={tab === 'corners'} /> : null)}
        {pane('coach', live('coach') ? <LazyWhere session={session} /> : null)}
        {pane('stats', live('stats') ? <LazyStats session={session} part="stats" shown={tab === 'stats'} /> : null)}
        {pane('marks', live('marks') ? <LazyStats session={session} part="marks" shown={tab === 'marks'} /> : null)}
      </div>
    </section>
  )
}

function Main(props: AppProps & { session: Session; view?: Session | null | undefined }) {
  const { tab, max } = usePanels(), box = useRef<HTMLDivElement>(null), [narrow, setNarrow] = useState(phone.matches)
  useEffect(() => {
    const turn = (): void => setNarrow(phone.matches)
    phone.addEventListener('change', turn)
    return () => phone.removeEventListener('change', turn)
  }, [])
  useLayoutEffect(() => {
    const el = box.current!
    applySizes(el)
    // by the room there is, not the window's width: the rail beside the page opens and closes
    // In a low window one of 1280 has them too: under each other the map and the tabs had 216 and 310 px, and of seven corners two were to be seen (SRV-103).
    const fit = (): void => void el.toggleAttribute('data-stacked', el.clientWidth < (innerHeight < 760 && matchMedia('(pointer: fine)').matches ? 1120 : 1230) * TEXT)
    const ro = new ResizeObserver(fit)
    fit()
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // WEB-225: a phone's video, its place gone up to the last strip of it, is small in that strip (app.css, data-mini).
  useEffect(() => {
    const look = (): void => {
      const el = box.current!, v = el.querySelector('.pane-video')!, r = v.getBoundingClientRect()
      if (!r.height) return   // another page is shown, and it is that one's scroll (SRV-100)
      el.toggleAttribute('data-mini', phone.matches && !v.querySelector('.fs') && r.bottom <= 97 && getComputedStyle(v).position === 'sticky' /* it does not stay where there is no room for it */)
    }
    const back = new ResizeObserver(look)   // shown again
    back.observe(box.current!.querySelector('.pane-video')!)
    addEventListener('scroll', look, { passive: true })
    addEventListener('resize', look)
    return () => { back.disconnect(); removeEventListener('scroll', look); removeEventListener('resize', look) }
  }, [])
  useEffect(() => void dispatchEvent(new Event('resize')), [max]) // the small video in the corner goes, or may come (inSight.ts)
  useEffect(() => {
    // before the keys of what lies under it: a pass, a zoomed chart
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || !panels().max || document.querySelector('dialog[open], .slot-video.fs, .picker, .menu')) return
      setPanels({ max: null })
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    addEventListener('keydown', esc, true)
    return () => removeEventListener('keydown', esc, true)
  }, [])
  // Tab goes as the eye does (WEB-251): the column at the right after what is left of it, a phone's tabs before what they open.
  const side = <Side key="side" session={props.session} view={props.view} />
  return (
    <div class="main" ref={box} data-tab={tab} data-max={max ?? undefined}>
      <div key="video" class="pane pane-video"><Slot area="video" child={props.videoSlot} /></div>
      {narrow ? side : null}
      <div key="map" class="pane pane-map">
        <PaneHead area="map" title="Track map">
          {props.view ? null : <button type="button" class="act small" data-cmd="Lap race" aria-keyshortcuts="R" title="Every clean lap leaves the line together on the map (R)" onClick={() => dispatchEvent(new Event('pacer:race'))}><Icon n="race" /><span>Race laps</span></button>}
        </PaneHead>
        <Slot area="map" child={props.mapSlot} />
      </div>
      <div key="chart" class="pane pane-chart">
        <PaneHead area="chart" title={props.view ? 'Speed' : 'Speed and gap'}>
          {props.view ? null : <button type="button" class="act small" aria-keyshortcuts="N" title="Zoom to the next place this lap lost time (N)" onClick={() => void import('./pass').then((m) => m.nextLoss())}><Icon n="next" /><span>Next loss</span></button>}
        </PaneHead>
        <Slot area="chart" child={props.chartSlot} />
      </div>
      {narrow ? null : side}
      <Splitter k="a" flow="x" label="Width of the video" />
      <Splitter k="map" flow="y" label="Height of the map" />
      <Splitter k="top" flow="y" label="Height of the video" />
      <Splitter k="side" flow="x" label="Width of the tabs" />
    </div>
  )
}

export function App(props: AppProps) {
  const session = useStore((s) => s.session), view = useStore((s) => s.view)
  const error = useStore((s) => s.error)
  const unkept = useStore((s) => s.unkept), aside = useStore((s) => s.aside), { tools } = usePanels()
  useStore((s) => s.late)   // WEB-36: the late g-meter (and, rarely, coaching) re-renders the panels
  useStore((s) => s.sectorsRev)   // WEB-54: the Sectors / Splits tabs come and go with the lines

  useEffect(() => installKeys(), [])

  // WEB-42: when a session view mounts, focus goes to its heading once — only if it was lost (on
  // the page body, or on a drop-screen control that is now hidden), never taken from a control.
  // With the page, not after it: social/keepPlace.ts sees to what nobody has, and had whoever opened a kept one in the navigation (SRV-105).
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => setPanels({ max: null, picker: false }), [session])
  useLayoutEffect(() => {
    const el = heading.current
    const a = document.activeElement as HTMLElement | null
    const lost = !a || a === document.body || !a.isConnected || a.offsetParent === null
    if (el && lost) (el.getClientRects().length ? el : document.querySelector<HTMLElement>('.session [role=tab][aria-selected=true]'))?.focus({ preventScroll: true })   // a phone shows no heading
  }, [session])

  return (
    <main class="session" data-tools={tools || undefined}>
      {/* WEB-42: the one live region of the view — the error line and the session's notice are
          announced from here, politely; it is always in the DOM so a change is heard. */}
      <div class="app-live" aria-live="polite">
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
          <button type="button" class="again" onClick={ownLap}>What does it take?</button>
          <a class="act go" href="#/compare?video">Line it up with a lap</a>
          <button type="button" class="again" onClick={() => location.reload()}>
            Choose another file
          </button>
        </div>
      ) : session?.notice ? (
        <div class="notice">
          <span>{session.notice}</span>
        </div>
      ) : null}
      {session && !session.videoOnly ? unseen(session.raw, [], false).map((t) => <div key={t} class="notice"><span>{t}</span></div>) : null}
      {session && !session.videoOnly ? <LazyNewer class="notice" act="again" /> : null}
      {session?.summary.fastestN === null ? <LazyPutIn /> : null}
      {aside ? <div class="notice"><span>{aside}</span>{session?.summary.fastestN != null ? <AllOf /> : null}</div> : null}
      {unkept ? <div class="notice"><span>{unkeptSays(unkept)}</span><Room /></div> : null}
      </div>
      {session?.videoOnly ? (
        // WEB-41: nothing to time (no GPS, or the kart never moved): the reason, the video, a way out.
        <div class="main video-only">
          <div class="pane pane-video"><Slot area="video" child={props.videoSlot} /></div>
        </div>
      ) : session ? (
        <>
          <Head session={view ?? session} exportSlot={props.exportSlot} heading={heading} />
          <PickerHost session={session} />
          <Main session={session} view={view} {...props} />
          <LazyShortcuts />
        </>
      ) : error ? null : (
        <Scanning />
      )}
    </main>
  )
}
