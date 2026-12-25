// Where the time goes (WEB-212), the page's first answer: the parts of the lap by what the focus lap loses there. A tap is the product:
// both videos go to the corner and loop, and every chart and map goes with them.
import { isLevel, lapLevel } from './level'
import { useMemo, useState } from 'preact/hooks'
import { U, gap, kmh } from '../app/format'
import { Icon } from '../kit/Icon'
import { DeltaPill } from '../kit/marks'
import { atFraction } from '../social/maths'
import { Later } from '../social/ui'
import { isSample } from '../world/poster'
import { deltaOf } from './chartDraw'
import { nameIn, nameOf } from './CompareStage'
import { signed } from './CornerCards'
import { type Loss, type Losses as Lists, gapOf, levelSays, lossesOf, summary, lapMs } from './say'
import { type Run, SPREAD, inRun, restOf, runsOf, widestThird } from './spread'
import { type Studio, useStudio } from './store'
import { type CompareAnswer, LEVEL_MS, partLevel } from './types'
import './Losses.css'

const usual = () => import('./Usual')

/** What is different there, as a difference and never as a cause; '': nothing that GPS can tell. */
function why(a: CompareAnswer, r: Loss, own: number, who: string, ref: string, back: Lists): string {
  const says = (name: string, what: string) => (name === 'You' ? `You ${/^\d/.test(what) ? `are ${what}` : what.replace('brakes', 'brake')}` : `${name} ${/^\d/.test(what) ? 'is ' : ''}${what}`)
  if (r.reason) return says(who, r.reason)
  // Where the focus lap wins, it is the reference that does something less well.
  const other = back.lose.find((x) => x.part === r.part)?.reason
  if (other) return says(ref, other)
  const c = r.corner ? null : a.corners.find((x) => x.part === r.part - 1), d = c ? c.laps[0]!.exit - c.laps[own]!.exit : 0
  return c && Math.abs(d) >= LEVEL_MS && d > 0 === r.lossMs > 0 ? says(who, `${kmh(Math.abs(d))} ${U.speed} ${d > 0 ? 'slower' : 'quicker'} out of C${c.n}`) : ''
}

/** The gap through one part, as a small line. */
function Spark(props: { d: readonly number[]; from: number; to: number }) {
  const { d, from, to } = props, n = 24, v = Array.from({ length: n + 1 }, (_, i) => atFraction(d, from + ((to - from) * i) / n)), lo = Math.min(...v), hi = Math.max(...v), room = Math.max(0.03, hi - lo)
  return <svg class="cs-spark" viewBox="0 0 56 24" aria-hidden="true"><polyline points={v.map((x, i) => `${2 + (52 * i) / n},${21 - (18 * (x - lo)) / room}`).join(' ')} /></svg>
}

/** One or two sentences, from the figures the page prints. */
export function Headline(props: { st: Studio }) {
  const { st } = props, answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), slots = useStudio(st, (s) => s.slots)
  if (!focus || !slots[focus]) return null
  const mine = slots[focus]!, own = mine.post, ref = slots[0]!.post, name = nameIn(slots, mine), other = nameIn(slots, slots[0]!, mine), d = own.lapTimeS - ref.lapTimeS, level = isLevel(d, lapLevel(own, ref))
  const apart = [own.vehicleClass !== ref.vehicleClass && !slots.some((x) => x.local) ? `${own.vehicleClass} v ${ref.vehicleClass}` : null, own.conditions !== ref.conditions ? `${own.conditions} v ${ref.conditions}` : null].filter(Boolean)
  const line = answer ? summary(answer, { names: slots.map((x) => nameIn(slots, x, mine).replace(/^Your other/, 'your other')), focus }).slice(1).join(' ').replace(/(\d) (?=(?:s|m|km\/h|mph)\b)/g, '$1\u00a0') : null   // a figure keeps its unit on its line
  return (
    <header class="cs-head">
      {slots.length > 2 ? <div class="k-chips cs-whose" role="group" aria-label="Whose losses">{slots.map((x, i) => (i ? <button key={x.key} type="button" class="k-chip" aria-pressed={i === focus} aria-label={nameOf(x.post)} onClick={() => st.look(i)}><i class="cs-dot" data-slot={i}>{i + 1}</i>{x.local ? nameIn(slots, x) : nameIn(slots, x).split(' ')[0]}</button> : null))}</div> : null}
      <div class="cs-gap" data-is={level ? 'level' : d < 0 ? 'gain' : 'loss'}><b class="tnum">{d < 0 ? '−' : '+'}{Math.abs(d).toFixed(3)}</b><span>{level ? 'Level' : <>{name} {d < 0 ? 'ahead of' : 'behind'} {other.replace(/^You/, 'you')}</>}</span><button type="button" class="k-icon-btn cs-turn" aria-label={`Make ${name} the reference`} onClick={() => st.refer(focus)}><Icon name="swap" size={20} /></button></div>
      <p class="cs-say">{line ?? <span class="k-skel" style={{ height: '42px' }} />}</p>
      <Later load={usual} with={{ st }} quiet />
      {apart.length || isSample(ref) ? <p class="cs-apart">{apart.map((x) => <span key={x}>{x}</span>)}{isSample(ref) ? <span class="k-chip tag">Sample</span> : null}</p> : null}
      {answer?.laps[focus] && !answer.laps[focus]!.real ? <p class="k-meta">Matched by distance, not by corner</p> : null}
    </header>
  )
}

export function Losses(props: { st: Studio }) {
  const { st } = props, answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), playing = useStudio(st, (s) => s.playing), slots = useStudio(st, (s) => s.slots), stretch = useStudio(st, (s) => s.stretch), odd = useStudio(st, (s) => s.odd)
  const [all, show] = useState(false), laps = st.laps
  const lists = useMemo(() => (answer && focus ? lossesOf(answer, focus) : null), [answer, focus]), back = useMemo(() => (answer && focus ? lossesOf(answer, 0, focus) : null), [answer, focus])
  if (!focus) return null
  if (!answer || !lists || !back) return <div class="cs-loss" aria-busy="true">{[0, 1, 2, 3].map((i) => <span key={i} class="k-skel" style={{ height: '56px', marginBottom: '8px' }} />)}</div>
  const { lose: lost, gain: won } = lists, lucky = lists.level.filter((r) => odd[r.part]), level = [...lists.level, ...lists.blind].filter((r) => !lucky.includes(r)), d = deltaOf(laps[focus]!, laps[0]!), ref = nameIn(slots, slots[0]!, slots[focus]!)
  const who = nameIn(slots, slots[focus]!)   // whose lap it is
  const others = slots.map((_, i) => i).filter((i) => i && i !== focus)   // three or four laps: what the rest do there, against the same reference
  const row = (r: Loss, n?: string) => {
    const on = part === r.part, p = answer.parts[r.part]!, s = r.lossMs / 1000, blind = lists.blind.includes(r), text = why(answer, r, focus, who, ref, back), under = partLevel(p, 0, focus) / 1000, even = !blind && Math.abs(s) < under
    return (
      <li key={r.part}>
        <button type="button" class="cs-row" aria-pressed={on} onClick={() => (on ? st.toggle() : st.select(r.part))} aria-label={`${r.name}: ${blind ? '' : even ? `level, ${gap(s)} s.` : `${Math.abs(s).toFixed(2)} s ${s > 0 ? 'lost' : 'won'}.`} ${text && `${text}. `}${on && playing ? 'Pause' : 'Play it'}`}>
          <span class="n tnum">{n ?? ''}</span>
          <span class="what"><b>{r.name.replace(' to ', ' – ')}</b><small>{blind ? 'No GPS here' : text}</small>{odd[r.part] ? <small class="cs-odd">{odd[r.part]}</small> : null}{others.length ? <span class="cs-others">{others.map((i) => { const by = p.ms[i]! - p.ms[0]!, far = Math.abs(by) >= partLevel(p, 0, i), hole = [0, i].some((k) => answer.spans[k]!.holes.some(([a, b]) => a < p.to && b > p.from)); return <span key={i} class="tnum" data-is={hole || !far ? 'level' : by > 0 ? 'loss' : 'gain'}><i class="cs-dot" data-slot={i}>{i + 1}</i>{hole ? '–' : signed(by)}</span> })}</span> : null}</span>
          <Spark d={d} from={p.from} to={p.to} />
          {/* A level part keeps its figure, in grey: the parts are the lap. */}
          <span class="ls-ms"><DeltaPill s={blind ? null : s} level={under} bare size="m" />{even ? <small class="tnum">{gap(s)}</small> : null}</span>
          <span class="go"><Icon name={on && playing ? 'pause' : 'play'} fill size={18} /></span>
        </button>
      </li>
    )
  }
  const runs = runsOf(answer, focus), more = runs.filter((r) => r.ms > 0), fewer = runs.filter((r) => r.ms < 0), rest = restOf(answer, focus, 0, runs)
  const at = (r: Run) => part === null && stretch[0] === r.span[0] && stretch[1] === r.span[1]
  /** Several parts together (WEB-290): it has no place among them, as those of its parts that are told by themselves are in the list too. */
  const together = (r: Run) => {
    const on = at(r), own = [...lost, ...won].filter((x) => inRun(r, x.part)).sort((x, y) => x.part - y.part), text = own.length ? `${own.map((x) => `${gap(x.lossMs / 1000).replace(/^[+−-]/, '').slice(0, 4)} s of it in ${x.name}`).join(', ')}` : 'Together, no one part by itself'
    return <li key={r.name}><button type="button" class="cs-row" data-run aria-pressed={on} aria-label={`${r.name} together: ${Math.abs(r.ms / 1000).toFixed(2)} s ${r.ms > 0 ? 'lost' : 'won'}. ${text}. ${on && playing ? 'Pause' : 'Play it'}`} onClick={() => (on ? st.toggle() : st.play(r.span))}>
      <span class="n" /><span class="what"><b>{r.name}</b><small>{text}</small></span><Spark d={d} from={r.span[0]} to={r.span[1]} /><span class="ls-ms"><DeltaPill s={r.ms / 1000} level={0} bare size="m" /></span><span class="go"><Icon name={on && playing ? 'pause' : 'play'} fill size={18} /></span></button></li>
  }
  const listed = (rows: readonly Loss[], rs: readonly Run[], n: (r: Loss) => string) => [...rows.map((r) => ({ ms: r.lossMs, is: () => row(r, n(r)) })), ...rs.map((r) => ({ ms: r.ms, is: () => together(r) }))].sort((x, y) => Math.abs(y.ms) - Math.abs(x.ms)).map((x) => x.is())
  const you = who === 'You', walk = [...lost.map((r) => ({ ms: r.lossMs, on: part === r.part, go: () => st.select(r.part) })), ...more.map((r) => ({ ms: r.ms, on: at(r), go: () => st.play(r.span) }))].sort((x, y) => y.ms - x.ms).slice(0, 3), only = !lost.length && !won.length && !runs.length, wide = only ? widestThird(answer, focus) : null, there = !!wide && part === null && stretch[0] === wide.span[0] && stretch[1] === wide.span[1]
  return (
    <div class="cs-loss">
      <div class="cs-loss-top"><h2 class="k-head">Where {you ? 'you lose' : `${who} loses`} time</h2>
        {walk.length > 1 ? <button type="button" class="k-btn small" onClick={() => walk[(walk.findIndex((r) => r.on) + 1) % walk.length]!.go()}><Icon name="skip-forward" size={18} />Next</button> : null}</div>
      {lost.length || more.length ? <ol>{listed(lost, more, (r) => `${r.rank}${r.tied ? '=' : ''}`)}</ol> : <p class="k-meta cs-none">{only ? (Math.abs(gapOf(answer, focus)) < lapMs(answer, 0, focus) ? 'Level in every part.' : `${SPREAD}, each part within GPS error.`) : 'Nowhere by more than GPS can tell.'}</p>}
      {/* Nothing stands out by itself: the third in which the gap grows, where GPS can tell that much. */}
      {wide ? <ol class="cs-third"><li><button type="button" class="cs-row" aria-pressed={there} aria-label={`${wide.name} third of the lap: ${Math.abs(wide.ms / 1000).toFixed(2)} s ${wide.ms > 0 ? 'lost' : 'won'}. ${there && playing ? 'Pause' : 'Play it'}`} onClick={() => (there ? st.toggle() : st.play(wide.span))}>
        <span class="n" /><span class="what"><b>The {wide.name} third</b><small>{wide.ms > 0 ? 'Where the gap grows most' : `Where ${you ? 'you gain' : `${who} gains`} most`}</small></span><Spark d={d} from={wide.span[0]} to={wide.span[1]} />
        <span class="ls-ms"><DeltaPill s={wide.ms / 1000} level={wide.level / 1000} bare size="m" /></span><span class="go"><Icon name={there && playing ? 'pause' : 'play'} fill size={18} /></span></button></li></ol> : null}
      {won.length || fewer.length ? <><h2 class="k-head">Where {you ? 'you are' : `${who} is`} quicker</h2><ol>{listed(won, fewer, () => '')}</ol></> : null}
      {lucky.length ? <><h2 class="k-head">Level here, not usually</h2><ol>{lucky.map((r) => row(r))}</ol></> : null}
      {!only && Math.abs(rest) >= lapMs(answer, 0, focus) ? <p class="k-meta cs-rest"><b class="tnum">{signed(rest)}</b> {SPREAD.toLowerCase()}</p> : null}
      {level.length ? <><button type="button" class="cs-more" aria-expanded={all} onClick={() => show(!all)}>{only ? `All ${level.length} parts, level` : `${level.length} more, level`}<Icon name={all ? 'caret-up' : 'caret-down'} size={16} /></button>{all ? <ol>{level.map((r) => row(r))}</ol> : null}</> : null}
      <p class="cs-foot">Level by GPS: {levelSays(answer, 0, focus)}.{[0, focus].some((i) => answer.laps[i]!.lap.logger) ? ' Another logger\u2019s lap: its error was never measured.' : ''}</p>
    </div>
  )
}
