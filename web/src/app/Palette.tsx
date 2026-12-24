// WEB-176: ⌘K (studio/command_palette.py): find a command of the analysis page by its name and run it. Its own chunk, fetched at the
// first ⌘K. Nothing is listed by hand: the keys are the shortcut card's rows (shortcutRows.ts), run by pressing that key; the rest
// are the page's own buttons as they stand, run by clicking them, greyed while they are off. So a button added to one of these
// places tomorrow is here tomorrow. Focus stays in the field (a combobox); the arrows move the choice.

import { render } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './palette.css'
import { playQuickest } from './pass'
import { store } from './store'
import { FINDER_NONE, matches, type Named } from './paletteRank'
import { forKeys, MAC, ROWS, runs, WALK } from './shortcutRows'

interface Entry extends Named { key: string; off?: string | undefined; run: () => void }

const NAMES: Record<string, string> = { Space: ' ', Comma: ',', Period: '.', '−': '-', '←': 'ArrowLeft', '→': 'ArrowRight' }
/** A key pressed on the page itself; the frame step is the player's own. */
function press(cell: string): void {
  const last = cell.replace(/^[⌥⇧⌘]+/, ''), key = NAMES[last] ?? last, on = (g: string) => cell.includes(g), cmd = on('⌘')
  const to = cell.startsWith('⌥⇧') ? document.querySelector('.slot-video .player-btn') : document.body
  to?.dispatchEvent(new KeyboardEvent('keydown', { key: on('⇧') || cmd ? key : key.toLowerCase(), bubbles: true, cancelable: true,
    altKey: on('⌥'), shiftKey: on('⇧'), metaKey: cmd && MAC, ctrlKey: cmd && !MAC }))
}
/** The desktop's View menu names the walk's two directions; the card has them in one row. */
const WAYS = [['⌥←', 'Previous corner pass'], ['⌥→', 'Next corner pass']] as const
const keyed = (): Entry[] => ROWS.flatMap(([group, rows]) => rows.flatMap(([cell, title]): Entry[] => {
  if (cell === WALK) return WAYS.map(([k, t]) => ({ title: t, group, key: k, run: () => press(k) }))
  return runs(cell) ? [{ title, group, key: cell, run: () => press(cell) }] : []
}))

const FINDER = FINDER_NONE.split(':')[0]! // the button's name, slowTips.ts's
/** [what the list says it belongs to, where its buttons are]. */
const PLACES: readonly (readonly [string, string])[] = [
  ['Export', '.export button, button[data-report]'],
  ['Share', '.track-end button'],
  ['Track map', '.map-ctl button'],
  ['Laps', '.lap-foot button'],
  ['Stats', '.stats > .where-body :is(.cues, .small-tick) input, .stats-tabs button:not(#stats-tab-lapcorners, #stats-tab-marks)'],
  ['Where the time is', '.where-rows button[aria-label]'],
  ['Go to', '.track-end a:not([aria-current])'],
]
const live = (): Entry[] => PLACES.flatMap(([group, where]) => [...document.querySelectorAll<HTMLElement>(`main.session :is(${where})`)]
  .filter((el) => !el.closest('[hidden]') && (el.tagName !== 'A' || el.getClientRects().length)).map((el): Entry => {
    const said = (el.ariaLabel ?? (el.closest('label') ?? el).textContent ?? '').trim(), tab = el.closest('.stats-tabs')
    return { title: tab ? `Stats: ${said}` : said, group, key: '', off: (el as HTMLButtonElement).disabled ? el.title || 'Not available now' : undefined,
      run: () => {
        if (!el.isConnected) return
        const box = tab && el.closest('details')
        if (box) box.open = true
        if (el.ariaLabel === FINDER) el.closest('section')!.scrollIntoView({ block: 'nearest' }) // it lands on a row there
        el.click()
        if (box) { el.focus({ preventScroll: true }); box.scrollIntoView({ block: 'start' }) }
      } }
  }))

/** StudioWindow.quickest_pass_commands: a row for each corner with a quickest pass, played as its row in Stats plays it. */
function passes(): Entry[] {
  const s = store.get().session, rows = s?.stats?.quickest?.corners?.rows ?? []
  return rows.filter((r) => r.laps.length && r.clips).map((r) => ({ title: `Quickest ${r.cells[0]} — lap ${r.laps[0]}`, group: 'Corners', key: '', run: () => playQuickest(s!, r, 0) }))
}

function Palette(props: { all: Entry[]; typed: string; run: (e: Entry) => void }) {
  const [text, setText] = useState(props.typed), [at, setAt] = useState(0), list = useRef<HTMLUListElement>(null)
  const shown = useMemo(() => matches(props.all, text), [text]), can = shown.filter((e) => e.off === undefined)
  const pick = can[Math.min(at, can.length - 1)], id = (e: Entry | undefined) => (e ? `pal-${props.all.indexOf(e)}` : undefined)
  useEffect(() => list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }), [pick, text])
  const onKey = (e: KeyboardEvent): void => {
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
    const page = Math.max(1, Math.floor(list.current!.clientHeight / 44)), step = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page }[e.key]
    if (step) setAt(Math.max(0, Math.min(can.length - 1, Math.min(at, can.length - 1) + step)))
    else if (e.key !== 'Enter') return
    else if (pick) props.run(pick)
    e.preventDefault()
  }
  return (
    <div>
      <input type="text" role="combobox" autofocus autocomplete="off" autocapitalize="off" spellcheck={false} placeholder="Search commands…" aria-label="Search commands"
        aria-expanded={shown.length > 0} aria-controls="pal-list" aria-autocomplete="list" aria-activedescendant={id(pick)} aria-describedby="pal-hint" value={text}
        onInput={(e) => { setText(e.currentTarget.value); setAt(0) }} onKeyDown={onKey} />
      <ul id="pal-list" role="listbox" aria-label="Commands" ref={list} onMouseDown={(e) => e.preventDefault()}>
        {shown.map((e) => (
          <li key={id(e)} id={id(e)} role="option" aria-selected={e === pick} aria-disabled={e.off !== undefined} title={e.off} onClick={() => e.off === undefined && props.run(e)}>
            <span>{e.title}</span><small>{e.group}</small>{e.key ? <kbd>{forKeys(e.key, MAC)}</kbd> : null}
          </li>
        ))}
      </ul>
      <p id="pal-hint">{shown.length ? 'Arrows to move · Return to run · Esc to close' : `No command matches “${text}”`}</p>
      <span role="status">{shown.length ? (text ? `${shown.length} command${shown.length > 1 ? 's' : ''}` : '') : 'No command matches'}</span>
    </div>
  )
}

/** `typed`: what was typed while this chunk was on its way (Shortcuts.tsx). */
export function openPalette(typed = ''): void {
  if (document.querySelector('dialog[open]') || !document.querySelector('section.laps')?.getClientRects().length) return   // or the page was left meanwhile (WEB-185)
  const box = document.createElement('dialog'), close = (): void => {
    if (!box.isConnected) return
    removeEventListener('hashchange', close)
    box.close()   // the focus goes back to where it was, at once: before a command moves it on
    render(null, box)
    box.remove()
  }
  box.className = 'palette'
  box.setAttribute('aria-label', 'Commands')
  box.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (!opens(e)) return
    e.preventDefault()
    close()
  })
  box.addEventListener('pointerdown', (e) => { if (e.target === box) close() })
  box.addEventListener('close', close)
  addEventListener('hashchange', close)
  // The page's buttons first, as the desktop has its menus first, then the keys, then what this recording adds.
  const page = live()
  if (!page.some((e) => e.title === FINDER)) page.push({ title: FINDER, group: 'Laps', key: '', off: FINDER_NONE, run: () => {} })
  const late = ['Where the time is', 'Go to']
  document.body.append(box)
  render(<Palette typed={typed} all={[...page.filter((e) => !late.includes(e.group)), ...keyed(), ...passes(), ...page.filter((e) => late.includes(e.group))]} run={(e) => { close(); e.run() }} />, box)
  box.showModal()
}
/** ⌘K on a Mac, Ctrl+K elsewhere: the other one is the browser's or the field's own. */
export const opens = (e: KeyboardEvent): boolean => e.key.toLowerCase() === 'k' && !e.shiftKey && !e.altKey && (MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey)
