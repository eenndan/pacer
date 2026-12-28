// What an author can do with their own lap or session, behind "More" on its page (WEB-145): change its words and tags (WEB-117), say
// who sees it (WEB-111); take it as a picture, a clip (WEB-128) or a file (WEB-115); delete it: a row for each (WEB-178). Fetched at the first press.

import { useState } from 'preact/hooks'
import { Segmented } from '../kit/controls'
import { toast } from '../kit/toast'
import { api } from './api'
import { VISIBILITIES, type LapPost, type Visibility } from './contracts'
import { refreshFeed } from './kept'
import { Opens, Remove, ToPicture } from './OwnPost'
import { SaveButton, WHO, failed } from './ui'

/** `onChange`: also what it ranks with, and what it is compared with, may be others. */
const Edit = (props: { post: LapPost; onChange: () => void }) => (
  <Opens label="Edit" icon="pencil-simple" load={() => import('./EditPost')} open={(m, from) => m.openEdit(from, props.post, props.onChange)} />
)
/** The user's own lap or session, as a file to send. */
const ToFile = (props: { post: LapPost }) => <Opens label={import.meta.env.VITE_ONLINE ? 'Save as a file' : 'Send to a friend'} icon="download-simple" load={() => import('../friends/SendFriend')} open={(m, from) => m.openSendFriend(from, { post: props.post })} />

const ToClip = (props: { post: LapPost }) => (
  <Opens label="Save a video" icon="video-camera" load={() => import('../cards/Clip')} open={(m, from) => m.clipOf(from, props.post)} />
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
      toast({ public: 'Everybody can see it', followers: 'Only your followers can see it. Records and places are for public laps', private: 'Only you can see it. Records and places are for public laps' }[to])
      props.onChange()
    } catch (e) {
      set(v)
      say(failed(e))
    }
  }
  return (
    <>
      <Segmented label="Who can see it" options={VISIBILITIES.map((x) => ({ value: x, label: WHO[x] }))} value={v} onChange={(x) => void pick(x)} />
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}

export default function OwnMenu(props: { post: LapPost; onChange: () => void; vs?: LapPost; whole?: boolean; onGone?: () => void }) {
  const { post, onChange, whole } = props
  return (
    <div class="soc-own" role="group" aria-label={whole ? 'Your session' : 'Your lap'}>
      <div class="soc-acts"><Edit post={post} onChange={onChange} />{post.demo ? null : <Audience post={post} onChange={onChange} />}</div>
      <div class="soc-acts"><ToPicture row post={post} vs={props.vs} first={whole ? 'session' : undefined} />{whole ? null : <ToClip post={post} />}<ToFile post={post} />{post.savedByMe ? <SaveButton post={post} /> : null}</div>
      <div class="soc-acts"><Remove row post={post} onGone={props.onGone} /></div>
    </div>
  )
}
