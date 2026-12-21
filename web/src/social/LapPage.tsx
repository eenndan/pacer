// One shared lap in full (WEB-98): its video, map and speed trace on one cursor, against a reference —
// the track record, one of the user's own shared laps there, or a lap of the open recording — the
// thirds, the comments.

import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { gap, kmh, lapTime } from '../app/format'
import { store } from '../app/store'
import { api } from './api'
import type { ClipSync } from './clipSync'
import { COMMENT_MAX, type LapPost, type LapTrace } from './contracts'
import { M, drawChart, mapFraction, readout } from './draw'
import { LapVideo } from './LapVideo'
import { sectorsOf } from './maths'
import { lapOf, trackOf } from './mine'
import { patchFeed, refreshFeed } from './kept'
import { to } from './routes'
import { Avatar, Byline, Canvas, Failed, Heading, LapMap, LikeButton, Tags, day, failed, plural, traceOfLap, useAsync } from './ui'

/** A mouse moves the cursor by hovering, anything else by a drag; under a playing video only a drag
 *  does, or the picture and the pointer would pull it two ways. */
const follows = (e: PointerEvent, playing: boolean) =>
  (e.pointerType === 'mouse' && !playing) || (e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)

const MAP_W = 4.5
/** The map, scrubbed the same way: the lap's nearest point to the pointer, within a finger's reach. */
function LineMap(props: { lap: LapTrace; at: number | null; onAt: (f: number) => void; playing: () => boolean }) {
  const scrub = (e: PointerEvent, reach?: number) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const f = mapFraction({ w: r.width, h: r.height }, props.lap, MAP_W, e.clientX - r.left, e.clientY - r.top, reach)
    if (f !== null) props.onAt(f)
  }
  return (
    <div class="soc-map-hit" onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) } }}
      onPointerMove={(e) => { if (follows(e, props.playing())) scrub(e, e.currentTarget.hasPointerCapture(e.pointerId) ? undefined : 28) }}>
      <LapMap trace={props.lap} class="soc-map" at={props.at} width={MAP_W} />
    </div>
  )
}

/** The chart, scrubbed by pointer or by ←/→ (the lap in 200 steps; with Shift, ten at a time); Space
 *  plays and pauses the video. */
function Chart(props: { lap: LapTrace; vs: LapTrace | null; at: number | null; onAt: (f: number) => void; playing: () => boolean; onToggle?: () => void }) {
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
      <Canvas class="soc-chart-c" deps={[lap, vs, at]} draw={(c, s) => drawChart(c, s, lap, vs, at)} label="Speed over the lap's distance" />
    </div>
  )
}

/** What a lap is compared with: a shared lap, or one of the open recording's, never shared. */
type Ref = Pick<LapPost, 'id' | 'lapTimeS' | 'sectorsS' | 'trace'> & { label: string; post?: LapPost }

/** The open recording's laps as references, quickest first; `sure`: it was shared to this track, or is
 *  known by its name. */
async function openLaps(post: LapPost): Promise<{ laps: Ref[]; sure: boolean }> {
  const { session: s } = store.get()
  if (!s || s.videoOnly) return { laps: [], sure: false }
  const [track, from] = await Promise.all([trackOf(s), lapOf(s, post.id)])
  const laps = s.laps.filter((l) => l.valid && l !== from).sort((a, b) => a.timeS - b.timeS).flatMap((l): Ref[] => {
    const trace = traceOfLap(s, l)
    return trace ? [{ id: `open-${l.n}`, lapTimeS: Math.round(l.timeS * 1000) / 1000, sectorsS: sectorsOf(trace), trace, label: `Lap ${l.n}` }] : []
  })
  return { laps, sure: track === post.track.id || s.track.name === post.track.name }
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

function Comments(props: { post: LapPost }) {
  const { post } = props
  const list = useAsync(() => api.comments(post.id), [post.id])
  const [text, setText] = useState('')
  const [error, say] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    try {
      const c = await api.comment(post.id, text)
      const all = [...(list.data ?? []), c]
      list.set(all)
      patchFeed(post.id, { commentCount: all.length })
      setText('')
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
              <a href={to.user(c.author.handle)}><b>{c.author.name}</b></a> <time class="note" dateTime={new Date(c.createdAt).toISOString()}>{day(c.createdAt)}</time>
              <p>{c.text}</p>
            </div>
          </li>
        ))}
      </ul>
      <form class="soc-say" onSubmit={send}>
        <input type="text" aria-label="Add a comment" placeholder="Add a comment" maxLength={COMMENT_MAX} value={text} onInput={(e) => setText(e.currentTarget.value)} />
        <button type="submit" disabled={busy || !text.trim()}>Post</button>
      </form>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </section>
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
  const page = useAsync(async () => {
    const post = await api.post(props.id)
    const [track, shared, me, open] = await Promise.all([api.track(post.track.id), api.myLaps(post.track.id), api.me(), openLaps(post)])
    const ref = (p: LapPost, label: string): Ref => ({ id: p.id, lapTimeS: p.lapTimeS, sectorsS: p.sectorsS, trace: p.trace, label, post: p })
    return { post, record: track.record ? ref(track.record, track.record.author.name) : null, open, isMine: me?.id === post.author.id,
      mine: shared.filter((p) => p.id !== post.id).map((p) => ref(p, day(p.createdAt))) }
  }, [props.id])
  // The compared lap is looked up among the user's own and the open recording's; an address naming any
  // other (that recording is closed, say) shows the record.
  const d = page.data
  const picked = d && props.vs ? [...d.mine, ...d.open.laps].find((p) => p.id === props.vs) ?? null : null
  const vs = picked ?? (d?.record && d.record.id !== d.post.id ? d.record : null)
  useEffect(() => setAt(null), [props.id])
  const video = useRef<ClipSync | null>(null)
  // By hand: the picture follows. (A playing picture moves the cursor by `setAt` alone.)
  const scrub = useCallback((f: number) => { setAt(f); video.current?.seek(f) }, [])
  const playing = useCallback(() => video.current?.playing ?? false, [])

  if (page.error) return <Failed line={page.error} retry={page.code === 'not-found' ? undefined : page.retry} />
  if (!d) return <div class="soc-lap" aria-busy="true" aria-label="Loading the lap"><div class="soc-skel head" /><div class="soc-skel map" /><div class="soc-skel map" /></div>
  const { post, record, mine, open } = d
  const vsName = picked ? 'Your lap' : 'Record', own = [...mine, ...open.laps]
  const unsure = !!picked && !picked.post && !open.sure
  return (
    <article class={post.media ? 'soc-lap has-video' : 'soc-lap'}>
      <header class="soc-lap-head">
        <Byline post={post} />
        <Heading title={`${lapTime(post.lapTimeS)} at ${post.track.name}`} class="soc-hero">
          <span class="tnum">{lapTime(post.lapTimeS)}</span>
        </Heading>
        <div class="soc-lap-what">
          <a class="soc-track" href={to.track(post.track.id)}>{post.track.name}</a>
          <span class="note">{[post.track.country, `${post.track.lengthM} m`].filter(Boolean).join(' · ')}</span>
          <Tags post={post} />
          {record?.id === post.id ? <span class="soc-tag own">Track record</span> : null}
        </div>
        {post.caption ? <p class="soc-caption">{post.caption}</p> : null}
        <div class="soc-acts">
          <LikeButton post={post} onChange={() => patchFeed(post.id, { likedByMe: post.likedByMe, likeCount: post.likeCount })} />
          {picked ? <a class="soc-act" href={to.lap(post.id)}>Compare with the record</a>
            : own.length ? <a class="soc-act accent" href={to.lap(post.id, own[0]!.id)}>Compare with my lap</a>
              : <button type="button" class="soc-act" disabled title={`Open a recording under Analyse, or share ${d.isMine ? 'another' : 'a'} lap at ${post.track.name}, to compare`}>Compare with my lap</button>}
          {picked && own.length > 1 ? (
            <select aria-label="Which of my laps" value={picked.id} onChange={(e) => (location.hash = to.lap(post.id, e.currentTarget.value))}>
              {([['Shared', mine], [open.sure ? 'Open recording' : 'Open recording, track not checked', open.laps]] as const).map(([name, laps]) => laps.length ? (
                <optgroup key={name} label={name}>{laps.map((p) => <option key={p.id} value={p.id}>{lapTime(p.lapTimeS)} · {p.label}</option>)}</optgroup>
              ) : null)}
            </select>
          ) : null}
          {d.isMine ? <Remove post={post} /> : null}
        </div>
      </header>
      <LapVideo post={post} isMine={d.isMine} at={at} onAt={setAt} sync={video} />
      <section class="soc-panel soc-lap-map" aria-label="Map"><LineMap lap={post.trace} at={at} onAt={scrub} playing={playing} />
        <p class="note soc-key"><span class="tnum">{kmh(post.trace.minSpeed)}</span><i aria-hidden="true" /><span class="tnum">{kmh(post.trace.maxSpeed)} km/h</span></p>
      </section>
      <section class="soc-panel soc-lap-chart" aria-label="Speed">
        <p class="soc-legend">
          <span><i class="sw solid" />This lap</span>
          {vs?.post ? <a href={to.lap(vs.id)}><i class="sw dash" />{vsName} {lapTime(vs.lapTimeS)}{picked ? '' : ` · ${vs.label}`}</a>
            : vs ? <span><i class="sw dash" />{vsName} {lapTime(vs.lapTimeS)} · {vs.label}, open recording</span> : <span class="note">This lap is the track record: nothing quicker to compare it with.</span>}
          {vs ? <b class={`tnum ${post.lapTimeS > vs.lapTimeS ? 'slower' : 'faster'}`}>{gap(post.lapTimeS - vs.lapTimeS)}</b> : null}
        </p>
        {unsure ? <p class="note soc-unsure">Whether the open recording is from this track hasn't been checked.</p> : null}
        <Chart lap={post.trace} vs={vs?.trace ?? null} at={at} onAt={scrub} playing={playing} onToggle={post.media?.video ? () => video.current?.toggle() : undefined} />
      </section>
      <Sectors post={post} vs={vs} vsName={vsName} />
      <Comments post={post} />
    </article>
  )
}
