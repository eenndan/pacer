// What shows in Activity (SRV-101): somebody back after three weeks looked for it in Settings and there was only a club's own Mute. A part that is off is left out of the list, of the count on
// the bell and of what is said while a page is open; it is put away, not lost: on again, it is there. The same on every device they sign in on (web/online/mine.ts).
import { LANG } from '../kit/lang'
import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { AWAY, PARTS, QUIET, awayEnded, awayUntil, quiet, type Part } from './shelves'
import { askUnread, showUnread, showWaits } from './unread'
import { Phone } from './phone'
import './settings.css'
import './quiet.css'

const SENT_MS = 2500
/** Said here after a change, and by online/mine.ts when another device made one. */
export const HEARD = 'pacer-mine'
const NAMES: Record<Part, [string, string]> = {
  race: ['Racing', 'Who went past you, also in a challenge; records, goals, duels and days'], talk: ['Talk', 'Comments, replies, mentions and reviews'], laps: ['Likes', 'And reactions along your laps'], who: ['Followers', 'Who follows you'], club: ['Club news', 'Of every club you are in. One alone is muted on its page'],
}
const all = PARTS.filter((p) => p !== 'club' || import.meta.env.VITE_ONLINE)
export function Parts() {
  const [off, set] = useState(quiet)
  useEffect(() => { const read = () => set(quiet()); addEventListener(HEARD, read); return () => removeEventListener(HEARD, read) }, [])
  const press = (p: Part, on: boolean) => {
    const now = PARTS.filter((x) => (x === p ? !on : quiet().has(x)))   // as it is kept by now: another tab may have pressed another
    try { if (now.length) localStorage.setItem(QUIET, now.join(' ')); else localStorage.removeItem(QUIET) } catch { toast("This browser didn't keep it", { bad: true }) }
    dispatchEvent(new Event(HEARD))
    setTimeout(askUnread, import.meta.env.VITE_ONLINE ? SENT_MS : 0)   // the server counts, once it has heard
  }
  return <>{all.map((p) => (
    <div key={p} class="st-tick qu"><label><input type="checkbox" role="switch" checked={!off.has(p)} onChange={(e) => press(p, e.currentTarget.checked)} /><span>{NAMES[p][0]}<small>{NAMES[p][1]}</small></span></label></div>
  ))}</>
}
const DAY = 864e5, TIMES: [number, string][] = [[7, 'A week'], [14, 'Two weeks'], [30, 'A month']]
/** The end of that day, so that it is over in a morning and not in the middle of one. */
const ends = (days: number): number => new Date(Date.now() + days * DAY).setHours(23, 59, 59, 0)
const day = (at: number): string => new Date(at).toLocaleDateString(LANG, { weekday: 'short', day: 'numeric', month: 'short' })
function useAway(): [number | null, (days: number | null) => void] {
  const [until, set] = useState(awayUntil)
  useEffect(() => { const read = () => set(awayUntil()); addEventListener(HEARD, read); return () => removeEventListener(HEARD, read) }, [])
  // It may end while the page is open.
  useEffect(() => { if (until === null || until - Date.now() > DAY) return; const t = setTimeout(() => { set(awayUntil()); askUnread() }, until - Date.now() + 1000); return () => clearTimeout(t) }, [until])
  return [until, (days) => {
    try { if (days === null) localStorage.removeItem(AWAY); else localStorage.setItem(AWAY, String(ends(days))) } catch { toast("This browser didn't keep it", { bad: true }) }
    dispatchEvent(new Event(HEARD))
    if (days !== null) { showWaits(0); showUnread(0) }
    setTimeout(askUnread, import.meta.env.VITE_ONLINE ? SENT_MS : 0)
  }]
}
/** Away for a while (SRV-99): it took five switches, and nothing said that messages still come. */
export function Away() {
  const [until, go] = useAway()
  return (
    <section class="qu-away" aria-labelledby="qu-away">
      <h3 id="qu-away">{until === null ? 'Going away?' : `Away until ${day(until)}`}</h3>
      <p class="k-meta">Only messages show meanwhile. The rest waits in Activity until you are back{until === null ? '' : '; the switches below stay as they are'}.</p>
      {until === null ? <div class="qu-times" role="group" aria-label="Away for">{TIMES.map(([n, label]) => <button key={n} type="button" class="k-btn small" onClick={() => go(n)}>{label}</button>)}</div>
        : <button type="button" class="k-btn small" onClick={() => go(null)}>I'm back</button>}
    </section>
  )
}
/** Over the list while it lasts. */
export function AwayLine() {
  const [until, go] = useAway(), ended = awayEnded()
  if (until === null && ended !== null) return <p class="ac-away"><Icon name="bell" size={18} /><span>You were away until {day(ended)}. What you have not seen has a dot</span><button type="button" class="k-btn small" onClick={() => go(null)}>OK</button></p>
  return until === null ? null : <p class="ac-away"><Icon name="bell-slash" size={18} /><span>Away until {day(until)}. Only messages show meanwhile</span><button type="button" class="k-btn small" onClick={() => go(null)}>I'm back</button></p>
}
export const openQuiet = (): Promise<unknown> => openSheet({ title: 'What shows in Activity' }, () => <div class="qu-all soc"><Away /><div class="st-box"><Parts /></div><Phone /><p class="k-meta">What is off is not counted on the bell either. Nothing is lost: switch it on and it is there again.{import.meta.env.VITE_ONLINE ? ' If we hide something of yours, you are always told here.' : ''}</p></div>)
