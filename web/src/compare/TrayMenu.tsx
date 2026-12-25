// What can be done with one lap on the table: the sheet behind a press on it (WEB-212), and behind that press it loads (WEB-348).
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { to } from '../social/routes'
import { attachOf } from './attachOf'
import { nameOf } from './names'
import { openPicker } from './pick'
import type { Studio } from './store'

export function menu(st: Studio, i: number, act: (st: Studio, id: string, from: HTMLElement) => void): void {
  const x = st.s.slots[i]!, { post } = x, name = nameOf(post), icon = (n: Parameters<typeof Icon>[0]['name']) => <Icon name={n} size={22} />
  void openSheet({ title: `${name}, ${post.track.name}` }, (close) => {
    const row = (n: Parameters<typeof Icon>[0]['name'], title: string, run: () => void, on = false) => <SheetRow icon={icon(n)} title={title} on={on} onClick={() => { close(); run() }} />
    return <>
      {i ? row('push-pin', 'Make it the reference', () => st.refer(i)) : null}
      {i && i !== st.s.focus ? row('chart-line', 'Losses and video of this lap', () => st.look(i)) : null}
      {x.local ? null : <SheetRow icon={icon('arrow-right')} title="Open the lap" href={to.lap(post.id)} />}
      {row('swap', 'Replace it', () => openPicker(st, i))}
      {i && i === st.s.focus && attachOf(st) && !st.s.slots.some((y) => y.post.source) ? row('lightning', 'Challenge to a duel', () => act(st, 'duel', document.body)) : null}
      {st.s.slots.length > 1 ? row('trash', 'Take it out', () => st.remove(i)) : null}
    </>
  })
}
