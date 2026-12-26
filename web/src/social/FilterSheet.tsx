// Home's filters in a sheet (WEB-213): chosen here, shown at once by one button; the address holds them (filters.ts).
import { trackNames } from '../boards/names'
import { useState } from 'preact/hooks'
import { Chip } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { CONDITIONS, VEHICLE_CLASSES, type FeedScope } from './contracts'
import { WHEN, writeFilters, type FilterName, type Filters } from './filters'
import { to } from './routes'
import { useAsync } from './ui'

function Choices(props: { scope: FeedScope; f: Filters; close: () => void; refresh: () => void }) {
  const [f, set] = useState(props.f), tracks = useAsync(() => trackNames(), [], 'still')
  const row = (name: FilterName, title: string, all: readonly (readonly [string, string])[]) => (
    <section aria-label={title}>
      <h3 class="k-meta">{title}</h3>
      <div class="fd-choices">{all.map(([v, t]) => <Chip key={v} on={f[name] === v} onClick={() => set({ ...f, [name]: f[name] === v ? '' : v })}>{t}</Chip>)}</div>
    </section>
  )
  const same = (a: readonly string[]) => a.map((x) => [x, x] as const), q = writeFilters(f)
  return (
    <div class="fd-filters">
      {row('sort', 'Order', [['pace', 'Nearest the record first']])}
      {row('class', 'Class', same(VEHICLE_CLASSES))}
      {row('cond', 'Conditions', same(CONDITIONS))}
      {row('when', 'Shared', WHEN)}
      {row('video', 'Video', [['1', 'Has video']])}
      {row('track', 'Track', tracks.data?.map((t) => [t.id, t.name] as const) ?? [])}
      <div class="fd-filters-end">
        <button type="button" class="k-icon-btn" aria-label="Refresh" title="Refresh (R)" onClick={() => { props.close(); props.refresh() }}><Icon name="arrow-counter-clockwise" /></button>
        {q ? <button type="button" class="k-btn" onClick={() => set({})}>Clear</button> : null}
        <button type="button" class="k-btn primary" onClick={() => { props.close(); location.replace(to.home(props.scope, q)) }}>Show laps</button>
      </div>
    </div>
  )
}
export const openFilters = (scope: FeedScope, f: Filters, refresh: () => void) => openSheet({ title: 'Filters' }, (close) => <Choices scope={scope} f={f} close={close} refresh={refresh} />)
