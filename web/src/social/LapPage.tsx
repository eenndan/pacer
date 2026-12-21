// One shared lap in full (WEB-98): its map and speed trace against a reference — the track record, or
// one of the user's own laps there — the thirds, the comments.

import { useEffect, useState } from 'preact/hooks'
import { gap, kmh, lapTime } from '../app/format'
import { api } from './api'
import { COMMENT_MAX, type LapPost, type LapTrace } from './contracts'
import { M, drawChart, readout } from './draw'
import { patchFeed, refreshFeed } from './kept'
import { to } from './routes'
import { Avatar, Byline, Canvas, Failed, Heading, LapMap, LikeButton, Tags, day, failed, plural, useAsync } from './ui'

/** The chart, scrubbed by pointer or by ←/→ (the lap in 200 steps; with Shift, ten at a time). */
function Chart(props: { lap: LapTrace; vs: LapTrace | null; at: number | null; onAt: (f: number) => void }) {
  const { lap, vs, at, onAt } = props
  const scrub = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    onAt(Math.min(1, Math.max(0, (e.clientX - r.left - M.l) / Math.max(1, r.width - M.l - M.r))))
  }
  const key = (e: KeyboardEvent) => {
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
      onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e) }}>
      <Canvas class="soc-chart-c" deps={[lap, vs, at]} draw={(c, s) => drawChart(c, s, lap, vs, at)} label="Speed over the lap's distance" />
    </div>
  )
}

function Sectors(props: { post: LapPost; vs: LapPost | null; vsName: string }) {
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
    <section class="soc-panel" aria-labelledby="soc-sec">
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
    const [track, mine, me] = await Promise.all([api.track(post.track.id), api.myLaps(post.track.id), api.me()])
    return { post, record: track.record, mine: mine.filter((p) => p.id !== post.id), isMine: me?.id === post.author.id }
  }, [props.id])
  // The compared lap is looked up among the user's own; an address naming any other shows the record.
  const d = page.data
  const picked = d && props.vs ? d.mine.find((p) => p.id === props.vs) ?? null : null
  const vs = picked ?? (d?.record && d.record.id !== d.post.id ? d.record : null)
  useEffect(() => setAt(null), [props.id])

  if (page.error) return <Failed line={page.error} retry={page.code === 'not-found' ? undefined : page.retry} />
  if (!d) return <div class="soc-lap" aria-busy="true" aria-label="Loading the lap"><div class="soc-skel head" /><div class="soc-skel map" /><div class="soc-skel map" /></div>
  const { post, record, mine } = d
  const vsName = picked ? 'Your lap' : 'Record'
  return (
    <article class="soc-lap">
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
            : mine.length ? <a class="soc-act accent" href={to.lap(post.id, mine[0]!.id)}>Compare with my lap</a>
              : <button type="button" class="soc-act" disabled title={`Share ${d.isMine ? 'another' : 'a'} lap at ${post.track.name} to compare`}>Compare with my lap</button>}
          {picked && mine.length > 1 ? (
            <select aria-label="Which of my laps" value={picked.id} onChange={(e) => (location.hash = to.lap(post.id, e.currentTarget.value))}>
              {mine.map((p) => <option key={p.id} value={p.id}>{lapTime(p.lapTimeS)} · {day(p.createdAt)}</option>)}
            </select>
          ) : null}
          {d.isMine ? <Remove post={post} /> : null}
        </div>
      </header>
      <section class="soc-panel soc-lap-map" aria-label="Map"><LapMap trace={post.trace} class="soc-map" at={at} width={4.5} />
        <p class="note soc-key"><span class="tnum">{kmh(post.trace.minSpeed)}</span><i aria-hidden="true" /><span class="tnum">{kmh(post.trace.maxSpeed)} km/h</span></p>
      </section>
      <section class="soc-panel soc-lap-chart" aria-label="Speed">
        <p class="soc-legend">
          <span><i class="sw solid" />This lap</span>
          {vs ? <a href={to.lap(vs.id)}><i class="sw dash" />{vsName} {lapTime(vs.lapTimeS)}{picked ? '' : ` · ${vs.author.name}`}</a> : <span class="note">This lap is the track record: nothing quicker to compare it with.</span>}
          {vs ? <b class={`tnum ${post.lapTimeS > vs.lapTimeS ? 'slower' : 'faster'}`}>{gap(post.lapTimeS - vs.lapTimeS)}</b> : null}
        </p>
        <Chart lap={post.trace} vs={vs?.trace ?? null} at={at} onAt={setAt} />
      </section>
      <Sectors post={post} vs={vs} vsName={vsName} />
      <Comments post={post} />
    </article>
  )
}
