// A shared session (WEB-109): the day in its lap times, as a chart and as a table, and its best lap, which is a lap
// like any other: it opens on its own page, with its video, its corners and what it can be compared with. Its own chunk.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { CanvasSize } from '../app/canvas'
import { THEME, niceStep } from '../app/canvas'
import { gap, lapTime } from '../app/format'
import { api } from './api'
import { Audience, Edit, FromFile, Remove, ToFile, ToPicture } from './OwnPost'
import type { LapPost, SessionLaps } from './contracts'
import { drawDay } from './draw'
import { standing } from './gone'
import { patchFeed, refreshFeed } from './kept'
import { to } from './routes'
import './session.css'
import { countLaps, rangeOf } from './sessionLaps'
import { Byline, Canvas, Failed, Heading, Later, LikeButton, More, SaveButton, Tags, Thumb, Words, plural, useAsync } from './ui'

const M = { l: 52, r: 8, t: 12, b: 26 }
/** The lap times over the laps, the typical one dashed. */
function drawTrend(ctx: CanvasRenderingContext2D, { w, h }: CanvasSize, s: SessionLaps, medianS: number): void {
  const pw = w - M.l - M.r, ph = h - M.t - M.b, [lo, hi] = rangeOf(s), pad = 7   // drawDay's own, for its radius
  if (pw < 40 || ph < 40) return
  const Y = (t: number) => M.t + ph - pad - ((t - lo) / (hi - lo)) * (ph - 2 * pad)
  ctx.font = THEME.font
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 1
  ctx.textAlign = 'right'
  const step = niceStep(hi - lo, 4), digits = step < 0.1 ? 2 : 1
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) {
    const y = Math.round(Y(t)) + 0.5
    ctx.strokeStyle = THEME.line
    ctx.beginPath()
    ctx.moveTo(M.l, y)
    ctx.lineTo(w - M.r, y)
    ctx.stroke()
    ctx.fillStyle = THEME.dim
    ctx.fillText(lapTime(t).slice(0, digits - 3), M.l - 6, y)
  }
  ctx.strokeStyle = THEME.secondary
  ctx.setLineDash([5, 4])
  ctx.beginPath()
  ctx.moveTo(M.l, Y(medianS))
  ctx.lineTo(w - M.r, Y(medianS))
  ctx.stroke()
  ctx.setLineDash([])
  ctx.textAlign = 'center'
  const n = s.laps.length, every = Math.max(1, Math.ceil((n * 26) / pw))
  s.laps.forEach((l, i) => { if (i % every === 0) ctx.fillText(String(l.n), M.l + pad + (i * (pw - 2 * pad)) / (n - 1), h - 10) })
  drawDay(ctx, { w: pw, h: ph }, s, 4, M.l, M.t)
}

function Laps(props: { post: LapPost; session: SessionLaps }) {
  const { laps, bestN } = props.session, { bestS } = countLaps(props.session), counted = laps.filter((l) => !l.off)
  const best = [0, 1, 2].map((k) => Math.min(...counted.map((l) => l.sectorsS?.[k] ?? Infinity)))
  return (
    <section class="soc-panel soc-session-laps" aria-labelledby="soc-sl">
      <h2 id="soc-sl">Laps</h2>
      <div class="soc-scroll">
        <table class="soc-table">
          <thead><tr><th scope="col">Lap</th><th scope="col">Time</th><th scope="col">Gap</th>{best.map((_, k) => <th key={k} scope="col">S{k + 1}</th>)}</tr></thead>
          <tbody>
            {laps.map((l) => (
              <tr key={l.n} class={l.n === bestN ? 'best' : l.off ? 'off' : undefined}>
                <th scope="row">{l.n}{l.off ? <span aria-hidden="true">*</span> : null}</th>
                <td>{l.n === bestN ? <a href={to.lap(props.post.id)} aria-label={`${lapTime(l.timeS)}, the best lap: open it`}><span class="soc-star">★ </span>{lapTime(l.timeS)}</a> : lapTime(l.timeS)}</td>
                <td>{l.n === bestN ? 'best' : gap(l.timeS - bestS)}</td>
                {best.map((b, k) => <td key={k} class={!l.off && l.sectorsS?.[k] === b ? 'accent' : undefined}>{l.sectorsS?.[k]?.toFixed(3) ?? '—'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="note">S1 to S3 are thirds of the lap's distance, in seconds; the quickest of each is marked.{laps.length > counted.length ? ' * Not counted: it left the line, or the GPS dropped out in it.' : ''}</p>
    </section>
  )
}

const thread = () => import('./Comments')

export default function SessionPage(props: { id: string }) {
  const load = async () => { const [post, me] = await Promise.all([api.post(props.id), api.me()]); return { post, me } }
  const page = useAsync(load, [props.id])
  const said = useAsync(() => api.comments(props.id), [props.id])
  const [pin, setPin] = useState<number | null>(null)
  const say = useRef<HTMLInputElement>(null)
  const again = () => { standing(load).then(page.set, () => (location.hash = '#/')); api.comments(props.id).then(said.set, () => {}) }
  const onHidden = () => { refreshFeed(); again() }
  const { post, me } = page.data ?? {}, session = post?.session
  // A lap shared alone has no session: its own page.
  useEffect(() => { if (post && !session) location.replace(to.lap(post.id)) }, [post])
  if (page.error) return <Failed line={page.error} retry={page.code === 'not-found' ? undefined : page.retry} />
  if (!post || !session) return <div aria-busy="true" aria-label="Loading the session"><div class="soc-skel head" /><div class="soc-skel map" /></div>
  const { bestS, medianS, spreadS, sigmaS, of } = countLaps(session), n = session.laps.length
  const facts: [string, string][] = [['Best lap', lapTime(bestS)], ['Typical lap', lapTime(medianS)], ...(spreadS === null ? [] : [['Typical − best', `${spreadS.toFixed(3)} s`], ['Spread (σ)', `${sigmaS!.toFixed(3)} s`]] as [string, string][])]
  return (
    <article class="soc-session">
      <header class="soc-session-head">
        <Byline post={post} />
        <Heading title={`${plural(n, 'lap')} at ${post.track.name}`}>{plural(n, 'lap')} at <a href={to.track(post.track.id)}>{post.track.name}</a></Heading>
        <Tags post={post} /> <FromFile post={post} />
        {post.caption ? <p class="soc-caption"><Words text={post.caption} mentions={post.mentions} /></p> : null}
        <div class="soc-acts">
          <LikeButton post={post} onChange={() => patchFeed(post.id, { likedByMe: post.likedByMe, likeCount: post.likeCount })} />
          <SaveButton post={post} />
          {me?.id !== post.author.id && post.source ? <Remove post={post} /> : null}
          {me?.id === post.author.id ? null : <More about={{ user: post.author, post }} onHidden={onHidden} />}
        </div>
        {me?.id === post.author.id ? (
          <div class="soc-acts" role="group" aria-label="Your session">
            <Edit post={post} onChange={again} /><ToPicture post={post} first="session" /><ToFile post={post} /><Audience key={post.id} post={post} onChange={again} /><Remove post={post} />
          </div>
        ) : null}
      </header>
      <section class="soc-panel soc-trend" aria-labelledby="soc-tr">
        <h2 id="soc-tr">Lap times</h2>
        <Canvas class="soc-trend-c" deps={[session]} draw={(c, s) => drawTrend(c, s, session, medianS)}
          label={`Lap times in the order driven: ${lapTime(session.laps[0]!.timeS)} at first, the best ${lapTime(bestS)} in lap ${session.bestN}, ${lapTime(session.laps[n - 1]!.timeS)} at last; typical ${lapTime(medianS)}`} />
        <dl class="soc-stats">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd class={k === 'Best lap' ? 'tnum accent' : 'tnum'}>{v}</dd></div>)}</dl>
        <p class="note">Dashed: the typical lap, the median of {of === n ? 'them all' : `the ${of} that count`}.</p>
      </section>
      <section class="soc-panel soc-best" aria-labelledby="soc-be">
        <h2 id="soc-be">Best lap</h2>
        <Thumb post={post} />
        <a class="soc-btn primary" href={to.lap(post.id)}>Open lap {session.bestN}</a>
        <p class="note">Its corners, its video if it has one, and what to compare it with.</p>
      </section>
      <Laps post={post} session={session} />
      <Later load={thread} with={{ post, me: me ?? null, onHidden, list: said, corners: [], pin, setPin, say }} />
    </article>
  )
}
