// One shared lap in full (WEB-98): its video, map and speed trace on one cursor, against a reference —
// the track record, one of the user's own shared laps there, or a lap of the open recording — the
// thirds, the comments. WEB-107: where the time goes between the two, corner by corner; comments pinned to a
// place on the lap; the shelf of laps to study.

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRef } from 'preact/hooks'
import { U, gap, kmh, lapTime, metres } from '../app/format'
import { api } from './api'
import type { Clip } from './clipSync'
import { COMMENT_MAX, type Comment, type LapPost, type LapTrace } from './contracts'
import { CornersLater, showStage } from './CornersLater'
import { type Marks, M, drawChart, mapFraction, readout } from './draw'
import type { Corner } from './learn'
import { LapVideo } from './LapVideo'
import { patchFeed, refreshFeed } from './kept'
import { type Ref, chosen, loadRefs } from './refs'
import { to } from './routes'
import { Avatar, Byline, Canvas, Failed, Heading, LapMap, LikeButton, type Loaded, MyLaps, Tags, day, failed, plural, useAsync } from './ui'

/** A mouse moves the cursor by hovering, anything else by a drag; under a playing video only a drag
 *  does, or the picture and the pointer would pull it two ways. */
const follows = (e: PointerEvent, playing: boolean) =>
  (e.pointerType === 'mouse' && !playing) || (e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)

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

/** A place on the lap in words: "C4 · 412 m", or the distance alone. */
function placeName(corners: readonly Corner[], f: number, lengthM: number): string {
  const c = corners.find((k) => k.enter <= f && f <= k.exit) ?? corners.find((k) => k.enter - LEAD_M / lengthM <= f && f < k.enter)
  return `${c ? `C${c.n} · ` : ''}${metres(f * lengthM)}`
}
/** On the way into a corner is at it: as far ahead as the analysis looks for its braking. */
const LEAD_M = 30

/** `pin`: the place the next comment is about (0..1 of the lap); null: the whole lap. */
function Comments(props: { post: LapPost; list: Loaded<Comment[]>; corners: readonly Corner[]; pin: number | null; setPin: (f: number | null) => void; say: MutableRef<HTMLInputElement | null>; onGo: (f: number) => void }) {
  const { post, list, pin, corners } = props, len = post.trace.lengthM
  const [text, setText] = useState('')
  const [error, say] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    try {
      const c = await api.comment(post.id, text, pin === null ? undefined : pin * len)
      const all = [...(list.data ?? []), c]
      list.set(all)
      patchFeed(post.id, { commentCount: all.length })
      setText('')
      props.setPin(null)
    } catch (err) {
      say(failed(err))
    }
    setBusy(false)
  }
  return (
    <section class="soc-panel" aria-labelledby="soc-com">
      <h2 id="soc-com">{list.data ? plural(list.data.length, 'comment') : 'Comments'}</h2>
      {list.error ? <Failed line={list.error} retry={list.retry} /> : null}
      <ul class="soc-comments">
        {list.data?.map((c) => (
          <li key={c.id}>
            <Avatar user={c.author} />
            <div>
              <a href={to.user(c.author.handle)}><b>{c.author.name}</b></a> <time class="note" dateTime={new Date(c.createdAt).toISOString()}>{day(c.createdAt)}</time>{c.sample ? <> <span class="soc-tag">Sample</span></> : null}
              {c.atM === undefined ? <p>{c.text}</p> : (
                <p class="at" onClick={() => props.onGo(c.atM! / len)}><button type="button" class="soc-pin" aria-label={`Go to ${placeName(corners, c.atM / len, len)}`}>{placeName(corners, c.atM / len, len)}</button> {c.text}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <form class="soc-say" onSubmit={send}>
        {pin === null ? null : <button type="button" class="soc-pin" aria-label={`At ${placeName(corners, pin, len)}: remove the place`} onClick={() => { props.setPin(null); props.say.current?.focus() }}>At {placeName(corners, pin, len)} ×</button>}
        <input type="text" ref={props.say} aria-label="Add a comment" placeholder="Add a comment" maxLength={COMMENT_MAX} value={text} onInput={(e) => setText(e.currentTarget.value)} />
        <button type="submit" disabled={busy || !text.trim()}>Post</button>
      </form>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </section>
  )
}

/** Onto the shelf on Me, or off it (WEB-107). */
function SaveButton(props: { post: LapPost }) {
  const { post } = props
  const [on, set] = useState(!!post.savedByMe)
  const [error, say] = useState<string | null>(null)
  const click = () => {
    say(null)
    set(!on)   // shown at the click; put back if it fails
    api.save(post.id, !on).then((r) => { Object.assign(post, r); set(!!r.savedByMe) }, (e) => { set(on); say(failed(e)) })
  }
  return (
    <>
      <button type="button" class="soc-act soc-save" aria-pressed={on} onClick={click}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 4h11v16L12 15.5 6.5 20z" /></svg>{on ? 'Saved' : 'Save to study'}</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}

/** Delete, asked twice in place. */
function Remove(props: { post: LapPost }) {
  const [sure, setSure] = useState(false)
  const [error, say] = useState<string | null>(null)
  const go = async () => {
    if (!sure) return setSure(true)
    try {
      await api.remove(props.post.id)
      refreshFeed()
      location.hash = '#/me'
    } catch (e) {
      say(failed(e))
    }
  }
  return (
    <>
      <button type="button" class="soc-act" onClick={go} onBlur={() => setSure(false)}>{sure ? 'Delete for good?' : 'Delete'}</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}

export function LapPage(props: { id: string; vs: string | null }) {
  const [at, setAt] = useState<number | null>(null)
  const page = useAsync(() => loadRefs(props.id), [props.id])
  const d = page.data
  const { picked, vs } = chosen(d, props.vs)
  useEffect(() => setAt(null), [props.id])
  const video = useRef<Clip | null>(null)
  // By hand: the picture follows. (A playing picture moves the cursor by `setAt` alone.)
  const scrub = useCallback((f: number) => { setAt(f); video.current?.seek(f) }, [])
  const playing = useCallback(() => video.current?.playing ?? false, [])
  const said = useAsync(() => api.comments(props.id), [props.id])
  const [corners, setCorners] = useState<Corner[]>([])
  const [pin, setPin] = useState<number | null>(null)
  const say = useRef<HTMLInputElement>(null), root = useRef<HTMLElement>(null)
  const len = d?.post.trace.lengthM ?? 1
  const marks = useMemo((): Marks => {
    const at = (said.data ?? []).flatMap((c) => (c.atM === undefined ? [] : [c.atM / len]))
    return { corners, pins: pin === null ? at : [...at, pin] }
  }, [said.data, corners, pin, len])
  const go = (f: number) => { showStage(root.current); scrub(f) }
  const commentAt = (f: number) => { setPin(f); say.current?.focus() }

  if (page.error) return <Failed line={page.error} retry={page.code === 'not-found' ? undefined : page.retry} />
  if (!d) return <div class="soc-lap" aria-busy="true" aria-label="Loading the lap"><div class="soc-skel head" /><div class="soc-skel map" /><div class="soc-skel map" /></div>
  const { post, record, mine, open } = d
  const vsName = picked ? 'Your lap' : 'Record', own = [...mine, ...open.laps]
  const unsure = !!picked && !picked.post && !open.sure
  return (
    <article ref={root} class={post.media ? 'soc-lap has-video' : 'soc-lap'}>
      <header class="soc-lap-head">
        <Byline post={post} />
        <Heading title={`${lapTime(post.lapTimeS)} at ${post.track.name}`} class="soc-hero">
          <span class="tnum">{lapTime(post.lapTimeS)}</span>
        </Heading>
        <div class="soc-lap-what">
          <a class="soc-track" href={to.track(post.track.id)}>{post.track.name}</a>
          <span class="note">{[post.track.country, metres(post.track.lengthM)].filter(Boolean).join(' · ')}</span>
          <Tags post={post} />
          {record?.id === post.id ? <span class="soc-tag own">Track record</span> : null}
        </div>
        {post.caption ? <p class="soc-caption">{post.caption}</p> : null}
        <div class="soc-acts">
          <LikeButton post={post} onChange={() => patchFeed(post.id, { likedByMe: post.likedByMe, likeCount: post.likeCount })} />
          <SaveButton post={post} />
          {picked ? <a class="soc-act" href={to.lap(post.id)}>Compare with the record</a>
            : own.length ? <a class="soc-act accent" href={to.lap(post.id, own[0]!.id)}>Compare with my lap</a>
              : <button type="button" class="soc-act" disabled title={`Open a recording under Analyse, or share ${d.isMine ? 'another' : 'a'} lap at ${post.track.name}, to compare`}>Compare with my lap</button>}
          <a class="soc-act accent" href={to.study(post.id, picked?.id)}>Open in analysis</a>
          {picked && own.length > 1 ? (
            <select aria-label="Which of my laps" value={picked.id} onChange={(e) => (location.hash = to.lap(post.id, e.currentTarget.value))}><MyLaps refs={d} /></select>
          ) : null}
          {d.isMine ? <Remove post={post} /> : null}
        </div>
      </header>
      <LapVideo post={post} isMine={d.isMine} at={at} onAt={setAt} sync={video} vs={vs} vsName={vsName} mine={!!picked} />
      <section class="soc-panel soc-lap-map" aria-label="Map"><LineMap lap={post.trace} marks={marks} at={at} onAt={scrub} playing={playing} />
        <p class="note soc-key"><span class="tnum">{kmh(post.trace.minSpeed)}</span><i aria-hidden="true" /><span class="tnum">{kmh(post.trace.maxSpeed)} {U.speed}</span></p>
      </section>
      <section class="soc-panel soc-lap-chart" aria-label="Speed">
        <p class="soc-legend">
          <span><i class="sw solid" />This lap</span>
          {vs?.post ? <a href={to.lap(vs.id)}><i class="sw dash" />{vsName} {lapTime(vs.lapTimeS)}{picked ? '' : ` · ${vs.label}`}</a>
            : vs ? <span><i class="sw dash" />{vsName} {lapTime(vs.lapTimeS)} · {vs.label}, open recording</span> : <span class="note">This lap is the track record: nothing quicker to compare it with.</span>}
          {vs ? <b class={`tnum ${post.lapTimeS > vs.lapTimeS ? 'slower' : 'faster'}`}>{gap(post.lapTimeS - vs.lapTimeS)}</b> : null}
          <button type="button" class="link soc-here" disabled={at === null} title={at === null ? 'Move the cursor to a place first' : undefined} onClick={() => commentAt(at!)}>Comment here</button>
        </p>
        {unsure ? <p class="note soc-unsure">Whether the open recording is from this track hasn't been checked.</p> : null}
        <Chart lap={post.trace} vs={vs?.trace ?? null} pins={marks.pins} at={at} onAt={scrub} playing={playing} onToggle={post.media?.video ? () => video.current?.toggle() : undefined} />
      </section>
      <CornersLater post={post} vs={vs} mine={!!picked} isMine={d.isMine} film={!!post.media?.video} at={at} onCorners={setCorners}
        onGo={(c) => { go(c.enter); video.current?.once(c.enter, c.exit) }} onComment={(c) => commentAt(c.apex)} />
      <Sectors post={post} vs={vs} vsName={vsName} />
      <Comments post={post} list={said} corners={corners} pin={pin} setPin={setPin} say={say} onGo={go} />
    </article>
  )
}
