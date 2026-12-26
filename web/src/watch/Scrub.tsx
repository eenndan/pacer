// The line at the picture's foot (WEB-214): where the lap is, a tick at each corner, and what is there under the finger.
import { inWords } from '../kit/inWords'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { U, kmh, metres } from '../app/format'
import type { LapTrace } from '../social/contracts'
import { cornerAt } from '../social/CornersLater'
import type { Corner } from '../social/learn'
import { atFraction } from '../social/maths'
import { type Rival, type Ticker, saidAt } from '../social/watchHud'
import './Scrub.css'

export function Scrub(props: { tick: Ticker; lap: LapTrace; rival: Rival; corners: readonly Corner[]; pins: readonly number[]; onSeek: (f: number) => void }) {
  const { tick, corners } = props
  const fill = useRef<HTMLElement>(null), thumb = useRef<HTMLElement>(null), bubble = useRef<HTMLSpanElement>(null), range = useRef<HTMLInputElement>(null)
  const [held, hold] = useState(false), scrubbing = useRef(false), now = useRef(props)
  scrubbing.current = held
  now.current = props
  useLayoutEffect(() => {
    let told = 0
    return tick.on((f) => {
      fill.current!.style.transform = `scaleX(${f})`
      thumb.current!.style.transform = `translateX(${100 * f}%)`
      const t = performance.now()
      if (t - told < 200 && f > 0 && !scrubbing.current) return   // for a screen reader; not at each frame
      told = t
      const { lap, rival, corners } = now.current
      range.current!.value = String(Math.round(1000 * f))
      inWords(range.current, saidAt(lap, rival, f))
      const c = cornerAt(corners, f, lap.lengthM)
      bubble.current!.style.transform = `translateX(${-100 * f}%)`   // never out of the picture
      bubble.current!.textContent = `${c ? `C${c.n}` : metres(f * lap.lengthM)} · ${kmh(atFraction(lap.speed, f))} ${U.speed}`
    })
  }, [tick])
  return (
    <div class={held ? 'w-scrub held' : 'w-scrub'}>
      <div class="w-line"><i ref={fill} /></div>
      {corners.map((c) => <i key={c.n} class="w-tick" style={{ left: `${100 * c.apex}%` }} />)}
      {props.pins.map((f, i) => <i key={i} class="w-pin" style={{ left: `${100 * f}%` }} />)}
      <div class="w-run"><i ref={thumb}><b class="w-knob" /><span ref={bubble} class="w-bubble" /></i></div>
      <input ref={range} type="range" min={0} max={1000} step={1} aria-label="Position on the lap" onInput={(e) => props.onSeek(Number(e.currentTarget.value) / 1000)}
        onPointerDown={() => hold(true)} onPointerUp={() => hold(false)} onPointerCancel={() => hold(false)} onBlur={() => hold(false)} />
    </div>
  )
}
