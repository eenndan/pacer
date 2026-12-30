// Where a message is written (WEB-220): the words, what is attached with its place, and what it answers. A draft stays with its conversation.
import { Said } from '../kit/Said'
import { focusBack } from '../kit/back'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { RefObject } from 'preact'
import { useCaret } from '../kit/caret'
import { Icon } from '../kit/Icon'
import { CompareCard } from '../community/CompareCard'
import { resolve } from '../community/attach'
import { MESSAGE_MAX, type Attach, type Attached, type Message, type User } from '../community/types'
import type { Talk } from '../talk/clock'
import Kept from '../talk/Kept'
import type { Draft as Waits } from '../talk/keep'
import { talkHref } from '../talk/live'
import { useWaiting } from '../talk/useWaiting'
import { pickAttach } from './AttachPicker'
import { useCannot } from './cannot'
import { spotsOf, withPlace, placeOf, spotAt, type Spot } from './places'

// Typed and not sent, while this tab lives: a page has to be loaded again before a microphone that was refused is asked for once more (WEB-268).
interface Typed { text: string; ref?: Attach; re?: string }
const KEY = 'pacer.typed.', typedIn = (id: string): Typed | null => { try { return JSON.parse(sessionStorage.getItem(KEY + id) ?? 'null') } catch { return null } }
const type = (id: string, t: Typed): void => { try { if (t.text || t.ref) sessionStorage.setItem(KEY + id, JSON.stringify(t)); else sessionStorage.removeItem(KEY + id) } catch { /* no storage: it lasts as long as the page */ } }
/** The fields that are on the page, by their conversation. */
const fields = new Map<string, Pick<ComposerHandle, 'back'>>()
/** What could not be sent goes back where it was written: into the field of that conversation that is there by now, or it waits for the next one, before what was begun meanwhile. */
export const giveBack = (id: string, d: Draft, full: boolean): void => {
  const now = fields.get(id)
  if (now) return now.back(d, full)
  const was = typedIn(id), text = was?.text && was.text !== d.text ? (d.text ? `${d.text}\n${was.text}` : was.text) : d.text, ref = d.attach ?? was?.ref, re = d.replyTo ?? was?.re
  type(id, { text, ...(ref ? { ref } : {}), ...(re ? { re } : {}) })
}
/** Words for a conversation that is about to be opened, after what was begun there. */
export const begin = (id: string, text: string): void => { const was = typedIn(id); type(id, { ...was, text: was?.text ? `${was.text}\n${text}` : text }) }
const wide = matchMedia('(pointer: fine)')

export interface Draft { text: string; attach?: Attach; replyTo?: string; talk?: Talk; sound?: Blob; /** talk/keep.ts: to go once it is sent. */ waits?: string }
export interface ComposerHandle { answer: (m: Message) => void; put: (a: Attach, m?: Message) => void; /** It could not be sent: all of it is here again. `full`: for want of room for the sound. */ back: (d: Draft, full: boolean) => void }

export function Composer(props: { thread: string; people: readonly User[]; name: string; onSend: (d: Draft) => void; handle: RefObject<ComposerHandle>; /** A message by its id, once it is read. */ said?: (id: string) => Message | undefined; /** What had the focus as it was opened (kit/caret.ts). */ from?: Element | null }) {
  const [was] = useState(() => typedIn(props.thread)), [text, write] = useState(was?.text ?? ''), [ref, attach] = useState<Attach | null>(was?.ref ?? null), [seen, see] = useState<Attached | null>(null), [to, answer] = useState<Message | null>(null), [spots, setSpots] = useState<Spot[]>([])
  const field = useRef<HTMLTextAreaElement>(null), [full, noRoom] = useState(false), re = useRef<string | undefined>(was?.re), sent = useRef<Waits | null>(null)
  useCaret(true, field, props.from)
  const touched = useRef(false)
  // A talk that was recorded for this conversation, over what is attached (WEB-268).
  const waits = useWaiting(`thread:${props.thread}`, (d) => { if (d.re) re.current = d.re; setSpots([]); attach((was) => (was?.kind === 'compare' && was.a === d.a && was.b === d.b ? was : { kind: 'compare', a: d.a!, b: d.b! })) }), said = waits.d
  const change = (a: Attach | null) => { if (said && !(a?.kind === 'compare' && a.a === said.a && a.b === said.b)) { const was = ref; waits.remove(() => attach(was)) } attach(a) }
  useEffect(() => { if (re.current && props.said) { const m = props.said(re.current); if (m) { re.current = undefined; answer(m) } } })
  useLayoutEffect(() => { const r = to?.id ?? re.current; type(props.thread, { text, ...(ref ? { ref } : {}), ...(r ? { re: r } : {}) }) }, [text, ref, to])
  if (import.meta.env.VITE_ONLINE) useEffect(() => { if (text && text !== was?.text) void import('../../online/typing').then((m) => m.typing(props.thread), () => {}) }, [text])
  // Typed, or sent, on another device meanwhile (SRV-18); not under the hand of who types here.
  if (import.meta.env.VITE_ONLINE) useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail !== props.thread || (document.activeElement === field.current && touched.current /* the caret stands there from the start */)) return; const t = typedIn(props.thread); re.current = t?.re; if (!t?.re) answer(null); write(t?.text ?? ''); attach(t?.ref ?? null) }
    // An older half that was read only now, under what is being typed: before it, and nothing written over (online/mine.ts).
    const more = (e: Event) => { const { id, text: half, ref: its, re: to_ } = (e as CustomEvent<{ id: string; text: string; ref?: Attach; re?: string }>).detail; if (id !== props.thread) return; if (to_) re.current = to_; if (half) write((now) => `${half}\n${now}`); if (its) attach(its) }
    addEventListener('pacer-typed', on)
    addEventListener('pacer-typed-more', more)
    return () => { removeEventListener('pacer-typed', on); removeEventListener('pacer-typed-more', more) }
  }, [props.thread])
  // What is attached, as it will be seen; its corners once they are known.
  useEffect(() => {
    if (!ref) { see(null); setSpots([]); return }
    let on = true
    void resolve(ref).then((a) => {
      if (!on) return
      see(a)
      if (!a.gone && !spots.length && (ref.kind === 'lap' || ref.kind === 'compare')) void spotsOf(a.laps, ref.kind === 'compare').then((s) => { if (on) setSpots(s) }, () => {})
    }, () => {})
    return () => { on = false }
  }, [ref])
  props.handle.current = {
    answer: (m) => { answer(m); field.current?.focus() },
    back: (d, full) => { if (d.text) write((now) => (now.trim() && now !== d.text ? `${d.text}\n${now}` : d.text)) /* before what was begun meanwhile */; if (d.attach) attach(d.attach); if (d.waits && sent.current?.id === d.waits) waits.set(sent.current); noRoom(full); const m = d.replyTo && props.said?.(d.replyTo); if (m) answer(m) },
    put: (a, m) => { setSpots([]); change(a); if (m) answer(m); field.current?.focus() },
  }
  useLayoutEffect(() => { const me = props.handle; const mine: Pick<ComposerHandle, 'back'> = { back: (d, full) => me.current?.back(d, full) }; fields.set(props.thread, mine); return () => { if (fields.get(props.thread) === mine) fields.delete(props.thread) } }, [])
  useLayoutEffect(() => {
    const f = field.current!
    f.style.height = 'auto'
    f.style.height = `${Math.min(f.scrollHeight, 132)}px`
  }, [text])
  const ready = !!text.trim() || !!ref, cannot = useCannot(seen)(props.people)
  const go = () => {
    if (!ready) return
    props.onSend({ text: text.trim(), ...(ref ? { attach: ref } : {}), ...(to ? { replyTo: to.id } : {}), ...(said ? { talk: said.talk, waits: said.id, ...(said.bytes ? { sound: said.bytes } : {}) } : {}) })
    noRoom(false); sent.current = said; void waits.rest(); waits.set(null); write(''); attach(null); answer(null)
    field.current?.focus()
  }
  const at = seen && spotAt(spots, placeOf(seen)), pick = async () => { const from = document.activeElement, a = await pickAttach(props.people, seen && !seen.gone && (seen.ref.kind === 'lap' || seen.ref.kind === 'compare') ? [...seen.laps, ...(seen.more ?? [])] : []); if (a) { setSpots([]); change(a) } focusBack(field.current, from, {}) }
  return (
    <form class="ms-say" onSubmit={(e) => { e.preventDefault(); go() }}>
      <Said text={seen && !seen.gone ? `Attached: ${seen.title}` : ''} wait={300} />
      {to ? <div class="ms-to"><span class="ms-to-what"><b>{to.mine ? 'Your message' : to.from.name}</b><span>{to.text || 'A comparison'}</span></span><button type="button" class="k-icon-btn" aria-label="Don't answer this one" onClick={() => { re.current = undefined; answer(null) }}><Icon name="x" size={18} /></button></div> : null}
      {seen ? (
        <div class="ms-att">
          <div class="ms-att-row"><CompareCard of={seen} look="row" sent class="ms-att-card" /><button type="button" class="k-icon-btn" aria-label="Take it out" onClick={() => change(null)}><Icon name="x" size={18} /></button></div>
          {cannot ? <p class="k-meta ms-cannot" role="status"><Icon name="lock-simple" size={14} />{cannot}</p> : null}
          {spots.length ? <div class="k-chips ms-spots" role="group" aria-label="The place it is about">
            <button type="button" class="k-chip" aria-pressed={!at} onClick={() => attach(withPlace(ref!, undefined))}>Whole lap</button>
            {spots.map((s) => <button key={s.n} type="button" class="k-chip" aria-pressed={at?.n === s.n} onClick={() => attach(withPlace(ref!, { atM: s.atM }))}>C{s.n}</button>)}
          </div> : null}
          {said ? <Kept a={said.a!} b={said.b!} talk={said.talk} sound={async () => said.bytes ?? null} onWords={waits.words} onRemove={() => waits.remove()} onMute={full ? () => { waits.muted(); noRoom(false) } : undefined} />
            : !seen.gone && ref?.kind === 'compare' ? <a class="k-btn small ms-talk" href={talkHref([ref.b, ref.a], { to: 'thread', id: props.thread, ...(to ? { re: to.id } : {}) }, ref.at?.atM)}><Icon name="microphone" size={18} />Record your voice</a> : null}
        </div>
      ) : null}
      <div class="ms-bar">
        <button type="button" class="k-icon-btn" aria-label="Attach a lap or a comparison" title="Attach a lap or a comparison" onClick={() => void pick()}><Icon name="plus" /></button>
        <textarea ref={field} rows={1} maxLength={MESSAGE_MAX} placeholder="Message" aria-label={`Message to ${props.name}`} value={text} enterkeyhint={wide.matches ? 'send' : 'enter'} onInput={(e) => { touched.current = true; write(e.currentTarget.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && wide.matches) { e.preventDefault(); if (!e.repeat) go() /* the Enter that opened the conversation, held: a draft went unread */ } else if (e.key === 'Escape' && to) { e.preventDefault(); answer(null) } }} />
        <button type="submit" class="ms-send" aria-label="Send" disabled={!ready} onPointerDown={(e) => e.preventDefault()}><Icon name="paper-plane-tilt" size={20} fill /></button>
      </div>
    </form>
  )
}
