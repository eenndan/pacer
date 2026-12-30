// WEB-209: the head of the analysis page: where this was, what the weather was, the best lap and how it stands, and what can be done
// with it. The figures are SummaryStrip's of before, in one line; what opens from the buttons is a chunk of its own (Menus.tsx).

import { Icon as Kit } from '../kit/Icon'
import type { VNode } from 'preact'
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { msText } from '../analysis/ideal'
import { wanderLevel } from '../analysis/wander'
import type { Session } from '../contracts'
import { about, gap, gapTo, lapTime, seconds } from './format'
import { Icon, type IconName } from './icons'
import { LazyConditions } from './lazySlots'
import { setPanels, showTools, toSteadier, usePanels } from './panels'
import { pickedRef, store, usePlace, useStore } from './store'

/** A time with its thousandths smaller. */
export function Time({ s, to, sure }: { s: number | null; to?: 1 | 2 | undefined; sure?: boolean }) {
  const [a, b] = about(lapTime(s), to, sure ? '' : '~').split('.')
  return b ? <>{a}<small>.{b}</small></> : <>{a}</>
}

function Pb() {
  const pb = useStore((s) => s.pb)
  if (!pb) return null
  const beside = () => { const s = store.get().session; if (s) void import('./best').then((m) => m.compareBest(s)).catch((x) => { console.error(x); store.set({ error: "A part of this page didn't load — reload it." }) }) }
  const hold = (e: MouseEvent) => e.preventDefault() // Space then plays the two (WEB-263)
  if (pb.kind === 'pb') return <button type="button" class="chip pb-badge" title="Best clean lap ever on this track. Press to put your best before it beside it" onMouseDown={hold} onClick={beside}>★ PB</button>
  return (
    <button type="button" class="chip pb" title="Your best clean lap ever on this track, and this session's gap to it. Press to put the two beside each other" onMouseDown={hold} onClick={beside}>
      PB {lapTime(pb.bestS)} <span class={pb.gapS < 0 ? 'faster' : pb.gapS > 0 ? 'slower' : undefined}>{gap(pb.gapS)}{pb.gapS > 0 ? ' ▼' : pb.gapS < 0 ? ' ▲' : ''}</span>
    </button>
  )
}

function Fact(props: { label: string; value: string; title: string; class?: string }) {
  return <div class={`fact ${props.class ?? ''}`} title={props.title}><span>{props.label}</span><b>{props.value}</b></div>
}

/** SRV-56: what is compared, posted and exported goes by the measured times: with others on the page the press puts those back first, and says so. */
const byMeasured = async (): Promise<void> => { if (store.get().view) await (await import('./Steadier')).measured() }
type Menu = 'share' | 'gear'
const open = (what: Menu) => (e: MouseEvent): void => {
  const from = e.currentTarget as HTMLElement
  void Promise.all([import('./Menus'), what === 'share' && byMeasured()]).then(([m]) => m).then((m) => m.openMenu(what, from)).catch((x) => { console.error(x); store.set({ error: "A part of this page didn't load — reload it." }) })
}

export function Head(props: { session: Session; exportSlot: VNode; heading: { current: HTMLHeadingElement | null } }) {
  const s = props.session, { summary: u, laps, ideal } = s, timed = u.fastestN !== null, est = s.estimate, top = laps.find((l) => l.n === u.fastestN), best = top?.label ?? u.fastestN, film = !!top?.by
  const demo = useStore((x) => !!x.demo), sel = useStore((x) => x.selectedLapN), ref = useStore(pickedRef), cross = useStore((x) => !!x.cross)
  const pair = cross ? 'Comparing' : ref !== null && ref !== sel ? `Lap ${sel} vs ${ref}` : null
  const { picker } = usePanels(), driver = useStore((x) => x.driver)
  const wide = useMemo(() => (est ? 0 : wanderLevel(s)), [s, s.laps, useStore((x) => x.late)]), second = u.gapToSecondS !== null && Math.round(1000 * u.gapToSecondS) < 1000 * wide   // SRV-30: no more is claimed than its GPS can tell
  // SRV-100: with another lap open the best one's time over it was read as that lap's (four of four).
  const one = est ? undefined : laps.find((l) => l.n === sel && l.n !== u.fastestN && l.valid), off = one && u.fastestS !== null ? gapTo(one.timeS, u.fastestS) : ''
  const name = (e: MouseEvent): void => { const b = e.currentTarget as HTMLElement; void import('./saveTrack').then((m) => m.saveAsTrack(s, b, true)).catch((x) => { console.error(x); store.set({ error: "A part of this page didn't load — reload it." }) }) }
  const prov = s.track.provisional, place = usePlace(s)
  return (
    <header class="head">
      <div class="head-where">
        <h1 class="track-name" ref={props.heading} tabIndex={-1} title={demo ? 'Generated, not filmed: a simulated kart on a fictional circuit' : undefined}>{place}</h1>
        <div class="head-sub">
          {demo ? null : <span class="file" title={s.name}>{s.name}</span>}
          {demo || s.track.name || !timed ? null : <button type="button" class="chip" onClick={name}>Name the track</button>}
          {driver ? <span class="chip">Driven by {driver}</span> : null}
          {prov ? <span class="chip" title="The start line was placed by Pacer, not known: drag it on the map">Provisional timing</span> : null}
          {demo ? null : <LazyConditions session={s} />}
        </div>
      </div>
      <div class="head-best" aria-label="Session summary" role="group">
        <div class="head-line">{place}{timed ? ` · lap ${one?.n ?? best} of ${laps.length}` : ''}</div>
        <div class="head-time" title={one ? `Lap ${one.n}, the one that is open. Your best is lap ${best}` : timed ? `Fastest lap: lap ${best} of ${laps.length}` : undefined}>{one ? <Time s={one.timeS} /> : timed ? <Time s={u.fastestS} to={top?.dp ?? est} sure={film && top?.by !== 'drift'} /> : 'No timed lap'}</div>
        <div class={timed && !est ? 'head-of has-debrief' : 'head-of'}>
          <span>{one ? `Lap ${one.n} of ${laps.length}, ${off} to your best` : timed ? `Best: lap ${best} of ${laps.length}` : u.lapCount ? `${u.lapCount} found, none passed the checks` : 'No lap found'}</span>
          {est || (wide && s.steady) ? <button type="button" class="chip drifted" title={film ? 'The times are read off the film where it is sure' : est ? 'GPS drifted here: the times are estimated without the drift' : 'How far the times can be trusted here, and steadier ones'} onClick={toSteadier}>{film ? 'Times from the film' : est ? 'Steadier times' : 'GPS drifted'}</button> : null}
          {est || one ? null : <Pb />}
          {timed && !est ? <button type="button" class="chip debrief-btn" title="The session in one page: the best lap, what to work on, every lap" onClick={(e) => { const b = e.currentTarget; void import('./Debrief').then((m) => m.openDebrief(b)) }}><Icon n="race" />{/* SRV-100: on a phone it stands over the time, which was taken for that of the lap that plays (three of five) */}<span>Debrief</span><span class="head-lap">{one ? `Lap ${one.n}, ${off}` : `Best lap ${best}`}</span></button> : null}
        </div>
      </div>
      <div class="head-facts">
        {ideal ? <Fact class={prov ? 'ideal muted' : 'ideal'} label="Ideal" value={wide ? `~${lapTime(Math.round(10 * ideal.totalS) / 10).slice(0, -2)}` : lapTime(ideal.totalS)}
          title={`Your quickest time through each corner and each straight, stitched into one lap: a target, ${msText(ideal.gapMs, 2)} s under your fastest (${ideal.laps} clean laps, ${ideal.corners} corners)`} /> : null}
        <Fact label="To 2nd" value={second || (est && u.gapToSecondS === 0) ? 'level' : u.gapToSecondS === null || u.fastestS === null ? gap(null) : about(gapTo(u.fastestS + u.gapToSecondS, u.fastestS), est)} title={second ? `The next-best lap is ${gap(u.gapToSecondS)} s: too near for GPS to tell here` : 'From the fastest lap to the next-best one'} />
        <Fact label="Clean" value={`${u.cleanCount}/${u.lapCount}`} title="The laps that count towards your best, of all laps found" />
        <Fact label="Usual lap" value={u.spreadS === null || u.fastestS === null ? '—' : about(gapTo(u.fastestS + u.spreadS, u.fastestS), est)} title={`Your middle clean lap against your best${u.sigmaS !== null && !est ? ` · σ ${seconds(u.sigmaS)}` : ''}`} />
      </div>
      <div class="head-acts">
        {timed ? <button type="button" class="act go" aria-label="Compare" aria-haspopup="dialog" aria-expanded={picker} data-cmd="Compare laps…" onMouseDown={(e) => e.preventDefault() /* Space goes on playing */} title="Put another lap beside this one (C: your best lap)" onClick={() => void byMeasured().then(() => setPanels({ picker: !picker }))}><Icon n="compare" /><span>{pair ?? 'Compare'}</span></button> : null}
        {timed ? <button type="button" class="act" aria-label="Share" aria-haspopup="menu" onClick={open('share')}><Icon n="share" /><span>Share</span></button> : null}
        {/* No timed lap, nothing to export (WEB-41) */}
        <div class="strip-action">{timed && !est ? props.exportSlot : null}</div>
        <MoreTools class="act tools" />
        <IconButton n="search" class="find" label="Find a command (⌘K)" keys="Meta+K" onClick={() => dispatchEvent(new Event('pacer:commands'))} />
        <IconButton n="gear" label="Settings" onClick={open('gear')} />
        <a class="act round" href={location.pathname} onClick={(e) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); dispatchEvent(new Event('pacer:add')) }} title={demo ? 'Use your own file' : 'Open another recording'} aria-label={demo ? 'Use your own file' : 'Open another recording'}><Icon n="open" /></a>
      </div>
    </header>
  )
}

/** The one place for what few need, most of it in every panel (app.css): it is there, or it is not. */
export function MoreTools(props: { class: string }) {
  const { tools } = usePanels(), word = tools ? 'Fewer tools' : 'More tools'
  return <button type="button" class={props.class} aria-expanded={tools} title="Frame by frame, marks, measuring, zoom, more colours for the map, laps timed from the film, the check against official times" onClick={() => showTools(!tools)} aria-label={word}><Kit name="dots-three" size={22} /><span>{word}</span></button>
}

export function IconButton(props: { n: IconName; label: string; keys?: string; pressed?: boolean; class?: string; onClick: (e: MouseEvent) => void }) {
  return <button type="button" class={`act round ${props.class ?? ''}`} aria-label={props.label} title={props.label} aria-keyshortcuts={props.keys} aria-pressed={props.pressed} onMouseDown={(e) => e.preventDefault()} onClick={props.onClick}><Icon n={props.n} /></button>
}

/** The picker's box under the head: its own chunk, there while it is open. */
export function PickerHost({ session }: { session: Session }) {
  const { picker } = usePanels(), [P, set] = useState<typeof import('./ComparePicker') | null>(null), was = useRef<Element | null>(null)
  useLayoutEffect(() => {
    if (picker) { was.current = document.activeElement; void import('./ComparePicker').then((m) => set(() => m)) }
    else if (was.current instanceof HTMLElement && was.current.isConnected && (document.activeElement === document.body || !document.activeElement)) was.current.focus({ preventScroll: true })
  }, [picker])
  return picker && P ? <P.default session={session} /> : null
}
