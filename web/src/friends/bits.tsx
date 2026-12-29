// Small things said of a friend's lap in more than one place (WEB-288).
import { LANG } from '../kit/lang'
import { isLevel, lapLevel } from '../compare/level'
import type { LapPost } from '../social/contracts'
import { lineOf } from '../social/ui'
import { toast } from '../kit/toast'
import { sayWho, type FriendLap } from './letters'
import './bits.css'

export const dayOf = (d: string): string => new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${d}T00:00:00Z`))
/** "−0.21 s", or that the two are level. */
export const bySeconds = (now: LapPost, was: LapPost): string => { const d = now.lapTimeS - was.lapTimeS; return isLevel(d, lapLevel(now, was)) ? 'level' : `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)} s` }

/** Whether two drivers are one is the reader's to say. */
export function Doubtful({ of: f }: { of: FriendLap }) {
  const d = f.doubt!, say = (as: string, done: string) => () => void sayWho(f.raw, as).then(() => toast(done, { action: { label: 'Undo', run: () => void sayWho(f.raw, null).catch((e) => toast(lineOf(e), { bad: true })) } }), (e) => toast(lineOf(e), { bad: true }))
  return (
    <div class="fw" role="group" aria-label="Who sent it">
      <span>{d.why === 'helmet' ? `Another helmet than ${d.name}'s` : `${d.name}'s helmet, another name`}</span>
      <span><button type="button" class="k-btn small" onClick={say(d.as, `With ${d.name}'s laps`)}>Same {d.name}</button><button type="button" class="k-btn small" onClick={say(f.raw, 'Kept apart')}>Somebody else</button></span>
    </div>
  )
}
