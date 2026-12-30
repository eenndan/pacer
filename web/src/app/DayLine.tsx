// SRV-103: a day that changed while one drove (rain, another road, the other way round): which laps the page is of, and one press to the others. What it does is leave laps out (SRV-100): it is kept, and ⌘Z takes it
// back. The sample has no file to be cut anew.
import type { Lap, Session } from '../contracts'
import { clockSays, daySays, lapsOf } from '../analysis/days'
import { store, useStore } from './store'

export function DayLine({ s, class: cls }: { s: Session; class: string }) {
  const demo = useStore((x) => !!x.demo), days = daySays(s), out = s.laps.filter((l) => l.hand)
  const count = (laps: readonly Lap[], yes: boolean) => (): void => void import('./rowMenu').then((m) => m.count(s, laps, yes)).catch((e) => { console.error(e); store.set({ error: "That didn't load. Try again." }) })
  return <>
    {cls === 'sc-out' ? null : clockSays(s).map((t) => <p key={t} class="db-weak db-gone">{t}</p>)}
    {days.map(({ says, others }) => <p key={says} class={`${cls} db-day-line`}>
      <span>{says}</span>
      {demo || others.length < 2 ? null : <button type="button" onClick={count(s.laps.filter((l) => l.valid && !others.includes(l.n)), false)}>Show {lapsOf(others)} instead</button>}
    </p>)}
    {out.length > 1 || (out.length && days.length) ? <p class={`${cls} db-day-line`}>
      <span>Without {lapsOf(out.map((l) => l.n))}, as you wanted.</span>
      <button type="button" onClick={count(out, true)}>Count {out.length > 1 ? 'them' : 'it'} again</button>
    </p> : null}
  </>
}
