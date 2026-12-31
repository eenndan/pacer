// The words and tags of one's own shared lap or session, changed (WEB-117). What was driven is not here: a time or a telemetry is
// never edited. Its own chunk, fetched at the click on "Edit…". Who sees the lap is changed beside it, on the page itself.

import { learned, rowOf } from './meanwhile'
import { useRef, useState } from 'preact/hooks'
import { Chip, Segmented } from '../kit/controls'
import { LapTime } from '../kit/marks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import './collect.css'
import { api } from './api'
import { CAPTION_MAX, CONDITIONS, VEHICLE_CLASSES, type LapPost, type PostEdit } from './contracts'
import { patchFeed, refreshFeed } from './kept'
import { MentionInput } from './MentionInput'
import { SetupFields } from './SetupFields'
import { failed } from './ui'

function Form(props: { post: LapPost; onChange: () => void; close: () => void }) {
  const { post, close } = props
  const [caption, setCaption] = useState(post.caption), [vehicleClass, setClass] = useState(post.vehicleClass), [conditions, setConditions] = useState(post.conditions)
  const [setup, setSetup] = useState(post.setup ?? {}), [bad, setBad] = useState(false)
  const [error, say] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const began = useRef<NonNullable<PostEdit['was']>>(rowOf({ ...post, setup: { kartType: null, tyres: null, weightKg: null, ...post.setup } }))   // only what is changed here is written (meanwhile.ts)
  const moved = vehicleClass !== post.vehicleClass
  const save = async (e: Event) => {
    e.preventDefault()
    if (busy || bad) return
    setBusy(true)
    say(null)
    try {
      const p = await api.editPost(post.id, { caption, vehicleClass, conditions, setup: { kartType: null, tyres: null, weightKg: null, ...setup }, was: began.current })
      // Another class or other conditions: other laps are its rivals, and other filters let it through.
      if (moved || p.conditions !== post.conditions) refreshFeed()
      else patchFeed(p.id, { caption: p.caption, mentions: p.mentions, editedAt: p.editedAt, setup: p.setup })
      props.onChange()
      close()
      toast('Saved')
    } catch (err) {
      began.current = learned(began.current, err)
      say(failed(err))
      setBusy(false)
    }
  }
  return (
    <form class="soc-sheet flat" onSubmit={save}>
      <p><LapTime s={post.lapTimeS} size="m" /> <span class="k-meta">{post.track.name}</span></p>
      <div class="soc-fields">
        <label class="full">Caption<MentionInput label="Caption" value={caption} max={CAPTION_MAX} onValue={setCaption} /></label>
        <div class="full k-chips" role="group" aria-label="Class">{VEHICLE_CLASSES.map((c) => <Chip key={c} on={vehicleClass === c} onClick={() => setClass(c)}>{c}</Chip>)}</div>
        <Segmented class="full" label="Conditions" options={CONDITIONS.map((c) => ({ value: c, label: c }))} value={conditions} onChange={setConditions} />
        <div class="full"><SetupFields value={setup} set={setSetup} onBad={setBad} onOff={props.onChange} /></div>
      </div>
      {moved ? <p class="k-meta">Records and leaderboards count it as {vehicleClass} from now on.</p> : null}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn primary wide" disabled={busy || bad}>Save</button>
    </form>
  )
}

export const openEdit = (_from: HTMLElement, post: LapPost, onChange: () => void): void =>
  void openSheet({ title: `Edit ${post.session ? 'session' : 'lap'}`, typed: true }, (close) => <Form post={post} onChange={onChange} close={close} />)
