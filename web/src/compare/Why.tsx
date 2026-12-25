// Under a phone's film (WEB-334): the corner that is shown, in one line, as the pinned pictures leave no table in sight. The one that was chosen, or on the
// whole lap the one the laps come to next. Every figure is the corner table's (CornerCards.tsx Cells): by how much the lap looked at differs, and nothing
// where GPS can't tell. A press opens the table.
import { useMemo, useState } from 'preact/hooks'
import { U, kmh } from '../app/format'
import { Icon } from '../kit/Icon'
import { nameIn } from './names'
import { differsAt, lossesOf, signed } from './say'
import { type Studio, useCursor, useStudio } from './store'
import { type CornerCard, LEVEL_MS, partLevel } from './types'
import './Why.css'

/** On the whole lap: a corner holds the line from half way after the one before it to half way to the next. */
export const cornerNow = (all: readonly CornerCard[], f: number): number => { const i = all.findIndex((c, k) => !all[k + 1] || f <= (c.exit + all[k + 1]!.enter) / 2); return i }

type Is = 'gain' | 'loss' | 'level'
/** `lap`: the one that is shown beside the reference, which need not be the one whose losses are listed (a pass that is played, WEB-333). */
export default function Why(props: { st: Studio; lap: number; open: () => void }) {
  const { st, lap: focus } = props, answer = useStudio(st, (s) => s.answer), part = useStudio(st, (s) => s.part), slots = useStudio(st, (s) => s.slots), all = answer?.corners ?? [], [near, come] = useState(0)
  useCursor(st, () => { const i = cornerNow(all, st.at); if (i >= 0) come(i) }, [answer])
  const blind = useMemo(() => new Set(answer && focus ? lossesOf(answer, focus).blind.map((r) => r.part) : []), [answer, focus])
  if (!answer || !focus || !slots[focus]) return null
  const c = part === null ? all[near] : all.find((x) => x.part === part), k = c?.part ?? part, p = k === null ? undefined : answer.parts[k]
  if (!p || k === null) return null
  const ms = p.ms[focus]! - p.ms[0]!, none = blind.has(k), far = Math.abs(ms) >= partLevel(p, 0, focus)
  const cells: { name: string; text: string; unit?: string; is: Is; said: string }[] = [{ name: none ? 'Time' : far ? (ms > 0 ? 'Lost' : 'Won') : 'Level', text: none ? '–' : signed(ms), unit: none ? undefined : 's', is: none || !far ? 'level' : ms > 0 ? 'loss' : 'gain', said: none ? 'no GPS here' : `${far ? (ms > 0 ? 'lost' : 'won') : 'level,'} ${signed(Math.abs(ms)).replace('+', '')} s` }]
  if (c) {
    const own = c.laps[focus]!, ref = c.laps[0]!
    for (const [name, key] of [['Slowest', 'min'], ['Exit', 'exit']] as const) {
      const by = own[key] - ref[key], told = Math.abs(by) >= LEVEL_MS
      cells.push({ name, text: told ? `${by > 0 ? '+' : '−'}${kmh(Math.abs(by))}` : 'Level', unit: told ? U.speed : undefined, is: told ? (by > 0 ? 'gain' : 'loss') : 'level', said: `${name.toLowerCase()} ${told ? `${kmh(Math.abs(by))} ${U.speed} ${by > 0 ? 'faster' : 'slower'}` : 'level'}` })
    }
    const by = differsAt(answer, c, focus).brakeM, m = Math.round(Math.abs(by) * U.m), known = own.brakeM !== null && ref.brakeM !== null
    cells.push({ name: known && by ? (by > 0 ? 'Brakes early' : 'Brakes late') : 'Brakes', text: !known ? '–' : by ? `${m}` : 'Level', unit: known && by ? U.dist : undefined, is: 'level', said: !known ? 'no brake point on both laps' : by ? `brakes ${m} ${U.dist} ${by > 0 ? 'earlier' : 'later'}` : 'brakes at about the same place' })
  }
  const name = p.name.replace(' to ', ' – ')
  return (
    <button type="button" class="wy" aria-label={`${p.name}, ${nameIn(slots, slots[focus]!, slots[0]!)}: ${cells.map((x) => x.said).join(', ')}. Open the corners`} onClick={() => { if (part !== k) st.select(k, st.s.playing); props.open() }}>
      <b class="wy-n">{name}</b>
      {cells.map((x) => <span key={x.name} class="wy-c"><small>{x.name}</small><b class="tnum" data-is={x.is}>{x.text}{x.unit ? <i>{x.unit}</i> : null}</b></span>)}
      <Icon name="caret-right" size={16} />
    </button>
  )
}
