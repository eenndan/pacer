// The words and tags of one's own shared lap or session, changed (WEB-117). What was driven is not here: a time or a telemetry is
// never edited. Its own chunk, fetched at the click on "Edit…". Who sees the lap is changed beside it, on the page itself.

import { render } from 'preact'
import { useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { api } from './api'
import { CAPTION_MAX, CONDITIONS, VEHICLE_CLASSES, type LapPost } from './contracts'
import { patchFeed, refreshFeed } from './kept'
import { MentionInput } from './MentionInput'
import { failed } from './ui'

function Sheet(props: { post: LapPost; onChange: () => void; close: () => void }) {
  const { post, close } = props
  const [caption, setCaption] = useState(post.caption), [vehicleClass, setClass] = useState(post.vehicleClass), [conditions, setConditions] = useState(post.conditions)
  const [error, say] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const moved = vehicleClass !== post.vehicleClass
  const save = async (e: Event) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    say(null)
    try {
      const p = await api.editPost(post.id, { caption, vehicleClass, conditions })
      // Another class or other conditions: other laps are its rivals, and other filters let it through.
      if (moved || p.conditions !== post.conditions) refreshFeed()
      else patchFeed(p.id, { caption: p.caption, mentions: p.mentions, editedAt: p.editedAt })
      props.onChange()
      close()
    } catch (err) {
      say(failed(err))
      setBusy(false)
    }
  }
  return (
    <form class="soc-sheet" onSubmit={save}>
      <h2>Edit the {post.session ? 'session' : 'lap'}</h2>
      <p><b class="tnum">{lapTime(post.lapTimeS)}</b> at {post.track.name}. <span class="note">The time and the telemetry stay as they were driven.</span></p>
      <div class="soc-fields">
        <label class="full">Caption<MentionInput label="Caption" value={caption} max={CAPTION_MAX} onValue={setCaption} /></label>
        <label>Class<select value={vehicleClass} onChange={(e) => setClass(e.currentTarget.value as typeof vehicleClass)}>{VEHICLE_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
        <label>Conditions<select value={conditions} onChange={(e) => setConditions(e.currentTarget.value as typeof conditions)}>{CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      </div>
      <p class="note">It will say “edited”.{moved ? ` Records and leaderboards count it as ${vehicleClass} from now on.` : ''}</p>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <div class="soc-acts"><button type="submit" class="primary" disabled={busy}>Save</button><button type="button" onClick={close}>Cancel</button></div>
    </form>
  )
}

export function openEdit(from: HTMLElement, post: LapPost, onChange: () => void): void {
  if (document.querySelector('.soc-dialog')) return
  const box = document.createElement('dialog')
  box.className = 'soc-dialog'
  box.setAttribute('aria-label', `Edit the ${post.session ? 'session' : 'lap'}`)
  box.addEventListener('keydown', (e) => e.stopPropagation())
  box.addEventListener('click', (e) => { if (e.target === box) box.close() })
  box.addEventListener('close', () => {
    render(null, box)
    box.remove()
    if (from.isConnected) from.focus()
  })
  document.body.append(box)
  render(<Sheet post={post} onChange={onChange} close={() => box.close()} />, box)
  box.showModal()
}
