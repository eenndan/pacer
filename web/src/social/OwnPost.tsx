// What an author can do with their own post, on its page: change its words and tags (WEB-117), say who sees it (WEB-111), take
// it as a file (WEB-115), and delete it.

import { useRef, useState } from 'preact/hooks'
import { api } from './api'
import { VISIBILITIES, type LapPost, type Visibility } from './contracts'
import { refreshFeed } from './kept'
import { WHO, failed } from './ui'

/** Opens a dialog that is a chunk of its own, from a button that keeps the focus for it: on what the page shows by the time the
 *  chunk is here. A lap may have gone from it since the press, or the page with its button (WEB-156). */
function Opens<M>(props: { label: string; load: () => Promise<M>; open: (m: M, from: HTMLElement) => void }) {
  const [error, say] = useState(false), now = useRef(props)
  now.current = props
  const press = (e: MouseEvent) => {
    const from = e.currentTarget as HTMLElement
    say(false)
    props.load().then((m) => { if (from.isConnected) now.current.open(m, from) }, (err) => { console.error(err); say(true) })
  }
  return (
    <>
      <button type="button" class="soc-act" aria-haspopup="dialog" onClick={press}>{props.label}</button>
      {error ? <span class="soc-err" role="alert">This didn't load — check the connection and try again.</span> : null}
    </>
  )
}
/** `onChange`: also what it ranks with, and what it is compared with, may be others. */
export const Edit = (props: { post: LapPost; onChange: () => void }) => (
  <Opens label="Edit…" load={() => import('./EditPost')} open={(m, from) => m.openEdit(from, props.post, props.onChange)} />
)
/** The user's own lap or session, as a file to send. */
export const ToFile = (props: { post: LapPost }) => <Opens label="Save as file…" load={() => import('./SaveFile')} open={(m, from) => m.openSave(from, props.post)} />

/** One's own lap as a picture or an upright clip, to post somewhere else (WEB-128). `vs`: the lap it is compared with on the
 *  page, if it may be on a picture beside it (`mayShow`). */
export const ToPicture = (props: { post: LapPost; vs?: LapPost; first?: 'session' | 'pair' }) => (
  <Opens label="Save a picture…" load={() => import('../cards/Picture')} open={(m, from) => m.pictureOf(from, props.post, props.vs, props.first)} />
)
export const ToClip = (props: { post: LapPost }) => (
  <Opens label="Save a vertical clip…" load={() => import('../cards/Clip')} open={(m, from) => m.clipOf(from, props.post)} />
)
/** Another's lap goes on a picture of mine only when everyone may see it already. */
export const mayShow = (p: LapPost, me: string | null): boolean => p.author.id === me || (p.visibility === 'public' && !p.source)

/** Who sees one's own post, changed in place (WEB-111). `onChange`: what is ranked, and what it is compared with, may be others. */
export function Audience(props: { post: LapPost; onChange: () => void }) {
  const { post } = props
  const [v, set] = useState(post.visibility)
  const [error, say] = useState<string | null>(null)
  const pick = async (to: Visibility) => {
    set(to)
    say(null)
    try {
      await api.setVisibility(post.id, to)
      refreshFeed()
      props.onChange()
    } catch (e) {
      set(v)
      say(failed(e))
    }
  }
  return (
    <>
      <select aria-label="Who can see it" value={v} onChange={(e) => void pick(e.currentTarget.value as Visibility)}>{VISIBILITIES.map((x) => <option key={x} value={x}>{WHO[x]}</option>)}</select>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}
/** Beside the tags of a lap that came in one. */
export const FromFile = (props: { post: LapPost }) => (props.post.source ? <span class="soc-tag own" title="Its driver is who the file says">From a file</span> : null)

/** Delete, asked twice in place. A session and its best lap are one post. */
export function Remove(props: { post: LapPost }) {
  const [sure, setSure] = useState(false)
  const [error, say] = useState<string | null>(null)
  const go = async () => {
    if (!sure) return setSure(true)
    try {
      await api.remove(props.post.id)
      refreshFeed()
      location.hash = props.post.source ? '#/' : '#/me'
    } catch (e) {
      say(failed(e))
    }
  }
  return (
    <>
      <button type="button" class="soc-act" onClick={go} onBlur={() => setSure(false)}>{!sure ? 'Delete' : props.post.session ? 'Delete the session for good?' : 'Delete for good?'}</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}
