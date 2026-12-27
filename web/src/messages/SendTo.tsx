// "Send to" (WEB-220): a lap or a comparison to one driver or several, each in a conversation of their own, and to the groups one is in (SRV-101), with a line of words.
// Whoever came in a lap file has no conversation: for them a file is made, and the person sends it (WEB-287).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { CompareCard } from '../community/CompareCard'
import { resolve } from '../community/attach'
import { withCircle, withOwn } from '../community/reader'
import { send, startThread } from '../community/api/messages'
import { MESSAGE_MAX, type Attach, type Attached, type Thread, type User } from '../community/types'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import type { Talk } from '../talk/clock'
import { NoRoom, mute } from '../talk/keep'
import Kept from '../talk/Kept'
import { byFile, mayGo } from '../friends/names'
import { nameOf } from './faces'
import { People } from './People'
import '../talk/voice.css'
import './messages.css'

/** `spoken`: a talk over what is sent (WEB-268). */
interface Spoken { talk: Talk; sound?: Blob }
function To(props: { what: Attach; spoken?: Spoken; first?: string | Thread; done: (threads: string[], names: string, friends: string[], text: string, spoken?: Spoken) => void }) {
  const [picked, pick] = useState<string[]>(typeof props.first === 'string' ? [props.first] : []), [groups, choose] = useState<Thread[]>(typeof props.first === 'object' ? [props.first] : []), [text, write] = useState(''), [busy, set] = useState(false), [seen, see] = useState<Attached | null>(null), [say, speak] = useState(props.spoken), [full, noRoom] = useState(false)
  // Pressed again after a failure, nobody gets it twice.
  const keys = useRef(new Map<string, string>()).current, keyOf = (h: string) => { const k = keys.get(h) ?? crypto.randomUUID(); keys.set(h, k); return k }
  useEffect(() => { void resolve(props.what).then(see) }, [])
  // For whom a file is to be made. A sample driver's lap goes in none, and a talk needs both of its laps.
  const [friends, know] = useState<ReadonlyMap<string, string>>(new Map()), laps = seen && !seen.gone ? seen.laps : [], kind = props.what.kind
  useEffect(() => { void withOwn().then((r) => know(new Map(r.people.filter(byFile).map((u) => [u.handle, u.name])))) }, [])
  const noFile = !['lap', 'compare', 'analysis'].includes(kind) ? 'Only laps go in a file' : seen && !(say ? laps.every(mayGo) : laps.some(mayGo)) ? 'A sample driver\'s lap goes in no file' : null
  const files = picked.filter((h) => friends.has(h)), here = picked.filter((h) => !friends.has(h))
  // One's own lap that only followers see, or nobody: whoever it is sent to is told by the server that it is gone, and who sent it heard "Sent" (SRV-101).
  const [mine, own] = useState<ReadonlySet<string> | null>(null), closed = laps.filter((p) => p.mine).map((p) => p.visibility), shut = closed.includes('private'), narrow = shut || closed.includes('followers')
  useEffect(() => { if (import.meta.env.VITE_ONLINE && narrow) void withCircle().then((r) => own(new Set(r.people.filter((u) => r.follows(u.id, r.id)).map((u) => u.id))), () => {}) }, [narrow])
  const note = (of: readonly User[]) => { if (!import.meta.env.VITE_ONLINE || !narrow) return null; if (shut) return "Can't open it: only you see this lap"; const out = mine && of.filter((u) => !mine.has(u.id)); return out?.length ? of.length === 1 ? "Can't open it: doesn't follow you" : `${out.length} of them can't open it: they don't follow you` : null }
  const near = useMemo(() => laps.filter((p) => !p.mine).map((p) => p.author), [seen])
  const go = async () => {
    set(true)
    try {
      const all = []
      for (const h of here) { const t = await startThread([h]); await send(t.id, { key: keyOf(h), text, attach: props.what, ...say }); all.push(t) }
      for (const t of groups) { await send(t.id, { key: keyOf(t.id), text, attach: props.what, ...say }); all.push(t) }
      props.done(all.map((t) => t.id), all.length === 1 ? nameOf(all[0]!) : `${all.length} ${groups.length ? 'chats' : 'drivers'}`, files.map((h) => friends.get(h)!), text, say)
    } catch (e) { set(false); if (e instanceof NoRoom) noRoom(true); else toast(lineOf(e), { bad: true }) }
  }
  return (
    <div class="nm">
      {seen && !say ? <div class="snd-what" inert><CompareCard of={seen} look="row" /></div> : null}
      {say && props.what.kind === 'compare' ? <Kept a={props.what.a} b={props.what.b} talk={say.talk} sound={async () => say.sound ?? null} onWords={(words) => speak({ ...say, talk: { ...say.talk, words } })} onMute={full ? () => { speak({ talk: mute(say.talk) }); noRoom(false) } : undefined} /> : null}
      <People picked={picked} onPick={pick} groups={groups} onGroup={(t) => choose(groups.includes(t) ? groups.filter((g) => g !== t) : [...groups, t])} max={6} near={near} note={note} only={(u) => (byFile(u) ? noFile : null)} />
      <form class="nm-foot snd" onSubmit={(e) => { e.preventDefault(); void go() }}>
        <input type="text" class="snd-say" placeholder="Write a message" aria-label="Write a message" maxLength={MESSAGE_MAX} value={text} onInput={(e) => write(e.currentTarget.value)} />
        <button type="submit" class="k-btn primary" disabled={!(picked.length || groups.length) || busy}>{files.length && !here.length && !groups.length ? 'Make the file' : 'Send'}</button>
      </form>
    </div>
  )
}
/** Whether it was sent, or a file was made of it. `first`: who is chosen already, whose face was pressed in the send sheet: sent at once from there it went without a word, and could not be taken back (SRV-101). */
export async function openSendTo(what: Attach, spoken?: Spoken, first?: string | Thread): Promise<boolean> {
  let sent = false, file: { to: string[]; note: string; talk?: Talk; sound?: Blob } | null = null as never
  await openSheet({ title: 'Send to', tall: 0.9 }, (close) => <To what={what} spoken={spoken} first={first} done={(ids, names, friends, note, say) => {
    if (friends.length) file = { to: friends, note, ...say }
    if (ids.length) { sent = true; toast(`Sent to ${names}`, { action: { label: 'Open', run: () => { location.hash = to.messages(ids[0]) } } }) }
    close()
  }} />)
  // The sheet leaves first: the file has one of its own, and says itself what became of it.
  return file ? (await import('../friends/SendFriend').then((m) => m.sendWhat(null, what, file!))) || sent : sent
}
