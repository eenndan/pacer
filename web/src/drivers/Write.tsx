// A word to one's drivers (SRV-97.9). Each gets it by themselves unless one says otherwise: one conversation with all of them shows each who else is looked after, and the list is nobody's business but its owner's.
import { useRef, useState } from 'preact/hooks'
import { send, startThread } from '../community/api/messages'
import { GROUP_MAX, MESSAGE_MAX, type User } from '../community/types'
import { and } from '../friends/names'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Segmented } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { went } from '../social/went'
import { before } from './still'
import '../messages/people.css'

const MOST = GROUP_MAX - 1
function Write({ all, close }: { all: readonly User[]; close: () => void }) {
  const [on, pick] = useState(all.map((u) => u.handle)), [text, say] = useState(''), [how, set] = useState<'each' | 'one'>('each'), [busy, wait] = useState(false), [said, tell] = useState<string | null>(null)
  // The same word to the same driver has the same key, however often it is tried: nobody gets it twice.
  const keys = useRef(new Map<string, string>()), keyOf = (who: string, t: string) => { const k = `${who} ${t}`, was = keys.current.get(k) ?? crypto.randomUUID(); keys.current.set(k, was); return was }
  const to_ = all.filter((u) => on.includes(u.handle)), one = how === 'one' && to_.length > 1 && to_.length <= MOST, words = text.trim()
  const go = async () => {
    if (busy || !words || !to_.length) return
    wait(true); tell(null)
    if (one) {
      try { const t = await startThread(to_.map((u) => u.handle)); await send(t.id, { key: keyOf(t.id, words), text: words }); close(); location.hash = to.messages(t.id) } catch (e) { toast(lineOf(e), { bad: true }); wait(false) }
      return
    }
    const got: User[] = [], not: { u: User; why: string }[] = []
    let last = ''
    for (const u of to_) try { const t = await startThread([u.handle]); const after = to_.length > 1 ? await before(t) : null, m = await send(t.id, { key: keyOf(u.handle, words), text: words }); await after?.(m.id); got.push(u); last = t.id } catch (e) { not.push({ u, why: lineOf(e) }) }
    if (got.length) went(got.map((u) => u.name), got.length === 1 ? to.messages(last) : '#/messages')
    if (!not.length) return close()
    // Those who have it are not asked again; the others stay ticked, with the reason.
    pick(not.map((x) => x.u.handle)); wait(false)
    const why = [...new Set(not.map((x) => x.why))]
    tell(`Not sent to ${and(not.map((x) => x.u.name))}. ${why.join(' ')}`)
  }
  return (
    <form class="dv-write" onSubmit={(e) => { e.preventDefault(); void go() }}>
      {all.length > 1 ? <div role="group" aria-label="To">{all.map((u) => <button key={u.id} type="button" class="pp-row" aria-pressed={on.includes(u.handle)} disabled={busy} onClick={() => pick(on.includes(u.handle) ? on.filter((h) => h !== u.handle) : [...on, u.handle])}><Avatar user={u} size={36} /><span class="pp-who"><b>{u.name}</b></span><span class="pp-tick" aria-hidden="true">{on.includes(u.handle) ? <Icon name="check" size={16} /> : null}</span></button>)}</div> : null}
      <div class="dv-foot">
        {to_.length > 1 ? <><Segmented label="How it goes out" value={one ? 'one' : 'each'} onChange={set} options={[{ value: 'each', label: 'To each alone' }, { value: 'one', label: 'One conversation' }]} />
          <p class="k-meta">{how === 'one' && !one ? `One conversation has room for ${MOST} of them: it goes to each alone.` : one ? 'All of them read it together, and see who else is there.' : 'Nobody sees who else gets it.'}</p></> : null}
        {said ? <p class="dv-not" role="alert">{said}</p> : null}
        <textarea rows={3} maxLength={MESSAGE_MAX} placeholder="Message" aria-label="Message" value={text} readOnly={busy} onInput={(e) => say(e.currentTarget.value)} />
        <button type="submit" class="k-btn primary wide" disabled={!words || !to_.length}><Icon name="paper-plane-tilt" size={20} />{busy ? 'Sending' : to_.length > 1 ? `Send to ${to_.length}` : to_[0] ? `Send to ${to_[0].name}` : 'Choose somebody'}</button>
      </div>
    </form>
  )
}
export const writeTo = (all: readonly User[]): Promise<void> => openSheet({ title: all.length > 1 ? 'Write to your drivers' : `Write to ${all[0]!.name}`, tall: 0.86 }, (close) => <Write all={all} close={close} />)
