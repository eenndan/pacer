// Where it went, in the headline: a sentence or two from the figures the page prints. Apart from Losses.tsx, which the page has from the start.
import { nameIn } from './names'
import { tryable } from './PickCorner'
import { type Studio, useStudio } from './store'
import { answerAt } from './toTry'
import { headSays } from './walk'

export default function Said({ st }: { st: Studio }) {
  const answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), slots = useStudio(st, (s) => s.slots), mine = slots[focus]
  if (!answer || answer.laps.length !== slots.length || !focus || !mine) return <p class="cs-say"><span class="k-skel" /></p>
  const where = answerAt(answer, focus, 0, nameIn(slots, slots[0]!, mine).replace(/^Your/, 'your').replace(/^You$/, 'you'), nameIn(slots, mine))
  // Said once: with a lap of one's own it stands under the films (TryIt.tsx).
  const line = where ? (tryable(slots, focus) ? '' : `${where.head}. ${where.says}`) : headSays(answer, { names: slots.map((x) => nameIn(slots, x, mine).replace(/^Your other/, 'your other')), focus })
  return line ? <p class="cs-say">{line.replace(/(\d) (?=(?:s|m|km\/h|mph)\b)/g, '$1\u00a0')}</p> : null   // a figure keeps its unit on its line
}
