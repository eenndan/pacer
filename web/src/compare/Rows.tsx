// Which rows the charts have, and in what order (WEB-253). Every move is a button: no dragging is asked of anybody.
import { Icon } from '../kit/Icon'
import { Segmented } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { ALL, type Studio, useStudio } from './store'
import type { Axis, Channel } from './types'

export const LABEL: Record<Channel, string> = { delta: 'Gap', speed: 'Speed', diff: 'Speed difference', across: 'Across g', along: 'Along g', pedals: 'Brake and coast' }
/** On a chip: the beginning of its name. */
export const SHORT: Partial<Record<Channel, string>> = { diff: 'Speed diff', pedals: 'Brake' }
export const AXES: readonly { value: Axis; label: string }[] = [{ value: 'm', label: 'Distance' }, { value: 's', label: 'Time' }]
export const rowsFor = (slots: number): readonly Channel[] => ALL.filter((ch) => slots > 1 || (ch !== 'delta' && ch !== 'diff'))

function List({ st }: { st: Studio }) {
  const channels = useStudio(st, (s) => s.channels), axis = useStudio(st, (s) => s.axis), slots = useStudio(st, (s) => s.slots), can = rowsFor(slots.length), shown = channels.filter((c) => can.includes(c))
  const move = (ch: Channel, by: 1 | -1, e: MouseEvent): void => {
    const to = channels.indexOf(shown[shown.indexOf(ch) + by]!), next = channels.filter((c) => c !== ch), box = (e.currentTarget as HTMLElement).closest('ul')!, way = by < 0 ? 'up' : 'down'
    next.splice(to, 0, ch)
    st.rows(next)
    // The hand stays on the row it moves; at an end, on the way back.
    requestAnimationFrame(() => { const all = box.querySelectorAll<HTMLButtonElement>(`[data-ch=${ch}] button[data-way]`), b = [...all].find((x) => x.dataset.way === way && !x.disabled) ?? [...all].find((x) => !x.disabled); b?.focus() })
  }
  const row = (ch: Channel) => {
    const i = shown.indexOf(ch), on = i >= 0
    return (
      <li key={ch} data-ch={ch}>
        <button type="button" class="cs-rows-on" aria-pressed={on} disabled={on && shown.length === 1} onClick={() => st.row(ch)}><Icon name={on ? 'eye' : 'eye-slash'} size={20} />{LABEL[ch]}</button>
        {on ? <><button type="button" class="k-icon-btn" data-way="up" aria-label={`${LABEL[ch]} up`} disabled={!i} onClick={(e) => move(ch, -1, e)}><Icon name="caret-up" size={18} /></button>
          <button type="button" class="k-icon-btn" data-way="down" aria-label={`${LABEL[ch]} down`} disabled={i === shown.length - 1} onClick={(e) => move(ch, 1, e)}><Icon name="caret-down" size={18} /></button></> : null}
      </li>
    )
  }
  return <div class="cs-rows"><ul>{[...shown, ...can.filter((c) => !shown.includes(c))].map(row)}</ul><Segmented label="Along the bottom" options={AXES} value={axis} onChange={(a) => st.along(a)} /></div>
}
export const openRows = (st: Studio): void => void openSheet({ title: 'Chart rows' }, () => <List st={st} />)
