// Every corner as a card (WEB-212): how each lap went through it. The chosen one is above them in full (CornerPanel.tsx).
import { gently } from '../kit/theme'
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks'
import { U, hundredths, kmh } from '../app/format'
import { DeltaPill } from '../kit/marks'
import { nameIn, nameOf } from './names'
import { CornerPanel } from './CornerPanel'
import { CardLink, useOnCard } from './PickCorner'
import { Icon } from '../kit/Icon'
import { barAt, barsAt, differsAt, lapMs, longerM, nearer, signed, slower, speedsAt } from './say'
import { type Studio, useStudio } from './store'
import { type CornerCard, partLevel, speedLevel } from './types'
import './CornerCards.css'

/** In the place of a brake point there is none of: what the lap's bar in the chart is. */
const Bar = ({ at, full, again }: { at: ReturnType<typeof barAt>; full?: boolean; /** And once more past the apex. */ again?: boolean }) => (at === null ? <>–</> : at === 'after' ? <span title="It slows for this corner only past the apex">{full ? 'after it' : 'after apex'}</span> : <span title={`It slows ~${Math.round(at * U.m)} ${U.dist} before the apex, too shortly to call it a brake point`}>brief{full ? `, ~${Math.round(at * U.m)} ${U.dist}${again ? ', and after it' : ''}` : ''}</span>)
/** The table of a corner, a column a lap: in the order it is driven. What differs from the reference by more than GPS can tell stands beside it. */
export function Cells(props: { st: Studio; c: CornerCard; full?: boolean }) {
  const { st, c, full } = props, answer = useStudio(st, (s) => s.answer)!, slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), part = answer.parts[c.part]!, at = slots.map((_, i) => speedsAt(answer, c, i))
  const speeds = (name: string, of: (i: number) => number | null) => (
    <tr key={name}><th scope="row">{name}</th>{slots.map((_, i) => {
      const v = of(i), by = v === null ? null : v - (of(0) ?? NaN), far = i && by !== null && Math.abs(by) >= speedLevel(answer, i)
      return <td key={i} class="tnum">{v === null ? '–' : kmh(v)}{far ? <small data-is={by > 0 ? 'gain' : 'loss'}>{by > 0 ? '+' : '−'}{slower(v!, of(0)!)}</small> : null}</td>
    })}</tr>
  )
  return (
    <table>
      <thead><tr><td>{full ? null : U.speed}</td>{slots.map((x, i) => <th key={x.key} scope="col"><span class="cs-th"><i class="cs-dot" data-slot={i} title={nameOf(x.post)}>{i + 1}</i>{full ? <em>{slots.length > 2 && !x.local ? nameIn(slots, x).replace(/^Your p/, 'P').split(' ')[0] : nameIn(slots, x)}</em> : null}</span></th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">Time, s</th>{slots.map((_, i) => {
          const ms = part.ms[i]! - part.ms[0]!, far = Math.abs(ms) >= partLevel(part, 0, i)
          return <td key={i} class="tnum">{hundredths(part.ms[i]!)}{i ? <small data-is={far ? (ms > 0 ? 'loss' : 'gain') : 'level'}>{signed(ms)}</small> : null}</td>
        })}</tr>
        <tr><th scope="row">{full ? 'Brakes before the apex' : 'Brakes'}</th>{slots.map((_, i) => {
          const m = c.laps[i]!.brakeM, by = i ? differsAt(answer, c, i).brakeM : 0
          return <td key={i} class="tnum">{m === null ? <Bar at={barAt(answer, c, i)} full={full} again={barsAt(answer, c, i).after} /> : <>~{Math.round(m * U.m)} {U.dist}</>}{by ? <small>{by > 0 ? '+' : '−'}{nearer(m, c.laps[0]!.brakeM)}</small> : null}</td>
        })}</tr>
        {/* What to try speaks of it (toTry.ts), and here it is for each lap. */}
        {full && focus && longerM(answer, c, focus) ? <tr><th scope="row">Done with the brakes</th>{slots.map((_, i) => { const m = c.laps[i]!.offM; return <td key={i} class="tnum">{m === null ? '–' : `~${Math.round(m * U.m)} ${U.dist}`}</td> })}</tr> : null}
        {full ? speeds(`Braking from, ${U.speed}`, (i) => at[i]!.onset) : null}
        {speeds('Entry', (i) => c.laps[i]!.entry)}
        {speeds('Slowest', (i) => c.laps[i]!.min)}
        {full ? speeds('Apex', (i) => at[i]!.apex) : null}
        {speeds('Exit', (i) => c.laps[i]!.exit)}
      </tbody>
    </table>
  )
}

/** The lap in one list, in the order it is driven, corners and the ways between them (SRV-104.29): they were in two folds of another page, sorted by size, and were looked for here. */
function AllParts({ st }: { st: Studio }) {
  const answer = useStudio(st, (s) => s.answer)!, slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part)
  if (!focus) return null
  const who = nameIn(slots, slots[focus]!), you = who === 'You', ref = nameIn(slots, slots[0]!, slots[focus]!).replace(/^You/, 'you'), pair = [0, focus], all = (i: number) => answer.parts.reduce((s, p) => s + p.ms[i]!, 0)
  const by = (ms: number, level: number) => <td class="tnum" data-is={Math.abs(ms) < level ? 'level' : ms > 0 ? 'loss' : 'gain'}>{`${ms < 0 ? '−' : '+'}${(Math.abs(ms) / 1000).toFixed(3)}` /* to the thousandth, for the parts are to come to the gap */}</td>
  return (
    <section class="cs-all" aria-labelledby="cs-all">
      <h2 class="k-head" id="cs-all">The whole lap, part by part</h2>
      <p class="k-meta">+ is time {you ? 'you lose' : `${who.replace(/^Your\b/, 'your')} loses`} against {ref}, − is time {you ? 'you win' : 'won'}. ≈, in grey: too close for GPS to tell.</p>
      <table>
        <thead><tr><th scope="col">Part</th>{pair.map((i) => <th key={i} scope="col"><i class="cs-dot" data-slot={i} title={nameOf(slots[i]!.post)}>{i + 1}</i></th>)}<th scope="col">±, s</th></tr></thead>
        <tbody>{answer.parts.map((p, k) => {
          const blind = pair.some((i) => answer.spans[i]!.holes.some(([a, b]) => a < p.to && b > p.from))
          return <tr key={k} data-corner={p.corner ? true : undefined} data-on={k === part || undefined}><th scope="row"><button type="button" aria-pressed={k === part} onClick={() => (k === part ? st.whole() : st.select(k))}>{p.name.replace(' to ', ' – ')}</button></th>
            {blind ? <td colSpan={3} data-is="level">No GPS here</td> : <>{pair.map((i) => <td key={i} class="tnum">{hundredths(p.ms[i]!)}</td>)}{by(p.ms[focus]! - p.ms[0]!, partLevel(p, 0, focus))}</>}</tr>
        })}</tbody>
        <tfoot><tr><th scope="row">Whole lap</th>{pair.map((i) => <td key={i} class="tnum">{hundredths(all(i))}</td>)}{by(all(focus) - all(0), lapMs(answer, 0, focus))}</tr></tfoot>
      </table>
    </section>
  )
}

export function CornerCards(props: { st: Studio; /** One row that is swiped, the chosen one in its place; elsewhere that one is above the others and not among them. */ row?: boolean; /** The corner's figures stand beside the films (Desk.tsx). */ beside?: boolean }) {
  const { st, row, beside } = props, answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part)
  const box = useRef<HTMLDivElement>(null), all = useRef<HTMLElement>(null), pressed = useRef(false), picked = useOnCard(st)
  // The chosen one into sight, sideways only: the page stays where it is.
  useEffect(() => {
    const b = box.current, el = b?.querySelector<HTMLElement>('[data-on]')
    if (b && el) b.scrollTo({ left: el.offsetLeft - (b.clientWidth - el.clientWidth) / 2, behavior: gently() })
  }, [part])
  // The card that was pressed is the panel now: who came by keys goes on from there.
  useLayoutEffect(() => { if (!pressed.current) return; pressed.current = false; all.current?.querySelector<HTMLElement>('.cs-panel')?.focus({ preventScroll: true }) }, [part])
  if (!answer) return <div class="cs-cards" aria-busy="true">{[0, 1, 2, 3, 4].map((i) => <span key={i} class="k-skel cs-card" />)}</div>
  if (!answer.corners.length) return null
  const chosen = answer.corners.find((c) => c.part === part)
  const card = (c: CornerCard) => {
    const on = c.part === part || c.part === (part ?? -9) - 1, d = st.lossMs(c.part) / 1000, after = answer.parts[c.part + 1], next = after && focus ? st.lossMs(c.part + 1) / 1000 : 0
    return (
      <article key={c.n} class="cs-card" data-on={on || undefined}>
        <button type="button" class="cs-card-top" aria-pressed={c.part === part} onClick={() => { pressed.current = !row; if (c.part === part) st.whole(); else st.select(c.part) }} aria-label={`C${c.n}, ${c.left ? 'left' : 'right'} ${Math.round(Math.abs(c.turnDeg))} degrees`}>
          <b>C{c.n}</b><span>{c.left ? 'Left' : 'Right'} {Math.round(Math.abs(c.turnDeg))}°</span>{picked.has(c.n) ? <i class="cs-picked" title="Kept for next session"><Icon name="steering-wheel" size={18} label="Kept for next session" /></i> : null}{focus ? <DeltaPill keep s={d} level={partLevel(answer.parts[c.part]!, 0, focus) / 1000} size="s" /> : null}
        </button>
        <Cells st={st} c={c} />
        {focus && after && Math.abs(next) >= partLevel(after, 0, focus) / 1000 ? <button type="button" class="cs-then" onClick={() => st.select(c.part + 1)}>Then {after.name.split(' to ')[1] === 'line' ? 'to the line' : `to ${after.name.split(' to ')[1]}`} <DeltaPill keep s={next} level={partLevel(after, 0, focus) / 1000} bare size="s" /></button> : null}
      </article>
    )
  }
  return (
    <section ref={all} class="cs-corners" aria-label="Corner by corner">
      <h2 class="k-head">Corner by corner</h2><CardLink st={st} />
      {chosen ? <CornerPanel st={st} corner={chosen} beside={beside} /> : null}
      <div ref={box} class="cs-cards">{answer.corners.filter((c) => row || c !== chosen).map(card)}</div>
      <AllParts st={st} />
    </section>
  )
}
export default CornerCards
