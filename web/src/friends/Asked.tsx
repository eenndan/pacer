// What each friend wrote with the lap they sent (WEB-306): over the comparison, and where a review of it is written. Two lines, and the rest at a press.
// A coach's words with somebody else's lap are not the driver's, and are not among them.
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { useLive } from '../community/use'
import type { LapPost } from '../social/contracts'
import { FRIENDS, sentLaps } from './letters'
import './asked.css'

interface Note { id: string; name: string; text: string }
async function notesOf(laps: readonly LapPost[]): Promise<Note[]> {
  if (!laps.some((p) => p.source && !p.mine)) return []
  const all = await sentLaps(), out: Note[] = []
  for (const p of laps) {
    // A further lap out of a file has no letter of its own: then the last words of its driver at that track. One that was sent without a word says
    // nothing: words sent with a later lap are not about it (WEB-345).
    const f = all.find((x) => x.lap.id === p.id), own = f && [f, ...(f.letter ? [] : all).filter((x) => x.lap.author.id === f.lap.author.id && x.lap.track.id === f.lap.track.id).reverse()].find((x) => x.letter?.note && !x.letter.from)
    if (own && !out.some((n) => n.id === own.lap.id)) out.push({ id: own.lap.id, name: own.lap.author.name, text: own.letter!.note })
  }
  return out
}
function One(props: { of: Note }) {
  const { name, text } = props.of, [open, show] = useState(false), [long, is] = useState(false), p = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    const look = () => { const e = p.current!; if (e.className) is(e.scrollHeight > e.clientHeight + 2) }
    look()
    addEventListener('resize', look)
    return () => removeEventListener('resize', look)
  }, [text])
  return <div class="ask" role="group" aria-label={`${name} wrote`}><p ref={p} class={open ? '' : 'short'}><b>{name}</b> {text}</p>{long ? <button type="button" class="ask-more" aria-expanded={open} onClick={() => show(!open)}>{open ? 'Less' : 'More'}</button> : null}</div>
}
export default function Asked(props: { laps: readonly LapPost[] }) {
  const all = useLive(() => notesOf(props.laps), [props.laps.map((p) => p.id).join(' ')], FRIENDS).data
  return all?.length ? <div class="asks">{all.map((n) => <One key={n.id} of={n} />)}</div> : null
}
