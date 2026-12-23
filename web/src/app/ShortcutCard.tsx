// WEB-161: the shortcut card (studio/help_dialog.ShortcutsDialog): what the keys do, in the desktop's groups and words
// (shortcutRows.ts), and under them the colour-blind palette, which the desktop's card names too.

import { openSheet } from '../cards/dialog'
import { Cues } from './Cues'
import { forKeys, ROWS } from './shortcutRows'

const MAC = /Mac|iPhone|iPad/.test(navigator.platform)

export function openCard(from: HTMLElement): void {
  openSheet(from, 'Keyboard shortcuts', (close) => (
    <div class="soc-sheet keys-card">
      <h2>Keyboard shortcuts</h2>
      {ROWS.map(([group, rows]) => (
        <section key={group}>
          <h3>{group}</h3>
          <dl>{rows.map(([k, what]) => <div key={k + what}><dt>{forKeys(k, MAC)}</dt><dd>{what}</dd></div>)}</dl>
        </section>
      ))}
      <Cues />
      <div class="soc-acts"><button type="button" autofocus onClick={close}>Close</button></div>
    </div>
  ))
}
