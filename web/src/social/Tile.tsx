// A lap in a mosaic (WEB-216): its picture, its time, and nothing else. A profile, Explore, a collection and the shelf are made of these.
// A long press, or the second mouse button, lets one look at it without leaving the page.
import type { ComponentChildren } from 'preact'
import { useRef } from 'preact/hooks'
import { lapTime } from '../app/format'
import { openSend } from '../community/send'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { Media } from '../kit/Media'
import { openSheet } from '../kit/Sheet'
import { TrackArt } from '../kit/TrackArt'
import { usePoster } from '../world/WorldPoster'
import type { Ratio } from '../world/poster'
import type { LapPost } from './contracts'
import { patchFeed } from './kept'
import { SIGN } from './WhoSees'
import { to } from './routes'
import './tile.css'
import { LikeButton, Poster, SaveButton, whose } from './ui'

/** One way up and whole, as on the track's own page: turned and cropped by its id, one track was three to who saw it in three places (SRV-101). */
export const LapArt = (props: { post: LapPost; run?: boolean; foot?: number }) => <TrackArt line={props.post.trace} run={props.run} foot={props.foot} />

const drawn = (p: LapPost) => p.media?.state !== 'ready' && [...p.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 4 === 3
/** Its picture: the video's own still, or one from the sample world, or its line under the lights; one in four of those without a video is
 *  the line anyway, so that a wall of them has both. */
export function Pic(props: { post: LapPost; ratio?: Ratio; run?: boolean; /** Alone, not in a wall: a picture wherever there can be one. */ photo?: boolean }) {
  const { post, ratio = '3:4' } = props, made = usePoster(drawn(post) && !props.photo ? null : post, ratio), url = post.media?.posterUrl ?? made
  return url ? <Poster url={url} /> : <LapArt post={post} run={props.run} />
}
/** The way to its video, asked for when it is about to play. */
export const filmOf = (p: LapPost) => (p.media?.state === 'ready' ? () => import('../watch/begin').then((m) => m.filmOf(p)) : undefined)
const record = (p: LapPost) => p.honour?.kind === 'record' && p.honour.stands
const best = (p: LapPost) => p.honour?.kind === 'best' && p.honour.stands
export const openOf = (p: LapPost): string => (p.session ? to.session(p.id) : to.lap(p.id))
/** Of one's own that not everybody sees; whose it is not has no say in it, and "your followers" are others. */
const shut = (p: LapPost): string | null => (!p.mine || p.source || p.visibility === 'public' ? null : p.visibility === 'private' ? 'Only you see it' : 'Only your followers see it')
const said = (p: LapPost, by?: boolean) => `${by ? `${whose(p)}, ` : ''}${lapTime(p.lapTimeS)} at ${p.track.name}${record(p) ? ', class record' : best(p) ? ', personal best' : ''}${p.media?.state === 'ready' ? ', video' : ''}${shut(p) ? `. ${shut(p)}` : ''}`

/** A press that is held calls `f`, and the click that follows it is no click. */
function useHold(f: () => void) {
  const t = useRef({ timer: 0, x: 0, y: 0, held: false }).current
  const stop = () => clearTimeout(t.timer)
  return {
    onPointerDown: (e: PointerEvent) => { t.held = false; if (e.pointerType === 'mouse') return; t.x = e.clientX; t.y = e.clientY; stop(); t.timer = window.setTimeout(() => { t.held = true; f() }, 420) },
    onPointerMove: (e: PointerEvent) => { if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 8) stop() },
    onPointerUp: stop, onPointerCancel: stop,
    onContextMenu: (e: MouseEvent) => { e.preventDefault(); stop(); if (!t.held) { t.held = true; f() } },
    onClick: (e: MouseEvent) => { if (t.held) { e.preventDefault(); t.held = false } },
  }
}

export function Tile(props: { post: LapPost; /** Whose it is, said too. */ by?: boolean; /** On a track's own page: whose it is stands where the track's name would. */ here?: boolean; /** At every width, under the track's name: the day, on one's own page, where one track's laps look alike; the driver, among those saved. */ under?: string; big?: boolean; class?: string; children?: ComponentChildren }) {
  const { post, big, by } = props, hold = useHold(() => peek(post)), made = usePoster(big ? post : null, '3:4'), poster = post.media?.posterUrl ?? made
  const marks = (
    <>
      <span class="pt-marks">
        {shut(post) ? <Icon name={SIGN[post.visibility]} size={16} label={shut(post)!} /> : null}
        {post.session ? <Icon name="rows" size={16} /> : null}
        {post.media?.state === 'ready' && !big ? <Icon name="play" fill size={16} /> : null}
        {record(post) ? <Icon name="crown" fill size={16} class="rec" /> : best(post) ? <Icon name="star" fill size={16} class="pb" /> : null}
      </span>
      <span class="pt-foot">{by ? <Avatar user={post.author} size={big ? 28 : 20} /> : null}<span class="pt-what"><LapTime s={post.lapTimeS} /><small>{props.here ? whose(post) : post.track.name}</small>{props.under ? <small>{props.under}</small> : null}</span></span>
    </>
  )
  if (big) return (
    <div class={`pt big ${props.class ?? ''}`} {...hold} onClick={undefined}>
      <Media label={`Open ${said(post, by)}`} poster={poster ?? undefined} art={<LapArt post={post} run={!filmOf(post)} foot={0.1} />} src={filmOf(post)} onOpen={() => (location.hash = openOf(post))} scrim sound={!!filmOf(post)}>{marks}</Media>
    </div>
  )
  return (
    <a class={`pt ${props.under ? 'told' : ''} ${props.class ?? ''}`} href={openOf(post)} aria-label={`${said(post, by)}${props.under && !by ? `, ${props.under}` : ''}`} draggable={false} {...hold}>
      <Pic post={post} />
      <span class="pt-scrim" />
      {marks}
      <span class="pt-hover"><span><Icon name="heart" fill size={20} />{post.likeCount}</span><span><Icon name="chat-circle" fill size={20} />{post.commentCount}</span></span>
      {props.children}
    </a>
  )
}

function PeekPic(props: { post: LapPost }) {
  const { post } = props, made = usePoster(post, '1:1')
  return <Media label={`Open ${said(post)}`} ratio="1 / 1" poster={post.media?.posterUrl ?? made ?? undefined} art={<LapArt post={post} run foot={0.12} />} src={filmOf(post)} onOpen={() => (location.hash = openOf(post))} scrim><span class="pt-foot"><LapTime s={post.lapTimeS} size="l" /></span></Media>
}
/** The lap over the page, with what is most done with it. */
export function peek(post: LapPost): void {
  void openSheet({ title: said(post, true), bare: true, class: 'pt-sheet' }, (close) => (
    <div class="pt-peek">
      <a class="pt-who" href={to.user(post.author.handle)} onClick={close}><Avatar user={post.author} size={32} /><span><b>{whose(post)}</b><span class="k-meta">{post.track.name} · {post.vehicleClass} · {post.conditions}</span></span></a>
      <PeekPic post={post} />
      <div class="pt-acts">
        <LikeButton post={post} onChange={() => patchFeed(post.id, { likedByMe: post.likedByMe, likeCount: post.likeCount })} /><SaveButton post={post} small />
        <button type="button" class="k-icon-btn" aria-label="Send" onClick={(e) => void openSend({ kind: 'lap', postId: post.id }, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
        <a class="k-btn primary small" href={to.compare(post.id)}><Icon name="square-split-horizontal" size={18} />Compare</a>
      </div>
    </div>
  ))
}

export const Grid = (props: { children: ComponentChildren; class?: string; label?: string }) => <div class={`pt-grid ${props.class ?? ''}`} role="group" aria-label={props.label}>{props.children}</div>
/** The rooms of tiles on their way. */
export const Waiting = (props: { n?: number; /** In Explore's shape: one of six is large. */ mosaic?: boolean }) => <div class={`pt-grid ${props.mosaic ? 'mosaic' : ''}`} aria-busy="true" aria-label="Loading laps">{Array.from({ length: props.n ?? 9 }, (_, i) => <span key={i} class={`k-skel pt ${props.mosaic && i % 6 === 0 ? `big ${i % 12 ? 'right' : ''}` : ''}`} />)}</div>
