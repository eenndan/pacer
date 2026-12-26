// What stands on a lap that begins at its action (WEB-329): the corner's name while the kart is there, and the way to the line until it has gone round.
import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { atFraction } from '../social/maths'
import type { Ticker } from '../social/watchHud'
import type { Begin } from './action'

const NAMED_S = 4.5, ROUND_S = 0.1
export function Begun(props: { tick: Ticker; t: readonly number[]; begin: Begin; says: string; onStart: () => void }) {
  const { tick, t, begin } = props, was = useRef(2), [is, show] = useState(2), set = (n: number) => show((was.current = n))   // 2: named · 1: the way back alone · 0: it has been round
  useEffect(() => {
    let there = false, low: number | null = null
    return tick.on((f) => {
      // Told of the line first where the film is slow to get to its place: that is not a lap gone round (WEB-349).
      if (!(there ||= f >= begin.f - 0.002)) return
      const s = atFraction(t, f)
      // Nor is one frame of before, told of late, when the film stands there already (SRV-87): it has to drive on from there.
      if (f < begin.f - 0.002) { low = low === null ? s : Math.min(low, s); if (was.current && s - low > ROUND_S) set(0); return }
      low = null
      const now = Math.min(was.current, s < begin.s + NAMED_S ? 2 : 1)
      if (now !== was.current) set(now)
    })
  }, [tick, begin])
  return is ? <p class="w-begun">{is > 1 ? <span class="w-at">{props.says}</span> : null}{begin.f ? <button type="button" aria-label="From the start" title="From the start (0)" onClick={() => { set(0); props.onStart() }}><Icon name="skip-back" fill size={14} /></button> : null}</p> : null
}
