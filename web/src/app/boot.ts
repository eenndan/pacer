// The lazy entry of the session view. A stub: WEB-14/18 replace it with the real view.
// It renders with Preact (only ever loaded in this chunk, never on the critical path).

import { h, render } from 'preact'
import type { ChapterFile } from '../contracts'
import { formatBytes } from '../ack'

export async function boot(files: ChapterFile[], root: HTMLElement): Promise<void> {
  const fixture = window.__fixtureSession
  root.textContent = '' // drop the static drop/ack markup; Preact owns #app from here
  document.body.classList.remove('acked')
  render(
    h(
      'main',
      { style: 'flex:1;padding:24px;max-width:760px;margin:0 auto' },
      h('h2', { style: 'margin:0 0 8px' }, fixture ? fixture.name : 'scanning…'),
      fixture
        ? h('p', { class: 'note' }, `fixture session · ${fixture.laps.length} laps · fastest ${fixture.summary.fastestS?.toFixed(3) ?? '—'} s`)
        : null,
      h(
        'ul',
        null,
        files.map((f) => h('li', { key: f.name }, `${f.name} — ${formatBytes(f.file.size)}`)),
      ),
    ),
    root,
  )
}
