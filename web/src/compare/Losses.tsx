// What is said of the laps first (WEB-212): how far apart they are, and where it went, in a sentence or two. The list under it is a chunk of its own
// (LossList.tsx, WEB-333). The gap is that of the two laps on the page, by "Usual" too (SRV-69): only the sentence is then of the driver's clean laps (mostly.ts).
import type { ComponentChildren } from 'preact'
import { useMemo } from 'preact/hooks'
import { clockLevel, isLevel, lapLevel, slotLevel } from './level'
import { Icon } from '../kit/Icon'
import { Later } from '../social/ui'
import { isSample } from '../world/poster'
import { mineBy, nameIn, nameOf } from './names'
import { GoesBy } from './GoesBy'
import { headSays } from './walk'
import { type Studio, useStudio } from './store'
import { roadUnsure, shapeOf } from '../social/layouts'
import { to } from '../social/routes'
import './Losses.css'

const usual = () => import('./Usual')

/** One or two sentences, from the figures the page prints. `children`: what holds still under the gap, which is known at once: all that is said below it comes in later, and is said anew once
 *  films are read (SRV-83). */
export function Headline(props: { st: Studio; children?: ComponentChildren }) {
  const { st } = props, answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), matching = useStudio(st, (s) => s.matching), slots = useStudio(st, (s) => s.slots), mostly = useStudio(st, (s) => (s.by === 'usual' ? s.usual : null))
  const [one, two] = [slots[0]?.post.trace, focus ? slots[focus]?.post.trace : undefined], unsure = useMemo(() => !!one && !!two && roadUnsure(shapeOf(one), shapeOf(two)), [one, two])
  if (!focus || !slots[focus]) return null
  const mine = slots[focus]!, own = mine.post, ref = slots[0]!.post, name = nameIn(slots, mine), other = nameIn(slots, slots[0]!, mine), d = own.lapTimeS - ref.lapTimeS, limit = answer ? Math.max(clockLevel(own, ref), slotLevel(answer, 0, focus)) : lapLevel(own, ref), level = isLevel(d, limit)
  const apart = [own.vehicleClass !== ref.vehicleClass && !slots.some((x) => x.local) ? `${own.vehicleClass} v ${ref.vehicleClass}` : null, own.conditions !== ref.conditions ? `${own.conditions} v ${ref.conditions}` : null].filter(Boolean)
  const line = answer ? headSays(answer, { names: slots.map((x) => nameIn(slots, x, mine).replace(/^Your other/, 'your other')), focus }).replace(/(\d) (?=(?:s|m|km\/h|mph)\b)/g, '$1\u00a0') : null   // a figure keeps its unit on its line
  return (
    <header class="cs-head">
      {slots.length > 2 ? <div class="k-chips cs-whose" role="group" aria-label="Whose losses">{slots.map((x, i) => (i ? <button key={x.key} type="button" class="k-chip" aria-pressed={i === focus} aria-label={[nameOf(x.post), mineBy(slots, x)].filter(Boolean).join(', ')} onClick={() => st.look(i)}><i class="cs-dot" data-slot={i}>{i + 1}</i>{x.local ? nameIn(slots, x) : [nameIn(slots, x).split(' ')[0], mineBy(slots, x)].filter(Boolean).join(', ')}</button> : null))}</div> : null}
      <div class="cs-gap" data-is={level ? 'level' : d < 0 ? 'gain' : 'loss'}><b class="tnum">{d < 0 ? '−' : '+'}{Math.abs(d).toFixed(3)}</b><span>{level ? <>Too close to tell{/* one line: a second one, in large letters, pushed "Post comparison" down */}<small>GPS: ±{limit.toFixed(2)}&nbsp;s</small></> : <>{name} {d < 0 ? 'ahead of' : 'behind'} {other.replace(/^You/, 'you')}</>}</span><button type="button" class="k-icon-btn cs-turn" aria-label={`Make ${name} the reference`} onClick={() => st.refer(focus)}><Icon name="swap" size={20} /></button></div>
      {props.children}
      {mostly || line === '' ? null : <p class="cs-say">{line ?? <span class="k-skel" />}</p>}
      <Later load={usual} with={{ st }} quiet />
      <p class="cs-apart">{slots.some((x) => x.local || x.post.source) || !ref.track.id ? <b class="cs-where"><Icon name="map-pin" size={16} />{ref.track.name}</b> : <a class="cs-where" href={to.track(ref.track.id)}><Icon name="map-pin" size={16} />{ref.track.name}</a>}{apart.map((x) => <span key={x}>{x}</span>)}{isSample(ref) ? <span class="k-chip tag">Sample</span> : null}</p>
      <GoesBy laps={answer?.laps} i={focus} matching={matching} />
      {unsure && !answer?.laps[focus]?.filmed ? <p class="k-meta">GPS drifted here: the two lines part in places, on one road.</p> : null}
      {answer?.laps[focus] && !answer.laps[focus]!.real ? <p class="k-meta">Matched by distance, not by corner</p> : null}
    </header>
  )
}
