// The speed over the lap, under the picture (WEB-214): where the whole of it is shown there is room for it. A press on it goes there.
import { scrubs } from '../kit/scrub'
import { useLayoutEffect, useRef } from 'preact/hooks'
import type { LapTrace } from '../social/contracts'
import type { Corner } from '../social/learn'
import { RIBBON, type Rival, type Ticker, ribbon } from '../social/watchHud'
import { Canvas } from '../social/plot'
import './Panel.css'

export function Panel(props: { tick: Ticker; lap: LapTrace; rival: Rival; corners: readonly Corner[]; onSeek: (f: number) => void }) {
  const run = useRef<HTMLElement>(null)
  useLayoutEffect(() => props.tick.on((f) => { run.current!.style.transform = `translateX(${100 * f}%)` }), [props.tick])
  const seek = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    props.onSeek(Math.min(1, Math.max(0, (e.clientX - r.left - RIBBON.l) / (r.width - RIBBON.l - RIBBON.r))))
  }
  return (
    <div class="w-panel" {...scrubs(seek)}>
      <Canvas class="w-ribbon" label="Speed over the lap" deps={[props.lap, props.rival, props.corners]} draw={(c, s) => ribbon(c, s, props.lap, props.rival, props.corners)} />
      <span class="w-panel-run"><i ref={run} /></span>
    </div>
  )
}
