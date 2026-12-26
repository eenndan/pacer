// What stands on a lap that begins at its action (WEB-329): the corner's name while the kart is there, and the way to the line until it has gone round.
import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { atFraction } from '../social/maths'
import type { Ticker } from '../social/watchHud'
import type { Begin } from './action'

const NAMED_S = 4.5
export function Begun(props: { tick: Ticker; t: readonly number[]; begin: Begin; says: string; onStart: () => void }) {
  const { tick, t, begin } = props, [is, set] = useState(2)   // 2: named · 1: the way back alone · 0: it has been round
  useEffect(() => {
    let was = 2, there = false
    return tick.on((f) => {
      // Told of the line first where the film is slow to get to its place: that is not a lap gone round (WEB-349).
      if (!(there ||= f >= begin.f - 0.002)) return
      // By the place, not once and for all: a slow film takes over from the drawn lap some seconds back, at the corner again (SRV-87).
      const now = !was || f < begin.f - 0.002 ? 0 : atFraction(t, f) < begin.s + NAMED_S ? 2 : 1
      if (now !== was) set((was = now))
    })
  }, [tick, begin])
  return is ? <p class="w-begun">{is > 1 ? <span class="w-at">{props.says}</span> : null}{begin.f ? <button type="button" aria-label="From the start" title="From the start (0)" onClick={props.onStart}><Icon name="skip-back" fill size={14} /></button> : null}</p> : null
}
