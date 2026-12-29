// The corner one is at, in figures, beside the picture, the map and the curves (SRV-103, docs/walks/2026-12-29-desk-compare.md): it stood a screen further down, and 12 of 14 at a computer never had them together.
import { Icon } from '../kit/Icon'
import { Cells } from './CornerCards'
import Inside from './Inside'
import { sides } from './names'
import { type Studio, useStudio } from './store'
import { beginAt } from './toTry'
import { heldCorner } from './walk'
import './Desk.css'

/** The corner that was chosen, else the one that plays, else the one that costs the most: as what to try has it, which stands over it. */
export function DeskCorner({ st }: { st: Studio }) {
  const answer = useStudio(st, (s) => s.answer), slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), holds = useStudio(st, (s) => s.holds), who = sides(slots, focus)
  if (!answer || !answer.corners.length || answer.laps.length !== slots.length) return <div class="cs-now wait" aria-busy="true" />
  const at = part ?? (holds ? heldCorner(answer, holds) : null), c = answer.corners.filter((k) => at !== null && k.part <= at).at(-1) ?? (who ? beginAt(answer, who.own, who.vs)?.c : undefined) ?? answer.corners[0]!
  return (
    <section class="cs-now" aria-label={`C${c.n} in figures`}>
      <header><b>C{c.n}</b><span>{c.left ? 'Left' : 'Right'} {Math.round(Math.abs(c.turnDeg))}°</span>
        <button type="button" class="k-icon-btn" aria-label="Corner before" title="Corner before (Shift and ↑)" onClick={() => st.corner(-1)}><Icon name="caret-left" size={18} /></button>
        <button type="button" class="k-icon-btn" aria-label="Next corner" title="Next corner (Shift and ↓)" onClick={() => st.corner(1)}><Icon name="caret-right" size={18} /></button></header>
      <Inside st={st} corner={c} />
      <Cells st={st} c={c} full={slots.length < 3} />
      <p class="cs-now-keys"><kbd>Space</kbd> play <kbd>⇧↓</kbd> next corner <kbd>⇧↑</kbd> back <kbd>?</kbd> more keys</p>
    </section>
  )
}
export default DeskCorner
