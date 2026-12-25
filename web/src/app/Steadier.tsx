// SRV-35: the switch of the steadier times, at the foot of the laps of a recording whose GPS wanders (analysis/wander.ts), and there alone: on clean GPS they
// are no better than the measured ones. Off until it is asked for, and kept with the recording. On, the page shows a view of the Session (analysis/steadyLaps.ts)
// and leaves out all that goes by the measured times. The passes come from the sectors worker, once the page is idle.
import { useEffect, useState } from 'preact/hooks'
import { quickerFound, steadyLaps, type SteadyLaps } from '../analysis/steadyLaps'
import { wanderLevel } from '../analysis/wander'
import type { Session } from '../contracts'
import { saveSteadier, storedSteadier } from '../store/sessions'
import { secs } from './asGood'
import { about, lapTime } from './format'
import { store, useStore } from './store'

/** The last one made: on, off and on again is the same view. */
let made: { by: object; is: SteadyLaps | null } | null = null
const viewOf = (s: Session): SteadyLaps | null => {
  if (!s.steady) return null
  if (made?.by !== s.steady) made = { by: s.steady, is: steadyLaps(s) }
  return made.is
}
function show(s: Session, on: boolean): void {
  const st = store.get(), view = on ? viewOf(s)?.view ?? null : null, to = view ?? s
  if (st.session !== s || (st.view ?? null) === view) return
  const n = to.laps.some((l) => l.n === st.selectedLapN && l.valid) ? st.selectedLapN : to.summary.fastestN
  store.set({ view, selectedLapN: n, refLapN: null, cross: false, at: null, lapOrder: undefined })
}
const keep = (s: Session): void => { const { demo, files } = store.get(); if (!demo) void saveSteadier(s, files).catch((e) => console.warn('[steadier] not saved:', e)) }

export function Steadier({ session: s }: { session: Session }) {
  const late = useStore((x) => x.late), on = useStore((x) => !!x.view), [, again] = useState(0), poor = wanderLevel(s) > 0
  useEffect(() => {
    if (!poor || !s.stats?.trust) return   // the late message puts figures on the laps: not before
    let live = true
    const ready = async (): Promise<void> => {
      if (s.steadier === undefined && !store.get().demo) s.steadier = (await storedSteadier(s, store.get().files)) || undefined
      if (s.steady === undefined) {
        const is = await (await import('./Sectors')).steadied(s)
        if (is === undefined || store.get().session !== s) return
        s.steady = is
        keep(s)
        if (is && !store.get().demo) await import('../store/pbs').then((m) => m.updateOpen(s)).catch((e) => console.warn('[pb] not brought up to date:', e))
        if (store.get().session !== s) return
        store.set({ late: (store.get().late ?? 0) + 1 })   // how far GPS wanders is known better now
      }
      if (!live) return
      if (s.steadier) show(s, true)
      again((n) => n + 1)
    }
    const at = (window.requestIdleCallback ?? setTimeout)(() => void ready().catch((e) => console.warn('[steadier]', e)), { timeout: 4000 } as IdleRequestOptions & number)
    return () => { live = false; (window.cancelIdleCallback ?? clearTimeout)(at) }
  }, [s, s.laps, late === undefined, poor])

  const is = poor ? viewOf(s) : null
  if (!is) return null
  const { found } = is, quick = quickerFound(is)
  return (
    <div class="steadier">
      <button type="button" class="switch" role="switch" aria-checked={on} aria-describedby="steadier-why" onClick={() => { s.steadier = !on; show(s, !on); keep(s) }}><span>Steadier times</span><i /></button>
      <p id="steadier-why">{on
        ? <>Estimated without the drift of GPS, good to about {is.withinS.toFixed(is.view.estimate)} s{found.size ? `; ${found.size} ${found.size > 1 ? 'laps' : 'lap'} GPS had missed ${found.size > 1 ? 'are' : 'is'} found, less surely` : ''}{quick ? `. Lap ${quick.label ?? quick.n}, about ${about(lapTime(quick.timeS), is.view.estimate)}, may be your quickest` : ''}. Sectors, corners, gaps, comparing and sharing go by the measured times: switch this off for them.</>
        : <>GPS drifted here and cannot tell laps under {secs(wanderLevel(s))} s apart. This estimates the times without the drift{found.size ? ` and finds ${found.size} ${found.size > 1 ? 'laps' : 'lap'} it missed` : ''}.</>}</p>
    </div>
  )
}
