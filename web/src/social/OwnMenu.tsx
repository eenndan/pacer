// What an author can do with their own lap or session, behind "More" on its page (WEB-145): change its words and tags (WEB-117), say
// who sees it (WEB-111), take it as a picture, a clip (WEB-128) or a file (WEB-115), and delete it. Fetched at the first press.

import { useState } from 'preact/hooks'
import { api } from './api'
import { VISIBILITIES, type LapPost, type Visibility } from './contracts'
import { refreshFeed } from './kept'
import { Opens, Remove, ToPicture } from './OwnPost'
import { SaveButton, WHO, failed } from './ui'

/** `onChange`: also what it ranks with, and what it is compared with, may be others. */
const Edit = (props: { post: LapPost; onChange: () => void }) => (
  <Opens label="Edit…" load={() => import('./EditPost').then((m) => (from) => m.openEdit(from, props.post, props.onChange))} />
)
/** The user's own lap or session, as a file to send. */
const ToFile = (props: { post: LapPost }) => <Opens label="Save as file…" load={() => import('./SaveFile').then((m) => (from) => m.openSave(from, props.post))} />

const ToClip = (props: { post: LapPost }) => (
  <Opens label="Save a vertical clip…" load={() => import('../cards/Clip').then((m) => (from) => m.clipOf(from, props.post))} />
)
/** Who sees one's own post, changed in place (WEB-111). `onChange`: what is ranked, and what it is compared with, may be others. */
function Audience(props: { post: LapPost; onChange: () => void }) {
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

export default function OwnMenu(props: { post: LapPost; onChange: () => void; vs?: LapPost; whole?: boolean }) {
  const { post, onChange, whole } = props
  return (
    <div class="soc-acts soc-own" role="group" aria-label={whole ? 'Your session' : 'Your lap'}>
      <Edit post={post} onChange={onChange} /><ToPicture post={post} vs={props.vs} first={whole ? 'session' : undefined} />{whole ? null : <ToClip post={post} />}<ToFile post={post} />
      <SaveButton post={post} /><Audience post={post} onChange={onChange} /><Remove post={post} />
    </div>
  )
}
