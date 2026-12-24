// "Send to" (WEB-220): a lap or a comparison to one driver or several, each in a conversation of their own, with a line of words.
import { useEffect, useState } from 'preact/hooks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { CompareCard } from '../community/CompareCard'
import { resolve } from '../community/attach'
import { send, startThread } from '../community/api/messages'
import { MESSAGE_MAX, type Attach, type Attached } from '../community/types'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { People } from './People'

function To(props: { what: Attach; done: (threads: string[], names: string) => void }) {
  const [picked, pick] = useState<string[]>([]), [text, write] = useState(''), [busy, set] = useState(false), [seen, see] = useState<Attached | null>(null)
  useEffect(() => { void resolve(props.what).then(see) }, [])
  const go = async () => {
    set(true)
    try {
      const all = []
      for (const h of picked) { const t = await startThread([h]); await send(t.id, { text, attach: props.what }); all.push(t) }
      props.done(all.map((t) => t.id), all.length === 1 ? all[0]!.people[0]!.name : `${all.length} drivers`)
    } catch (e) { set(false); toast(lineOf(e), { bad: true }) }
  }
  return (
    <div class="nm">
      {seen ? <div class="snd-what" inert><CompareCard of={seen} class="ms-att-card" /></div> : null}
      <People picked={picked} onPick={pick} max={6} />
      <form class="nm-foot snd" onSubmit={(e) => { e.preventDefault(); void go() }}>
        <input type="text" class="snd-say" placeholder="Write a message" aria-label="Write a message" maxLength={MESSAGE_MAX} value={text} onInput={(e) => write(e.currentTarget.value)} />
        <button type="submit" class="k-btn primary" disabled={!picked.length || busy}>Send</button>
      </form>
    </div>
  )
}
export function openSendTo(what: Attach): Promise<void> {
  return openSheet({ title: 'Send to', tall: 0.9 }, (close) => <To what={what} done={(ids, names) => { close(); toast(`Sent to ${names}`, { action: { label: 'Open', run: () => { location.hash = to.messages(ids[0]) } } }) }} />)
}
