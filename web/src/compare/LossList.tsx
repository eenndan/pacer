// Where the time goes (WEB-212), the page's first answer: the parts of the lap by what the focus lap loses there, or by what its driver usually does (WEB-333).
// A tap is the product: both videos go to the corner and loop, and every chart and map goes with them. A chunk of its own; its rows: walk.ts.
import { useMemo, useState } from 'preact/hooks'
import { U, gap, hundredths } from '../app/format'
import { Segmented } from '../kit/controls'
import { alongAt, howAt } from './toTry'
import { Icon } from '../kit/Icon'
import { DeltaPill } from '../kit/marks'
import { atFraction } from '../social/maths'
import { deltaOf } from './deltaOf'
import { nameIn, nameOf } from './names'
import { LAPS_MOST } from './habit'
import { type Loss, type Losses as Lists, gapOf, levelSays, lossesOf, lapMs, signed, slower } from './say'
import { SPREAD, addsUp, inRun, lineOf, restOf, runName, thinIn, thinSays } from './spread'
import { type Studio, useStudio } from './store'
import { type CompareAnswer, partLevel, speedLevel } from './types'
import { type Item, first, goTo, isOn, isThird, rowsOf, step } from './walk'

const FEW = 5
/** What is different there, as a difference and never as a cause; '': nothing that GPS can tell. */
function why(a: CompareAnswer, r: Loss, own: number, who: string, ref: string, back: Lists): string {
  // The heading says whose it is: only the other driver is named.
  const says = (name: string, what: string) => (name === who ? what.replace(/^./, (x) => x.toUpperCase()) : name === 'You' ? `You ${/^(\d|on )/.test(what) ? `are ${what}` : what.replace('brakes', 'brake')}` : `${name} ${/^(\d|on )/.test(what) ? 'is ' : ''}${what}`)
  if (r.reason) return says(who, r.reason)
  // Where the focus lap wins, it is the reference that does something less well.
  const other = back.lose.find((x) => x.part === r.part)?.reason
  if (other) return says(ref, other)
  const c = r.corner ? null : a.corners.find((x) => x.part === r.part - 1), d = c ? c.laps[0]!.exit - c.laps[own]!.exit : 0
  return c && Math.abs(d) >= speedLevel(a, own) && d > 0 === r.lossMs > 0 ? says(who, `${slower(c.laps[own]!.exit, c.laps[0]!.exit)} ${U.speed} ${d > 0 ? 'slower' : 'quicker'} out of C${c.n}`) : ''
}

/** The gap through one part, as a small line. */
function Spark(props: { d: readonly number[]; from: number; to: number }) {
  const { d, from, to } = props, n = 24, v = Array.from({ length: n + 1 }, (_, i) => atFraction(d, from + ((to - from) * i) / n)), lo = Math.min(...v), hi = Math.max(...v), room = Math.max(0.03, hi - lo)
  return <svg class="cs-spark" viewBox="0 0 56 24" aria-hidden="true"><polyline points={v.map((x, i) => `${2 + (52 * i) / n},${21 - (18 * (x - lo)) / room}`).join(' ')} /></svg>
}

/** What each lap lost there, on one line; the upright is level. */
function Dots(props: { by: readonly number[] }) {
  const { by } = props, far = Math.max(60, ...by.map(Math.abs)), x = (v: number) => 28 + (24 * v) / far
  return <svg class="cs-spark" viewBox="0 0 56 24" aria-hidden="true"><line x1="28" x2="28" y1="3" y2="21" />{by.map((v, i) => <circle key={i} cx={x(v)} cy="12" r="3" />)}</svg>
}

export default function Losses(props: { st: Studio }) {
  const { st } = props, answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), playing = useStudio(st, (s) => s.playing), slots = useStudio(st, (s) => s.slots), odd = useStudio(st, (s) => s.odd), known = useStudio(st, (s) => s.usual), usual = useStudio(st, (s) => (s.by === 'usual' ? s.usual : null))
  useStudio(st, (s) => s.part)
  useStudio(st, (s) => s.stretch)
  const [all, show] = useState(false), [every, open] = useState(false), laps = st.laps
  const rows = useMemo(() => (answer && focus ? rowsOf(answer, focus, usual) : null), [answer, focus, usual]), back = useMemo(() => (answer && focus ? lossesOf(answer, 0, focus) : null), [answer, focus])
  if (!focus) return null
  if (!answer || !rows || !back) return <div class="cs-loss" aria-busy="true">{[0, 1, 2, 3].map((i) => <span key={i} class="k-skel" style={{ height: '56px', marginBottom: '8px' }} />)}</div>
  const { lists, lose, gain, runs, trades } = rows, lucky = usual ? [] : lists.level.filter((r) => odd[r.part]), level = [...lists.level, ...lists.blind].filter((r) => !lucky.includes(r) && !runs.some((x) => inRun(x, r.part))) /* those told together with others stand there */, d = deltaOf(laps[focus]!, laps[0]!), ref = nameIn(slots, slots[0]!, slots[focus]!)
  const who = nameIn(slots, slots[focus]!), driver = usual ? nameOf(slots[focus]!.post) : who, you = driver === 'You', mid = driver.replace(/^Your\b/, 'your')   // whose lap it is, and whose laps
  const others = slots.map((_, i) => i).filter((i) => i && i !== focus)   // three or four laps: what the rest do there, against the same reference
  const plain = (r: Loss): Item => ({ name: r.name, from: r.part, to: r.part, ms: r.lossMs, level: partLevel(answer.parts[r.part]!, 0, focus), rank: 0, tied: false }), lossOf = (part: number) => [...lists.lose, ...lists.gain, ...lists.level, ...lists.blind].find((r) => r.part === part)!
  /** What is said under a row's name. */
  const says = (x: Item): string => {
    if (x.usual) return x.usual.told ? `on ${x.usual.n} of ${x.usual.of} laps` : ''
    if (x.run) {
      // "0.07 s of it between C2 and C3", and the other 0.33? (three of four)
      const how = x.ms > 0 ? howAt(answer, x.run.span, focus, 0) : howAt(answer, x.run.span, 0, focus)
      if (how) return `On average ${how.by} ${x.ms > 0 ? 'slower' : 'quicker'} ${how.where}`
      return x.of ? x.of.map((y) => `${signed(Math.abs(y.ms)).replace('+', '')} s of it ${y.of ? `in ${runName(y as { name: string })}` : / to /.test(y.name) ? `between ${y.name.replace(' to ', ' and ').replace(/\bline\b/i, 'the line')}` : `in ${y.name}`}`).join(', ') : 'Together, no one part by itself'
    }
    if (x.of && x.of[0]!.ms * x.of[1]!.ms < 0) { const [c, way] = x.of as [Item, Item], s = (y: Item) => `${hundredths(y.ms)} s ${y.ms > 0 ? 'lost' : 'won'}`; return `${s(c)} in the corner, ${s(way)}${c.ms > 0 ? ' back' : ' again'} on the way out` }
    const v = x.of ? [x.of[1]!, x.of[0]!] : [x]
    // The way out first, but for what was done with the brakes: the speed out of the corner comes of that.
    const said = v.map((y) => why(answer, lossOf(y.from), focus, who, ref, back)).filter(Boolean)
    return said.find((t) => /brake/i.test(t)) ?? said[0] ?? ''
  }
  /** Whose + and − are: over the single parts, wherever they are opened. */
  const signs = <p class="k-meta cs-whose-sign">+ is time {you ? 'you lose' : `${mid} loses`} there{usual ? '' : ` against ${ref.replace(/^You/, 'you')}`}, − is time {you ? 'you win' : 'won'}.</p>
  const row = (x: Item, n = '', blind = false, inside = false, traded = false) => {
    const on = isOn(st, x), s = x.ms / 1000, text = says(x), limit = (x.usual?.limit ?? x.level) / 1000, even = traded || !blind && (x.usual ? !x.usual.told : Math.abs(s) < limit), p = answer.parts[x.from]!, q = answer.parts[x.to]!, pair = !!x.of && !x.run && x.of[0]!.ms * x.of[1]!.ms > 0, kids = x.of ?? (x.run && !usual && x.to > x.from ? answer.parts.slice(x.from, x.to + 1).map((_, k) => plain(lossOf(x.from + k))) : null) /* a run's own parts were nowhere: three of three looked for C1 to C2 */, open = !!kids && (on || kids.some((y) => isOn(st, y) || y.of?.some((z) => isOn(st, z)))), slip = usual || x.run ? '' : odd[x.from], here = x.usual ? `This lap ${signed(answer.parts.slice(x.from, x.to + 1).reduce((sum, y) => sum + y.ms[focus]! - y.ms[0]!, 0))}\u00a0s` : ''
    return (
      <li key={x.name} class={inside ? 'cs-sub' : undefined}>
        <button type="button" class="cs-row" data-run={x.run ? true : undefined} aria-pressed={on} aria-expanded={kids ? open : undefined} onClick={() => (on ? st.toggle() : goTo(st, x))} aria-label={`${x.name}${x.run && !/ with /.test(x.name) ? ' together' : ''}: ${blind ? '' : even ? `${gap(s)} s, too close to tell.` : `${hundredths(x.ms)} s ${s > 0 ? 'lost' : 'won'}.`} ${text && `${text}. `}${pair ? `${addsUp(x.ms, x.of![0]!.ms)} out of it. ` : ''}${here && `${here}. `}${on && playing ? 'Pause' : 'Play it'}`}>
          <span class="n tnum">{n}</span>
          <span class="what"><b>{x.name.replace(' to ', x.run ? ' to ' : ' \u2013 ')}</b><small>{blind ? 'No GPS here' : text}</small>{kids && !x.of && !open ? <small class="cs-parts">Its {kids.length} parts<Icon name="caret-down" size={14} /></small> : null}{pair && !open ? <small class="tnum">{addsUp(x.ms, x.of![0]!.ms)} out of it</small> : null}{here ? <small class="tnum">{here}</small> : null}{slip ? <small class="cs-odd">{slip}</small> : null}{others.length && !x.run && !usual ? <span class="cs-others">{others.map((i) => { const ps = answer.parts.slice(x.from, x.to + 1), by = ps.reduce((sum, y) => sum + y.ms[i]! - y.ms[0]!, 0), far = Math.abs(by) >= partLevel(p, 0, i), hole = [0, i].some((k) => answer.spans[k]!.holes.some(([a, b]) => a < q.to && b > p.from)); return <span key={i} class="tnum" data-is={hole || !far ? 'level' : by > 0 ? 'loss' : 'gain'}><i class="cs-dot" data-slot={i}>{i + 1}</i>{hole ? '\u2013' : signed(by)}</span> })}</span> : null}</span>
          {x.usual ? <Dots by={x.usual.by} /> : <Spark d={d} from={p.from} to={q.to} />}
          {/* A level part keeps its figure, in grey and without a second claim beside it: the parts are the lap, and the heading or the button over them says that they are level. */}
          <span class="ls-ms"><DeltaPill s={blind ? null : s} level={even ? Math.max(limit, Math.abs(s) + 1) : 0} keep bare size="m" /></span>
          <span class="go"><Icon name={on && playing ? 'pause' : 'play'} fill size={18} /></span>
        </button>
        {open && !x.of ? signs : null}{open ? <ol>{kids!.map((y) => row(y, '', false, true))}</ol> : null}
      </li>
    )
  }
  const lead = first(answer, focus, usual), third = lead && isThird(lead) ? lead : null, along = usual || !lead ? null : lead.ms > 0 ? alongAt(answer, focus, 0) : alongAt(answer, 0, focus), wide = third && !along && { name: third.run!.name, span: third.run!.span, ms: third.ms, level: third.level }, only = !lose.length && !gain.length && !trades.length, there = !!third && isOn(st, third), rest = usual ? 0 : restOf(answer, focus, 0, runs), line = usual ? null : lineOf(answer, focus)
  const thinly = usual || !only ? null : thinIn(answer, focus), thin = thinly && thinSays(thinly)
  // Above the rows, of which none is where "most" is lost.
  const all3 = along && <p class="k-meta cs-none">{lead!.ms > 0 ? 'Lost' : 'Won'} all along the lap: {along.map((t) => `${hundredths(t.ms)}\u00a0s in ${t.at}`).join(', ')}.</p>
  const more = usual ? rows.rest.map((x) => () => row(x)) : level.map((r) => () => row(plain(r), '', lists.blind.includes(r)))
  /** The folded rows say what they come to: that is what is spread over the lap, and is not said again. */
  const summed = !usual && !lists.blind.length && more.length > 0 && !only
  // The first five; all of them once asked for, or while one further down is played.
  const few = every || lose.length <= FEW + 1 || lose.slice(FEW).some((x) => isOn(st, x)) ? lose.length : FEW
  const least = usual ? (corner: boolean) => { const v = usual.rows.filter((r) => !!answer.parts[r.from]!.corner === corner && !r.parts).map((r) => r.limit / 1000), [lo, hi] = [Math.min(...v), Math.max(...v)]; return !v.length ? '' : lo!.toFixed(2) === hi!.toFixed(2) ? `${lo.toFixed(2)} s` : `${lo.toFixed(2)} to ${hi.toFixed(2)} s` } : null
  return (
    <div class="cs-loss">
      <div class="cs-loss-top"><h2 class="k-head">{lose.length ? `Where ${you ? 'you' : mid} ${usual ? 'usually ' : ''}${you ? 'lose' : 'loses'} time` : only && !usual ? (thin && !line ? 'No corner GPS is sure of' : 'No one corner stands out') : usual ? 'Usually no time lost that GPS can tell' : trades.length ? 'No time lost for good' : `${ref} ${ref === 'You' ? 'are' : 'is'} quicker nowhere, as far as GPS can tell`}</h2>
        {lose.length > 1 ? <button type="button" class="k-btn small" onClick={() => step(st, 1, 3)}><Icon name="skip-forward" size={18} />Next</button> : null}</div>
      {known ? <Segmented label="Whose losses are listed" options={[{ value: 'lap', label: 'This lap' }, { value: 'usual', label: 'Usual' }]} value={usual ? 'usual' : 'lap'} onChange={(by) => { st.chose = true; st.set({ by }) }} /> : null}
      {all3}
      {/* The third in which the gap grows, where GPS can tell that much and no row has as much. First, as the film and the headline have it: last, and without a word why, it was looked for by three of three (SRV-104.34). */}
      {wide && third ? <ol class="cs-third"><li><button type="button" class="cs-row" aria-pressed={there} aria-label={`${wide.name} third of the lap: ${hundredths(wide.ms)} s ${wide.ms > 0 ? 'lost' : 'won'}. ${there && playing ? 'Pause' : 'Play it'}`} onClick={() => (there ? st.toggle() : goTo(st, third))}>
        <span class="n" /><span class="what"><b>{third.name}</b><small>{wide.ms > 0 ? 'Where the gap grows most' : `Where ${you ? 'you gain' : `${who} gains`} most`}</small></span><Spark d={d} from={wide.span[0]} to={wide.span[1]} />
        <span class="ls-ms"><DeltaPill s={wide.ms / 1000} level={wide.level / 1000} bare size="m" /></span><span class="go"><Icon name={there && playing ? 'pause' : 'play'} fill size={18} /></span></button></li></ol> : null}
      {lose.length ? <><ol>{lose.slice(0, few).map((x, i) => row(x, String(i + 1)))}</ol>{few < lose.length ? <button type="button" class="cs-more" aria-expanded={false} onClick={() => open(true)}>All {lose.length} places<Icon name="caret-down" size={16} /></button> : null}</> : only && !usual ? <p class="k-meta cs-none">{Math.abs(gapOf(answer, focus)) < lapMs(answer, 0, focus) ? 'Every part is too close for GPS to tell.' : `${line ? `${hundredths(line.ms)} s shows ${line.name}` : thin ?? SPREAD}${thin && !line ? '.' : ', each part within GPS error.'}`}</p> : null}
      {gain.length ? <><h2 class="k-head">Where {you ? 'you are' : `${mid} is`} {usual ? 'usually ' : ''}quicker</h2><ol>{gain.map((x) => row(x))}</ol></> : null}
      {!usual && !gain.length && !lists.gain.length && gapOf(answer, focus) >= lapMs(answer, 0, focus) ? <p class="k-meta cs-none">Where {you ? 'you are' : `${mid} is`} quicker: nowhere that GPS can tell.</p> : null}
      {trades.length ? <><h2 class="k-head">Traded: {trades.every((x) => x.of![0]!.ms > 0) ? 'lost, then won back' : trades.every((x) => x.of![0]!.ms < 0) ? 'won, then lost again' : 'lost here, won there'}</h2><ol>{trades.map((x) => row(x, '', false, false, true))}</ol></> : null}
      {lucky.length ? <><h2 class="k-head">Level here, not usually</h2><ol>{lucky.map((r) => row(plain(r)))}</ol></> : null}
      {!only && Math.abs(rest) >= lapMs(answer, 0, focus) ? <>{!summed && Math.abs(rest - (line?.ms ?? 0)) >= 10 ? <p class="k-meta cs-rest"><b class="tnum">{signed(rest - (line?.ms ?? 0))}</b> {SPREAD.toLowerCase()}</p> : null}{line ? <p class="k-meta cs-rest"><b class="tnum">{signed(line.ms)}</b> {summed ? 'of that ' : ''}{line.name}: GPS is not sure there</p> : null}</> : null}
      {more.length ? <><button type="button" class="cs-more" aria-expanded={all} onClick={() => show(!all)}>{only && !usual ? `All ${more.length} parts` : `${more.length} more, too close to tell${!summed ? '' : `: ${gap(level.reduce((s, r) => s + r.lossMs, 0) / 1000)} s`}` /* so that the list comes to the gap */}<Icon name={all ? 'caret-up' : 'caret-down'} size={16} /></button>{all ? <>{signs}<ol>{more.map((f) => f())}</ol></> : null}</> : null}
      <p class="cs-foot">{usual && least ? `The middle one of ${usual.laps} clean laps${usual.there > LAPS_MOST ? `, taken evenly from ${usual.there}` : ''}. Told from ${[least(true) && `${least(true)} in a corner`, `${least(false)} elsewhere`].filter(Boolean).join(', ')}, on three laps of four.` : more.length && !all ? '' /* with those it is of: small print that cost two of two their seconds at the track (SRV-104.49) */ : `Too close for GPS to tell: ${levelSays(answer, 0, focus)}.`}{[0, focus].some((i) => answer.laps[i]!.lap.logger) ? ' Another logger\u2019s lap: its error was never measured.' : ''}</p>
    </div>
  )
}
