// A word to one's drivers (SRV-97.9). Each gets it by themselves unless one says otherwise: one conversation with all of them shows each who else is looked after, and the list is nobody's business but its owner's.
import { Fragment } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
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
/** What was not sent yet outlives the sheet: shut by a slip, the words were gone, and a second try reached those again who had them. The same word to the same driver has the same key, and what waited there before the first try. */
interface Left { text: string; /** A line for one of them alone, by handle. */ own: Record<string, string>; keys: Map<string, string>; waited: Map<string, (word: string) => Promise<void>> }
const none = (): Left => ({ text: '', own: {}, keys: new Map(), waited: new Map() }), OWN = 160
let left = none()
/** `told`: what each was told last, by id, for whoever writes them a line. */
function Write({ all, told, close }: { all: readonly User[]; told: ReadonlyMap<string, string> | undefined; close: () => void }) {
  const [own, each] = useState<Record<string, string> | null>(all.length > 1 && Object.keys(left.own).length ? left.own : null), [on, pick] = useState(all.map((u) => u.handle)), [text, say] = useState(left.text), [how, set] = useState<'each' | 'one'>('each'), [busy, wait] = useState(false), [said, tell] = useState<string | null>(null)
  const keyOf = (who: string, words: string) => { const k = `${who} ${words}`, was = left.keys.get(k) ?? crypto.randomUUID(); left.keys.set(k, was); return was }, there = useRef(true)
  useEffect(() => () => { there.current = false }, [])
  const to_ = all.filter((u) => on.includes(u.handle)), one = how === 'one' && to_.length > 1 && to_.length <= MOST, words = text.trim(), of = (u: User): string => [words, one ? '' : own?.[u.handle]?.trim()].filter(Boolean).join(/[\p{L}\p{N})]$/u.test(words) ? '. ' : ' '), ready = to_.length > 0 && (one ? !!words : to_.every(of))
  const go = async () => {
    if (busy || !ready) return
    wait(true); tell(null)
    if (one) {
      try { const t = await startThread(to_.map((u) => u.handle)); await send(t.id, { key: keyOf(t.id, words), text: words }); left = none(); close(); location.hash = to.messages(t.id) } catch (e) { toast(lineOf(e), { bad: true }); wait(false) }
      return
    }
    const got: User[] = [], not: { u: User; why: string }[] = []
    let last = ''
    for (const u of to_) try { const t = await startThread([u.handle]); const says = of(u), k = `${u.handle} ${says}`; if (to_.length > 1 && !left.waited.has(k)) left.waited.set(k, await before(t)); const m = await send(t.id, { key: keyOf(u.handle, says), text: says }); await left.waited.get(k)?.(m.id); got.push(u); last = t.id } catch (e) { not.push({ u, why: lineOf(e) }) }
    if (got.length) went(got.map((u) => u.name), got.length === 1 ? to.messages(last) : '#/messages')
    if (!not.length) { left = none(); return close() }
    // Those who have it are not asked again; the others stay ticked, with the reason.
    pick(not.map((x) => x.u.handle)); wait(false)
    const line = `Not sent to ${and(not.map((x) => x.u.name))}. ${[...new Set(not.map((x) => x.why))].join(' ')}`
    // The sheet was shut meanwhile: it is said all the same.
    if (there.current) tell(line)
    else setTimeout(() => toast(line, { bad: true, ms: 10_000 }), got.length ? 4000 : 0)
  }
  return (
    <form class="dv-write" onSubmit={(e) => { e.preventDefault(); void go() }}>
      {all.length > 1 ? <div role="group" aria-label="To">{all.map((u) => <Fragment key={u.id}><button type="button" class="pp-row" aria-pressed={on.includes(u.handle)} disabled={busy} onClick={() => pick(on.includes(u.handle) ? on.filter((h) => h !== u.handle) : [...on, u.handle])}><Avatar user={u} size={36} /><span class="pp-who"><b>{u.name}</b></span><span class="pp-tick" aria-hidden="true">{on.includes(u.handle) ? <Icon name="check" size={16} /> : null}</span></button>{own && !one && on.includes(u.handle) ? <label class="dv-own">{told?.get(u.id) ? <small id={`dv-${u.id}`}>{told.get(u.id)}</small> : null}<input type="text" maxLength={OWN} placeholder={`Only for ${u.name.split(' ')[0]}`} aria-label={`Only for ${u.name}`} aria-describedby={told?.get(u.id) ? `dv-${u.id}` : undefined} enterKeyHint="next" onKeyDown={next} value={own[u.handle] ?? ''} readOnly={busy} onInput={(e) => each((left.own = { ...own, [u.handle]: e.currentTarget.value }))} /></label> : null}</Fragment>)}</div> : null}
      <div class="dv-foot">
        {to_.length > 1 ? <><Segmented label="How it goes out" value={one ? 'one' : 'each'} onChange={set} options={[{ value: 'each', label: 'To each alone' }, { value: 'one', label: 'One conversation' }]} />
          <p class="k-meta">{how === 'one' && !one ? `One conversation has room for ${MOST} of them: it goes to each alone.` : one ? 'All of them read it together, and see who else is there.' : 'Nobody sees who else gets it.'}</p></> : null}
        {to_.length > 1 && !one ? <button type="button" class="k-btn small" aria-expanded={!!own} disabled={busy} onClick={() => { left.own = {}; each(own ? null : {}) }}>{own ? 'Take the lines away' : 'Add a line for each'}</button> : null}
        {said ? <p class="dv-not" role="alert">{said}</p> : null}
        <textarea rows={3} maxLength={MESSAGE_MAX - OWN - 2} placeholder="Message" aria-label="Message" value={text} readOnly={busy} onInput={(e) => say((left.text = e.currentTarget.value))} />
        <button type="submit" class="k-btn primary wide" disabled={!ready}><Icon name="paper-plane-tilt" size={20} />{busy ? 'Sending' : to_.length > 1 ? `Send to ${to_.length}` : to_[0] ? `Send to ${to_[0].name}` : 'Choose somebody'}</button>
      </div>
    </form>
  )
}
/** Enter goes on to the next one's line: by itself it sent what was written so far to everybody. */
const next = (e: KeyboardEvent): void => {
  if (e.key !== 'Enter' || e.isComposing) return
  e.preventDefault()
  const all = [...(e.currentTarget as HTMLElement).closest('form')!.querySelectorAll<HTMLElement>('.dv-own > input, textarea')]
  all[all.indexOf(e.currentTarget as HTMLElement) + 1]?.focus()
}
export const writeTo = (all: readonly User[], told?: ReadonlyMap<string, string>): Promise<void> => openSheet({ title: all.length > 1 ? 'Write to your drivers' : `Write to ${all[0]!.name}`, tall: 0.86 }, (close) => <Write all={all} told={told} close={close} />)
