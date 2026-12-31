// Stories kept past their day (WEB-213), as rounds on a profile: <Highlights handle={…} />. Nothing is drawn while a driver keeps none.
import { useEffect, useRef, useState } from 'preact/hooks'
import { STORIES, highlights, putHighlight, removeHighlight } from '../community/api/stories'
import { whoReads } from '../community/reader'
import type { Highlight } from '../community/types'
import { useLive } from '../community/use'
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { failed, plural } from '../social/ui'
import { lapsIn, useStill } from './StoryScene'
import './row.css'
import './stories.css'

function Round({ h }: { h: Highlight }) {
  const lap = lapsIn(h.stories[0])[0], still = useStill(lap)
  return <span class="st-round">{still ? <img src={still} alt="" draggable={false} /> : lap ? <TrackArt line={lap.trace} /> : <Icon name="star" />}</span>
}
export default function Highlights({ handle }: { handle: string }) {
  const { data } = useLive(() => highlights(handle), [handle], STORIES), shown = data?.filter((h) => h.stories.length) ?? []
  if (!shown.length) return null
  const drop = (h: Highlight) => void openSheet({ title: h.title }, (close) => <SheetRow icon={<Icon name="trash" />} title="Remove the highlight" onClick={() => { removeHighlight(h.id).then(close, (e) => toast(failed(e), { bad: true })) }} />)
  return (
    <ul class="st-row st-kept" aria-label="Highlights">
      {shown.map((h) => <li key={h.id}><a href={`${to.stories(handle)}?kept=${encodeURIComponent(h.id)}`}><Round h={h} /><span>{h.title}</span></a>{h.mine ? <button type="button" class="st-more" aria-label={`More about ${h.title}`} onClick={() => drop(h)}><Icon name="dots-three" size={16} /></button> : null}</li>)}
    </ul>
  )
}

function Keep({ id, close }: { id: string; close: () => void }) {
  const [all, set] = useState<Highlight[]>([]), [title, name] = useState(''), key = useRef(requestKey()).current
  useEffect(() => { void whoReads().then((r) => (r.me ? highlights(r.me.handle) : [])).then(set, () => {}) }, [])
  const put = (d: { id?: string; title: string; storyIds: string[]; was?: { title: string; storyIds: string[] } }) => putHighlight(d.id ? d : { ...d, key: key.of(d) }).then((h) => { key.forget(); close(); toast(`Kept in ${h.title}`) }, (e) => toast(failed(e), { bad: true }))
  return (
    <>
      {all.map((h) => { const had = h.stories.some((s) => s.id === id); return <SheetRow key={h.id} icon={<Round h={h} />} title={h.title} line={plural(h.stories.length, 'story', 'stories')} on={had} onClick={() => void put({ id: h.id, title: h.title, storyIds: had ? h.stories.map((s) => s.id) : [...h.stories.map((s) => s.id), id], was: { title: h.title, storyIds: h.stories.map((s) => s.id) } })} /> })}
      <form class="st-new" onSubmit={(e) => { e.preventDefault(); void put({ title, storyIds: [id] }) }}>
        <input class="st-input" value={title} maxLength={30} onInput={(e) => name(e.currentTarget.value)} placeholder="New highlight" aria-label="Name of a new highlight" />
        <button type="submit" class="k-btn primary" disabled={!title.trim()}>Keep</button>
      </form>
    </>
  )
}
export const openKeep = (storyId: string): Promise<void> => openSheet({ title: 'Keep as a highlight' }, (close) => <Keep id={storyId} close={close} />)
