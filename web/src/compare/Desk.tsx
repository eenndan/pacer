// The corner one is at, in figures, beside the picture, the map and the curves (SRV-103, docs/walks/2026-12-29-desk-compare.md): it stood a screen further down, and 12 of 14 at a computer never had them together.
import { Icon } from '../kit/Icon'
import { Cells } from './CornerCards'
import Inside from './Inside'
import { litCorner, nextCorner } from './lit'
import { cornerOn } from './walk'
import { type Studio, useStudio } from './store'

/** Of the corner that what to try over it names (lit.ts). */
export function DeskCorner({ st }: { st: Studio }) {
  const answer = useStudio(st, (s) => s.answer), slots = useStudio(st, (s) => s.slots), c = useStudio(st, (s) => (s.answer ? litCorner(s.answer, s, cornerOn(st)) : null))
  if (!answer || !c || answer.laps.length !== slots.length) return answer && !answer.corners.length ? null : <div class="cs-now wait" aria-busy="true" />
  return (
    <section class="cs-now" data-many={slots.length > 2 || undefined} aria-label={`C${c.n} in figures`}>
      <header><b>C{c.n}</b><span>{c.left ? 'Left' : 'Right'} {Math.round(Math.abs(c.turnDeg))}°</span>
        <button type="button" class="k-icon-btn" aria-label="Corner before" title="Corner before (Shift and ↑)" onClick={() => nextCorner(st, -1)}><Icon name="caret-left" size={18} /></button>
        <button type="button" class="k-icon-btn" aria-label="Next corner" title="Next corner (Shift and ↓)" onClick={() => nextCorner(st, 1)}><Icon name="caret-right" size={18} /></button></header>
      <Inside st={st} corner={c} />
      <Cells st={st} c={c} full={slots.length < 3} />
      <p class="cs-now-keys"><kbd>Space</kbd> play <kbd>⇧↓</kbd> next corner <kbd>⇧↑</kbd> back <kbd>?</kbd> all</p>
    </section>
  )
}
export default DeskCorner
