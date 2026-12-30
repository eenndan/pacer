// Around a lap (WEB-215): where it ranks and more of its driver's. Its thirds "to best" and "Laps like this one" went with SRV-103: eight of eight asked whose best, and those laps are the table's.

import type { ComponentChildren } from 'preact'
import { gap, lapTime } from '../app/format'
import { CompareButton } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { api } from './api'
import type { Placed } from '../boards/rows'
import type { LapPost, User } from './contracts'
import './lapMore.css'
import { to } from './routes'
import { Teachers } from './Teachers'
import { plural, useAsync } from './ui'

export const Section = (props: { title: string; end?: ComponentChildren; id?: string; children: ComponentChildren }) => (
  <section class="lp-sec" id={props.id}><header><h2 tabIndex={-1}>{props.title}</h2>{props.end}</header>{props.children}</section>
)

/** Each driver stands there with their best: where that is another lap than this one it is said, and among how many (SRV-101). */
export function Ranks(props: { post: LapPost; board: readonly Placed[]; total: number; me: User | null; isMine: boolean }) {
  const { post, board, me, total, isMine } = props, at = board.findIndex((e) => e.post.author.id === post.author.id), its = board[at], own = !post.source && !post.demo, few = own && post.visibility !== 'public', other = own && !few && its && its.post.id !== post.id
  // One's own for few ranks nowhere; under the time others know of, it said "Their best here" and nobody knew why (SRV-102).
  const apart = isMine && few ? post.visibility === 'private' ? 'only you see it' : 'only your followers see it' : null
  if (board.length < 2) return null
  const from = Math.max(0, Math.min(at - 2, board.length - 5)), near = board.slice(from, from + 5), rows = from > 0 ? [board[0]!, ...near.slice(from > 1 ? 1 : 0)] : near
  return (
    <Section title="Where it ranks" end={<a class="k-btn small" href={to.track(post.track.id, `class=${post.vehicleClass}`)}>Full table</a>}>
      <p class="k-meta lm-of">Each driver's best {post.vehicleClass} lap here, {plural(total, 'driver')}.{few && !isMine ? ' This lap is not in it: it is not public.' : other ? <> {isMine ? 'Your' : `${post.author.name}'s`} best is not this lap but <a href={to.lap(its.post.id)}>{lapTime(its.post.lapTimeS)}</a>.</> : null}</p>
      {apart ? <p class="k-meta lm-of">Not this lap: {apart}{its ? `. For others your best here is ${lapTime(its.post.lapTimeS)}` : ''}</p> : null}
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

export function Tiles(props: { posts: readonly LapPost[] }) {
  return (
    <ul class="lm-tiles">
      {props.posts.map((p) => (
        <li key={p.id}><a href={p.session ? to.session(p.id) : to.lap(p.id)} aria-label={`${lapTime(p.lapTimeS)} at ${p.track.name}, ${p.author.name}`} data-theme="dark">
          {p.media?.posterUrl ? <img src={p.media.posterUrl} alt="" loading="lazy" decoding="async" /> : <TrackArt line={p.trace} foot={0.25} />}
          <span class="lm-shade" />{p.media?.state === 'ready' ? <Icon name="play" fill size={18} class="lm-play" /> : p.session ? <Icon name="images" size={18} class="lm-play" /> : null}
          <span class="lm-what"><LapTime s={p.lapTimeS} size="m" /><span>{p.track.name}</span></span>
        </a></li>
      ))}
    </ul>
  )
}

export default function LapMore(props: { post: LapPost; board: readonly Placed[]; total: number; me: User | null; isMine: boolean }) {
  const { post, board, me } = props
  const more = useAsync(async () => {
    const [laps, from] = await Promise.all([api.userLaps(post.author.handle).then((p) => p.items, () => [] as LapPost[]), post.demo ? null : api.learnFrom(post.id).catch(() => null)])
    return { laps: laps.filter((p) => p.id !== post.id).slice(0, 6), from }
  }, [post.id])
  return (
    <>
      {more.data?.from ? <Teachers found={more.data.from} /> : null}
      <Ranks post={post} board={board} total={props.total} me={me} isMine={props.isMine} />
      {more.data?.laps.length ? <Section title={props.isMine ? 'More of your laps' : `More from ${post.author.name}`} end={<a class="k-btn small" href={to.user(post.author.handle)}>All laps</a>}><Tiles posts={more.data.laps} /></Section> : null}
    </>
  )
}
