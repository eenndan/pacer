// The inside of the corner that is chosen (WEB-335), a chunk of its own: who brakes longer where both begin at one place, and which third of the corner the time
// goes in. The three add up to the corner's figure above them. Where GPS can't tell thirds there is no bar.
import { U } from '../app/format'
import { nameIn } from './names'
import { type Studio, useStudio } from './store'
import { type CornerCard, partLevel } from './types'
import { hundredths, insideOf, longerM, told } from './within'
import './Inside.css'

const NAMES = ['Entry', 'Apex', 'Exit'] as const
const said = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${(Math.abs(v) / 100).toFixed(2)}`

export default function Inside({ st, corner: c }: { st: Studio; corner: CornerCard }) {
  const answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), slots = useStudio(st, (s) => s.slots)
  if (!answer || !focus || !slots[focus] || !answer.corners.includes(c)) return null
  const longer = longerM(answer, c, focus), p = answer.parts[c.part]!, ms = p.ms[focus]! - p.ms[0]!, by = Math.abs(ms) >= partLevel(p, 0, focus) && longer > 0 === ms > 0 ? 0 : longer /* the line above has said it, as what the quicker one does */, own = by > 0 ? focus : 0, who = nameIn(slots, slots[own]!), x = insideOf(answer, c, focus), of = x && hundredths(x.ms), lit = x ? told(x) : []
  return (<>
    {by ? <p class="cs-longer"><b class="cs-who"><i class="cs-dot" data-slot={own} aria-hidden="true">{own + 1}</i>{who}</b> {who === 'You' ? 'are' : 'is'} on the brakes <b class="tnum">~{Math.round(Math.abs(by) * U.m)} {U.dist}</b> longer.</p> : null}
    {x && of ? <div class="cs-in" role="img" aria-label={`By thirds of the corner: ${of.map((v, i) => `${NAMES[i]} ${said(v)} s${lit.includes(i) ? '' : ', level'}`).join('; ')}`}>
      {of.map((v, i) => <span key={i} data-is={!lit.includes(i) ? 'level' : v > 0 ? 'loss' : 'gain'}><i /><b>{NAMES[i]}</b><em class="tnum">{said(v)}</em></span>)}
    </div> : null}
  </>)
}
