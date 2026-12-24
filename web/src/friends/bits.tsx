// Small things said of a friend's lap in more than one place (WEB-288).
import { isLevel, lapLevel } from '../compare/level'
import type { LapPost } from '../social/contracts'
import { to } from '../social/routes'
import { lineOf, useAsync } from '../social/ui'
import { toast } from '../kit/toast'
import { sayWho, type FriendLap } from './letters'
import { notedBefore } from './noted'
import './bits.css'

export const dayOf = (d: string): string => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${d}T00:00:00Z`))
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
/** The corners the reader noted on this driver's lap before, and what this lap did there. */
export function NotedLine({ theirs, f }: { theirs: readonly FriendLap[]; f: FriendLap }) {
  const d = useAsync(() => notedBefore(theirs, f), [f.lap.id, theirs.length], 'still').data
  if (!d) return null
  return (
    <div class="fw-noted" role="group" aria-label="What you noted last time"><a href={to.analysis(d.analysis)}>You noted</a>
      {d.not ? <span>{d.not}</span> : d.corners.map((c) => { const is = c.level ? 'level' : c.ms < 0 ? 'gain' : 'loss'; return (
        <a key={c.n} data-is={is} title={c.text || undefined} href={`${to.compare(d.old, f.lap.id)}?p=c${c.n}`}><b>C{c.n}</b>{c.level ? ' level' : ` ${(Math.abs(c.ms) / 1000).toFixed(2)} s ${c.ms < 0 ? 'quicker' : 'slower'}`}</a>) })}
    </div>
  )
}
