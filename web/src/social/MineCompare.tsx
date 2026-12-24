// A lap of one recording of mine against a lap of another (WEB-127), nothing shared: both read from their Sessions kept in this
// browser, no video file asked for. Drawn as a shared lap's analysis is (Study.tsx): one Session made of the two laps, the app's own map, chart and Δ,
// and where the time goes corner by corner. Two laps that are not of one layout get no Δ, and the page says why.

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './library.css'
import { deltaBetween } from '../analysis/compare'
import { U, gap, kmh, lapTime, metres } from '../app/format'
import { askAligned } from '../compare/ask'
import { SpeedChart } from '../app/SpeedChart'
import { TrackMap } from '../app/TrackMap'
import type { Lap, Session } from '../contracts'
import { get } from '../store/db'
import { type CachedSession, nameOf } from '../store/sessions'
import type { LapTelemetry } from './contracts'
import { CornersLater, showStage } from './CornersLater'
import { type Layouts, layouts, shapeOf } from './layouts'
import type { Corner } from './learn'
import { type Kept, bestOf, drivenAt, kept, look } from './libraryWork'
import { atFraction } from './maths'
import { to } from './routes'
import { toSession } from './toSession'
import { Failed, Heading, LapMap, day, telemetryOfLap, useAsync } from './ui'

const WHY = { dropout: 'dropout', 'off-line': 'off line', 'missing-chapter': 'chapter gap' } as const
const partsOf = (at: string | null): [token: string, lap: number] => { const [t = '', n = ''] = (at ?? '').split('.'); return [t, Number(n)] }
const titleOf = ({ rec }: Kept): string => `${nameOf(rec)} · ${day(drivenAt(rec))}`

interface Side { k: Kept; session: Session; lap: Lap; tele: LapTelemetry; /** Laid on the other side's lap. */ on?: LapTelemetry }
async function sideOf(k: Kept, n: number): Promise<Side | null> {
  const session = (await get<CachedSession>('cache', k.rec.id))?.session
  const lap = session && (session.laps.find((l) => l.n === n && l.valid) ?? bestOf(session)), tele = lap && telemetryOfLap(session, lap)
  return tele ? { k, session, lap, tele } : null
}

function differ(how: Exclude<Layouts, 'same'>, a: Side, b: Side): string {
  if (how === 'turned') return 'These two laps go round opposite ways, so the same metre of one is another place on the other: there is no Δ between them.'
  if (how === 'line') return "These two laps look like one circuit timed from two different places, so they don't begin at the same one: there is no Δ between them. The lap times still compare."
  const [m, n] = [metres(a.tele.lengthM), metres(b.tele.lengthM)]
  return `These two laps are of two different layouts: ${m === n ? `both ${m} round, by another line` : `${m} round, and ${n}`}. There is no Δ between them, and their lap times don't compare.`
}

function Pick(props: { legend: string; all: Kept[]; same: Set<string> | null; side: Side; on: (at: string) => void }) {
  const { side, same } = props, laps = side.session.laps.filter((l) => l.valid)
  const option = (k: Kept) => <option key={k.rec.id} value={k.token}>{titleOf(k)}</option>
  const best = (token: string) => props.on(`${token}.${props.all.find((k) => k.token === token)!.rec.fastestN}`)
  const near = props.all.filter((k) => same?.has(k.token)), far = props.all.filter((k) => !same?.has(k.token))
  return (
    <fieldset>
      <legend>{props.legend}</legend>
      <select aria-label={`${props.legend}: recording`} value={side.k.token} onChange={(e) => best(e.currentTarget.value)}>
        {same ? <>{near.length ? <optgroup label="Same layout">{near.map(option)}</optgroup> : null}{far.length ? <optgroup label="Other layouts and tracks">{far.map(option)}</optgroup> : null}</> : far.map(option)}
      </select>
      <select aria-label={`${props.legend}: lap`} value={side.lap.n} onChange={(e) => props.on(`${side.k.token}.${e.currentTarget.value}`)}>
        {laps.map((l) => <option key={l.n} value={l.n}>Lap {l.n} · {lapTime(l.timeS)}{l.n === side.session.summary.fastestN && !side.session.track.provisional ? ' ★' : l.clean ? '' : ` · ${WHY[l.excludedBy ?? 'dropout']}`}</option>)}
      </select>
      <p class="note">{side.k.rec.track ?? 'Unknown track'}, {metres(side.tele.lengthM)}</p>
    </fieldset>
  )
}

export default function MineCompare(props: { a: string | null; b: string | null }) {
  // Which recordings there are, and the shape of each one's best lap: once.
  const list = useAsync(async () => {
    const all = (await kept()).filter((k) => k.rec.cached && k.rec.fastestN !== null), seen = new Set<string>(), out: Kept[] = []
    for (const k of all) if (!seen.has(k.token) && await look(k.rec)) { seen.add(k.token); out.push(k) }   // a copy of the same files is the same recording
    return out
  }, [], 'still')
  const all = list.data, [ta, na] = partsOf(props.a), [tb, nb] = partsOf(props.b)
  const pair = useAsync(async () => {
    if (!all) return null
    const ka = all.find((k) => k.token === ta), a = ka && await sideOf(ka, na)
    if (!a) return { at: `${props.a} ${props.b}`, a: null, b: null, how: null, same: new Set<string>() }
    const mine = shapeOf(a.tele), same = new Set(all.filter((k) => k.rec.lib?.shape && layouts(mine, k.rec.lib.shape) === 'same').map((k) => k.token))
    // Unless the address names one: my quickest lap on this layout in another recording.
    const kb = all.find((k) => k.token === tb) ?? all.filter((k) => k !== ka && same.has(k.token)).sort((x, y) => x.rec.fastestS! - y.rec.fastestS!)[0]
    const b = (kb && await sideOf(kb, kb.token === tb ? nb : 0)) || null
    const how = b && layouts(mine, shapeOf(b.tele))
    if (b && how === 'same') b.on = (await askAligned(a.tele, b.tele, [])).lap
    return { at: `${props.a} ${props.b}`, a, b, how, same }
  }, [all, props.a, props.b])
  const [last, keep] = useState<typeof pair.data>(null)   // the two before stand until the next are read: nothing jumps
  useEffect(() => { if (pair.data) keep(pair.data) }, [pair.data])
  const d = pair.data ?? last

  if (list.error || pair.error) return <Failed line={(list.error ?? pair.error)!} retry={list.error ? list.retry : pair.retry} />
  if (!all || !d) return <div class="soc-study" aria-busy="true" aria-label="Loading the laps"><div class="soc-skel head" /><div class="soc-skel map" /></div>
  const back = <a class="soc-act" href="#/library">Back to the library</a>
  if (!d.a) {
    return (
      <article class="soc-study"><header class="soc-study-head"><Heading title="Compare two laps of mine" /><div class="soc-acts">{back}</div></header>
        <p class="soc-empty">That recording isn't in this browser's library with its laps. Open it once, or pick another in the library.</p></article>
    )
  }
  const { a, b, how } = d, go = (x: string, y: string | null) => { history.replaceState(null, '', to.mine(x, y)); dispatchEvent(new HashChangeEvent('hashchange')) }
  const atA = `${a.k.token}.${a.lap.n}`, atB = b && `${b.k.token}.${b.lap.n}`
  return (
    <article class="soc-study">
      <header class="soc-study-head">
        <Heading title="Compare two laps of mine" />
        <p class="note">Read from this browser; nothing is shared, and the video files are not needed.</p>
        <div class="soc-acts">{back}{b ? <button type="button" class="soc-act" onClick={() => go(atB!, atA)}>Swap the two</button> : null}</div>
      </header>
      <section class="soc-panel lib-sides" aria-label="The two laps" aria-busy={!pair.data}>
        <Pick legend="This lap" all={all} same={null} side={a} on={(x) => go(x, null)} />
        {b ? <Pick legend="Compared with" all={all} same={d.same} side={b} on={(y) => go(atA, y)} />
          : <OtherOnes all={all.filter((k) => k !== a.k)} on={(y) => go(atA, y)} />}
      </section>
      {b && how === 'same' ? <Together key={`${atA} ${atB}`} a={a} b={b} /> : b ? (
        <>
          <p class="soc-panel lib-differ" role="status">{differ(how as Exclude<Layouts, 'same'>, a, b)}</p>
          <div class="lib-sides">
            {[a, b].map((s, i) => <section key={i} class="soc-panel" aria-label={i ? 'The other lap' : 'This lap'}><p class="note"><b class="tnum">{lapTime(s.lap.timeS)}</b> · {titleOf(s.k)}</p><div class="lib-apart"><LapMap class="soc-map" trace={s.tele} /></div></section>)}
          </div>
        </>
      ) : null}
    </article>
  )
}

/** No other recording of this layout: said, with the others there to be picked all the same. */
function OtherOnes(props: { all: Kept[]; on: (at: string) => void }) {
  return (
    <fieldset>
      <legend>Compared with</legend>
      <p>No other recording here is of this layout yet.</p>
      {props.all.length ? (
        <select aria-label="Compared with: recording" value="" onChange={(e) => props.on(`${e.currentTarget.value}.${props.all.find((k) => k.token === e.currentTarget.value)!.rec.fastestN}`)}>
          <option value="">Another layout or track…</option>
          {props.all.map((k) => <option key={k.rec.id} value={k.token}>{titleOf(k)}</option>)}
        </select>
      ) : null}
    </fieldset>
  )
}

function Together({ a, b }: { a: Side; b: Side }) {
  const { tele } = a, last = tele.t.length - 1
  const [corners, setCorners] = useState<Corner[]>([]), both = useMemo((): [LapTelemetry, LapTelemetry] => [tele, b.tele], [tele, b.tele])
  const session = useMemo(() => toSession(`${a.k.token}.${a.lap.n}`, nameOf(a.k.rec), a.k.rec.track ?? '', [{ tele, label: 'this lap' }, { tele: b.on!, label: 'the other lap' }], corners), [a, b, corners])
  const map = useRef<((i: number | null) => void) | null>(null), chart = useRef<((i: number | null) => void) | null>(null)
  const root = useRef<HTMLDivElement>(null), place = useRef(0), [at, setAt] = useState(0)
  const move = useCallback((f: number) => {
    place.current = Math.min(1, Math.max(0, f))
    const i = Math.round(place.current * last)
    map.current?.(i)
    chart.current?.(i)
    setAt(place.current)
  }, [last])
  useEffect(() => move(place.current), [session])   // a new Session clears the views' markers
  const i = Math.round(at * last)
  const said = `${metres(at * tele.lengthM)} · ${kmh(tele.speed[i]!)} vs ${kmh(atFraction(b.on!.speed, at))} ${U.speed} · Δ ${gap(deltaBetween(session, 1, 2, session.t[i]!))}`
  const key = (e: KeyboardEvent) => {
    const step = (e.shiftKey ? 10 : 1) / 200, f = { ArrowLeft: at - step, ArrowRight: at + step, Home: 0, End: 1 }[e.key]
    if (f === undefined) return
    move(f)
    e.preventDefault()
  }
  const [first, d] = [Math.round(a.lap.timeS * 1000), Math.round(a.lap.timeS * 1000) - Math.round(b.lap.timeS * 1000)]
  return (
    <div class="soc-study" ref={root}>
      <p class="soc-panel lib-differ" role="status"><span class="tnum">{lapTime(first / 1000)}</span> against <span class="tnum">{lapTime(b.lap.timeS)}</span>: {d ? <>this lap is <span class={d < 0 ? 'faster' : 'slower'}>{(Math.abs(d) / 1000).toFixed(3)} s {d < 0 ? 'quicker' : 'slower'}</span></> : 'the same time'}.</p>
      <section class="soc-panel soc-lap-map" aria-label="Map"><TrackMap session={session} lapN={1} secondaryLapN={2} ghost markerRef={map} /></section>
      <section class="soc-panel soc-lap-chart" aria-label="Speed and Δ">
        <p class="soc-legend"><span><i class="sw solid" />This lap</span><span><i class="sw dash" />The other {lapTime(b.lap.timeS)}</span><b class="tnum">{said}</b></p>
        <div class="soc-chart" role="slider" tabIndex={0} aria-label="Position on the lap" aria-valuemin={0} aria-valuemax={Math.round(tele.lengthM)} aria-valuenow={Math.round(at * tele.lengthM)} aria-valuetext={said} onKeyDown={key}>
          <SpeedChart session={session} lapN={1} secondaryLapN={2} compare markerRef={chart} onScrub={(k) => move(k / last)} />
        </div>
      </section>
      <CornersLater post={{ id: session.key }} outline={[]} vs={{ id: `${b.k.token}.${b.lap.n}` }} both={both} mine isMine other="the other lap" film={false} at={at} onCorners={setCorners}
        onGo={(c) => { showStage(root.current); move(c.enter) }} />
    </div>
  )
}
