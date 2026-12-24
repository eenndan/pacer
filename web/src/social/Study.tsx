// "Open in analysis" (WEB-102): a shared lap in the analysis app's own map, speed chart, Δ strip and g-meter,
// read-only, against the record, one of the user's laps there or a lap of the open recording. The views get
// a Session made of the two laps (toSession.ts) and a marker of their own: the open session behind this page
// is not touched. What only a whole recording can say (its laps, coaching) is not on the page; the lap's own corners are (WEB-107).

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { deltaBetween } from '../analysis/compare'
import { askAligned } from '../compare/ask'
import { U, gap, kmh, lapTime, metres } from '../app/format'
import { loadGMeter } from '../app/lazySlots'
import { SpeedChart } from '../app/SpeedChart'
import { TrackMap } from '../app/TrackMap'
import type { TrackMapView } from '../app/trackMapView'
import { api } from './api'
import type { Clip } from './clipSync'
import type { Comment, LapTelemetry } from './contracts'
import { CornersLater, showStage } from './CornersLater'
import type { Corner } from './learn'
import { LapVideo } from './LapVideo'
import { atFraction } from './maths'
import { type Refs, chosen, laidOn, loadRefs, useOther, telemetryOf } from './refs'
import { to } from './routes'
import { toSession } from './toSession'
import { Byline, Failed, Heading, MyLaps, follows, useAsync } from './ui'

type GPanel = typeof import('../app/GMeter').default
const REACH = 28   // px from the line within which a hovering mouse takes the map's cursor

export default function Study(props: { id: string; vs: string | null }) {
  const page = useAsync(async (): Promise<{ refs: Refs; tele: LapTelemetry; pins: Comment[]; Pins: typeof import('./Pins') | null }> => {
    // The comments with the page, so that nothing moves for them; without them it is still the lap.
    const [refs, tele, all] = await Promise.all([loadRefs(props.id), api.telemetry(props.id), api.comments(props.id).catch(() => [])])
    const pins = all.filter((c) => c.atM !== undefined)
    return { refs, tele, pins, Pins: pins.length ? await import('./Pins').catch((e) => { console.error(e); return null }) : null }
  }, [props.id])
  const refs = page.data?.refs ?? null, tele = page.data?.tele, pins = page.data?.pins, Pins = page.data?.Pins
  const places = useMemo(() => (tele ? pins!.map((c) => c.atM! / tele.lengthM) : []), [pins, tele])
  const { other: named, wait } = useOther(refs, props.vs), { picked, vs } = chosen(refs, props.vs, named)
  // Which lap an answer is of: the views wait for it rather than draw the lap that was there before.
  const other = useAsync(async () => ({ id: vs?.id, b: vs ? await askAligned(tele!, await telemetryOf(vs), refs!.outline) : null }), [refs?.post.id, vs?.id], 'still')
  const ready = !!refs && !wait && other.data?.id === vs?.id && !!other.data
  const name = refs?.post.author.name ?? ''
  const vsName = !vs ? '' : picked ? (vs.post ? 'your lap' : `your ${vs.label.toLowerCase()}`) : named ? `${vs.label}'s lap` : `${vs.label}'s record`
  const [corners, setCorners] = useState<Corner[]>([])
  const session = useMemo(() => {
    if (!ready || !tele) return null
    const t = other.data!.b?.lap
    return toSession(refs!.post.id, name, refs!.post.track.name, [{ tele, label: refs!.isMine ? 'this lap' : `${name}'s lap` }, ...(t ? [{ tele: t, label: vsName }] : [])], corners)
  }, [ready, tele, other.data, corners])

  const beside = useMemo(() => (vs && other.data?.b && other.data.id === vs.id ? laidOn(vs, other.data.b) : vs), [vs, other.data])
  const map = useRef<((i: number | null) => void) | null>(null), chart = useRef<((i: number | null) => void) | null>(null), dial = useRef<((i: number | null) => void) | null>(null)
  const view = useRef<TrackMapView | null>(null)
  const video = useRef<Clip | null>(null), root = useRef<HTMLElement>(null)
  const place = useRef(0)
  const [at, setAt] = useState(0)
  const last = (tele?.t.length ?? 1) - 1
  // One place on the lap, 0..1, for all of them: the markers are moved straight, with no render between.
  const move = useCallback((f: number) => {
    place.current = Math.min(1, Math.max(0, f))
    const i = Math.round(place.current * last)
    map.current?.(i)
    chart.current?.(i)
    dial.current?.(i)
    setAt(place.current)
  }, [last])
  const scrub = useCallback((f: number) => { move(f); video.current?.seek(place.current) }, [move])
  // A new Session clears the views' markers (their effects have run by now).
  useEffect(() => { if (session) move(place.current) }, [session])

  const [G, setG] = useState<GPanel | null>(null)
  useEffect(() => { if (tele?.g) loadGMeter().then((m) => setG(() => m.default as GPanel), (e) => console.error(e)) }, [tele])

  if (page.error) return <Failed line={page.error} retry={page.code === 'not-found' ? undefined : page.retry} />
  if (!refs || !tele) return <div class="soc-study" aria-busy="true" aria-label="Loading the lap"><div class="soc-skel head" /><div class="soc-skel map" /></div>
  const { post, record, mine, open } = refs, own = mine.length + open.laps.length
  const i = Math.round(at * last), lap2 = session?.laps[1]
  const speed2 = lap2 && other.data?.b ? ` vs ${kmh(atFraction(other.data.b.lap.speed, at))}` : ''
  const said = `${metres(at * tele.lengthM)} · ${kmh(tele.speed[i]!)}${speed2} ${U.speed}${session && lap2 ? ` · Δ ${gap(deltaBetween(session, 1, 2, session.t[i]!))}` : ''}`

  const onMap = (e: PointerEvent) => {
    const v = view.current, held = (e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)
    if (!v || !session || !(e.type === 'pointerdown' || follows(e, video.current?.playing))) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    let best = held ? Infinity : REACH ** 2, k = -1
    for (let j = 0; j <= last; j++) {
      const [px, py] = v.toPx(session.x[j]!, session.y[j]!), d = (px - e.clientX + r.left) ** 2 + (py - e.clientY + r.top) ** 2
      if (d < best) { best = d; k = j }
    }
    if (k >= 0) scrub(k / last)
  }
  const key = (e: KeyboardEvent) => {
    const step = (e.shiftKey ? 10 : 1) / 200
    const f = { ArrowLeft: at - step, ArrowRight: at + step, Home: 0, End: 1 }[e.key]
    if (e.key === ' ' && post.media?.video) video.current?.toggle()
    else if (f !== undefined) scrub(f)
    else return
    e.preventDefault()
  }
  return (
    <article ref={root} class={post.media ? 'soc-study has-video' : 'soc-study'}>
      <header class="soc-study-head">
        <Byline post={post} />
        <Heading title={`${lapTime(post.lapTimeS)} at ${post.track.name}, analysis`}><span class="tnum">{lapTime(post.lapTimeS)}</span> at {post.track.name}</Heading>
        <p class="soc-whose"><b class="soc-tag own">{refs.isMine ? 'Your shared lap' : `${name}'s lap, not yours`}</b> <span class="note">Read only: one lap as it was shared.</span></p>
        <div class="soc-acts">
          <a class="soc-act" href={to.lap(post.id, (picked ?? named)?.id)}>Back to the lap</a>
          {record || own ? (
            <label class="soc-against">Compared with
              <select value={(picked ?? named)?.id ?? ''} onChange={(e) => (location.hash = to.study(post.id, e.currentTarget.value || null))}>
                <option value="">{record && record.id !== post.id ? `${lapTime(record.lapTimeS)} · Record, ${record.label}` : record ? 'Nothing: it is the record' : 'Nothing: no record here yet'}</option>
                {named ? <option value={named.id}>{lapTime(named.lapTimeS)} · {named.label}</option> : null}
                <MyLaps refs={refs} />
              </select>
            </label>
          ) : null}
          {own ? null : <span class="note">Open a recording under Analyse to compare it with a lap of yours.</span>}
        </div>
        {picked && !picked.post && !open.sure ? <p class="note soc-unsure">Whether the open recording is from this track hasn't been checked.</p> : null}
      </header>
      <LapVideo post={post} isMine={refs.isMine} at={at} onAt={move} sync={video} vs={beside} vsName={picked ? 'Your lap' : named ? named.label : 'Record'} mine={!!picked} />
      <section class="soc-panel soc-lap-map" aria-label="Map">
        <div class="soc-map-hit" onPointerMove={onMap} onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); onMap(e) } }}>
          {session ? <TrackMap session={session} lapN={1} secondaryLapN={lap2 ? 2 : null} ghost={!!lap2} markerRef={map} sectorsRef={view} /> : null}
          {session && Pins ? <Pins.OnMap view={view} x={session.x} y={session.y} n={last + 1} places={places} /> : null}
        </div>
      </section>
      <section class="soc-panel soc-lap-chart" aria-label="Speed and Δ">
        <p class="soc-legend">
          <span><i class="sw solid" />{refs.isMine ? 'This lap' : `${name}'s lap`}</span>
          {vs ? <span><i class="sw dash" />{vsName} {lapTime(vs.lapTimeS)}</span> : null}
          <b class="tnum">{said}</b>
        </p>
        {other.error ? <Failed line={other.error} retry={other.retry} /> : null}
        <div class="soc-chart" role="slider" tabIndex={0} aria-label="Position on the lap" aria-valuemin={0} aria-valuemax={Math.round(tele.lengthM)}
          aria-valuenow={Math.round(at * tele.lengthM)} aria-valuetext={said} onKeyDown={key}>
          {session ? <SpeedChart session={session} lapN={1} secondaryLapN={lap2 ? 2 : null} compare={!!lap2} markerRef={chart} onScrub={(k) => scrub(k / last)} /> : null}
          {session && Pins ? <Pins.OnChart places={places} share={tele.lengthM / Math.max(tele.lengthM, lap2?.distanceM ?? 0)} /> : null}
        </div>
      </section>
      <CornersLater post={post} outline={refs.outline} vs={vs} mine={!!picked} other={named ? `${named.label}'s lap` : undefined} isMine={refs.isMine} film={!!post.media?.video} at={at} onCorners={setCorners}
        onGo={(c) => { showStage(root.current); scrub(c.enter); video.current?.once(c.enter, c.exit) }} />
      {Pins ? <Pins.PinList id={post.id} pins={pins!} corners={corners} lengthM={tele.lengthM} onGo={(f) => { showStage(root.current); scrub(f) }} /> : null}
      {session?.g && G ? <section class="soc-panel soc-study-g"><G session={session} lapN={1} marker={dial} at={() => Math.round(place.current * last)} open /></section> : null}
      <p class="note">Coaching and the statistics need the whole recording, so they are not here.</p>
    </article>
  )
}
