// The answer to a question inside a review (SRV-97.16): a word to whoever asked, with what they asked in front; sent, the question is settled, which they see. A sheet of its own: in "Send to" the question stood in the
// field and the answer landed in the middle of it, and one's lap went along.
import { useRef, useState } from 'preact/hooks'
import { send, startThread, threads } from '../community/api/messages'
import { noteDone } from '../community/api/reviews'
import { MESSAGE_MAX, type User } from '../community/types'
import { before } from '../drivers/still'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { went } from '../social/went'
import '../drivers/drivers.css'

function Tell({ note, who, close }: { note: { id: string; text: string }; who: User; close: () => void }) {
  const [text, say] = useState(''), [busy, wait] = useState(false), key = useRef(crypto.randomUUID()).current, words = text.trim()
  const go = async () => {
    if (busy || !words) return
    wait(true)
    try {
      // What else they asked in the conversation waits on: this is no answer to it, and it was gone with the first word after it.
      const t = await startThread([who.handle]), rest = await before(t)
      await send(t.id, { key, text: `“${note.text}” ${words}` })
      const last = (await threads().catch(() => null))?.items.find((x) => x.id === t.id)?.last
      if (last?.mine) await rest(last.id)
      await noteDone(note.id, true)
      close(); went([who.name], to.messages(t.id))
    } catch (e) { wait(false); toast(lineOf(e), { bad: true }) }
  }
  return <form class="dv-write" onSubmit={(e) => { e.preventDefault(); void go() }}><p class="k-body">“{note.text}”</p>
    <div class="dv-foot"><textarea rows={3} maxLength={MESSAGE_MAX - note.text.length - 3} placeholder="Your answer" aria-label="Your answer" value={text} readOnly={busy} onInput={(e) => say(e.currentTarget.value)} />
      <button type="submit" class="k-btn primary wide" disabled={!words}><Icon name="paper-plane-tilt" size={20} />{busy ? 'Sending' : 'Send'}</button></div></form>
}
export const tellThem = (note: { id: string; text: string }, who: User): Promise<void> => openSheet({ title: `Answer ${who.name}`, typed: true }, (close) => <Tell note={note} who={who} close={close} />)
