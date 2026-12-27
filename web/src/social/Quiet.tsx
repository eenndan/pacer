// What shows in Activity (SRV-101): somebody back after three weeks looked for it in Settings and there was only a club's own Mute. A part that is off is left out of the list, of the count on
// the bell and of what is said while a page is open; it is put away, not lost: on again, it is there. The same on every device they sign in on (web/online/mine.ts).
import { useEffect, useState } from 'preact/hooks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { PARTS, QUIET, quiet, type Part } from './shelves'
import { askUnread } from './unread'
import './settings.css'
import './quiet.css'

const SENT_MS = 2500
/** Said here after a change, and by online/mine.ts when another device made one. */
export const HEARD = 'pacer-mine'
const NAMES: Record<Part, [string, string]> = {
  race: ['Racing', 'Who went past you, records, goals, duels and days'], talk: ['Talk', 'Comments, replies, mentions and reviews'], laps: ['Likes', 'And reactions along your laps'], who: ['Followers', 'Who follows you'], club: ['Club news', 'Of every club you are in. One alone is muted on its page'],
}
const all = PARTS.filter((p) => p !== 'club' || import.meta.env.VITE_ONLINE)
export function Parts() {
  const [off, set] = useState(quiet)
  useEffect(() => { const read = () => set(quiet()); addEventListener(HEARD, read); return () => removeEventListener(HEARD, read) }, [])
  const press = (p: Part, on: boolean) => {
    const now = PARTS.filter((x) => (x === p ? !on : off.has(x)))
    try { if (now.length) localStorage.setItem(QUIET, now.join(' ')); else localStorage.removeItem(QUIET) } catch { toast("This browser didn't keep it", { bad: true }) }
    dispatchEvent(new Event(HEARD))
    setTimeout(askUnread, import.meta.env.VITE_ONLINE ? SENT_MS : 0)   // the server counts, once it has heard
  }
  return <>{all.map((p) => (
    <div key={p} class="st-tick qu"><label><input type="checkbox" role="switch" checked={!off.has(p)} onChange={(e) => press(p, e.currentTarget.checked)} /><span>{NAMES[p][0]}<small>{NAMES[p][1]}</small></span></label></div>
  ))}</>
}
export const openQuiet = (): Promise<unknown> => openSheet({ title: 'What shows in Activity' }, () => <div class="qu-all soc"><div class="st-box"><Parts /></div><p class="k-meta">What is off is not counted on the bell either. Nothing is lost: switch it on and it is there again. Pacer sends no notices to your phone.{import.meta.env.VITE_ONLINE ? ' If we hide something of yours, you are always told here.' : ''}</p></div>)
