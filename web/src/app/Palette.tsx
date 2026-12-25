// WEB-176: ⌘K (studio/command_palette.py): find a command of the analysis page by its name and run it. Its own chunk, fetched at the
// first ⌘K. Nothing is listed by hand: the keys are the shortcut card's rows (shortcutRows.ts), run by pressing that key; the rest
// are the page's own buttons as they stand, run by clicking them, greyed while they are off. So a button added to one of these
// places tomorrow is here tomorrow. Focus stays in the field (a combobox); the arrows move the choice.

import { render } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './palette.css'
import { playQuickest } from './pass'
import { pickCues } from './Cues'
import { HUE, lapTime, U } from './format'
import { pickUnits, SHARE } from './Menus'
import { CORNER_VIEWS, GROUPS, phone, resetSizes, setPanels, showTab, toggleMax } from './panels'
import { pickedRef, store } from './store'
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
  ['Export', '.export button'],
  ['Chart', '.chart-tools > button:not([aria-haspopup])'],
  ['Track map', '.slot-map button, .slot-map select + button'],
  ['Laps', '.lap-foot button'],
  ['Coaching', '.where-rows button[aria-label]'],
]
const live = (): Entry[] => PLACES.flatMap(([group, where]) => [...document.querySelectorAll<HTMLElement>(`main.session :is(${where})`)]
  .filter((el) => !el.closest('[hidden]:not(.side-panel)')).map((el): Entry => {
    const said = (el.ariaLabel ?? (el.closest('label') ?? el).textContent ?? '').trim()
    return { title: said, group, key: '', off: (el as HTMLButtonElement).disabled ? el.title || 'Not available now' : undefined,
      run: () => {
        if (!el.isConnected) return
        if (el.closest('.side-laps')) showTab('laps')
        if (el.closest('.side-coach')) showTab('coach')
        el.click()
      } }
  }).filter((e) => e.title))
/** Clicks what is only there once its tab is. */
const then = (sel: string): void => { let n = 0; const go = (): void => { const el = document.querySelector<HTMLElement>(sel); if (el) el.click(); else if (++n < 60) requestAnimationFrame(go) }; requestAnimationFrame(go) }
const SECTION: Record<string, string> = { session: 'Session', trust: 'Data trust', moments: 'Moments', pace: 'Pace', stints: 'Stints', ideal: 'Ideal lap', perlap: 'Per lap', gmeter: 'g-meter', braking: 'Braking', coasting: 'Coasting', straights: 'Straights', sectors: 'Sectors', splits: 'Splits' }
const REPORTS = [['copy', 'Copy stats summary'], ['save', 'Save session report…'], ['csv', 'Save lap times (CSV)…'], ['channels', "Save the lap's channels (CSV)…"]] as const
/** WEB-209: what the head, the tabs and the settings hold, said once here: their menus are not in the page until they are opened. */
function own(): Entry[] {
  const st = store.get(), s = st.session!, from = document.querySelector<HTMLElement>('.head-acts button')!
  const e = (group: string, title: string, run: () => void, off?: string): Entry => ({ title, group, key: '', off, run })
  const est = !!st.view, timed = !est && s.summary.fastestN !== null, many = s.laps.filter((l) => l.valid).length > 1
  return [
    ...(timed ? [e('Compare', 'Compare laps…', () => setPanels({ picker: true }))] : []),
    ...(timed ? s.laps.filter((l) => l.valid && l.n !== st.selectedLapN && l.n !== pickedRef(st)).map((l) => e('Compare', `Compare with lap ${l.n} · ${lapTime(l.timeS)}`, () => store.set({ refLapN: l.n, cross: false }))) : []),
    ...(timed ? [e('Laps', 'Session debrief', () => void import('./Debrief').then((m) => m.openDebrief(document.querySelector<HTMLElement>('.debrief-btn'))))] : []),
    ...(st.cross || pickedRef(st) !== null ? [e('Compare', 'Stop comparing', () => store.set({ refLapN: null, cross: false }))] : []),
    ...(timed ? SHARE.filter((x) => many || !x[3]).map(([, name, run]) => e('Share', name(), () => run(from))) : []),
    ...(phone.matches ? [] : ['video', 'map', 'chart', 'side'] as const).map((a) => e('Layout', `${{ video: 'Video', map: 'Track map', chart: 'Chart', side: 'Tabs' }[a]}: fill the page, or back`, () => toggleMax(a))),
    ...(phone.matches ? [] : [e('Layout', 'First panel sizes', resetSizes)]),
    ...(est ? [] : CORNER_VIEWS).map(([id, name]) => e('Corners', `Corners: ${name.toLowerCase()}`, () => showTab('corners', id))),
    ...(est ? [] : GROUPS).flatMap((g) => g[2]).filter((id) => id === 'gmeter' ? s.g : (id !== 'sectors' && id !== 'splits') || s.stats?.sectors?.length).map((id) => e('Stats', `Stats: ${SECTION[id]}`, () => showTab('stats', id))),
    ...(!est && s.stats?.idealSegs ? REPORTS.map(([id, name]) => e('Export', name, () => { showTab('stats', 'session'); then(`button[data-report=${id}]`) })) : []),
    e('Settings', U.mph ? 'Speeds in km/h' : 'Speeds in mph', () => pickUnits(!U.mph)),
    e('Settings', `Colour-blind colours: turn ${HUE.cb ? 'off' : 'on'}`, () => pickCues(!HUE.cb)),
    e('Go to', st.demo ? 'Use your own file' : 'Open another recording', () => { location.href = location.pathname }),
  ]
}

/** StudioWindow.quickest_pass_commands: a row for each corner with a quickest pass, played as its row in Stats plays it. */
function passes(): Entry[] {
  const st = store.get(), s = st.view ? null : st.session, rows = s?.stats?.quickest?.corners?.rows ?? []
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
  if (document.querySelector('dialog[open]') || !document.querySelector('main.session > .main')?.getClientRects().length) return   // or the page was left meanwhile (WEB-185)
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
  const page = [...own(), ...live()]
  if (!page.some((e) => e.title === FINDER)) page.push({ title: FINDER, group: 'Laps', key: '', off: FINDER_NONE, run: () => {} })
  const late = ['Coaching', 'Go to']
  document.body.append(box)
  render(<Palette typed={typed} all={[...page.filter((e) => !late.includes(e.group)), ...keyed(), ...passes(), ...page.filter((e) => late.includes(e.group))]} run={(e) => { close(); e.run() }} />, box)
  box.showModal()
}
/** ⌘K on a Mac, Ctrl+K elsewhere: the other one is the browser's or the field's own. */
export const opens = (e: KeyboardEvent): boolean => e.key.toLowerCase() === 'k' && !e.shiftKey && !e.altKey && (MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey)
