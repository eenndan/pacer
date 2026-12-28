// The sheets of a day (SRV-46): whom to ask, and which of one's own laps are in it.
import { useState } from 'preact/hooks'
import { askToDay, dayLink, putInDay } from '../community/api/days'
import type { DayPage } from '../community/types'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { went } from '../social/went'
import { linkWords } from '../social/linkWords'
import { to } from '../social/routes'
import { WHO, day as dateOf, failed } from '../social/ui'

const oops = (e: unknown): void => { toast(failed(e), { bad: true }) }

/** A link whose secret is made at the press: whoever opens it is asked, and is in it by their own yes. */
function Link({ d }: { d: DayPage }) {
  const [url, set] = useState(''), [busy, wait] = useState(false), can = 'share' in navigator && matchMedia('(pointer: coarse)').matches
  const make = async (): Promise<string> => { if (url) return url; const { key } = await dayLink(d.id), is = `${location.origin}${location.pathname}${to.day(d.id, key)}`; set(is); return is }
  const go = async () => {
    wait(true)
    try {
      const is = await make()
      if (can) await navigator.share({ title: 'Pacer', text: `Our day at ${d.track.name}: were you there too?`, url: is })
      else await navigator.clipboard.writeText(is).then(() => toast(linkWords(false)), () => toast('Could not copy: select the link and copy it', { bad: true }))
    } catch (e) { if ((e as Error).name !== 'AbortError') oops(e) }
    wait(false)
  }
  return (
    <div class="dy-link">
      <p class="k-meta">Whoever has the link sees where and when, and you. It works for 30 days, and only while you are in the day.</p>
      {url ? <input readOnly aria-label="The link" value={url} onFocus={(e) => e.currentTarget.select()} /> : null}
      <button type="button" class="k-btn wide" disabled={busy} onClick={() => void go()}><Icon name="link-simple" size={20} />{can ? 'Send a link' : 'Copy a link'}</button>
    </div>
  )
}
function Ask({ d, close, done }: { d: DayPage; close: () => void; done: (d: DayPage) => void }) {
  const [on, pick] = useState<ReadonlySet<string>>(new Set(d.askable.filter((x) => import.meta.env.VITE_ONLINE && x.there).slice(0, 20).map((x) => x.user.handle))), [busy, wait] = useState(false)
  const flip = (h: string) => pick((was) => { const s = new Set(was); if (!s.delete(h)) { if (s.size >= 20) { toast('Twenty at a time'); return was } s.add(h) } return s })
  const send = () => { wait(true); askToDay(d.id, [...on]).then((now) => { done(now); close(); went(d.askable.filter((x) => on.has(x.user.handle)).map((x) => x.user.name)) }, (e) => { oops(e); wait(false) }) }
  return (
    <div class="dy-ask">
      {d.askable.length ? <>
        <ul>{d.askable.map(({ user, there }) => (
          <li key={user.id}><button type="button" role="checkbox" aria-checked={on.has(user.handle)} onClick={() => flip(user.handle)}><Avatar user={user} size={44} /><span><b>{user.name}</b><span class="k-meta">{there ? (import.meta.env.VITE_ONLINE ? 'Has a lap there that day' : 'Drives here · Sample') : 'You follow each other'}</span></span><i class={on.has(user.handle) ? 'on' : ''}>{on.has(user.handle) ? <Icon name="check" size={16} /> : null}</i></button></li>
        ))}</ul>
        <button type="button" class="k-btn primary big wide" disabled={busy || !on.size} onClick={send}>{on.size > 1 ? `Ask ${on.size} of them` : 'Ask'}</button>
      </> : <p class="k-meta">{import.meta.env.VITE_ONLINE ? 'Here stand those you follow who follow you back.' : 'Nobody else has a lap at this track.'}</p>}
      {import.meta.env.VITE_ONLINE ? <Link d={d} /> : null}
    </div>
  )
}
export const openAsk = (d: DayPage, done: (d: DayPage) => void): Promise<void> => openSheet({ title: 'Who was there too?' }, (close) => <Ask d={d} close={close} done={done} />)

function Laps({ d, done }: { d: DayPage; done: (d: DayPage) => void }) {
  const [now, set] = useState(d), [busy, wait] = useState(false)
  const flip = (id: string, on: boolean) => { wait(true); putInDay(d.id, id, on).then((x) => { set(x); done(x) }, oops).finally(() => wait(false)) }
  return (
    <div class="dy-ask">
      <p class="k-meta">Being in a day opens no lap: who could not see one before does not see it here.</p>
      <ul>{now.own.map((l) => (
        <li key={l.id}><button type="button" role="checkbox" aria-checked={l.within} disabled={busy} onClick={() => flip(l.id, !l.within)}><LapTime s={l.lapTimeS} size="m" /><span><b>{l.vehicleClass}</b><span class="k-meta">Shared {dateOf(l.at)} · {WHO[l.visibility]}</span></span><i class={l.within ? 'on' : ''}>{l.within ? <Icon name="check" size={16} /> : null}</i></button></li>
      ))}</ul>
    </div>
  )
}
export const openLaps = (d: DayPage, done: (d: DayPage) => void): Promise<void> => openSheet({ title: 'My laps of the day' }, () => <Laps d={d} done={done} />)
