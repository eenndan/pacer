// "New message" (WEB-220): to whom; one driver, up to seven at once, or a group there is.
import { useState } from 'preact/hooks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { nameThread, startThread } from '../community/api/messages'
import { GROUP_MAX, GROUP_NAME_MAX } from '../community/types'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { byFile } from '../friends/names'
import { begin } from './Composer'
import { People } from './People'

function Who(props: { done: (id: string) => void }) {
  const [picked, pick] = useState<string[]>([]), [busy, set] = useState(false), [name, call] = useState('')
  const go = () => { set(true); startThread(picked).then((t) => /* the one these people have already keeps its name */ (picked.length > 1 && name.trim() && !t.name && !t.request ? nameThread(t.id, name) : t)).then((t) => props.done(t.id), (e) => { set(false); toast(lineOf(e), { bad: true }) }) }
  return <div class="nm"><People caret picked={picked} onPick={pick} max={GROUP_MAX - 1} onGroup={(t) => props.done(t.id)} only={(u) => (byFile(u) ? 'Reads no messages here. Send them a lap file' : null)} /><div class={`nm-foot ${picked.length > 1 ? 'snd' : ''}`}>{picked.length > 1 ? <input type="text" class="snd-say" placeholder="Name the group" aria-label="Name of the group" autocomplete="off" maxLength={GROUP_NAME_MAX} value={name} onInput={(e) => call(e.currentTarget.value)} /> : null}<button type="button" class="k-btn primary wide" disabled={!picked.length || busy} onClick={go}>{picked.length > 1 ? `Start a group of ${picked.length + 1}` : 'Chat'}</button></div></div>
}
/** `text`: written there already, to be sent or changed. */
export function newMessage(text?: string): Promise<void> {
  let go = ''
  return openSheet({ title: 'New message', tall: 0.86 }, (close) => <Who done={(id) => { go = id; close() }} />).then(() => { if (go && text) begin(go, text); if (go) location.hash = to.messages(go) })
}
