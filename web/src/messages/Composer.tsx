// Where a message is written (WEB-220): the words, what is attached with its place, and what it answers. A draft stays with its conversation.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { RefObject } from 'preact'
import { Icon } from '../kit/Icon'
import { CompareCard } from '../community/CompareCard'
import { resolve } from '../community/attach'
import { MESSAGE_MAX, type Attach, type Attached, type Message, type User } from '../community/types'
import { pickAttach } from './AttachPicker'
import { spotsOf, withPlace, placeOf, spotAt, type Spot } from './places'

const drafts = new Map<string, string>()
const wide = matchMedia('(pointer: fine)')

export interface Draft { text: string; attach?: Attach; replyTo?: string }
export interface ComposerHandle { answer: (m: Message) => void; put: (a: Attach, m?: Message) => void }

export function Composer(props: { thread: string; people: readonly User[]; name: string; onSend: (d: Draft) => void; handle: RefObject<ComposerHandle> }) {
  const [text, write] = useState(drafts.get(props.thread) ?? ''), [ref, attach] = useState<Attach | null>(null), [seen, see] = useState<Attached | null>(null), [to, answer] = useState<Message | null>(null), [spots, setSpots] = useState<Spot[]>([])
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (text) drafts.set(props.thread, text); else drafts.delete(props.thread) }, [text])
  // What is attached, as it will be seen; its corners once they are known.
  useEffect(() => {
    if (!ref) { see(null); setSpots([]); return }
    let on = true
    void resolve(ref).then((a) => {
      if (!on) return
      see(a)
      if (!a.gone && !spots.length && (ref.kind === 'lap' || ref.kind === 'compare')) void spotsOf(a.laps).then((s) => { if (on) setSpots(s) }, () => {})
    })
    return () => { on = false }
  }, [ref])
  props.handle.current = {
    answer: (m) => { answer(m); field.current?.focus() },
    put: (a, m) => { setSpots([]); attach(a); if (m) answer(m); field.current?.focus() },
  }
  useLayoutEffect(() => {
    const f = field.current!
    f.style.height = 'auto'
    f.style.height = `${Math.min(f.scrollHeight, 132)}px`
  }, [text])
  const ready = !!text.trim() || !!ref
  const go = () => {
    if (!ready) return
    props.onSend({ text: text.trim(), ...(ref ? { attach: ref } : {}), ...(to ? { replyTo: to.id } : {}) })
    write(''); attach(null); answer(null)
    field.current?.focus()
  }
  const at = seen && spotAt(spots, placeOf(seen)), pick = async () => { const a = await pickAttach(props.people); if (a) { setSpots([]); attach(a) } field.current?.focus() }
  return (
    <form class="ms-say" onSubmit={(e) => { e.preventDefault(); go() }}>
      {to ? <div class="ms-to"><span class="ms-to-what"><b>{to.mine ? 'Your message' : to.from.name}</b><span>{to.text || 'A comparison'}</span></span><button type="button" class="k-icon-btn" aria-label="Don't answer this one" onClick={() => answer(null)}><Icon name="x" size={18} /></button></div> : null}
      {seen ? (
        <div class="ms-att">
          <div class="ms-att-row"><CompareCard of={seen} look="row" class="ms-att-card" /><button type="button" class="k-icon-btn" aria-label="Take it out" onClick={() => attach(null)}><Icon name="x" size={18} /></button></div>
          {spots.length ? <div class="k-chips ms-spots" role="group" aria-label="The place it is about">
            <button type="button" class="k-chip" aria-pressed={!at} onClick={() => attach(withPlace(ref!, undefined))}>Whole lap</button>
            {spots.map((s) => <button key={s.n} type="button" class="k-chip" aria-pressed={at?.n === s.n} onClick={() => attach(withPlace(ref!, { atM: s.atM }))}>C{s.n}</button>)}
          </div> : null}
        </div>
      ) : null}
      <div class="ms-bar">
        <button type="button" class="k-icon-btn" aria-label="Attach a lap or a comparison" title="Attach a lap or a comparison" onClick={() => void pick()}><Icon name="square-split-horizontal" /></button>
        <textarea ref={field} rows={1} maxLength={MESSAGE_MAX} placeholder="Message" aria-label={`Message to ${props.name}`} value={text} enterkeyhint={wide.matches ? 'send' : 'enter'} onInput={(e) => write(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && wide.matches) { e.preventDefault(); go() } else if (e.key === 'Escape' && to) { e.preventDefault(); answer(null) } }} />
        <button type="submit" class="ms-send" aria-label="Send" disabled={!ready} onPointerDown={(e) => e.preventDefault()}><Icon name="paper-plane-tilt" size={20} fill /></button>
      </div>
    </form>
  )
}
