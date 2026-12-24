// Where the time goes (WEB-212), the page's first answer: the parts of the lap by what the focus lap loses there. A tap is the product:
// both videos go to the corner and loop, and every chart and map goes with them.
import { useMemo, useState } from 'preact/hooks'
import { U, kmh } from '../app/format'
import { Icon } from '../kit/Icon'
import { DeltaPill } from '../kit/marks'
import { BRAKE_M, comparedOf, takeaway } from '../social/learn'
import { atFraction } from '../social/maths'
import { deltaOf } from './chartDraw'
import { nameOf } from './CompareStage'
import { type Studio, useStudio } from './store'
import { type CompareAnswer, LEVEL_MS, LEVEL_S } from './types'
import './Losses.css'

/** m/s: what a kart's speed at the onset lets a 10 Hz GPS say about a brake point. */
const brakeLimit = (entry: number): number => Math.max(BRAKE_M, 0.15 * entry)
/** What is different there, as a difference and never as a cause: the first that is more than GPS can hide. '' : nothing is. */
export function differs(a: CompareAnswer, part: number, own: number): string {
  const card = a.corners.find((c) => c.part === part), way = card ? null : a.corners.find((c) => c.part === part - 1)
  if (card) {
    const me = card.laps[own]!, ref = card.laps[0]!, slower = a.parts[part]!.ms[own]! > a.parts[part]!.ms[0]!, s = slower ? 1 : -1
    if (me.brakeM !== null && ref.brakeM !== null && s * (me.brakeM - ref.brakeM) >= brakeLimit(ref.entry)) return `Brakes ~${Math.round(Math.abs(me.brakeM - ref.brakeM) * U.m)} ${U.dist} ${slower ? 'earlier' : 'later'}`
    for (const [k, words] of [['min', 'at the slowest point'], ['exit', 'on exit'], ['entry', 'on entry']] as const) if (s * (ref[k] - me[k]) >= LEVEL_MS) return `${kmh(Math.abs(ref[k] - me[k]))} ${U.speed} ${slower ? 'slower' : 'quicker'} ${words}`
    return ''
  }
  if (!way) return ''
  const d = way.laps[0]!.exit - way.laps[own]!.exit
  return Math.abs(d) >= LEVEL_MS ? `${kmh(Math.abs(d))} ${U.speed} ${d > 0 ? 'slower' : 'quicker'} out of C${way.n}` : ''
}

/** The gap through one part, as a small line. */
function Spark(props: { d: readonly number[]; from: number; to: number; up: boolean }) {
  const { d, from, to } = props, n = 24, v = Array.from({ length: n + 1 }, (_, i) => atFraction(d, from + ((to - from) * i) / n)), lo = Math.min(...v), hi = Math.max(...v), room = Math.max(0.03, hi - lo)
  return <svg class="cs-spark" viewBox="0 0 56 24" aria-hidden="true"><polyline points={v.map((x, i) => `${2 + (52 * i) / n},${21 - (18 * (x - lo)) / room}`).join(' ')} /></svg>
}

/** One or two sentences, from the figures the page prints. */
export function Headline(props: { st: Studio }) {
  const { st } = props, answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), slots = useStudio(st, (s) => s.slots)
  if (!focus || !slots[focus]) return null
  const own = slots[focus]!.post, ref = slots[0]!.post, d = own.lapTimeS - ref.lapTimeS, level = Math.abs(d) < LEVEL_S
  const apart = [own.vehicleClass !== ref.vehicleClass && !slots.some((x) => x.local) ? `${own.vehicleClass} v ${ref.vehicleClass}` : null, own.conditions !== ref.conditions ? `${own.conditions} v ${ref.conditions}` : null].filter(Boolean)
  const line = answer?.corners.length ? takeaway(comparedOf(answer, focus).compared, { is: 'b', name: own.mine ? 'your lap' : own.author.name, other: ref.mine ? 'your other lap' : ref.author.name }) : answer ? 'No corner stands out on this line.' : ''
  return (
    <header class="cs-head">
      <div class="cs-gap" data-is={level ? 'level' : d < 0 ? 'gain' : 'loss'}><b class="tnum">{d < 0 ? '−' : '+'}{Math.abs(d).toFixed(3)}</b><span>{level ? 'Level' : <>{nameOf(own)} {d < 0 ? 'ahead of' : 'behind'} {ref.mine ? 'your other lap' : ref.author.name}</>}</span></div>
      <p class="cs-say">{line || <span class="k-skel" style={{ height: '42px' }} />}</p>
      {apart.length ? <p class="cs-apart">{apart.map((x) => <span key={x}>{x}</span>)}</p> : null}
      {answer?.laps[focus] && !answer.laps[focus]!.real ? <p class="k-meta">Matched by distance, not by corner</p> : null}
    </header>
  )
}

export function Losses(props: { st: Studio }) {
  const { st } = props, answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), playing = useStudio(st, (s) => s.playing), slots = useStudio(st, (s) => s.slots)
  const [all, show] = useState(false), laps = st.laps
  const rows = useMemo(() => {
    if (!answer || !focus) return null
    const d = deltaOf(laps[focus]!, laps[0]!), blind = (i: number) => [0, focus].some((k) => answer.spans[k]!.holes.some(([a, b]) => a < answer.parts[i]!.to && b > answer.parts[i]!.from))
    return st.byLoss().map((i) => ({ i, p: answer.parts[i]!, s: st.lossMs(i) / 1000, why: differs(answer, i, focus), d, blind: blind(i) }))
  }, [answer, focus])
  if (!focus) return null
  if (!rows) return <div class="cs-loss" aria-busy="true">{[0, 1, 2, 3].map((i) => <span key={i} class="k-skel" style={{ height: '56px', marginBottom: '8px' }} />)}</div>
  const lost = rows.filter((r) => !r.blind && r.s >= LEVEL_S), won = rows.filter((r) => !r.blind && r.s <= -LEVEL_S).reverse(), level = rows.filter((r) => r.blind || Math.abs(r.s) < LEVEL_S)
  // Losses nearer to each other than GPS can tell share a place.
  let first = Infinity, rank = 0
  const ranks = lost.map((r, k) => { if (first - r.s >= LEVEL_S) { first = r.s; rank = k + 1 } return rank })
  type Row = (typeof rows)[number]
  const row = (r: Row, n?: number) => {
    const on = part === r.i
    return (
      <li key={r.i}>
        <button type="button" class="cs-row" aria-pressed={on} onClick={() => (on ? st.toggle() : st.select(r.i))} aria-label={`${r.p.name}: ${Math.abs(r.s).toFixed(2)} s ${r.s > 0 ? 'lost' : 'won'}. ${r.why}. ${on && playing ? 'Pause' : 'Play it'}`}>
          <span class="n tnum">{n ?? ''}</span>
          <span class="what"><b>{r.p.name.replace(' to ', ' – ')}</b><small>{r.blind ? 'No GPS here' : r.why}</small></span>
          <Spark d={r.d} from={r.p.from} to={r.p.to} up={r.s > 0} />
          <DeltaPill s={r.blind ? null : Math.round(r.s * 100) / 100} level={LEVEL_S} bare size="m" />
          <span class="go"><Icon name={on && playing ? 'pause' : 'play'} fill size={18} /></span>
        </button>
      </li>
    )
  }
  const who = nameOf(slots[focus]!.post), you = who === 'You', walk = lost.slice(0, 3)
  return (
    <div class="cs-loss">
      <div class="cs-loss-top"><h2 class="k-head">Where {you ? 'you lose' : `${who} loses`} time</h2>
        {walk.length > 1 ? <button type="button" class="k-btn small" onClick={() => { const at = walk.findIndex((r) => r.i === part); st.select(walk[(at + 1) % walk.length]!.i) }}><Icon name="skip-forward" size={18} />{walk.some((r) => r.i === part) ? 'Next' : 'Walk'}</button> : null}</div>
      {lost.length ? <ol>{lost.map((r, k) => row(r, ranks[k]))}</ol> : <p class="k-meta cs-none">Nowhere by more than GPS can tell.</p>}
      {won.length ? <><h2 class="k-head">Where {you ? 'you are' : `${who} is`} quicker</h2><ol>{won.map((r) => row(r))}</ol></> : null}
      {level.length ? <><button type="button" class="cs-more" aria-expanded={all} onClick={() => show(!all)}>{level.length} more, level<Icon name={all ? 'caret-up' : 'caret-down'} size={16} /></button>{all ? <ol>{level.map((r) => row(r))}</ol> : null}</> : null}
      <p class="cs-foot">GPS timing: gaps under 0.07 s are level.</p>
    </div>
  )
}
