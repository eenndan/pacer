// How the track is drawn, behind one button (SRV-101): "Quicker / Gain / Speed", "Race" and "Whole track" stood over every comparison; seven of eight did not know what they were, and one of eight pressed one.
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { type Studio, useStudio } from './store'
import type { MapShows } from './types'

const ALL: readonly [MapShows, string, string][] = [['quicker', 'Who is quicker where', 'In the colour of the quicker one'], ['gain', 'Time lost and won', 'Wide where it is lost, thin where it is won'], ['speed', 'Speed', 'Of the lap that is looked at'], ['lines', 'Lines driven', 'With where each brakes']]

const INK: Record<MapShows, string> = { quicker: 'linear-gradient(90deg, var(--me) 50%, var(--rival) 50%)', gain: 'linear-gradient(90deg, var(--loss) 50%, var(--gain) 50%)', speed: 'linear-gradient(90deg, #7a1f0a, #ff7a3c, #fff3e6)', lines: 'linear-gradient(var(--me) 33%, transparent 33% 66%, var(--rival) 66%)' }

/** `lines`: this map has them. `race`: the pictures have no way to a race of their own. `far`: it may follow the laps, or show the whole track. */
export function MapView(props: { st: Studio; lines?: boolean; race?: boolean; far?: boolean; /** As it stands where nothing was chosen. */ is: MapShows }) {
  const { st, is } = props, n = useStudio(st, (s) => s.slots.length), race = useStudio(st, (s) => s.race), whole = useStudio(st, (s) => s.far), of = ALL.filter(([v]) => v === 'lines' ? props.lines : n > 1 || (v === 'speed' && props.lines)), wide = <Icon name="arrows-out" size={18} />
  // One lap alone has nothing to choose but that.
  if (of.length < 2) return props.far ? <button type="button" class="k-btn small" aria-pressed={whole} onClick={() => st.set({ far: !whole })}>{wide}Whole track</button> : null
  const end = race && props.race ? <button type="button" class="k-btn small" onClick={() => st.runRace(false)}><Icon name="x" size={18} />End race</button> : null
  return <><button type="button" class="k-btn small" aria-haspopup="dialog" onClick={() => void openSheet({ title: 'Map view' }, (close) => <>
    {of.map(([v, title, line]) => <SheetRow key={v} icon={<i aria-hidden="true" style={{ width: '24px', height: '6px', borderRadius: '3px', background: INK[v], ...(v === 'gain' ? { height: '12px', borderRadius: 0, clipPath: 'polygon(0 0, 100% 35%, 100% 65%, 0 100%)' } : {}) }} />} title={title} line={line} on={v === is} onClick={() => { st.set({ shows: v }); close() }} />)}
    {props.far ? <SheetRow icon={wide} title={whole ? 'Stay close to the laps' : 'Whole track'} onClick={() => { st.set({ far: !whole }); close() }} /> : null}
    {props.race && n > 1 && !race ? <SheetRow icon={<Icon name="flag-checkered" size={20} />} title="Race" line="All from the line at once, by the clock" onClick={() => { st.runRace(true); close() }} /> : null}
  </>)}><Icon name="map-trifold" size={18} />Map view</button>{end}</>
}
