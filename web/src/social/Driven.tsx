// "How it was driven" (WEB-215): the lap corner by corner, each one a tap away from playing round and round. Beside another lap, what
// that one wins or loses there as well: signed as on the chart, the other lap minus this one.

import { useMemo, useState } from 'preact/hooks'
import { U, kmh, metres } from '../app/format'
import type { CompareAnswer } from '../compare/types'
import { Segmented } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { DeltaPill } from '../kit/marks'
import type { LapTelemetry } from './contracts'
import './driven.css'
import { type Corner, type CornerRow, type Learner, comparedOf, takeaway } from './learn'
import { stretchOf } from './lesson'
import { atFraction } from './maths'

const FIRST = 6, W = 112, H = 36
/** The speeds through it, from before the braking to past the exit. */
function Speeds(props: { a: LapTelemetry; b: LapTelemetry | null; row: CornerRow }) {
  const { a, b, row } = props, [from, till] = stretchOf(row, a.lengthM)
  const all = [a, ...(b ? [b] : [])].flatMap((l) => Array.from({ length: 29 }, (_, i) => atFraction(l.speed, from + ((till - from) * i) / 28))), lo = Math.min(...all), hi = Math.max(...all, lo + 4)
  const path = (l: LapTelemetry) => Array.from({ length: 29 }, (_, i) => `${i ? 'L' : 'M'}${((i / 28) * W).toFixed(1)} ${(H - 3 - ((atFraction(l.speed, from + ((till - from) * i) / 28) - lo) / (hi - lo || 1)) * (H - 6)).toFixed(1)}`).join('')
  return <svg class="dr-line" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">{b ? <path class="b" d={path(b)} /> : null}<path class="a" d={path(a)} /></svg>
}

export function Driven(props: {
  answer: CompareAnswer; /** How the lap beside is called: "My lap"; null: alone. */ other: string | null; /** The one who is to learn. */ who: Learner
  /** The corner that goes round. */ looping: number | null; now: number | null
  onLoop: (c: Corner) => void; onComment: (c: Corner) => void
}) {
  const { answer, other } = props, a = answer.laps[0]!.lap, b = other ? answer.laps[1]?.lap ?? null : null
  const [lost, setLost] = useState(false), [all, setAll] = useState(false)
  const { compared: c } = useMemo(() => comparedOf(answer, b ? 1 : 0), [answer, !!b])
  const own = (r: CornerRow) => Math.abs(r.dMs), order = lost && b ? [...c.rows].sort((p, q) => own(q) - own(p)) : c.rows
  const rows = all || order.length <= FIRST + 2 ? order : order.slice(0, FIRST)
  const timeOf = (r: Corner) => atFraction(a.t, r.exit) - atFraction(a.t, r.enter)
  const said = (r: CornerRow) => (Math.abs(r.dMs) < r.levelMs ? `${other} level` : `${other} ${(Math.abs(r.dMs) / 1000).toFixed(2)} s ${r.dMs > 0 ? 'quicker' : 'slower'}`)
  if (!c.rows.length) return <p class="k-meta">No corner stands out on this line.</p>
  return (
    <div class="dr">
      {b ? <div class="dr-head"><p>{takeaway(c, props.who)}</p>
        <Segmented label="Order" options={[{ value: 'track', label: 'Track order' }, { value: 'lost', label: 'Biggest first' }] as const} value={lost ? 'lost' : 'track'} onChange={(v) => setLost(v === 'lost')} /></div> : null}
      <ul>
        {rows.map((r) => {
          const loop = props.looping === r.n
          return (
            <li key={r.n} class={`${loop ? 'loop' : ''} ${props.now === r.n ? 'now' : ''}`}>
              <button type="button" class="dr-go" aria-pressed={loop} aria-label={`C${r.n} ${r.left ? 'left' : 'right'}: ${timeOf(r).toFixed(2)} s${b ? `, ${said(r)}` : ''}. ${kmh(r.a.entry)} in, slowest ${kmh(r.a.min)}, ${kmh(r.a.exit)} out ${U.speed}, ${r.a.brakeM === null ? 'no braking' : `brakes ${metres(r.a.brakeM)} before apex`}. ${loop ? 'Stop' : 'Loop'} it`} onClick={() => props.onLoop(r)}>
                <span class="dr-play"><Icon name={loop ? 'pause' : 'play'} fill size={18} /></span>
                <span class="dr-name"><b>C{r.n}</b><span>{r.left ? 'Left' : 'Right'} {Math.round(Math.abs(r.turnDeg) / 5) * 5}°</span></span>
                <Speeds a={a} b={b} row={r} />
                <span class="dr-kmh"><b>{kmh(r.a.min)}</b><span>{kmh(r.a.entry)} in · {kmh(r.a.exit)} out</span></span>
                <span class="dr-brake"><b>{r.a.brakeM === null ? '—' : metres(r.a.brakeM)}</b><span>{r.a.brakeM === null ? 'no braking' : 'brakes before apex'}</span></span>
                <span class="dr-t"><b>{timeOf(r).toFixed(2)} s</b>{b ? <DeltaPill s={-r.dMs / 1000} level={r.levelMs / 1000} size="s" /> : null}</span>
              </button>
              <button type="button" class="k-icon-btn dr-say" aria-label={`Comment on C${r.n}`} title="Comment here" onClick={() => props.onComment(r)}><Icon name="chat-circle" size={20} /></button>
            </li>
          )
        })}
      </ul>
      {rows.length < order.length ? <button type="button" class="k-btn small dr-more" onClick={() => setAll(true)}>All {order.length} corners</button> : null}
      <p class="k-meta dr-foot">Slowest point in {U.speed}.{b ? <> {other} against this lap; ▲ is quicker. Straights <DeltaPill bare size="s" s={-c.straightsMs / 1000} level={c.straightsLevelMs / 1000} />, lap <DeltaPill bare size="s" s={-c.lapMs / 1000} level={c.lapLevelMs / 1000} />.</> : null}</p>
    </div>
  )
}
