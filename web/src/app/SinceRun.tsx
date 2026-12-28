// SRV-103: the first thing on a recording's first page after an earlier run of the same day at the same track: quicker or slower than that, where, and what became of its advice (runs.ts).
// The run before is looked for among the recordings kept here: the last one that ended before this one began, whose laps lie on these; the track needs no name for it.
import { useEffect, useState } from 'preact/hooks'
import { isoDay } from '../analysis/focus'
import type { Session } from '../contracts'
import { tokenOf } from '../social/mine'
import { listSessions, loadCached, trackAt } from '../store/sessions'
import { U } from './format'
import { firstOf } from './lead'
import { useStore } from './store'
import { BREAK_MS, daysBefore, factsOf, judge, runsBefore, type Says, saysOf } from './runs'
import { rowsOf } from './WhereBody'

/** Looked into, of a day's runs: the others are of another track, or another's. */
const LOOKED = 4
export const clockOf = (ms: number): string => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
const lead = (s: Session) => firstOf(s, rowsOf(s), U.mph).lead
const rest = (): Promise<unknown> => new Promise((ok) => setTimeout(ok))
export interface Before { says: Says; /** Its record. */ id: string; at: string; /** It was on another day. */ day?: true }
const dayOf = (ms: number): string => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
export async function beforeOf(s: Session, live: () => boolean, wait: () => void): Promise<Before | null> {
  const from = s.stats?.report?.wall ?? 0, day = isoDay(from)
  if (!day) return null
  const all = await listSessions(), mine = all.find((r) => r.wall === from), ran = runsBefore(all, from, isoDay), here = mine && trackAt(mine), of = (ran.length ? ran : daysBefore(all, from, isoDay).filter((r) => !here || !trackAt(r) || trackAt(r) === here)).slice(0, LOOKED)
  if (of.length) wait()
  for (const r of of) {
    const then = (await loadCached(r.id))?.session, d = then?.raw?.mediaT
    if (!live()) return null
    // A camera that still ran as this one began is another kart's.
    if (!then || !d || r.wall + 1000 * (d[d.length - 1] ?? 0) + BREAK_MS > from) continue
    const f = await factsOf(then, s, lead(then), rest), day = !ran.length, at = day ? dayOf(r.wall) : clockOf(r.wall)
    if (!live()) return null
    // By an older build it is not known when it was first read.
    if (!f) continue
    const says = saysOf(judge(f, [r.diary, mine?.diary], U.mph), at, !!r.first && r.first < from, day), n = lead(then)?.n
    // In the words it was kept in: what somebody set out to do is what they look for (SRV-100).
    const own = says.advice && n !== undefined ? await import('./keepNext').then((m) => m.setOut(then, s, n, from)).catch(() => '') : ''
    return { says: own ? { ...says, advice: `You wanted to try in corner ${n}: ${own[0]!.toLowerCase()}${own.slice(1).replace(/[.!]$/, '')}.` } : says, id: r.id, at, ...(day ? { day } : {}) }
  }
  return null
}

export function SinceRun({ of, s }: { of: Before | 'wait'; s: Session }) {
  // Its room at once: what stands under it does not move away from a finger.
  if (of === 'wait') return <section class="db-since wait" aria-busy="true" aria-label="Beside the run before" />
  const x = of.says
  return (
    <section class={`db-since ${x.tone}`} aria-label={of.day ? 'Beside your last time here' : 'Beside the run before'}>
      <p class="db-say">{x.lap}</p>
      {x.advice ? <p class="db-told"><b>{x.advice}</b> {x.came}</p> : null}
      {x.where ? <p class="db-why">{x.where}</p> : null}
      {of.day ? <p class="db-why">On another day the track, the tyres and the weather have a part in it.</p> : <a class="db-day" href={`#/myday/${tokenOf(s)}`}>Your day so far</a>}
    </section>
  )
}
/** Asked for once the page is there: it reads another recording. */
export function useBefore(s: Session, on: boolean): Before | 'wait' | null {
  const [is, set] = useState<Before | 'wait' | null>(null), from = useStore((x) => x.late) !== undefined || !!s.stats?.report?.wall   // its clock comes with the late message
  useEffect(() => {
    let live = true
    const look = (wait: () => void): void => void beforeOf(s, () => live, wait).then((b) => { if (live) set(b) }, (e) => { console.warn('[runs]', e); if (live) set(null) })
    set(null)
    if (!on) return
    look(() => { if (live) set('wait') })
    // A note on the weather or the kart may say that the two are not to be compared.
    const again = (): void => look(() => {})
    addEventListener('pacer-diary', again)
    return () => { live = false; removeEventListener('pacer-diary', again) }
  }, [s, on, from])
  return is
}
