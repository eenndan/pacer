// Right under the films (SRV-43): the one thing to try at the corner that is shown, as the quicker lap does it, and the press that puts it on the card.
// Of the corner that was chosen, else the one the films play by themselves, else the one that costs the most. What plays by itself has its figure on the
// film, and that may be of the corner with the way to it: a second one here was taken for the same (SRV-73).
import { DeltaPill } from '../kit/marks'
import { nameIn } from './names'
import { PickCorner, sides } from './PickCorner'
import { type Studio, useStudio } from './store'
import { lostAt, startAt, tryAt } from './toTry'
import { partLevel } from './types'
import { heldCorner } from './walk'
import './TryIt.css'

export default function TryIt({ st }: { st: Studio }) {
  const answer = useStudio(st, (s) => s.answer), slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), holds = useStudio(st, (s) => s.holds), who = sides(slots, focus)
  if (!answer || !who || answer.laps.length !== slots.length) return null
  const own = slots[who.own]!, vs = slots[who.vs]!
  // Another class or another weather is another way to drive the corner. What a recording was driven in and with nobody said yet.
  if (!own.local && !vs.local && (own.post.vehicleClass !== vs.post.vehicleClass || own.post.conditions !== vs.post.conditions)) return null
  const held = part ?? (holds && heldCorner(answer, holds)), c = held === null ? startAt(answer, who.own, who.vs)?.c : answer.corners.find((k) => k.part === held), ms = c ? lostAt(answer, c, who.own, who.vs) : null
  if (!c || ms === null) return null
  const says = tryAt(answer, c, who.own, who.vs), name = nameIn(slots, vs, own).replace(/^Your/, 'your').replace(/^You$/, 'your other lap')
  return (
    <section class="ti" aria-label={`To try in C${c.n}`}>
      <header><h2>{says ? 'Try in' : 'In'} C{c.n}</h2><span>{says ? `as ${name} does` : `against ${name}`}</span>{holds && part === null ? null : <DeltaPill s={ms / 1000} level={partLevel(answer.parts[c.part]!, who.own, who.vs) / 1000} size="m" />}</header>
      <p>{says || 'No one thing stands out here. Watch both films.'}</p>
      <PickCorner st={st} corner={c} main />
    </section>
  )
}
