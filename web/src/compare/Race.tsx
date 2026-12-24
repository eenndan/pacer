// The laps driven against each other (WEB-212): all leave the line together, and each is where its own clock says. The map draws the dots;
// this is the ladder over it and how it ended. Nothing here is a measurement of its own: it is the laps' clocks read at one time.
import { useRef } from 'preact/hooks'
import { gap, lapTime } from '../app/format'
import { Icon } from '../kit/Icon'
import { atFraction } from '../social/maths'
import { nameOf } from './CompareStage'
import { type Studio, useCursor, useStudio } from './store'
import './Race.css'

/** Nearer than this on the clock, they drive together (analysis/race.ts RACE_TIE_S). */
export const TOGETHER_S = 0.1
export interface Run { slot: number; at: number; gapS: number }
/** The order at the cursor: who is furthest, and how long ago each of the others' leader was where they are now. */
export function runOf(st: Studio, at = st.at): Run[] {
  const { laps } = st, T = atFraction(laps[0]!.t, at), runs = laps.map((_, slot) => ({ slot, at: st.placeOf(slot, at) })), lead = runs.reduce((a, b) => (b.at > a.at ? b : a)), clock = laps[lead.slot]!.t
  const over = at >= 1
  return runs.map((r) => ({ ...r, gapS: over ? laps[r.slot]!.t.at(-1)! - Math.min(...laps.map((l) => l.t.at(-1)!)) : Math.max(0, T - atFraction(clock, r.at)) })).sort((a, b) => a.gapS - b.gapS || b.at - a.at || a.slot - b.slot)
}
const ROW = 40
export function RaceLadder(props: { st: Studio }) {
  const { st } = props, slots = useStudio(st, (s) => s.slots), rate = useStudio(st, (s) => s.rate), playing = useStudio(st, (s) => s.playing), answer = useStudio(st, (s) => s.answer)
  const box = useRef<HTMLOListElement>(null), end = useRef<HTMLDivElement>(null)
  useCursor(st, () => {
    const runs = runOf(st)
    runs.forEach((r, k) => {
      const li = box.current?.children[r.slot] as HTMLElement | undefined
      if (!li) return
      li.style.transform = `translateY(${k * ROW}px)`
      li.classList.toggle('first', !k)
      li.querySelector('.g')!.textContent = !k ? 'Leads' : r.gapS < TOGETHER_S ? 'Together' : gap(r.gapS)
    })
    end.current!.hidden = st.at < 0.999
  }, [slots])
  const order = slots.map((x, i) => ({ x, i })).sort((a, b) => a.x.post.lapTimeS - b.x.post.lapTimeS), last = order[order.length - 1]!
  // Where most of the time between the first and the last went.
  const where = answer?.parts.reduce<{ name: string; ms: number } | null>((best, p) => { const ms = p.ms[last.i]! - p.ms[order[0]!.i]!; return ms > (best?.ms ?? 0) ? { name: p.name, ms } : best }, null)
  return (
    <div class="cs-race" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
      <ol ref={box} class="cs-ladder" style={{ height: `${slots.length * ROW}px` }}>
        {slots.map((x, i) => <li key={x.key}><i class="cs-dot" data-slot={i}>{i + 1}</i><b>{nameOf(x.post)}</b><span class="g tnum" /></li>)}
      </ol>
      <div class="cs-race-rate" role="group" aria-label="Race speed">{[1, 2, 4].map((r) => <button key={r} type="button" aria-pressed={rate === r} onClick={() => st.set({ rate: r })}>{r}×</button>)}</div>
      <div ref={end} class="cs-race-end" hidden>
        <p class="k-head">{nameOf(order[0]!.x.post)} {order[0]!.x.post.mine ? 'win' : 'wins'}</p>
        {order.map(({ x, i }, k) => <p key={x.key} class="tnum"><i class="cs-dot" data-slot={i}>{i + 1}</i><span>{nameOf(x.post)}</span><b>{k ? gap(x.post.lapTimeS - order[0]!.x.post.lapTimeS) : lapTime(x.post.lapTimeS)}</b></p>)}
        {where && where.ms >= 70 ? <p class="k-meta">Decided most at {where.name}: {(where.ms / 1000).toFixed(2)} s</p> : null}
        <button type="button" class="k-btn small" onClick={() => { st.seek(0); if (!playing) st.toggle() }}><Icon name="arrow-counter-clockwise" size={18} />Again</button>
      </div>
    </div>
  )
}
