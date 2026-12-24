// The comparison as a post (WEB-212): a title, a few words, and notes at the corners it is about; the community keeps it (api/analyses).
import { useMemo, useState } from 'preact/hooks'
import { newId } from '../community/store'
import { postAnalysis } from '../community/api/analyses'
import { NOTES_MAX, type AnalysisNote } from '../community/types'
import { Icon } from '../kit/Icon'
import { Segmented } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import type { Visibility } from '../social/contracts'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { lossesOf, partSays } from './say'
import type { Studio } from './store'
import './Composer.css'

type Draft = { part: number; text: string }
function Form({ st, close }: { st: Studio; close: () => void }) {
  const { slots, focus, answer } = st.s, own = slots[focus]!.post, ref = slots[0]!.post, key = useMemo(() => newId('key'), [])
  const names = slots.map((x) => (x === slots[focus] || x === slots[0] ? x.post.author.name : '')), says = (part: number) => partSays(answer!, part, { names, focus, alike: own.vehicleClass === ref.vehicleClass && own.conditions === ref.conditions })
  const lost = useMemo(() => (answer ? lossesOf(answer, focus).lose : []), []), first = st.s.part !== null ? [st.s.part] : lost.slice(0, 3).map((r) => r.part)
  const [title, name] = useState(`${own.author.name} v ${ref.author.name}, ${ref.track.name}`.slice(0, 80)), [text, say] = useState(''), [notes, note] = useState<Draft[]>(() => (answer ? first.map((part) => ({ part, text: says(part) })) : [])), [who, open] = useState<Visibility>('public'), [busy, hold] = useState(false)
  const left = answer?.corners.filter((c) => !notes.some((n) => n.part === c.part)) ?? []
  const send = async (e: Event): Promise<void> => {
    e.preventDefault()
    hold(true)
    try {
      const m = ref.trace.lengthM, at: Omit<AnalysisNote, 'id'>[] = notes.filter((n) => n.text.trim()).map((n) => { const p = answer!.parts[n.part]!; return { atM: Math.round(p.from * m), toM: Math.round(p.to * m), text: n.text } })
      const made = await postAnalysis({ key, a: own.id, b: ref.id, title, text, notes: at, visibility: who })
      close()
      toast('Posted')
      location.hash = to.analysis(made.id)
    } catch (x) { toast(lineOf(x), { bad: true }); hold(false) }
  }
  return (
    <form class="cc" onSubmit={(e) => void send(e)}>
      <label>Title<input value={title} maxLength={80} required onInput={(e) => name(e.currentTarget.value)} /></label>
      <label>What did you see?<textarea rows={3} maxLength={500} value={text} onInput={(e) => say(e.currentTarget.value)} /></label>
      {notes.map((n) => { const at = answer!.parts[n.part]!.name; return (
        <div key={n.part} class="cc-note"><b>{at}</b><textarea rows={2} maxLength={280} aria-label={`Note at ${at}`} value={n.text} onInput={(e) => { const v = e.currentTarget.value; note((all) => all.map((x) => (x.part === n.part ? { ...x, text: v } : x))) }} />
          <button type="button" class="k-icon-btn" aria-label={`Remove the note at ${at}`} onClick={() => note((all) => all.filter((x) => x.part !== n.part))}><Icon name="x" size={18} /></button></div>) })}
      {left.length && notes.length < NOTES_MAX ? <div class="k-chips" role="group" aria-label="Add a note at">{left.map((c) => <button key={c.n} type="button" class="k-chip" aria-label={`Add a note at C${c.n}`} onClick={() => note((all) => [...all, { part: c.part, text: says(c.part) }].sort((p, q) => p.part - q.part))}><Icon name="plus" size={14} />C{c.n}</button>)}</div> : null}
      <Segmented label="Who can see it" options={[{ value: 'public', label: 'Everyone' }, { value: 'followers', label: 'Followers' }, { value: 'private', label: 'Only you' }]} value={who} onChange={open} />
      <button type="submit" class="k-btn primary wide" disabled={busy || !title.trim()}>Post</button>
    </form>
  )
}
export const openComposer = (st: Studio): void => void openSheet({ title: 'Post analysis', tall: 0.88 }, (close) => <Form st={st} close={close} />)
