// SRV-103: the first thing on a recording's first page after an earlier run of the same day at the same track: quicker or slower than that, where, and what became of its advice (runs.ts).
// The run before is looked for among the recordings kept here: the last one that ended before this one began, whose laps lie on these; the track needs no name for it.
import { useEffect, useState } from 'preact/hooks'
import { isoDay } from '../analysis/focus'
import type { Session } from '../contracts'
import { listSessions, loadCached } from '../store/sessions'
import { U } from './format'
import { firstOf } from './lead'
import { useStore } from './store'
import { factsOf, judge, type Says, saysOf } from './runs'
import { rowsOf } from './WhereBody'

/** Looked into, of a day's runs: the others are of another track, or another's. */
const LOOKED = 4
const clockOf = (ms: number): string => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
const rest = (): Promise<unknown> => new Promise((ok) => setTimeout(ok))
export interface Before { says: Says; /** Its record. */ id: string; at: string }
export async function beforeOf(s: Session, live: () => boolean, wait: () => void): Promise<Before | null> {
  const from = s.stats?.report?.wall ?? 0, day = isoDay(from)
  if (!day) return null
  const all = await listSessions(), mine = all.find((r) => r.wall === from)
  const of = all.filter((r) => r.cached && r.wall && r.wall < from && isoDay(r.wall) === day).sort((a, b) => b.wall! - a.wall!).slice(0, LOOKED)
  if (of.length) wait()
  for (const r of of) {
    const then = (await loadCached(r.id))?.session, d = then?.raw
    // A camera that still ran as this one began is another kart's.
    if (!then || !live() || r.wall! + 1000 * (d!.mediaT[d!.mediaT.length - 1] ?? 0) > from) continue
    const f = await factsOf(then, s, firstOf(then, rowsOf(then), U.mph).lead, rest), at = clockOf(r.wall!)
    if (!live()) return null
    if (f) return { says: saysOf(judge(f, [r.diary, mine?.diary], U.mph), at), id: r.id, at }
  }
  return null
}

export function SinceRun({ of }: { of: Before | 'wait' }) {
  // Its room at once: what stands under it does not move away from a finger.
  if (of === 'wait') return <section class="db-since wait" aria-busy="true" aria-label="Since your last run" />
  const x = of.says
  return (
    <section class={`db-since ${x.tone}`} aria-label="Since your last run">
      <p class="db-say">{x.lap}</p>
      {x.advice ? <p class="db-told"><b>{x.advice}</b> {x.came}</p> : null}
      {x.where ? <p class="db-why">{x.where}</p> : null}
    </section>
  )
}
/** Asked for once the page is there: it reads another recording. */
export function useBefore(s: Session, on: boolean): Before | 'wait' | null {
  const [is, set] = useState<Before | 'wait' | null>(null), from = useStore((x) => x.late) !== undefined || !!s.stats?.report?.wall   // its clock comes with the late message
  useEffect(() => {
    let live = true
    set(null)
    if (on) void beforeOf(s, () => live, () => { if (live) set('wait') }).then((b) => { if (live) set(b) }, (e) => { console.warn('[runs]', e); if (live) set(null) })
    return () => { live = false }
  }, [s, on, from])
  return is
}
