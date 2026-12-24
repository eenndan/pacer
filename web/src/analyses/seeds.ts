// The words of the sample drivers' comparisons (WEB-222). Every figure is read off the two laps as the page reads it (model.ts), so a
// sentence and the facts printed under it cannot disagree; what no figure shows is asked, not claimed.
import type { AnalysisNote } from '../community/types'
import { dice } from '../community/scenes'
import { differsAt, lossesOf, summary } from '../compare/say'
import type { LapPost } from '../social/contracts'
import { atFraction } from '../social/maths'
import { compared } from './compared'
import { LAP, REF, cornerFacts, inOrder, placeOf, titleOf } from './model'

const first = (p: LapPost) => p.author.name.split(' ')[0]!
export async function sampleWords(id: string, by: string, a: LapPost, b: LapPost): Promise<{ title: string; text: string; notes: AnalysisNote[] }> {
  const { cmp } = await compared(a, b), d = dice(`words ${id}`), { lose, gain } = lossesOf(cmp, LAP, REF), ref = cmp.laps[REF]!.lap
  // Their own lap, as a rule; the user's is told to the user.
  const own = by === a.author.id, me = own ? 'I' : 'You', them = own ? first(b) : 'I', does = (v: string) => (them === 'I' ? v : `${v}s`)
  const picked = [...lose.filter((l) => l.corner).slice(0, 3), ...gain.filter((l) => l.corner).slice(0, 1)]
  const notes = picked.map((l, k): AnalysisNote => {
    const c = cmp.corners.find((x) => x.part === l.part)!, f = cornerFacts(cmp, c), says = (w: string) => f.find((x) => x.what === w)!.says.replace(' slower', '').replace(' quicker', '').replace(' earlier', ''), diff = differsAt(cmp, c, LAP, REF)
    const text = l.lossMs < 0 ? d.pick([`One for ${own ? 'me' : 'you'} at last. ${me} ${own ? 'am' : 'are'} quicker here, and only here do I want to change nothing.`, `This one is fine. Leave it alone.`, `And here it is the other way round.`])
      : diff.brakeM > 0 ? d.pick([`${me} brake ${says('Brakes')} before ${them === 'I' ? 'me' : them}. Watch both karts when the first one slows.`, `Look at the gap as we get here: ${own ? 'I am' : 'you are'} on the brakes ${says('Brakes')} earlier.`])
      : diff.min < 0 ? d.pick([`Same place to brake, but ${them} ${does('carry').replace('carrys', 'carries')} ${says('Slowest')} more at the slowest point.`, `${says('Slowest')} between us in the middle of the corner. Is it the line, or am I just not letting it roll?`])
      : diff.exit < 0 ? d.pick([`Level in the middle. On the way out ${them} ${them === 'I' ? 'am' : 'is'} ${says('Exit')} quicker.`, `Watch the exit: ${says('Exit')} between the two karts.`])
      : d.pick(['The time goes here and none of the figures says why. What do you see?', 'Is it the line? The brakes and the speeds are the same.'])
    const at = c.apex, x = Math.round(atFraction(ref.x, at) * 10) / 10, y = Math.round(atFraction(ref.y, at) * 10) / 10
    return { id: `${id}-${k}`, ...placeOf(cmp, [c.enter, c.exit]), text, ...(k === 0 ? { mark: { shape: 'ring' as const, x, y } } : {}) }
  })
  return { title: titleOf(cmp, b.track.name), text: summary(cmp, { names: [b.author.name, a.author.name], focus: LAP, ref: REF, alike: a.conditions === b.conditions && a.vehicleClass === b.vehicleClass }).join(' '), notes: inOrder(notes) }
}
