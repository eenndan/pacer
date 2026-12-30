// "Send to" (WEB-220): a lap or a comparison to one driver or several, each in a conversation of their own, and to the groups one is in (SRV-101), with a line of words.
// Whoever came in a lap file has no conversation: for them a file is made, and the person sends it (WEB-287).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { useCaret } from '../kit/caret'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { CompareCard } from '../community/CompareCard'
import { resolve } from '../community/attach'
import { withOwn } from '../community/reader'
import { send, startThread } from '../community/api/messages'
import { MESSAGE_MAX, type Attach, type Attached, type Thread } from '../community/types'
import { api } from '../social/api'
import type { User } from '../social/contracts'
import { Icon } from '../kit/Icon'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { went } from '../social/went'
import type { Talk } from '../talk/clock'
import { NoRoom, mute } from '../talk/keep'
import Kept from '../talk/Kept'
import { byFile, mayGo } from '../friends/names'
import { useCannot } from './cannot'
import { nameOf } from './faces'
import { People } from './People'
import '../talk/voice.css'
import './messages.css'

/** Chosen by name and in a group too, they are one. */
const once = (people: readonly User[]): User[] => [...new Map(people.map((u) => [u.id, u])).values()]
/** `spoken`: a talk over what is sent (WEB-268). */
interface Spoken { talk: Talk; sound?: Blob }
function To(props: { what: Attach; spoken?: Spoken; first?: string | Thread; words?: string; done: (threads: Thread[], but: string | null, friends: string[], text: string, spoken?: Spoken) => void }) {
  const [picked, pick] = useState<string[]>(typeof props.first === 'string' ? [props.first] : []), [groups, choose] = useState<Thread[]>(typeof props.first === 'object' ? [props.first] : []), [text, write] = useState(props.words ?? ''), [busy, set] = useState(false), [seen, see] = useState<Attached | null>(null), [say, speak] = useState(props.spoken), [full, noRoom] = useState(false)
  // Pressed again after a failure, nobody gets it twice.
  const keys = useRef(new Map<string, string>()).current, keyOf = (h: string) => { const k = keys.get(h) ?? crypto.randomUUID(); keys.set(h, k); return k }
  useEffect(() => { void resolve(props.what).then(see, () => {}) }, [])
  // For whom a file is to be made. A sample driver's lap goes in none, and a talk needs both of its laps.
  const [friends, know] = useState<ReadonlyMap<string, string>>(new Map()), laps = seen && !seen.gone ? seen.laps : [], kind = props.what.kind
  useEffect(() => { void withOwn().then((r) => know(new Map(r.people.filter(byFile).map((u) => [u.handle, u.name]))), () => {}) }, [])
  const noFile = !['lap', 'compare', 'analysis'].includes(kind) ? 'Only laps go in a file' : seen && !(say ? laps.every(mayGo) : laps.some(mayGo)) ? 'A sample driver\'s lap goes in no file' : null
  const files = picked.filter((h) => friends.has(h)), here = picked.filter((h) => !friends.has(h))
  const note = useCannot(seen), field = useRef<HTMLTextAreaElement>(null)
  useCaret(!!props.first, field)
  useLayoutEffect(() => { const f = field.current!; f.style.height = 'auto'; f.style.height = `${Math.min(f.scrollHeight, 200)}px` }, [text, seen])   // and once the sheet stands: words that were there from the start are measured before it does
  const near = useMemo(() => laps.filter((p) => !p.mine).map((p) => p.author), [seen])
  // The line under a name goes with the search: who was chosen is told of here, for as long as they are (SRV-101).
  const [met, meet] = useState<User[]>([]), but = note(once(met)), ask = 'Follow me, then you can open this lap.'
  useEffect(() => { let on = true; void Promise.all(here.map((h) => api.user(h).then((u) => u.user, () => null))).then((all) => { if (on) meet([...all.flatMap((u) => u ?? []), ...groups.flatMap((t) => t.people)]) }); return () => { on = false } }, [here.join(' '), groups])
  const nobody = !(picked.length || groups.length)
  const go = async () => {
    if (busy || nobody) return   // Enter comes past a button that is off: with nobody chosen it closed the sheet, and the words were gone
    set(true)
    try {
      const all = []
      for (const h of here) { const t = await startThread([h]); await send(t.id, { key: keyOf(h), text, attach: props.what, ...say }); all.push(t) }
      for (const t of groups) { await send(t.id, { key: keyOf(t.id), text, attach: props.what, ...say }); all.push(t) }
      props.done(all, note(once(all.flatMap((t) => t.people))), files.map((h) => friends.get(h)!), text, say)
    } catch (e) { set(false); if (e instanceof NoRoom) noRoom(true); else toast(lineOf(e), { bad: true }) }
  }
  return (
    <div class="nm">
      {seen && !say ? <div class="snd-what" inert><CompareCard of={seen} look="row" sent /></div> : null}
      {say && props.what.kind === 'compare' ? <Kept a={props.what.a} b={props.what.b} talk={say.talk} sound={async () => say.sound ?? null} onWords={(words) => speak({ ...say, talk: { ...say.talk, words } })} onMute={full ? () => { speak({ talk: mute(say.talk) }); noRoom(false) } : undefined} /> : null}
      <People caret={!props.first} picked={picked} onPick={pick} groups={groups} onGroup={(t) => choose(groups.includes(t) ? groups.filter((g) => g !== t) : [...groups, t])} max={6} near={near} note={note} only={(u) => (byFile(u) ? noFile : null)} />
      <form class="nm-foot snd" onSubmit={(e) => { e.preventDefault(); void go() }}>
        {/* In the bar that stays: under a list of thirty nobody saw it. */}
        <div class="snd-but" role="status">{but ? <><Icon name="lock-simple" size={16} /><span>{but}</span>{/follow you$/.test(but) && !text.includes(ask) ? <button type="button" class="k-btn small" onClick={() => { write(text.trim() ? `${text.trim()} ${ask}` : ask); field.current?.focus() }}>Ask them to follow you</button> : null}</> : null}</div>
        {/* It grows with the words: one line showed the end of them alone, and they were sent unread (SRV-101). */}
        <textarea ref={field} rows={1} class="snd-say" placeholder="Write a message" aria-label="Write a message" maxLength={MESSAGE_MAX} value={text} onInput={(e) => write(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 /* Safari's, for the one that ends a word put together */ && matchMedia('(pointer: fine)').matches) { e.preventDefault(); if (!e.repeat) e.currentTarget.form!.requestSubmit() /* held from the face that was pressed */ } }} />
        <button type="submit" class="k-btn primary" disabled={nobody || busy}>{files.length && !here.length && !groups.length ? 'Make the file' : 'Send'}</button>
      </form>
    </div>
  )
}
/** Whether it was sent, or a file was made of it. `first`: who is chosen already, whose face was pressed in the send sheet: sent at once from there it went without a word, and could not be taken back (SRV-101). `words`: written already, to be changed. */
export async function openSendTo(what: Attach, spoken?: Spoken, first?: string | Thread, words?: string): Promise<boolean> {
  let sent = false, file: { to: string[]; note: string; talk?: Talk; sound?: Blob } | null = null as never
  await openSheet({ title: 'Send to', tall: 0.9 }, (close) => <To what={what} spoken={spoken} first={first} words={words} done={(all, but, friends, note, say) => {
    if (friends.length) file = { to: friends, note, ...say }
    // Of several the list: the first one's alone was opened, as if only they had it.
    if (all.length) { sent = true; went(all.map(nameOf), all.length > 1 ? to.messages() : to.messages(all[0]!.id), { but, what: all.some((t) => t.group) ? 'chats' : 'drivers' }) }
    close()
  }} />)
  // The sheet leaves first: the file has one of its own, and says itself what became of it.
  return file ? (await import('../friends/SendFriend').then((m) => m.sendWhat(null, what, file!))) || sent : sent
}
