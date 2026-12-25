// The studio's parts that its first picture does without (WEB-348): the charts, the corners and the map stand beside the films or under them, or
// behind a tab. Where all are in sight (`inSight`) they are asked for along with the laps; until they are here their place is held, so nothing moves.
import type { ComponentProps } from 'preact'
import { soon } from '../kit/soon'
import { Later } from '../social/ui'
import { chartHeight } from './chartSize'
import type { Charts as TheCharts } from './Charts'
import type { CornerCards as TheCards } from './CornerCards'
import type { QuickMap as TheMap } from './QuickMap'
import { rowsFor } from './Rows'
import './QuickMap.css'

const charts = soon(() => import('./Charts').then((m) => ({ default: m.Charts }))), corners = soon(() => import('./CornerCards').then((m) => ({ default: m.CornerCards }))), map = soon(() => import('./QuickMap').then((m) => ({ default: m.QuickMap })))
/** No phone: nothing of it is behind a tab. */
export const inSight = (): void => { for (const load of [map, charts, corners]) load.near.onFocus() }

/** Over the rows stands a line of buttons, 44 px and 8 under it. */
export function Charts(props: ComponentProps<typeof TheCharts>) {
  const { channels, slots } = props.st.s, shown = channels.filter((c) => rowsFor(slots.length).includes(c))
  return <Later load={charts} with={props} hold={<div aria-busy="true" style={{ height: `${52 + chartHeight(shown.length ? shown : ['speed'], slots.length, props.phone)}px` }} />} />
}
export const CornerCards = (props: ComponentProps<typeof TheCards>) => <Later load={corners} with={props} hold={<div aria-busy="true" style={{ height: '224px' }} />} />
/** Its picture, the row of four and the line under it. */
export const QuickMap = (props: ComponentProps<typeof TheMap>) => <Later load={map} with={props} hold={<div class="cs-map" aria-busy="true"><div class="cs-map-box" /><div class="cs-map-foot wait" /><p class="cs-map-line k-meta">{'\u00a0'}</p></div>} />
