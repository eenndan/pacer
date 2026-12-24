// One shared lap in full (WEB-98): its video, map and speed trace on one cursor, against a reference —
// the record of its class there, one of the user's own shared laps there, or a lap of the open recording — the
// thirds, the comments. WEB-107: where the time goes between the two, corner by corner; comments pinned to a
// place on the lap; the shelf of laps to study.

import { PlaceLayer } from '../place/PlaceLayer'
import { PlaceStrip } from '../place/PlaceStrip'
import { ReactionBar } from '../place/ReactionBar'
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { U, gap, kmh, lapTime, metres } from '../app/format'
import { api } from './api'
import type { Clip } from './clipSync'
import { FromFile, Own, Remove, mayShow } from './OwnPost'
import type { LapPost, LapTrace } from './contracts'
import { CornersLater, type Laid, showStage } from './CornersLater'
import { type Marks, M, drawChart, mapFraction, readout } from './draw'
import { Follow } from './Follow'
import { GoalButton } from './GoalButton'
import { standing } from './gone'
import type { Corner } from './learn'
import { LapVideo } from './LapVideo'
import { patchFeed, refreshFeed } from './kept'
import { type Ref, chosen, laidOn, loadRefs, useOther } from './refs'
import { to } from './routes'
import { Country, Byline, Canvas, Counts, Failed, Heading, LapMap, Later, LikeButton, More, MyLaps, SaveButton, Tags, Words, follows, useAsync } from './ui'

/** What is said of the lap, at the end of its page: asked for with the lap, so it is there with it. */
const thread = () => import('./Comments')
const teachers = () => import('./TeachersLater')

const MAP_W = 4.5
/** The map, scrubbed the same way: the lap's nearest point to the pointer, within a finger's reach. */
function LineMap(props: { lap: LapTrace; marks: Marks; at: number | null; onAt: (f: number) => void; playing: () => boolean }) {
  const scrub = (e: PointerEvent, reach?: number) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const f = mapFraction({ w: r.width, h: r.height }, props.lap, MAP_W, e.clientX - r.left, e.clientY - r.top, reach)
    if (f !== null) props.onAt(f)
  }
  return (
    <div class="soc-map-hit" onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) } }}
      onPointerMove={(e) => { if (follows(e, props.playing())) scrub(e, e.currentTarget.hasPointerCapture(e.pointerId) ? undefined : 28) }}>
      <LapMap trace={props.lap} class="soc-map" at={props.at} width={MAP_W} marks={props.marks} />
    </div>
  )
}

/** The chart, scrubbed by pointer or by ←/→ (the lap in 200 steps; with Shift, ten at a time); Space
 *  plays and pauses the video. */
function Chart(props: { lap: LapTrace; vs: LapTrace | null; pins: number[]; at: number | null; onAt: (f: number) => void; playing: () => boolean; onToggle?: () => void }) {
  const { lap, vs, at, onAt } = props
  const scrub = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    onAt(Math.min(1, Math.max(0, (e.clientX - r.left - M.l) / Math.max(1, r.width - M.l - M.r))))
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === ' ' && props.onToggle) {
      e.preventDefault()
      return props.onToggle()
    }
    const step = (e.shiftKey ? 10 : 1) / 200
    const f = { ArrowLeft: (at ?? 0) - step, ArrowRight: (at ?? 0) + step, Home: 0, End: 1 }[e.key]
    if (f === undefined) return
    e.preventDefault()
    onAt(Math.min(1, Math.max(0, f)))
  }
  return (
    <div class="soc-chart" role="slider" tabIndex={0} aria-label="Position on the lap" aria-valuemin={0} aria-valuemax={Math.round(lap.lengthM)}
      aria-valuenow={Math.round((at ?? 0) * lap.lengthM)} aria-valuetext={readout(lap, vs, at ?? 0)} onKeyDown={key}
      onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) } }}
      onPointerMove={(e) => { if (follows(e, props.playing())) scrub(e) }}>
      <Canvas class="soc-chart-c" deps={[lap, vs, at, props.pins]} draw={(c, s) => drawChart(c, s, lap, vs, at, props.pins)} label="Speed over the lap's distance" />
    </div>
  )
}

function Sectors(props: { post: LapPost; vs: Ref | null; vsName: string }) {
  const { post, vs } = props
  const row = (name: string, a: number, b: number | undefined) => {
    const d = b === undefined ? null : Math.round((a - b) * 1000) / 1000
    return (
      <tr key={name}>
        <th scope="row">{name}</th>
        <td>{a.toFixed(3)}</td>
        {vs ? <td>{b?.toFixed(3) ?? '—'}</td> : null}
        {vs ? <td class={d === null || d === 0 ? undefined : d > 0 ? 'slower' : 'faster'}>{gap(d)}</td> : null}
      </tr>
    )
  }
  return (
    <section class="soc-panel soc-lap-sectors" aria-labelledby="soc-sec">
      <h2 id="soc-sec">Sectors</h2>
      <table class="soc-table">
        <thead><tr><th scope="col">Third</th><th scope="col">This lap (s)</th>{vs ? <><th scope="col">{props.vsName} (s)</th><th scope="col">Δ</th></> : null}</tr></thead>
        <tbody>
          {post.sectorsS.map((s, i) => row(`S${i + 1}`, s, vs?.sectorsS[i]))}
          {row('Lap', post.lapTimeS, vs?.lapTimeS)}
        </tbody>
      </table>
      <p class="note">Each third of the lap's distance.</p>
    </section>
  )
}

export function LapPage(props: { id: string; vs: string | null }) {
  const [at, setAt] = useState<number | null>(null)
  const page = useAsync(() => loadRefs(props.id), [props.id])
  const d = page.data
  const { other, wait } = useOther(d, props.vs), { picked, vs } = chosen(d, props.vs, other)
  useEffect(() => { thread().catch(() => {}) }, [])
  useEffect(() => { setAt(null) }, [props.id])
  const video = useRef<Clip | null>(null)
  // By hand: the picture follows. (A playing picture moves the cursor by `setAt` alone.)
  const scrub = useCallback((f: number) => { setAt(f); video.current?.seek(f) }, [])
  const playing = useCallback(() => video.current?.playing ?? false, [])
  const said = useAsync(() => api.comments(props.id), [props.id])
  const root = useRef<HTMLElement>(null), [show, setShow] = useState<{ id: string } | null>(null), [ask, setAsk] = useState<{ from: number } | null>(null), cursor = useRef(at)
  cursor.current = at
  const place = useCallback(() => cursor.current, [])
  const [corners, setCorners] = useState<Corner[]>([]), [laid, setLaid] = useState<Laid | null>(null)
  // By distance until its corners are matched: then every figure and picture of the two is of one place.
  const beside = useMemo(() => (vs && laid?.of === vs.id ? laidOn(vs, laid.b) : vs), [vs, laid])
  const onCorners = useCallback((c: Corner[], b: Laid | null) => { setCorners(c); setLaid(b) }, [])
  const len = d?.post.trace.lengthM ?? 1
  const marks = useMemo((): Marks => {
    const at = (said.data ?? []).flatMap((c) => (c.atM === undefined ? [] : [c.atM / len]))
    return { corners, pins: at }
  }, [said.data, corners, len])
  const go = (f: number) => { showStage(root.current); scrub(f) }
  // Read again in place: who sees the lap changed, or whom the reader sees. A lap of somebody blocked is not there any more.
  const again = () => {
    standing(() => loadRefs(props.id)).then(page.set, () => (location.hash = '#/'))
    api.comments(props.id).then(said.set, () => {})
  }
  const onHidden = () => { refreshFeed(); again() }
  const commentAt = (f: number) => setAsk({ from: f })

  if (page.error) return <Failed line={page.error} retry={page.code === 'not-found' ? undefined : page.retry} />
  if (!d || wait) return <div class="soc-lap" aria-busy="true" aria-label="Loading the lap"><div class="soc-skel head" /><div class="soc-skel map" /><div class="soc-skel map" /></div>
  const { post, record, mine, open } = d
  const vsName = picked ? 'Your lap' : other ? other.label : 'Record', own = [...mine, ...open.laps]
  const off = vs ? Math.round((post.lapTimeS - vs.lapTimeS) * 1000) / 1000 : 0   // the same to a thousandth is neither
  const unsure = !!picked && !picked.post && !open.sure
  return (
    <article ref={root} class={post.media ? 'soc-lap has-video' : 'soc-lap'}>
      <header class="soc-lap-head">
        <Byline post={post}>{d.who ? <Follow lap profile={d.who} set={(who) => page.set((was) => ({ ...was, who }))} /> : null}</Byline>
        <Heading title={`${lapTime(post.lapTimeS)} at ${post.track.name}`} class="soc-hero">
          <span class="tnum">{lapTime(post.lapTimeS)}</span>
        </Heading>
        <div class="soc-lap-what">
          <a class="soc-track" href={to.track(post.track.id)}>{post.track.name}</a>
          <span class="note"><Country of={post.track.country} />{metres(post.track.lengthM)}</span>
          <span class="soc-tags"><Tags post={post} />{d.first ? <span class="soc-tag own">Track record</span> : null}</span><FromFile post={post} />
        </div>
        {post.caption ? <p class="soc-caption"><Words text={post.caption} mentions={post.mentions} /></p> : null}
        <Counts in={d.counts} />
        {/* What one learns from it first, then the rest, quieter (WEB-178). */}
        <div class="soc-does-all">
          <div class="soc-acts">
            <a class="soc-btn primary" href={to.learn(post.id, picked?.id)}>{d.isMine ? 'Notes by corner' : 'Learn this lap'}</a>
            {picked || !own.length ? null : <a class="soc-act" href={to.lap(post.id, own[0]!.id)}>Compare with my {d.isMine ? 'other ' : ''}lap</a>}
            {picked && own.length > 1 ? (
              <select aria-label="Which of my laps" value={picked.id} onChange={(e) => (location.hash = to.lap(post.id, e.currentTarget.value))}><MyLaps refs={d} /></select>
            ) : null}
            {picked || other ? <a class="soc-act" href={to.lap(post.id)}>Compare with the record</a> : null}
          </div>
          <div class="soc-acts soc-also">
            <a class="soc-act" href={to.study(post.id, (picked ?? other)?.id)}>Open in analysis</a>
            {post.session ? <a class="soc-act" href={to.session(post.id)}>The whole session</a> : null}
            <LikeButton post={post} onChange={() => patchFeed(post.id, { likedByMe: post.likedByMe, likeCount: post.likeCount })} />
            {d.isMine ? null : <SaveButton post={post} />}
            {post.goal || !d.isMine && !mine.some((r) => r.post!.vehicleClass === post.vehicleClass && r.lapTimeS < post.lapTimeS) ? <GoalButton key={post.id + post.vehicleClass} post={post} /> : null}
            {!d.isMine && post.source ? <Remove post={post} /> : null}
            {d.isMine ? <Own key={post.id} post={post} onChange={again} vs={vs?.post && mayShow(vs.post, post.author.id) ? vs.post : undefined} /> : <More about={{ user: post.author, post }} onHidden={onHidden} />}
          </div>
        </div>
      </header>
      <div class="pl-lap"><div class="pl-over"><LapVideo post={post} isMine={d.isMine} at={at} onAt={setAt} sync={video} vs={beside} vsName={vsName} mine={!!picked} corners={corners} /><PlaceLayer post={post} place={place} playing={video.current?.playing ?? false} corners={corners} onOpen={(c) => { go(c.atM! / post.trace.lengthM); setShow({ id: c.id }) }} foot={56} /></div>
      <div class="pl-under"><PlaceStrip post={post} corners={corners} at={at} onPick={(f, c) => { go(f); setShow({ id: c.id }) }} /><ReactionBar post={post} place={place} corners={corners} onComment={commentAt} /></div></div>
      <section class="soc-panel soc-lap-map" aria-label="Map"><LineMap lap={post.trace} marks={marks} at={at} onAt={scrub} playing={playing} />
        <p class="note soc-key"><span class="tnum">{kmh(post.trace.minSpeed)}</span><i aria-hidden="true" /><span class="tnum">{kmh(post.trace.maxSpeed)} {U.speed}</span>{post.media ? null : ' · No video'}</p>
      </section>
      <section class="soc-panel soc-lap-chart" aria-label="Speed">
        <p class="soc-legend">
          <span><i class="sw solid" />This lap</span>
          {vs?.post ? <a href={to.lap(vs.id)}><i class="sw dash" />{vsName} {lapTime(vs.lapTimeS)}{picked || other ? '' : ` · ${vs.label}`}</a>
            : vs ? <span><i class="sw dash" />{vsName} {lapTime(vs.lapTimeS)} · {vs.label}, open recording</span> : <span class="note">{record ? `This lap is the ${post.vehicleClass} record here: nothing quicker to compare it with.` : post.demo ? "A lap of the demo: it counts for no record, and has none to be compared with." : `No public ${post.vehicleClass} lap here to compare it with.`}</span>}
          {vs ? <b class={`tnum ${off > 0 ? 'slower' : off < 0 ? 'faster' : ''}`}>{gap(off)}</b> : null}
          <button type="button" class="link soc-here" disabled={at === null} title={at === null ? 'Move the cursor to a place first' : undefined} onClick={() => commentAt(at!)}>Comment here</button>
        </p>
        {unsure ? <p class="note soc-unsure">Whether the open recording is from this track hasn't been checked.</p> : null}
        <Chart lap={post.trace} vs={beside?.trace ?? null} pins={marks.pins} at={at} onAt={scrub} playing={playing} onToggle={post.media?.video ? () => video.current?.toggle() : undefined} />
      </section>
      <CornersLater post={post} outline={d.outline} vs={vs} mine={!!picked} other={other ? `${other.label}'s lap` : undefined} isMine={d.isMine} film={!!post.media?.video} at={at} onCorners={onCorners}
        onGo={(c) => { go(c.enter); video.current?.once(c.enter, c.exit) }} onComment={(c) => commentAt(c.apex)} />
      <Sectors post={post} vs={vs} vsName={vsName} />
      <Later load={thread} with={{ post, onHidden, corners, place, ask, show, onPlace: go, vs: vs?.post?.id, onCount: () => { api.comments(props.id).then(said.set, () => {}) } }} />
      {post.demo ? null : <Later quiet load={teachers} with={{ post }} />}
    </article>
  )
}
