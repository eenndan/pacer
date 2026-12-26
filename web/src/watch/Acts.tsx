// The column at the right (WEB-214): the driver, and what can be done with the lap.
import type { ComponentChildren } from 'preact'
import { useRef, useState } from 'preact/hooks'
import { openSend } from '../community/send'
import type { Attach } from '../community/types'
import { againstMine, compareHref } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import type { IconName } from '../kit/icons'
import { openSheet, SheetRow } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import type { LapPost, User, UserProfile } from '../social/contracts'
import { follow, patchFeed } from '../social/kept'
import { to } from '../social/routes'
import { failed, plural } from '../social/ui'
import './Acts.css'

const short = (n: number): string => (n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`)

export function Act(props: { icon: IconName; label: string; under?: ComponentChildren; on?: boolean; like?: boolean; expanded?: boolean; onClick: (e: MouseEvent) => void; class?: string }) {
  return (
    <button type="button" class={`w-act ${props.like ? 'like' : ''} ${props.class ?? ''}`} aria-label={props.label} title={props.label} aria-pressed={props.on} aria-expanded={props.expanded} onClick={props.onClick}>
      <Icon name={props.icon} fill={props.on} size={28} />{props.under == null ? null : <span>{props.under}</span>}
    </button>
  )
}
export const Compare = (props: { id: string; vs?: string | null; /** Against this one of the reader's. */ own?: string | null; label: string }) => (
  <a class="w-act" href={props.own ? againstMine(props, props.own) : compareHref(props.id, props.vs)} aria-label={props.label} title={props.label}><Icon name="square-split-horizontal" two size={28} /><span>Compare</span></a>
)
export const Send = (props: { what: Attach }) => <Act icon="paper-plane-tilt" label="Send" onClick={(e) => void openSend(props.what, e.currentTarget as HTMLElement).catch((err) => toast(failed(err), { bad: true }))} />

/** The driver's picture leads to them; the + under it follows, where they are not followed yet. */
export function Driver(props: { user: User; who?: UserProfile | null; mine?: boolean; onWho?: (p: UserProfile) => void }) {
  const { user, who } = props, [done, mark] = useState(false), busy = useRef(false)
  const press = () => {
    if (busy.current) return
    busy.current = true
    follow(user.handle, true, props.onWho).then((p) => { mark(true); setTimeout(() => { mark(false); props.onWho?.(p) }, 900) }, (e) => toast(failed(e), { bad: true })).finally(() => { busy.current = false })
  }
  return (
    <div class="w-driver">
      <a href={to.user(user.handle)} aria-label={user.name}><Avatar user={user} size={48} /></a>
      {who && !props.mine && !who.following ? <button type="button" class={done ? 'done' : ''} aria-label={`Follow ${user.name}`} title={`Follow ${user.name}`} onClick={press}><i><Icon name={done ? 'check' : 'plus'} size={14} /></i></button> : null}
    </div>
  )
}

/** Shown at the press, put back if it is refused. `on`: only ever likes (two taps). */
export function useLike(post: LapPost, drawn: () => void): (on?: boolean) => void {
  const busy = useRef(false)
  const put = (v: Pick<LapPost, 'likedByMe' | 'likeCount'>) => { Object.assign(post, v); patchFeed(post.id, v); drawn() }
  return (want = !post.likedByMe) => {
    if (busy.current || want === post.likedByMe) return
    busy.current = true
    const { likedByMe, likeCount } = post
    put({ likedByMe: want, likeCount: likeCount + (want ? 1 : -1) })
    api.like(post.id, want).then(put, (e) => { put({ likedByMe, likeCount }); toast(failed(e), { bad: true }) }).finally(() => { busy.current = false })
  }
}
export function useSave(post: LapPost, drawn: () => void): () => void {
  return () => {
    const was = !!post.savedByMe, put = (v: Partial<LapPost>) => { Object.assign(post, v); patchFeed(post.id, v); drawn() }
    put({ savedByMe: !was })
    api.save(post.id, !was).then((r) => { put(r); if (!was) toast('Saved', { action: { label: 'See saved', run: () => { location.hash = '#/me?saved' } } }) }, (e) => { put({ savedByMe: was }); toast(failed(e), { bad: true }) })
  }
}

export function Acts(props: { post: LapPost; who: UserProfile | null; mine: boolean; vs: string | null; talking: boolean; onWho: (p: UserProfile) => void; onLike: () => void; onTalk: () => void; onHidden: () => void; drawn: () => void }) {
  const { post, mine } = props, save = useSave(post, props.drawn)
  // What is seldom done is one press further: the column was eight signs high (SRV-54).
  const more = (e: MouseEvent) => {
    const from = e.currentTarget as HTMLElement
    void openSheet({ title: 'More' }, (close) => (
      <>
        <SheetRow icon={<Icon name="bookmark-simple" fill={!!post.savedByMe} />} title={post.savedByMe ? 'Take out of Saved' : 'Save'} onClick={() => { close(); save() }} />
        {mine ? null : <SheetRow icon={<Icon name="eye-slash" />} title="Mute, block or report" onClick={() => { close(); setTimeout(() => void import('../social/Moderate').then((m) => m.openModeration(from, { user: post.author, post }, props.onHidden), (err) => toast(failed(err), { bad: true })), 200) }} />}
      </>
    ))
  }
  return (
    <div class="w-acts">
      <Driver user={post.author} who={props.who} mine={mine} onWho={props.onWho} />
      <Act like icon="heart" on={post.likedByMe} label={`Like, ${plural(post.likeCount, 'like')}`} under={short(post.likeCount)} onClick={() => props.onLike()} />
      <Act icon="chat-circle" class="w-say" expanded={props.talking} label={plural(post.commentCount, 'comment')} under={short(post.commentCount)} onClick={props.onTalk} />
      <Compare id={post.id} own={props.vs} label={props.vs ? 'Compare with my best' : 'Compare'} />
      <Send what={{ kind: 'lap', postId: post.id }} />
      <Act icon="dots-three" label="More" class="w-more" onClick={more} />
    </div>
  )
}
