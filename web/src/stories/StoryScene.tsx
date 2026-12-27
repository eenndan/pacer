// What one story shows (WEB-213), over the whole of its 9:16: a lap, two laps against each other, or a question.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { useGapWords } from '../community/cards/PairCard'
import type { Attached, Story } from '../community/types'
import { isLevel, lapLevel } from '../compare/level'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { DeltaPill, LapTime, RankChip } from '../kit/marks'
import { reducedMotion } from '../kit/theme'
import { TrackArt } from '../kit/TrackArt'
import { api } from '../social/api'
import { SpeedLine, turnOf } from '../social/Card'
import type { LapPost } from '../social/contracts'
import { useMedia } from '../social/ui'
import { StoryDrive } from './StoryDrive'
import { useFilm } from '../video/reels'
import { usePoster } from '../world/WorldPoster'
import './stories.css'

/** The picture of a lap, upright: its video's still, the sample's, or none. */
export function useStill(p: LapPost | null | undefined): string | null {
  const still = usePoster(p?.media?.posterUrl ? null : p, '9:16')
  return p?.media?.posterUrl ?? still
}
/** The laps a story is about, the first one first. */
export const lapsIn = (s: Story | undefined): readonly LapPost[] => {
  const of = !s ? [] : s.body.kind === 'poll' ? [s.body.a, s.body.b] : [s.body.attach]
  return of.flatMap((x) => (x.gone ? [] : x.laps))
}

/** `by`: who drove, where that is not whose story it is: another's lap stood there as one's own (SRV-101). */
function Lap({ post, by, words, paused }: { post: LapPost; by?: string; words?: string; paused: boolean }) {
  const { media } = useMedia(post), still = useStill(post), turn = useMemo(() => turnOf(post.trace), [post.trace]), film = useRef<HTMLVideoElement>(null)
  const src = media?.state === 'ready' ? media.video?.url : undefined
  const url = useFilm(src, film)
  // A server's list says that a film is there and not where it is: no story ever played one (SRV-101).
  const [, draw] = useState(0)
  useEffect(() => { if (media?.state === 'ready' && !media.video) void api.post(post.id).then((p) => { post.media = p.media; draw((n) => n + 1) }, () => {}) }, [post.id, media?.state])
  useEffect(() => { const v = film.current; if (v) { v.muted = true; if (paused || reducedMotion()) v.pause(); else v.play().catch(() => {}) } }, [paused, src])
  return (
    <>
      {still ? <img class="st-still" src={still} alt="" draggable={false} /> : src ? null : <TrackArt line={post.trace} run turn={turn} foot={0.3} />}
      {src ? <video disableRemotePlayback ref={film} class="st-still" src={url} muted playsInline loop disablePictureInPicture aria-hidden="true" /> : null}
      <span class="st-shade" />
      <div class="st-foot">
        {words ? <p class="st-words">{words}</p> : null}
        <div class="st-facts">
          <span><span class="st-chip">{post.toRecordS === 0 ? <RankChip rank="record" /> : null}</span><LapTime s={post.lapTimeS} size="l" /><span class="st-place">{by ? <><b>{by}</b> · </> : null}<b>{post.track.name}</b> · {post.vehicleClass}</span></span>
          {still || src ? <span class="st-mini"><TrackArt line={post.trace} bare run width={3} /></span> : null}
        </div>
        <SpeedLine trace={post.trace} />
      </div>
    </>
  )
}

function Pair({ from, a, b, title, words, paused }: { from: string; a: LapPost; b: LapPost; title?: string; words?: string; paused: boolean }) {
  const turn = useMemo(() => turnOf(a.trace), [a]), gap = useGapWords(a, b, from)
  const side = (p: LapPost, cls: string) => <span class={`fd-side ${cls}`}><span class="fd-side-who"><Avatar user={p.author} size={24} /><span>{p.mine ? 'You' : p.author.name}</span></span><LapTime s={p.lapTimeS} size="m" /></span>
  return (
    <>
      <StoryDrive from={from} a={a} b={b} turn={turn} paused={paused} />
      <span class="st-shade" />
      <div class="st-foot">
        {words ?? title ? <p class="st-words">{words ?? title}</p> : null}
        <div class="st-pair">{side(a, 'me')}<DeltaPill s={a.lapTimeS - b.lapTimeS} level={lapLevel(a, b)} size="l" title={`${a.author.name} against ${b.author.name}`} />{side(b, 'rival')}</div>
        <p class="st-gap">{gap}</p>
      </div>
    </>
  )
}

/** Both speeds over the lap, on one scale. */
function Speeds({ a, b }: { a: LapPost; b: LapPost }) {
  const [p, q] = useMemo(() => {
    const lo = Math.min(a.trace.minSpeed, b.trace.minSpeed), hi = Math.max(a.trace.maxSpeed, b.trace.maxSpeed)
    return [a, b].map(({ trace: { speed: v } }) => v.map((s, i) => `${i ? 'L' : 'M'}${((300 * i) / (v.length - 1)).toFixed(1)} ${(76 - ((s - lo) / Math.max(1, hi - lo)) * 72).toFixed(1)}`).join(''))
  }, [a, b])
  return <svg class="st-speeds" viewBox="0 0 300 80" preserveAspectRatio="none" role="img" aria-label="Both speeds over the lap"><path class="b" d={q} /><path class="a" d={p} /></svg>
}

function Side(props: { post: LapPost; side: 0 | 1; votes?: [number, number]; mine?: 0 | 1; won: boolean; press: () => void }) {
  const { post, side, votes } = props, still = useStill(post), turn = useMemo(() => turnOf(post.trace), [post.trace]), n = votes ? votes[0] + votes[1] : 0, part = votes && n ? votes[side] / n : 0
  return (
    <button type="button" class={`st-side s${side} ${votes ? 'told' : ''} ${props.won ? 'won' : ''}`} aria-pressed={props.mine === side} disabled={!!votes} onClick={props.press}
      aria-label={votes ? `${post.author.name}, ${n ? `${Math.round(part * 100)}% of the votes` : 'no votes yet'}${props.won ? ', the quicker' : ''}` : `${post.author.name} is quicker`}>
      {still ? <img class="st-still" src={still} alt="" draggable={false} /> : <TrackArt line={post.trace} turn={turn} foot={0.3} />}
      <span class="st-shade" />
      {votes ? <span class="st-part" style={{ '--part': part }} /> : null}
      <span class="st-side-in">
        {n ? <b class="st-votes tnum">{Math.round(part * 100)}%</b> : null}
        <Avatar user={post.author} size={44} ring={props.won ? 'record' : undefined} />
        <span class="st-side-name">{props.mine === side ? <Icon name="check" size={16} /> : null}{post.author.name}</span>
        {votes ? <LapTime s={post.lapTimeS} size="m" /> : null}
      </span>
    </button>
  )
}
function Poll({ s, vote }: { s: Story; vote: (side: 0 | 1) => void }) {
  if (s.body.kind !== 'poll' || s.body.a.gone || s.body.b.gone) return null
  const { ask, votes, mine } = s.body, a = s.body.a.laps[0]!, b = s.body.b.laps[0]!, gap = a.lapTimeS - b.lapTimeS, level = isLevel(gap, lapLevel(a, b))
  return (
    <div class="st-poll">
      <div class="st-ask"><p class="st-words">{ask}</p><span class="st-place"><b>{a.track.name}</b>{a.track.id === b.track.id ? '' : ` and ${b.track.name}`} · {a.vehicleClass}</span></div>
      <div class="st-sides">
        <Side post={a} side={0} votes={votes} mine={mine} won={!!votes && !level && gap < 0} press={() => vote(0)} />
        <Side post={b} side={1} votes={votes} mine={mine} won={!!votes && !level && gap > 0} press={() => vote(1)} />
        {votes ? <span class="st-mid"><DeltaPill s={gap} level={lapLevel(a, b)} size="l" /></span> : <span class="st-mid vs">or</span>}
      </div>
      {votes ? <Speeds a={a} b={b} /> : null}
    </div>
  )
}

export function StoryScene(props: { s: Story; paused: boolean; vote: (side: 0 | 1) => void }) {
  const { s } = props
  if (s.body.kind === 'poll') return <Poll s={s} vote={props.vote} />
  const of: Attached = s.body.attach, [a, b] = of.gone ? [] : of.laps, words = s.body.words
  if (a && b) return <Pair from={s.id} a={a} b={b} title={of.gone || of.ref.kind === 'compare' ? undefined : of.title} words={words} paused={props.paused} />
  if (a) return <Lap post={a} by={a.author.id === s.author.id ? undefined : a.author.name} words={words} paused={props.paused} />
  return <div class="st-foot"><p class="st-words">{of.gone ? 'No longer available' : of.title}</p></div>
}
