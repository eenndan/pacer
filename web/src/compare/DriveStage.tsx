// The drawn drive in the studio (WEB-290): the store's laps, cursor and chosen part, given to DriveMap.tsx; and the choices over it.
import { outsOn, runsOf } from './spread'
import { useMemo } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { Segmented } from '../kit/controls'
import { DriveMap, type Join } from './DriveMap'
import { RaceLadder } from './RaceLadder'
import { nameIn } from './names'
import { type Studio, useStudio } from './store'

export default function DriveStage(props: { st: Studio; hold: { current: (on: boolean) => void } }) {
  const { st } = props, slots = useStudio(st, (s) => s.slots), answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), shows = useStudio(st, (s) => s.shows), whole = useStudio(st, (s) => s.far)
  const laps = useMemo(() => st.laps, [answer, slots])
  const join: Join = useMemo(() => (move) => { const tell = () => move(st.at, st.s.sync === 'place' ? null : st.laps.map((_, i) => st.placeOf(i))); tell(); return st.onCursor(tell) }, [st])
  const p = part === null ? null : answer?.parts[part]
  return <DriveMap laps={laps} parts={answer?.parts} runs={useMemo(() => (answer && laps.length === 2 ? runsOf(answer, 1) : undefined), [answer, laps.length])} outs={useMemo(() => (answer && focus ? outsOn(answer, focus) : undefined), [answer, focus])} corners={answer?.corners} focus={focus} shows={shows === 'gain' || shows === 'speed' ? shows : 'quicker'} join={join} follow={!whole} hold={props.hold} lit={useMemo(() => (p ? [p.from, p.to] : null), [p])}
    onPart={(k) => (k === part ? st.whole() : st.select(k))} label={`The track from above: ${slots.map((x) => nameIn(slots, x, slots[focus])).join(' and ')} on it`} />
}

const SHOWS = [{ value: 'quicker', label: 'Quicker' }, { value: 'gain', label: 'Gain' }, { value: 'speed', label: 'Speed' }] as const
export function DriveTools(props: { st: Studio }) {
  const { st } = props, n = useStudio(st, (s) => s.slots.length), race = useStudio(st, (s) => s.race), shows = useStudio(st, (s) => s.shows), whole = useStudio(st, (s) => s.far)
  return (<>
    <div class="dm-tools">
      {n > 1 ? <Segmented label="What the track shows" options={SHOWS} value={shows === 'gain' || shows === 'speed' ? shows : 'quicker'} onChange={(v) => st.set({ shows: v })} /> : null}
      <button type="button" class="k-btn small" aria-pressed={whole} onClick={() => st.set({ far: !whole })}><Icon name="arrows-out" size={18} />Whole track</button>
      {n > 1 ? <button type="button" class="k-btn small" aria-pressed={race} onClick={() => st.runRace(!race)}><Icon name={race ? 'x' : 'flag-checkered'} size={18} />{race ? 'End race' : 'Race'}</button> : null}
    </div>
    {race ? <RaceLadder st={st} below /> : null}
  </>)
}
