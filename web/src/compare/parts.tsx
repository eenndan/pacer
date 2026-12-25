// The studio's parts that its first picture does without (WEB-348): the charts and the corners stand under the films, or behind a tab. They are
// asked for as the page is drawn, and until they are here their place is held, so nothing moves.
import type { ComponentProps } from 'preact'
import { soon } from '../kit/soon'
import { Later } from '../social/ui'
import { chartHeight } from './chartSize'
import type { Charts as TheCharts } from './Charts'
import type { CornerCards as TheCards } from './CornerCards'
import { rowsFor } from './Rows'

const charts = soon(() => import('./Charts').then((m) => ({ default: m.Charts }))), corners = soon(() => import('./CornerCards').then((m) => ({ default: m.CornerCards })))

/** Over the rows stands a line of buttons, 44 px and 8 under it. */
export function Charts(props: ComponentProps<typeof TheCharts>) {
  const { channels, slots } = props.st.s, shown = channels.filter((c) => rowsFor(slots.length).includes(c))
  return <Later load={charts} with={props} hold={<div aria-busy="true" style={{ height: `${52 + chartHeight(shown.length ? shown : ['speed'], slots.length, props.phone)}px` }} />} />
}
export const CornerCards = (props: ComponentProps<typeof TheCards>) => <Later load={corners} with={props} hold={<div aria-busy="true" style={{ height: '224px' }} />} />
