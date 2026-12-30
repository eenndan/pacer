// The laps driven against each other (WEB-212): all leave the line together, and each is where its own clock says. The map draws the dots;
// this is the ladder over it and how it ended. Nothing here is a measurement of its own: it is the laps' clocks read at one time.
import { useRef } from 'preact/hooks'
import { gap, lapTime, hundredths } from '../app/format'
import { Icon } from '../kit/Icon'
import { atFraction } from '../social/maths'
import { nameIn } from './names'
import { TOGETHER_S, decidedIn, raceAt } from './race'
import { type Studio, useCursor, useStudio } from './store'
import './RaceLadder.css'

const ROW = 40
export function RaceLadder(props: { st: Studio; below?: boolean }) {
  const { st } = props, slots = useStudio(st, (s) => s.slots), rate = useStudio(st, (s) => s.rate), playing = useStudio(st, (s) => s.playing), answer = useStudio(st, (s) => s.answer)
  const box = useRef<HTMLOListElement>(null), end = useRef<HTMLDivElement>(null)
  useCursor(st, () => {
    const { laps, at } = st, over = at >= 0.9995, runs = raceAt(laps.map((lap) => ({ lap, warp: [], real: true })), over ? Infinity : atFraction(laps[0]!.t, at), 0, answer?.asks)
    runs.forEach((r, k) => {
      const li = box.current?.children[r.slot] as HTMLElement | undefined
      if (!li) return
      li.style.transform = `translateY(${k * ROW}px)`
      li.classList.toggle('first', !k)
      li.querySelector('.g')!.textContent = !over && (runs[1]?.gapS ?? 1) < TOGETHER_S && r.gapS < TOGETHER_S ? 'Together' : !k ? (over ? 'Home' : 'Leads') : gap(r.gapS)
    })
    end.current!.hidden = st.at < 0.999
  }, [slots])
  const order = slots.map((x, i) => ({ x, i })).sort((a, b) => a.x.post.lapTimeS - b.x.post.lapTimeS)
  const where = answer ? decidedIn(answer) : null, first = order[0] ? nameIn(slots, order[0].x, slots[st.s.focus]) : ''
  return (
    <div class={`cs-race ${props.below ? 'below' : ''}`} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
      <ol ref={box} class="cs-ladder" style={{ height: `${slots.length * ROW}px` }}>
        {slots.map((x, i) => <li key={x.key}><i class="cs-dot" data-slot={i}>{i + 1}</i><b>{nameIn(slots, x, slots[st.s.focus])}</b><span class="g tnum" /></li>)}
      </ol>
      <div class="cs-race-rate" role="group" aria-label="Race speed">{[1, 2, 4].map((r) => <button key={r} type="button" aria-pressed={rate === r} onClick={() => st.set({ rate: r })}>{r}×</button>)}</div>
      <div ref={end} class="cs-race-end" hidden>
        <p class="k-head">{first} {first === 'You' ? 'win' : 'wins'}</p>
        {order.map(({ x, i }, k) => <p key={x.key} class="tnum"><i class="cs-dot" data-slot={i}>{i + 1}</i><span>{nameIn(slots, x, slots[st.s.focus])}</span><b>{k ? gap(x.post.lapTimeS - order[0]!.x.post.lapTimeS) : lapTime(x.post.lapTimeS)}</b></p>)}
        {where ? <p class="k-meta">Decided at {answer!.parts[where.part]!.name}: {hundredths(where.gainMs)} s</p> : null}
        <button type="button" class="k-btn small" onClick={() => { st.seek(0); if (!playing) st.toggle() }}><Icon name="arrow-counter-clockwise" size={18} />Again</button>
      </div>
    </div>
  )
}
export default RaceLadder
