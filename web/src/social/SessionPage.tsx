// A shared session (WEB-109, redesigned by WEB-215): the day as a strip of laps, one bar each, the best one lit; a tap on a lap says what it
// was; how the best came down lap by lap, and how alike the laps were. Its best lap is a lap like any other, on its own page. Its own chunk.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { openSend } from '../community/actions'
import { CompareButton } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Chip, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { DeltaPill, LapTime, RankChip } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { api } from './api'
import type { SessionLap } from './contracts'
import { standing } from './gone'
import { patchFeed, refreshFeed } from './kept'
import { ago } from './lapCursor'
import './lapPage.css'
import { FromFile, Own, Remove } from './OwnPost'
import { to } from './routes'
import './session.css'
import { countLaps, rangeOf } from './sessionLaps'
import { Counts, Failed, Handle, Later, LikeButton, More, SaveButton, Words, day, plural, useAsync } from './ui'

const thread = () => import('./Comments')

export default function SessionPage(props: { id: string }) {
  const load = async () => { const [post, me, counts] = await Promise.all([api.post(props.id), api.me(), api.challengesOf(props.id).catch(() => [])]); return { post, me, counts } }
  const page = useAsync(load, [props.id]), said = useAsync(() => api.comments(props.id), [props.id])
  const [pin, setPin] = useState<number | null>(null), say = useRef<HTMLInputElement>(null), strip = useRef<HTMLDivElement>(null)
  const [picked, pick] = useState<number | null>(null), [table, setTable] = useState(false)
  const again = () => { standing(load).then(page.set, () => (location.hash = '#/')); api.comments(props.id).then(said.set, () => {}) }
  const onHidden = () => { refreshFeed(); again() }
  const { post, me } = page.data ?? {}, session = post?.session
  // A lap shared alone has no session: its own page.
  useEffect(() => { if (post && !session) location.replace(to.lap(post.id)) }, [post])
  useEffect(() => { if (post) document.title = `${plural(session?.laps.length ?? 1, 'lap')} at ${post.track.name} — Pacer` }, [post?.id])
  const sum = useMemo(() => {
    if (!session) return null
    const c = countLaps(session), [lo, hi] = rangeOf(session), counted = session.laps.filter((l) => !l.off)
    let run = Infinity
    const steps = session.laps.map((l) => { const better = !l.off && l.timeS < run; if (better) run = l.timeS; return better })
    return { ...c, lo, hi, steps, sectors: [0, 1, 2].map((k) => Math.min(...counted.map((l) => l.sectorsS?.[k] ?? Infinity))), near: counted.filter((l) => l.timeS - c.bestS <= 0.005 * c.bestS).length }
  }, [session])
  // The lap open is in sight; at first the best.
  const open = session?.laps.find((l) => l.n === (picked ?? session.bestN))
  useEffect(() => { const s = strip.current, b = s?.querySelector<HTMLElement>('[aria-pressed=true]'); if (s && b) s.scrollTo({ left: b.offsetLeft - s.clientWidth / 2, behavior: picked === null ? 'auto' : 'smooth' }) }, [open?.n])

  if (page.error) return <Failed line={page.error} retry={page.code === 'not-found' ? undefined : page.retry} />
  if (!post || !session || !sum || !open) return <div class="ses" aria-busy="true" aria-label="Loading the session"><Skeleton h={80} /><Skeleton h={280} radius="var(--r-l)" /></div>
  const n = session.laps.length, i = session.laps.indexOf(open), isMine = me?.id === post.author.id, gained = session.laps.find((l) => !l.off)!
  const height = (l: SessionLap) => 100 - 78 * Math.min(1, Math.max(0, (l.timeS - sum.lo) / (sum.hi - sum.lo || 1)))
  const step = (by: number) => { const l = session.laps[i + by]; if (l) pick(l.n) }
  const key = (e: KeyboardEvent) => { const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (by && session.laps[i + by]) { e.preventDefault(); step(by); requestAnimationFrame(() => strip.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true })) } }
  return (
    <article class="ses">
      <header class="ses-head">
        <div class="lp-driver"><a href={to.user(post.author.handle)}><Avatar user={post.author} size={44} /><span><b>{post.author.name}</b><Handle of={post} /></span></a><time class="k-meta" dateTime={new Date(post.createdAt).toISOString()} title={day(post.createdAt)}>{ago(post.createdAt)}</time></div>
        <h1 tabIndex={-1}>{plural(n, 'lap')} at <a href={to.track(post.track.id)}>{post.track.name}</a></h1>
        <p class="k-meta">{post.vehicleClass} · {post.conditions}{!isMine && !post.source ? <> <span class="k-chip tag">Sample</span></> : null} <FromFile post={post} /></p>
        {post.caption ? <p class="k-body"><Words text={post.caption} mentions={post.mentions} /></p> : null}
        <Counts in={page.data!.counts} />
      </header>

      <section class="ses-day" aria-label="Lap by lap">
        <div class="ses-open" aria-live="polite">
          <div><span class="k-meta">Lap {open.n}</span><LapTime s={open.timeS} size="xl" /></div>
          <div class="ses-what">{open.n === session.bestN ? <RankChip rank="pb">Best of the day</RankChip> : <DeltaPill s={open.timeS - sum.bestS} />}{open.off ? <Chip>Not counted</Chip> : null}
            {sum.steps[i] && open.n !== session.bestN ? <Chip>Best so far</Chip> : null}</div>
          {open.sectorsS ? <ol class="ses-sec" aria-label="Sectors">{open.sectorsS.map((s, k) => <li key={k} class={!open.off && s === sum.sectors[k] ? 'pb' : ''}><span>S{k + 1}</span><b>{s.toFixed(3)}</b><small>{!open.off && s === sum.sectors[k] ? 'Best of the day' : `+${Math.max(0, s - sum.sectors[k]!).toFixed(3)}`}</small></li>)}</ol> : null}
          <div class="ses-turn"><button type="button" class="k-icon-btn" aria-label="Lap before" disabled={!i} onClick={() => step(-1)}><Icon name="caret-left" /></button><button type="button" class="k-icon-btn" aria-label="Next lap" disabled={i === n - 1} onClick={() => step(1)}><Icon name="caret-right" /></button></div>
        </div>
        <div class="ses-strip" ref={strip} role="group" aria-label={`${n} laps in the order driven`} onKeyDown={key}>
          <span class="ses-typical" style={{ '--y': `${100 - 78 * Math.min(1, (sum.medianS - sum.lo) / (sum.hi - sum.lo || 1))}%` }} aria-hidden="true"><i>Typical</i></span>
          {session.laps.map((l, k) => (
            <button key={l.n} type="button" class={`${l.n === session.bestN ? 'best' : sum.steps[k] ? 'step' : ''} ${l.off ? 'off' : ''}`} aria-pressed={l === open} tabIndex={l === open ? 0 : -1} aria-label={`Lap ${l.n}, ${lapTime(l.timeS)}`} onClick={() => pick(l.n)}>
              <span class="ses-bar"><i style={{ height: `${height(l)}%` }} /></span><span class="n">{l.n}</span></button>
          ))}
        </div>
      </section>

      <div class="ses-acts">
        <CompareButton post={{ ...post, mine: isMine }} look="primary" label="Compare the best lap" />
        <LikeButton post={post} onChange={() => patchFeed(post.id, { likedByMe: post.likedByMe, likeCount: post.likeCount })} />
        <button type="button" class="k-icon-btn" aria-label="Send" onClick={(e) => void openSend({ kind: 'lap', postId: post.id }, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
        {isMine ? null : <SaveButton post={post} small />}
        {!isMine && post.source ? <Remove post={post} /> : null}
        {isMine ? <Own key={post.id} post={post} onChange={again} whole /> : <More about={{ user: post.author, post }} onHidden={onHidden} />}
      </div>

      <dl class="ses-facts">
        <div><dt>Best lap</dt><dd><LapTime s={sum.bestS} /></dd><dd>Lap {session.bestN}</dd></div>
        <div><dt>Typical lap</dt><dd><LapTime s={sum.medianS} /></dd><dd>Median of {sum.of}</dd></div>
        {sum.sigmaS === null ? null : <div><dt>Spread</dt><dd class="tnum">±{sum.sigmaS.toFixed(3)}</dd><dd>{sum.near} within 0.5% of the best</dd></div>}
        {gained.timeS > sum.bestS ? <div><dt>Found that day</dt><dd class="tnum">{(gained.timeS - sum.bestS).toFixed(3)}</dd><dd>Lap {gained.n} to the best</dd></div> : null}
      </dl>

      <div class="ses-two">
        <a class="ses-best" href={to.lap(post.id)} data-theme="dark">{post.media?.posterUrl ? <img src={post.media.posterUrl} alt="" /> : <TrackArt line={post.trace} foot={0.3} run />}<span class="lm-shade" />
          <span class="ses-best-what"><LapTime s={post.lapTimeS} size="l" /><span>Open the best lap <Icon name="arrow-right" size={18} /></span></span></a>
        <div class="ses-said"><Later load={thread} with={{ post, me: me ?? null, onHidden, list: said, corners: [], pin, setPin, say }} /></div>
      </div>

      <section class="lp-sec"><header><h2>Every lap</h2><button type="button" class="k-btn small" aria-expanded={table} onClick={() => setTable(!table)}>{table ? 'Close' : 'Show the table'}</button></header>
        {table ? <div class="soc-scroll"><table class="soc-table ses-table">
          <thead><tr><th scope="col">Lap</th><th scope="col">Time</th><th scope="col">Gap</th><th scope="col">S1</th><th scope="col">S2</th><th scope="col">S3</th></tr></thead>
          <tbody>{session.laps.map((l) => (
            <tr key={l.n} class={`${l.n === session.bestN ? 'best' : ''} ${l.off ? 'off' : ''}`}><th scope="row">{l.n}{l.off ? '*' : ''}</th><td>{lapTime(l.timeS)}</td><td>{l.n === session.bestN ? 'Best' : `${l.timeS >= sum.bestS ? '+' : '−'}${Math.abs(l.timeS - sum.bestS).toFixed(3)}`}</td>
              {sum.sectors.map((b, k) => <td key={k} class={!l.off && l.sectorsS?.[k] === b ? 'pb' : ''}>{l.sectorsS?.[k]?.toFixed(3) ?? '—'}</td>)}</tr>
          ))}</tbody></table>
          {sum.of < n ? <p class="k-meta">* Not counted: it left the line, or the GPS dropped out in it.</p> : null}</div> : null}
      </section>
    </article>
  )
}
