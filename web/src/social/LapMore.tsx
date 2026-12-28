// Around a lap (WEB-215): how its thirds stand, where it ranks, laps like it and more of its driver's.

import type { ComponentChildren } from 'preact'
import { useMemo } from 'preact/hooks'
import { gap, lapTime } from '../app/format'
import { CompareButton } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { api } from './api'
import type { LapClock, LapPost, LeaderboardEntry, User } from './contracts'
import './lapMore.css'
import { atFraction } from './maths'
import { to } from './routes'
import { Teachers } from './Teachers'
import { useAsync } from './ui'

/** The thirds of every lap of the class there, whole milliseconds: what this one's are held to. */
const cut = (l: LapClock): number[] => { const m = [0, 1 / 3, 2 / 3, 1].map((f) => Math.round(atFraction(l.t, f) * 1000)); return m.slice(1).map((v, i) => v - m[i]!) }
function best(laps: readonly LapClock[]): number[] {
  return laps.map(cut).reduce((a, b) => a.map((v, i) => Math.min(v, b[i]!)), [Infinity, Infinity, Infinity])
}
/** One colour, the record's purple, where nobody of the class was quicker; a slower one has none (WEB-332): green, it read as good. All of it is in words too. */
export function Sectors(props: { post: LapPost }) {
  const { post } = props
  const got = useAsync(() => api.lapClocks(post.track.id, post.vehicleClass), [post.id])
  const all = useMemo(() => (got.data ? { best: best(got.data), own: best(got.data.filter((l) => l.author.id === post.author.id)), its: got.data.filter((l) => l.id === post.id).map(cut)[0] } : null), [got.data])
  return (
    <ol class="lm-sectors" aria-label="Sectors, a third of the lap each">
      {post.sectorsS.map((s, i) => {
        const v = all?.its?.[i] ?? Math.round(s * 1000), b = all ? Math.min(all.best[i]!, v) : null, own = all ? Math.min(all.own[i]!, v) : null, rank = b === null ? '' : v <= b ? 'record' : v <= own! ? 'pb' : 'slower'
        return (
          <li key={i} class={rank === 'record' ? rank : ''}><span>{['First', 'Middle', 'Last'][i]}</span><b>{s.toFixed(3)}</b>
            <small>{!rank ? '\u00a0' : rank === 'record' ? <><Icon name="star" fill size={12} />Best of all</> : `+${((v - (b as number)) / 1000).toFixed(3)} to best`}</small></li>
        )
      })}
    </ol>
  )
}

export const Section = (props: { title: string; end?: ComponentChildren; id?: string; children: ComponentChildren }) => (
  <section class="lp-sec" id={props.id}><header><h2>{props.title}</h2>{props.end}</header>{props.children}</section>
)

export function Ranks(props: { post: LapPost; board: readonly LeaderboardEntry[]; me: User | null; isMine?: boolean }) {
  const { post, board, me } = props, at = board.findIndex((e) => e.post.author.id === post.author.id)
  // One's own for few ranks nowhere; under the time others know of, it said "Their best here" and nobody knew why (SRV-102).
  const apart = props.isMine && post.visibility !== 'public' && !post.demo ? post.visibility === 'private' ? 'only you see it' : 'only your followers see it' : null
  if (board.length < 2) return null
  const from = Math.max(0, Math.min(at - 2, board.length - 5)), near = board.slice(from, from + 5), rows = from > 0 ? [board[0]!, ...near.slice(from > 1 ? 1 : 0)] : near
  return (
    <Section title="Where it ranks" end={<a class="k-btn small" href={to.track(post.track.id, `class=${post.vehicleClass}`)}>Full table</a>}>
      {apart ? <p class="k-meta">Not this lap: {apart}{at < 0 ? '' : `. For others your best here is ${lapTime(board[at]!.post.lapTimeS)}`}</p> : null}
      <ul class="lm-ranks">
        {rows.map((e) => (
          <li key={e.post.id} class={e.post.author.id === post.author.id ? 'on' : ''}>
            <a href={to.lap(e.post.id)}><span class="n">{e.rank}</span><Avatar user={e.post.author} size={40} />
              <span class="who"><b>{e.post.author.id === me?.id ? 'You' : e.post.author.name}</b><span>{e.post.id === post.id ? 'This lap' : e.post.author.id === post.author.id ? e.post.author.id === me?.id ? 'Your best public lap' : 'Their best here' : e.post.conditions}</span></span>
              <span class="t"><LapTime s={e.post.lapTimeS} size="m" /><span>{e.gapS ? gap(e.gapS) : 'Record'}</span></span></a>
            {e.post.id === post.id ? <span class="k-icon-btn" /> : <CompareButton post={e.post} vs={post.id} look="icon" />}
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function Tiles(props: { posts: readonly LapPost[]; by?: boolean }) {
  return (
    <ul class="lm-tiles">
      {props.posts.map((p) => (
        <li key={p.id}><a href={p.session ? to.session(p.id) : to.lap(p.id)} aria-label={`${lapTime(p.lapTimeS)} at ${p.track.name}, ${p.author.name}`} data-theme="dark">
          {p.media?.posterUrl ? <img src={p.media.posterUrl} alt="" loading="lazy" decoding="async" /> : <TrackArt line={p.trace} foot={0.25} />}
          <span class="lm-shade" />{p.media?.state === 'ready' ? <Icon name="play" fill size={18} class="lm-play" /> : p.session ? <Icon name="images" size={18} class="lm-play" /> : null}
          <span class="lm-what"><LapTime s={p.lapTimeS} size="m" /><span>{props.by ? p.author.name : p.track.name}</span></span>
        </a></li>
      ))}
    </ul>
  )
}

export default function LapMore(props: { post: LapPost; board: readonly LeaderboardEntry[]; me: User | null; isMine: boolean }) {
  const { post, board, me } = props
  const more = useAsync(async () => {
    const [laps, from] = await Promise.all([api.userLaps(post.author.handle).then((p) => p.items, () => [] as LapPost[]), post.demo ? null : api.learnFrom(post.id).catch(() => null)])
    return { laps: laps.filter((p) => p.id !== post.id).slice(0, 6), from }
  }, [post.id])
  const like = useMemo(() => board.filter((e) => e.post.author.id !== post.author.id).map((e) => e.post).sort((a, b) => Math.abs(a.lapTimeS - post.lapTimeS) - Math.abs(b.lapTimeS - post.lapTimeS)).slice(0, 6), [board, post.id])
  return (
    <>
      {more.data?.from ? <Teachers found={more.data.from} /> : null}
      <Ranks post={post} board={board} me={me} isMine={props.isMine} />
      {like.length ? <Section title="Laps like this one"><Tiles posts={like} by /></Section> : null}
      {more.data?.laps.length ? <Section title={props.isMine ? 'More of your laps' : `More from ${post.author.name}`} end={<a class="k-btn small" href={to.user(post.author.handle)}>All laps</a>}><Tiles posts={more.data.laps} /></Section> : null}
    </>
  )
}
