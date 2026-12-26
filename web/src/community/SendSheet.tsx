// What can be done with a lap or a comparison (WEB-204), one sheet from everywhere: whom to send it to, then the actions (actions/*.action.ts).
import { useEffect, useRef, useState } from 'preact/hooks'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import type { User } from '../social/contracts'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { friendsIn } from '../friends/names'
import { actionsFor, type Action } from './actions'
import { resolve } from './attach'
import { CompareCard } from './CompareCard'
import { send, startThread, threads } from './api/messages'
import { withCircle } from './reader'
import type { Attach, Attached } from './types'
import './SendSheet.css'

/** Whom one writes to first, then whom one follows, then the rest; nobody blocked or muted. */
async function whom(): Promise<User[]> {
  const r = await withCircle(), recent = r.me ? (await threads()).items.filter((t) => !t.request && t.people.length === 1).map((t) => t.people[0]!).filter((u) => r.sample(u.id)) : []
  const rest = r.people.filter((u) => u.id !== r.id && r.sample(u.id) /* a friend from a file is reached by a file */ && !r.blocked(u.id) && !r.muted(u.id)).sort((a, b) => +r.follows(r.id, b.id) - +r.follows(r.id, a.id))
  return [...new Map([...recent, ...rest].map((u) => [u.id, u])).values()].slice(0, 16)
}

function Body({ what, from, close }: { what: Attach; from: HTMLElement; close: () => void }) {
  const [of, set] = useState<Attached | null>(null), [people, some] = useState<User[]>([]), [sent, mark] = useState<ReadonlySet<string>>(new Set()), [busy, hold] = useState<string | null>(null), key = useRef(requestKey()).current
  useEffect(() => { void resolve(what).then(set); void whom().then(some, () => {}) }, [])
  const sendTo = async (u: User) => {
    hold(u.id)
    try {
      const t = await startThread([u.handle])
      await send(t.id, { key: key.of([t.id, what]), text: '', attach: what })
      key.forget()
      mark(new Set([...sent, u.id]))
      toast(`Sent to ${u.name}`, { action: { label: 'Open', run: () => { close(); location.hash = to.messages(t.id) } } })
    } catch (e) { toast(lineOf(e), { bad: true }) }
    hold(null)
  }
  const laps = of && !of.gone ? of.laps : [], acts = laps.length || (of && !of.gone) ? actionsFor(what, laps) : []
  // A friend's lap, or laps of my own (WEB-345): what reaches somebody real is a file, so that comes before those who are invented (WEB-287).
  const first = friendsIn(laps).length || (laps.length && laps.every((p) => p.mine)) ? acts.find((a) => a.id === 'file') : undefined
  const row = (a: Action) => <SheetRow key={a.id} icon={<Icon name={a.icon} />} title={a.name?.(laps) ?? a.label} line={a === first ? 'A file, which you send yourself' : undefined} onClick={() => {
    close()
    // The sheet leaves first: an action may open one of its own.
    setTimeout(() => void Promise.resolve(a.run(what, from)).catch((e: unknown) => toast(lineOf(e), { bad: true })), 220)
  }} />
  return (
    <div class="sd">
      {of ? <CompareCard of={of} look="row" onOpen={() => {}} /> : <div class="k-skel sd-wait" />}
      {first ? row(first) : null}
      <h3 class="k-meta sd-h">Sample drivers</h3>
      <ul class="sd-people" aria-label="Send to">
        {people.map((u) => (
          <li key={u.id}><button type="button" disabled={busy !== null} onClick={() => void sendTo(u)} aria-label={sent.has(u.id) ? `Sent to ${u.name}` : `Send to ${u.name}`}>
            <span class="sd-face"><Avatar user={u} size={56} />{sent.has(u.id) ? <span class="sd-sent"><Icon name="check" size={16} /></span> : null}</span>
            <span class="sd-name">{u.name}</span>
          </button></li>
        ))}
      </ul>
      <div class="sd-acts">
        {acts.filter((a) => a !== first).map(row)}
      </div>
    </div>
  )
}
export async function openSendSheet(what: Attach, from: HTMLElement): Promise<void> {
  await openSheet({ title: 'Send' }, (close) => <Body what={what} from={from} close={close} />)
  if (from.isConnected) from.focus({ preventScroll: true })
}
