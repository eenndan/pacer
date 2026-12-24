// Every corner as a card (WEB-212): how each lap went through it. The chosen one opens to the whole table.
import { gently } from '../kit/theme'
import { useEffect, useRef } from 'preact/hooks'
import { U, kmh } from '../app/format'
import { DeltaPill } from '../kit/marks'
import { nameOf } from './CompareStage'
import { type Studio, useStudio } from './store'
import { type CornerCard, LEVEL_MS, partLevel } from './types'
import './CornerCards.css'

const ROWS = [['entry', 'Entry'], ['min', 'Slowest'], ['exit', 'Exit']] as const
export function CornerCards(props: { st: Studio }) {
  const { st } = props, answer = useStudio(st, (s) => s.answer), slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part)
  const box = useRef<HTMLDivElement>(null)
  // The chosen one into sight, sideways only: the page stays where it is.
  useEffect(() => {
    const b = box.current, el = b?.querySelector<HTMLElement>('[data-on]')
    if (b && el) b.scrollTo({ left: el.offsetLeft - (b.clientWidth - el.clientWidth) / 2, behavior: gently() })
  }, [part])
  if (!answer) return <div class="cs-cards" aria-busy="true">{[0, 1, 2, 3, 4].map((i) => <span key={i} class="k-skel cs-card" />)}</div>
  if (!answer.corners.length) return null
  const card = (c: CornerCard) => {
    const on = c.part === part || c.part === (part ?? -9) - 1, d = st.lossMs(c.part) / 1000, after = answer.parts[c.part + 1], next = after && focus ? st.lossMs(c.part + 1) / 1000 : 0
    const cell = (i: number, k: (typeof ROWS)[number][0]) => {
      const v = c.laps[i]![k], by = v - c.laps[0]![k], far = i && Math.abs(by) >= LEVEL_MS
      return <td key={i} class="tnum">{kmh(v)}{far ? <small data-is={by > 0 ? 'gain' : 'loss'}>{by > 0 ? '+' : '−'}{kmh(Math.abs(by))}</small> : null}</td>
    }
    return (
      <article key={c.n} class="cs-card" data-on={on || undefined}>
        <button type="button" class="cs-card-top" aria-pressed={c.part === part} onClick={() => (c.part === part ? st.whole() : st.select(c.part))} aria-label={`C${c.n}, ${c.left ? 'left' : 'right'} ${Math.round(Math.abs(c.turnDeg))} degrees`}>
          <b>C{c.n}</b><span>{c.left ? 'Left' : 'Right'} {Math.round(Math.abs(c.turnDeg))}°</span>{focus ? <DeltaPill s={d} level={partLevel(answer.parts[c.part]!, 0, focus) / 1000} size="s" /> : null}
        </button>
        <table>
          <thead><tr><td>{U.speed}</td>{slots.map((x, i) => <th key={x.key} scope="col"><i class="cs-dot" data-slot={i} title={nameOf(x.post)}>{i + 1}</i></th>)}</tr></thead>
          <tbody>
            {ROWS.map(([k, name]) => <tr key={k}><th scope="row">{name}</th>{slots.map((_, i) => cell(i, k))}</tr>)}
            <tr><th scope="row">Brakes</th>{slots.map((_, i) => { const m = c.laps[i]!.brakeM; return <td key={i} class="tnum">{m === null ? '–' : <>~{Math.round(m * U.m)} {U.dist}</>}</td> })}</tr>
          </tbody>
        </table>
        {focus && after && Math.abs(next) >= partLevel(after, 0, focus) / 1000 ? <button type="button" class="cs-then" onClick={() => st.select(c.part + 1)}>Then {after.name.split(' to ')[1] === 'line' ? 'to the line' : `to ${after.name.split(' to ')[1]}`} <DeltaPill s={Math.round(next * 100) / 100} level={partLevel(after, 0, focus) / 1000} bare size="s" /></button> : null}
      </article>
    )
  }
  return (
    <section class="cs-corners" aria-label="Corner by corner">
      <h2 class="k-head">Corner by corner</h2>
      <div ref={box} class="cs-cards">{answer.corners.map(card)}</div>
    </section>
  )
}
