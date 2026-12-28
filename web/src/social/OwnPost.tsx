// What an author can do with their own post, on its page: what other pages use of it too is here, the rest with its menu (OwnMenu.tsx).

import { useRef, useState } from 'preact/hooks'
import { api } from './api'
import type { LapPost } from './contracts'
import { refreshFeed } from './kept'
import { Icon, type IconName } from '../kit/Icon'
import { toast } from '../kit/toast'
import { Fold, Later, failed } from './ui'

const menu = () => import('./OwnMenu')
/** One's own lap or session: all that can be done with it, behind one word (WEB-145). */
export function Own(props: { post: LapPost; onChange: () => void; vs?: LapPost; whole?: boolean }) {
  const [open, set] = useState(false)
  return <><Fold open={open} set={set}>More</Fold>{open ? <Later quiet load={menu} with={props} /> : null}</>
}

/** A row of the "Your lap" sheet, or the word alone. */
const Face = (props: { icon?: IconName; text: string; note?: string }) => (props.icon ? <><span class="k-row-icon"><Icon name={props.icon} size={22} /></span><span class="k-row-what"><b>{props.text}</b>{props.note ? <span class="k-meta">{props.note}</span> : null}</span></> : <>{props.text}{props.note ? <small> {props.note}</small> : null}</>)

/** Opens a dialog that is a chunk of its own, from a button that keeps the focus for it: on what the page shows by the time the
 *  chunk is here. A lap may have gone from it since the press, or the page with its button (WEB-156). */
export function Opens<M>(props: { label: string; icon?: IconName; load: () => Promise<M>; open: (m: M, from: HTMLElement) => void }) {
  const [error, say] = useState(false), now = useRef(props)
  now.current = props
  const press = (e: MouseEvent) => {
    const from = e.currentTarget as HTMLElement
    say(false)
    props.load().then((m) => { if (from.isConnected) now.current.open(m, from) }, (err) => { console.error(err); say(true) })
  }
  return (
    <>
      <button type="button" class={props.icon ? 'k-row' : 'soc-act'} aria-haspopup="dialog" onClick={press}><Face icon={props.icon} text={props.label} /></button>
      {error ? <span class="soc-err" role="alert">This didn't load — check the connection and try again.</span> : null}
    </>
  )
}
/** One's own lap as a picture or an upright clip, to post somewhere else (WEB-128). `vs`: the lap it is compared with on the
 *  page, if it may be on a picture beside it (`mayShow`). */
export const ToPicture = (props: { post: LapPost; vs?: LapPost; first?: 'session' | 'pair'; row?: boolean }) => (
  <Opens label="Save a picture" icon={props.row ? 'images' : undefined} load={() => import('../cards/Picture')} open={(m, from) => m.pictureOf(from, props.post, props.vs, props.first)} />
)
/** Another's lap goes on a picture of mine only when everyone may see it already. */
export const mayShow = (p: LapPost, me: string | null): boolean => p.author.id === me || (p.visibility === 'public' && !p.source)

/** Beside the tags of a lap that came in one. */
/** WEB-285: timed by something other than a GoPro. */
export const OfLogger = (props: { post: LapPost }) => (props.post.trace.logger ? <span class="soc-tag own" title="Recorded by another logger, not a GoPro">Another logger</span> : null)
export const FromFile = (props: { post: LapPost }) => (props.post.source ? <span class="soc-tag own" title="Its driver is who the file says">From a file</span> : null)

/** Delete, asked twice in place. A session and its best lap are one post. */
export function Remove(props: { post: LapPost; row?: boolean; /** Where it was one of many: they stay in sight. */ onGone?: () => void }) {
  const [sure, setSure] = useState(false)
  const [error, say] = useState<string | null>(null)
  /** What hangs on it goes with it, whosever it is (SRV-102): said before the press that does it. */
  const n = props.post.source ? 0 : props.post.commentCount, note = sure && !props.post.source ? `${n ? `${n > 1 ? `The ${n} comments` : 'The comment'} under it, comparisons and reviews go too` : 'Comparisons and reviews of it go too'}, for everybody. Nobody can bring it back` : undefined
  const go = async () => {
    if (!sure) return setSure(true)
    try {
      await api.remove(props.post.id)
      refreshFeed()
      toast('Post deleted')
      if (props.onGone) props.onGone()
      else location.hash = props.post.source ? '#/' : '#/me'
    } catch (e) {
      say(failed(e))
    }
  }
  return (
    <>
      <button type="button" class={props.row ? 'k-row danger' : 'soc-act'} onClick={go} tabIndex={0} onBlur={() => setSure(false)}><Face icon={props.row ? 'trash' : undefined} text={!sure ? 'Delete' : props.post.session ? 'Delete the session for good?' : 'Delete for good?'} note={note} /></button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}
