// A lap's telemetry, folded (WEB-332): its line and its speed, small, with the lap going along both; a press opens all of it. It goes with the
// picture above; before that has ever moved, by itself, twice round.
import { useEffect, useMemo, useRef } from 'preact/hooks'
import { U, kmh } from '../app/format'
import { Icon } from '../kit/Icon'
import { TrackArt, placeOf } from '../kit/TrackArt'
import { reducedMotion } from '../kit/theme'
import type { LapTrace } from './contracts'
import { type Cursor, onSeen, write } from './lapCursor'
import './lapPeek.css'
import { atFraction } from './maths'

const W = 84, H = 64, FAST = 4, ROUNDS = 2
export function LapPeek(props: { trace: LapTrace; cursor: Cursor; onOpen: () => void }) {
  const { trace, cursor } = props, box = useRef<HTMLButtonElement>(null), dot = useRef<HTMLElement>(null), line = useRef<HTMLElement>(null), said = useRef<HTMLElement>(null)
  const { px, py } = useMemo(() => { const at = placeOf({ line: trace, bare: true, width: 3 }, W, H); return { px: [...at.px], py: [...at.py] } }, [trace])
  const d = useMemo(() => {
    const { speed, minSpeed: lo, maxSpeed: hi } = trace, n = speed.length - 1
    return speed.map((v, i) => `${i ? 'L' : 'M'}${((300 * i) / n).toFixed(1)} ${(47 - (44 * (v - lo)) / Math.max(1, hi - lo)).toFixed(1)}`).join('')
  }, [trace])
  useEffect(() => {
    const T = trace.t[trace.t.length - 1]!
    const put = (f: number) => {
      dot.current!.style.transform = `translate(${atFraction(px, f)}px, ${atFraction(py, f)}px)`
      line.current!.style.left = `${100 * f}%`
      write(said.current, kmh(atFraction(trace.speed, f)))
    }
    put(cursor.at)
    let raf = 0, led = cursor.at > 0, was = 0, gone = 0
    const step = (now: number) => {
      if (led || gone >= ROUNDS) { raf = 0; if (!led) put(0); return }
      if (was) gone += (Math.min(100, now - was) / 1000) * (FAST / T)
      was = now
      put(gone % 1)
      raf = requestAnimationFrame(step)
    }
    const off = cursor.on(() => { led = true }), away = onSeen(cursor, box.current!, put)
    const seen = new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); was = 0; if (e!.isIntersecting && !led && !reducedMotion()) raf = requestAnimationFrame(step) })
    seen.observe(box.current!)
    return () => { off(); away(); seen.disconnect(); cancelAnimationFrame(raf) }
  }, [trace, cursor])
  return (
    <button ref={box} type="button" class="lpk" aria-expanded={false} aria-label="Open the telemetry" onClick={props.onOpen}>
      <span class="lpk-map"><TrackArt line={trace} bare width={3} /><i ref={dot} /></span>
      <span class="lpk-speed" aria-hidden="true"><span><b ref={said} /> {U.speed}</span><span class="lpk-plot"><svg viewBox="0 0 300 48" preserveAspectRatio="none"><path class="area" d={`${d}V48H0Z`} /><path d={d} /></svg><i ref={line} /></span></span>
      <Icon name="caret-down" size={20} />
    </button>
  )
}
