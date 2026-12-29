// "Invite a friend" (SRV-16): a link to one's own page, or to a club. Whoever opens it sees the laps at once, and signs in when they follow or join.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { Avatar } from '../src/kit/Avatar'
import { Icon } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import { toast } from '../src/kit/toast'
import { linkWords } from '../src/social/linkWords'
import type { User } from '../src/social/contracts'
import { to } from '../src/social/routes'
import { lineOf } from '../src/social/ui'
import { state } from './account'
import { asAnybody } from '../src/social/asOthers'
import { lookHref } from './look'
import { signInFirst } from './signin'
import { qr } from './qr'
import './first.css'

/** Dark on white in both themes, with the light edge a camera needs. */
function Code(props: { rows: boolean[][]; of: string }) {
  const n = props.rows.length + 8, d = props.rows.map((r, y) => r.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')).join('')
  return <svg class="inv-code" viewBox={`0 0 ${n} ${n}`} role="img" aria-label={`A code that opens ${props.of}`} shape-rendering="crispEdges"><rect width={n} height={n} fill="#fff" /><path d={d} fill="#000" /></svg>
}
function Sheet(props: { me: User; club?: { id: string; name: string }; close: () => void }) {
  const { me, club } = props, url = `${location.origin}${location.pathname}${club ? to.club(club.id) : to.user(me.handle)}`
  // The next day the club drives goes with the words, where there is one: whoever sends it reads that here first, and can change it or take it out.
  const [said, say] = useState(club ? `Join ${club.name} on Pacer.` : ''), [waits, wait] = useState(!!club), [next, know] = useState(''), /* The words as the day went from them: once they are others it is no more put in by itself. */ [without, leave] = useState<string | null>(null)
  // Nothing is typed or sent before it is there, and not for long: it was left out without a word.
  useEffect(() => {
    if (!club) return
    let on = true
    const end = () => { on = false; wait(false) }, late = setTimeout(end, 4000)
    void import('./nextDay').then((m) => m.nextDay(club.id)).then((next) => { if (on && next) { know(next); say((was) => `${was} ${next}`) } }).catch(() => {}).finally(() => { clearTimeout(late); end() })
  }, [])
  const text = club ? said.trim() : 'Compare your laps with mine on Pacer', data = { title: 'Pacer', text, url }
  const copy = () => navigator.clipboard.writeText(club && text ? `${text}\n${url}` : url).then(() => toast(club && text ? linkWords(false).replace('Link copied', 'Copied, with the link') : linkWords(false)), () => toast('Could not copy: select the link and copy it', { bad: true }))
  // Said no to by the person: nothing to tell.
  const share = () => navigator.share(data).catch((e: Error) => { if (e.name !== 'AbortError') void copy() })
  const rows = useMemo(() => qr(url), [url]), can = 'share' in navigator && matchMedia('(pointer: coarse)').matches
  const ways = <>
    {can ? <button type="button" class="k-btn primary big wide" disabled={waits} onClick={() => void share()}><Icon name="share-network" size={20} />Send the link</button> : null}
    <button type="button" class={`k-btn big wide ${can ? '' : 'primary'}`} disabled={waits} onClick={() => void copy()}><Icon name="link-simple" size={20} />{club ? 'Copy the invitation' : 'Copy link'}</button>
  </>
  return (
    <div class="inv">
      {rows ? null : <Avatar user={me} size={88} />}
      <h3>{club ? club.name : me.name}</h3>
      <p class="k-meta">{rows ? (club ? 'Beside you? They point their camera at the code below. No account is needed to look, only to join.' : 'Beside you? They point their camera at it, and follow you. The link shows your page to anybody.') : club ? 'No account is needed to look, only to join.' : 'The link opens your page. They follow you, share a lap, and you compare.'}</p>
      {club ? <ul class="inv-sees"><li><Icon name="eye" size={18} /><span><b>Anybody with the link sees</b> the names of all its drivers, children’s too, their public laps and results, planned track days, challenges and notes at corners.</span></li><li><Icon name="lock-simple" size={18} /><span><b>Only its drivers see</b> its news with the dates in it, and who comes. But anybody can join.</span></li></ul> : null}
      {club ? <>
        <label class="inv-says">What goes with the link<textarea rows={3} maxLength={300} value={said} disabled={waits} aria-busy={waits} onInput={(e) => say(e.currentTarget.value)} /><span class="k-meta">Only whom you send it to reads this.</span></label>
        {next && (said.includes(next) || without === said) ? <button type="button" class="k-btn small" onClick={() => { const rest = said.replace(next, '').trim(); leave(rest); say(without === said ? `${said} ${next}`.trim() : rest) }}>{without === said ? 'Put the day in' : 'Leave the day out'}</button> : null}
        {ways}
        <button type="button" class="k-btn big wide" disabled={waits} onClick={() => { props.close(); setTimeout(() => void import('../src/messages/NewMessage').then((m) => m.newMessage(`${text}\n${url}`.trim())).catch((e) => toast(lineOf(e), { bad: true })), 220) }}><Icon name="paper-plane-tilt" size={20} />Send it to a driver</button>
      </> : null}
      {rows ? <Code rows={rows} of={club ? club.name : 'your page'} /> : null}
      <input readOnly aria-label="Your link" value={url} onFocus={(e) => e.currentTarget.select()} />
      {club ? null : ways}
      <button type="button" class="k-btn big wide" onClick={() => location.assign(club ? asAnybody(club.id, to.club(club.id)) : lookHref('anybody', to.user(me.handle), me.handle))}><Icon name="eye" size={20} />See what they see</button>
    </div>
  )
}
export async function openInvite(club?: { id: string; name: string }, title = 'Invite a friend'): Promise<void> {
  try {
    if (!(await signInFirst())) return
    const { me } = await state()
    if (me) await openSheet({ title }, (close) => <Sheet me={me} club={club} close={close} />)
  } catch (e) { toast(lineOf(e), { bad: true }) }
}
