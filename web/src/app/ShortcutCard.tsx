// WEB-161: the shortcut card (studio/help_dialog.ShortcutsDialog): what the keys do, in the desktop's groups and words
// (shortcutRows.ts), and under them the colour-blind palette, which the desktop's card names too. A <dialog> of its own:
// cards/dialog.tsx would bring the social pages' code with it.

import { focusBack } from '../kit/back'
import { render } from 'preact'
import { modal } from '../kit/modal'
import { Cues, LetterKeys } from './Cues'
import './shortcutCard.css'
import { forKeys, MAC, ROWS } from './shortcutRows'

export function openCard(from: HTMLElement): void {
  if (document.querySelector('.keys-card') || !document.querySelector('main.session > .main')?.getClientRects().length) return   // the page it was asked for on was left meanwhile (WEB-185)
  const box = document.createElement('dialog'), close = (): void => box.close()
  box.className = 'keys-card'
  box.setAttribute('aria-label', 'Keyboard shortcuts')
  box.addEventListener('keydown', (e) => e.stopPropagation())
  box.addEventListener('pointerdown', (e) => { if (e.target === box) close() })
  box.addEventListener('close', () => {
    removeEventListener('hashchange', close)
    render(null, box)
    box.remove()
    focusBack(from, null, {})
  })
  addEventListener('hashchange', close)
  document.body.append(box)
  render(
    <div>
      <h2>Keyboard shortcuts</h2>
      {ROWS.map(([group, rows]) => (
        <section key={group}>
          <h3>{group}</h3>
          <dl>{rows.map(([k, what]) => <div key={k + what}><dt>{forKeys(k, MAC)}</dt><dd>{what}</dd></div>)}</dl>
        </section>
      ))}
      <LetterKeys />
      <Cues />
      <p><button type="button" autofocus onClick={close}>Close</button></p>
    </div>, box)
  modal(box)
}
