// "Send to" (WEB-220): a lap or a comparison to one driver or several, each in a conversation of their own, with a line of words.
import { useEffect, useRef, useState } from 'preact/hooks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { CompareCard } from '../community/CompareCard'
import { resolve } from '../community/attach'
import { send, startThread } from '../community/api/messages'
import { MESSAGE_MAX, type Attach, type Attached } from '../community/types'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import type { Talk } from '../talk/clock'
import { NoRoom, mute } from '../talk/keep'
import Kept from '../talk/Kept'
import { People } from './People'
import '../talk/voice.css'
import './messages.css'

/** `spoken`: a talk over what is sent (WEB-268). */
interface Spoken { talk: Talk; sound?: Blob }
function To(props: { what: Attach; spoken?: Spoken; done: (threads: string[], names: string) => void }) {
  const [picked, pick] = useState<string[]>([]), [text, write] = useState(''), [busy, set] = useState(false), [seen, see] = useState<Attached | null>(null), [say, speak] = useState(props.spoken), [full, noRoom] = useState(false)
  // Pressed again after a failure, nobody gets it twice.
  const keys = useRef(new Map<string, string>()).current, keyOf = (h: string) => { const k = keys.get(h) ?? crypto.randomUUID(); keys.set(h, k); return k }
  useEffect(() => { void resolve(props.what).then(see) }, [])
  const go = async () => {
    set(true)
    try {
      const all = []
      for (const h of picked) { const t = await startThread([h]); await send(t.id, { key: keyOf(h), text, attach: props.what, ...say }); all.push(t) }
      props.done(all.map((t) => t.id), all.length === 1 ? all[0]!.people[0]!.name : `${all.length} drivers`)
    } catch (e) { set(false); if (e instanceof NoRoom) noRoom(true); else toast(lineOf(e), { bad: true }) }
  }
  return (
    <div class="nm">
      {seen && !say ? <div class="snd-what" inert><CompareCard of={seen} class="ms-att-card" /></div> : null}
      {say && props.what.kind === 'compare' ? <Kept a={props.what.a} b={props.what.b} talk={say.talk} sound={async () => say.sound ?? null} onWords={(words) => speak({ ...say, talk: { ...say.talk, words } })} onMute={full ? () => { speak({ talk: mute(say.talk) }); noRoom(false) } : undefined} /> : null}
      <People picked={picked} onPick={pick} max={6} />
      <form class="nm-foot snd" onSubmit={(e) => { e.preventDefault(); void go() }}>
        <input type="text" class="snd-say" placeholder="Write a message" aria-label="Write a message" maxLength={MESSAGE_MAX} value={text} onInput={(e) => write(e.currentTarget.value)} />
        <button type="submit" class="k-btn primary" disabled={!picked.length || busy}>Send</button>
      </form>
    </div>
  )
}
/** Whether it was sent. */
export function openSendTo(what: Attach, spoken?: Spoken): Promise<boolean> {
  let sent = false
  return openSheet({ title: 'Send to', tall: 0.9 }, (close) => <To what={what} spoken={spoken} done={(ids, names) => { sent = true; close(); toast(`Sent to ${names}`, { action: { label: 'Open', run: () => { location.hash = to.messages(ids[0]) } } }) }} />).then(() => sent)
}
