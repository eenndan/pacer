// The drawn drive in the studio (WEB-290): the store's laps, cursor and chosen part, given to DriveMap.tsx; and the choices over it.
import { outsOn, runsOf } from './spread'
import { useMemo } from 'preact/hooks'
import { DriveMap, type Join } from './DriveMap'
import { MapView } from './MapView'
import { RaceLadder } from './RaceLadder'
import { sayIn } from './lit'
import { nameIn } from './names'
import { type Studio, useStudio } from './store'

export default function DriveStage(props: { st: Studio; hold: { current: (on: boolean) => void } }) {
  const { st } = props, slots = useStudio(st, (s) => s.slots), answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), stretch = useStudio(st, (s) => s.stretch), by = useStudio(st, (s) => s.by), shows = useStudio(st, (s) => s.shows), whole = useStudio(st, (s) => s.far)
  const laps = useMemo(() => st.laps, [answer, slots])
  const join: Join = useMemo(() => (move) => { const tell = () => move(st.at, st.s.sync === 'place' ? null : st.laps.map((_, i) => st.placeOf(i))); tell(); return st.onCursor(tell) }, [st])
  const p = part === null ? null : answer?.parts[part]
  return <DriveMap laps={laps} parts={answer?.parts} runs={useMemo(() => (answer && laps.length === 2 ? runsOf(answer, 1) : undefined), [answer, laps.length])} outs={useMemo(() => (answer && focus ? outsOn(answer, focus) : undefined), [answer, focus])} corners={answer?.corners} focus={focus} shows={shows === 'gain' || shows === 'speed' ? shows : 'quicker'} join={join} mark={useMemo(() => (answer && part === null && stretch[0] <= 0 && stretch[1] >= 1 && document.querySelector('.cs-phone') ? sayIn(answer, st.s)?.at : null), [answer, slots, focus, part, stretch, by])} follow={!whole} hold={props.hold} lit={useMemo(() => (p ? [p.from, p.to] : null), [p])}
    onPart={(k) => (k === part ? st.whole() : st.select(k))} label={`The track from above: ${slots.map((x) => nameIn(slots, x, slots[focus])).join(' and ')} on it`} />
}

export function DriveTools(props: { st: Studio }) {
  const { st } = props, race = useStudio(st, (s) => s.race), shows = useStudio(st, (s) => s.shows)
  return (<>
    <div class="dm-tools"><MapView st={st} race far is={shows === 'gain' || shows === 'speed' ? shows : 'quicker'} /></div>
    {race ? <RaceLadder st={st} below /> : null}
  </>)
}
