// WEB-210: where in a corner the time goes (coaching_panel.PhaseBar): the window's three thirds, each the median over the laps against the best
// lap, as wide as it is large. Three medians: they need not add up to the row's loss, so no sum is shown, and the debrief says
// under it what it is held against: the row's loss may be against the second-quickest pass (a best lap that was a one-off), and a phone has no hover.

import { pyFixed } from '../analysis/ideal'
import type { Session } from '../contracts'

export type Phases = [entry: number, apex: number, exit: number]
/** Session.phase_report's triple for a corner; null before the late message, or where no lap was matched there. */
export const phasesOf = (s: Session, cid: number): Phases | null => {
  const k = s.stats?.corners.findIndex((r) => r.n === cid) ?? -1
  return (k < 0 ? null : s.stats?.cellTip?.crn?.[k]?.[5]) ?? null
}
const NAMES = ['Entry', 'Apex', 'Exit'] as const
/** Two decimals, signed by what is printed: "0.00" has no side. */
const signed = (v: number): [string, '' | 'loss' | 'gain'] => {
  const t = pyFixed(Math.abs(v), 2)
  return t === '0.00' ? [t, ''] : v > 0 ? [`+${t}`, 'loss'] : [`−${t}`, 'gain']
}
export function PhaseBar({ of, said }: { of: Phases; said?: boolean }) {
  const all = of.reduce((a, v) => a + Math.abs(v), 0), most = Math.max(...of)
  return (<>
    <div class="phase" role="img" title="Your typical pass against your best lap's, by thirds of the corner. The middle value of your clean laps."
      aria-label={`Against your best lap: ${of.map((v, i) => `${NAMES[i]} ${signed(v)[0]} s`).join(', ')}`}>
      {of.map((v, i) => {
        const [text, cls] = signed(v)
        return (
          <span key={i} class={`${cls}${v === most && cls === 'loss' ? ' most' : ''}`} style={{ flexGrow: all ? 0.35 + Math.abs(v) / all : 1 }}>
            <i /><b>{NAMES[i]}</b> <em>{text}</em>
          </span>
        )
      })}
    </div>
    {said ? <p class="phase-of" aria-hidden="true">Your usual pass against your best lap, third by third</p> : null}
  </>)
}
