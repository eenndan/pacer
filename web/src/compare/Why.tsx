// Under a phone's film (WEB-334): the corner that is shown, in one line, as the pinned pictures leave no table in sight. The one that was chosen, or on the
// whole lap the one the laps come to next. Every figure is the corner table's (CornerCards.tsx Cells): by how much the lap looked at differs, and nothing
// where GPS can't tell. A press opens the table.
import { useMemo, useState } from 'preact/hooks'
import { U } from '../app/format'
import { Icon } from '../kit/Icon'
import { nameIn } from './names'
import { barAt, differsAt, longerM, lossesOf, nearer, signed, slower } from './say'
import { atFraction } from '../social/maths'
import { cornerPlayed, heldCorner, isThird, rowsOf } from './walk'
import { type Studio, useCursor, useStudio } from './store'
import { type CornerCard, partLevel, speedLevel } from './types'
import './Why.css'

/** On the whole lap: a corner holds the line from half way after the one before it to half way to the next. */
export const cornerNow = (all: readonly CornerCard[], f: number): number => { const i = all.findIndex((c, k) => !all[k + 1] || f <= (c.exit + all[k + 1]!.enter) / 2); return i }

type Is = 'gain' | 'loss' | 'level'
interface Cell { name: string; text: string; unit?: string; is: Is; said: string }
const speed = (name: string, own: number, ref: number, level: number): Cell => { const by = own - ref, far = slower(own, ref), told = Math.abs(by) >= level; return { name, text: told ? `${by > 0 ? '+' : '−'}${far}` : 'Level', unit: told ? U.speed : undefined, is: told ? (by > 0 ? 'gain' : 'loss') : 'level', said: `${name.toLowerCase()} ${told ? `${far} ${U.speed} ${by > 0 ? 'faster' : 'slower'}` : 'level'}` } }
/** `lap`: the one that is shown beside the reference, which need not be the one whose losses are listed (a pass that is played, WEB-333). */
export default function Why(props: { st: Studio; lap: number; open: () => void }) {
  const { st, lap: focus } = props, answer = useStudio(st, (s) => s.answer), part = useStudio(st, (s) => s.part), holds = useStudio(st, (s) => (s.part === null ? s.holds : null)), slots = useStudio(st, (s) => s.slots), stretch = useStudio(st, (s) => s.stretch), all = answer?.corners ?? [], [near, come] = useState(0)
  useCursor(st, () => { const i = cornerNow(all, st.at); if (i >= 0) come(i) }, [answer])
  const blind = useMemo(() => new Set(answer && focus ? lossesOf(answer, focus).blind.map((r) => r.part) : []), [answer, focus])
  if (!answer || !focus || !slots[focus]) return null
  // While the films play the first of the ranking by themselves, the line over them says how much it is; here is what is different there, of that part.
  const own = holds ? heldCorner(answer, holds) : part ?? cornerPlayed(answer, stretch)?.part ?? null, c = holds || own !== null ? all.find((x) => x.part === own) : all[near], k = c?.part ?? holds?.from ?? part, p = k === null ? undefined : answer.parts[k]
  if (!p || k === null) return null
  const ms = p.ms[focus]! - p.ms[0]!, none = blind.has(k), far = Math.abs(ms) >= partLevel(p, 0, focus)
  const cells: Cell[] = [{ name: none ? 'Time' : far ? `${ms > 0 ? 'Lost' : 'Won'} in ${p.corner ? `C${p.corner}` : 'it'}` /* alone: right over it stands who is ahead on the lap so far, and five of five read the two as one */ : Math.abs(ms) < 5 ? 'Level' : `${ms > 0 ? 'Lost' : 'Won'}, unsure` /* "Too close 0.05 s": which way was asked by three of three */, text: none ? '–' : signed(Math.abs(ms)).replace('+', ''), unit: none ? undefined : 's', is: none || !far ? 'level' : ms > 0 ? 'loss' : 'gain', said: none ? 'no GPS here' : `${far ? (ms > 0 ? 'lost' : 'won') : `too close to tell, ${ms > 0 ? 'lost' : 'won'}`} ${signed(Math.abs(ms)).replace('+', '')} s` }]
  if (holds && !none) cells.length = 0
  if (c) {
    const own = c.laps[focus]!, ref = c.laps[0]!
    for (const [name, key] of [['Slowest', 'min'], ['Exit', 'exit']] as const) cells.push(speed(name, own[key], ref[key], speedLevel(answer, focus)))
    const by = differsAt(answer, c, focus).brakeM, m = nearer(own.brakeM, ref.brakeM), known = own.brakeM !== null && ref.brakeM !== null, longer = longerM(answer, c, focus), one = own.brakeM === null ? null : Math.round(own.brakeM * U.m), other = nameIn(slots, slots[0]!), bar = barAt(answer, c, focus), rest = (x: ReturnType<typeof barAt>) => (x === 'after' ? 'only past the apex' : x === null ? 'with no brake point' : 'only briefly')
    if (longer) cells.push({ name: longer > 0 ? 'Brakes longer' : 'Brakes shorter', text: `${Math.round(Math.abs(longer) * U.m)}`, unit: U.dist, is: 'level', said: `brakes ${Math.round(Math.abs(longer) * U.m)} ${U.dist} ${longer > 0 ? 'longer' : 'shorter'}` })
    // Only one of the two brakes before the apex: "–" stood here beside its bar in the chart.
    else if (!known && (one !== null || bar !== null)) cells.push(one !== null ? { name: 'Brakes', text: `~${one}`, unit: U.dist, is: 'level', said: `brakes ${one} ${U.dist} before the apex, ${other} ${rest(barAt(answer, c, 0))}` } : { name: 'Brakes', text: bar === 'after' ? 'After apex' : 'Brief', is: 'level', said: `brakes ${rest(bar)}` })
    else cells.push({ name: known && by ? (by > 0 ? 'Brakes early' : 'Brakes late') : 'Brakes', text: !known ? '–' : by ? `${m}` : 'Level', unit: known && by ? U.dist : undefined, is: 'level', said: !known ? 'no brake point on both laps' : by ? `brakes ${m} ${U.dist} ${by > 0 ? 'earlier' : 'later'}` : 'brakes at about the same place' })
  } else if (!none && holds && holds.from !== holds.to) {
    // Several parts together: what of them is told by itself, else that none is. "Start +3, Top Level, End −5" was asked whose and of what, and "No one part alone" stood over one that had more than half (SRV-104.30).
    const r = rowsOf(answer, focus), all = [...r.lose, ...r.gain], third = isThird(holds), [f, t] = holds.span, of = third ? all.filter((x) => { const m = (answer.parts[x.from]!.from + answer.parts[x.to]!.to) / 2; return x.ms > 0 && m >= f && m <= t }) : all.find((x) => x.run && x.from === holds.from && x.to === holds.to)?.of, y = of && [...of].sort((p, q) => Math.abs(q.ms) - Math.abs(p.ms)).find((x) => third || answer.parts.slice(holds.from, holds.to + 1).every((p) => Math.abs(p.ms[focus]! - p.ms[0]!) <= Math.abs(x.ms)))
    cells.push(y ? { name: 'The most in it', text: `${y.name.replace(' to ', ' \u2013 ')}, ${signed(Math.abs(y.ms)).slice(1)} s`, is: 'level', said: `the most in it is ${y.name}, ${signed(Math.abs(y.ms)).slice(1)} s` } : { name: 'No one part alone', text: 'All of it together', is: 'level', said: 'all of it together, no one part alone' })
  } else if (!none) {
    // No corner's: how fast both are where it begins, at the most and where it ends.
    const { from, to } = p, v = (i: number) => { const s = answer.laps[i]!.lap.speed; return Array.from({ length: 33 }, (_, j) => atFraction(s, from + ((to - from) * j) / 32)) }, [a, b] = [v(0), v(focus)]
    for (const [name, x, y] of [['Start', a[0]!, b[0]!], ['Top', Math.max(...a), Math.max(...b)], ['End', a[32]!, b[32]!]] as const) cells.push(speed(name, y, x, speedLevel(answer, focus)))
  }
  const name = holds && !c ? holds.name : p.name.replace(' to ', ' – ')
  return (
    <button type="button" class="wy" aria-label={`${holds && !c ? name : p.name}, ${nameIn(slots, slots[focus]!)}: ${cells.map((x) => x.said).join(', ')}. Open the corners`} onClick={() => { if (part !== k && !(holds && !c && holds.from !== holds.to)) st.select(k, st.s.playing); props.open() }}>
      <b class="wy-n">{name}</b>
      {/* Not one's own: whose it is, as what to try right under it is one's own (SRV-104). */}{slots[focus]!.post.mine && slots.filter((x) => x.post.mine).length < 2 ? null : <i class="cs-dot" data-slot={focus} aria-hidden="true">{focus + 1}</i>}
      {cells.map((x) => <span key={x.name} class="wy-c"><small>{x.name}</small><b class="tnum" data-is={x.is}>{x.text}{x.unit ? <i>{x.unit}</i> : null}</b></span>)}
      <Icon name="caret-right" size={16} />
    </button>
  )
}
