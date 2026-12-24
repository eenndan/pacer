// WEB-161: the desktop's keys that the web lacked and a browser leaves free, and the button that opens the shortcut card
// (ShortcutCard.tsx, fetched when it is first opened). Mounted with the Stats panel: G the g-meter, 1–5 the panels, PgUp / PgDn
// a page of the Laps table, R the lap race (Race.tsx), ? the card, ⌘K the commands (Palette.tsx). A key typed into a field, or with a modifier, is left alone.

import { useEffect } from 'preact/hooks'
import { moveSelection } from './keys'
import './shortcuts.css'
import { store } from './store'

const MAC = /Mac|iPhone|iPad/.test(navigator.platform)

const $ = <E extends HTMLElement>(sel: string): E | null => document.querySelector<E>(sel)

/** Opens a collapsed panel, on one of the Stats tabs, and puts the keyboard there. */
function show(panel: string, tab?: string): void {
  const box = $<HTMLDetailsElement>(panel)
  if (!box) return
  box.open = true
  const at = (tab && document.getElementById(`stats-tab-${tab}`)) || box.querySelector('summary')!
  if (tab && at.id) at.click()
  else if (tab) box.dataset.tab = tab // still working its figures out: it opens on it then (Stats.tsx)
  at.focus({ preventScroll: true })
  box.scrollIntoView({ block: 'start' })
}
function laps(): void {
  const t = $('section.laps > table')
  t?.focus({ preventScroll: true })
  t?.closest('section')!.scrollIntoView({ block: 'nearest' })
}
/** As many laps as the table's box shows whole (a phone's shows them all: those of the window). */
function page(way: number): void {
  const box = $('section.laps')!, tr = box.querySelector<HTMLElement>('tbody tr')
  const free = Math.min(box.clientHeight, innerHeight) - (box.querySelector('thead')?.offsetHeight ?? 0) - ($('.lap-foot')?.offsetHeight ?? 0)
  if (tr) moveSelection(way * Math.max(1, Math.floor(free / tr.offsetHeight) - 1))
}

const NO_FOLLOW = 'No Lap race is running — Follow zooms the map on the race\'s field: start one with R, then follow it.'
const openCard = (from: HTMLElement): Promise<void> => open(async () => (await import('./ShortcutCard')).openCard(from))
/** WEB-185: the keys after ⌘K are the palette's from the press on, though its chunk may be late: they went to the page, and G and 1–5 moved it. */
let typed: string | null = null, at: Element | null = null
const taken = (e: KeyboardEvent): void => {
  // gone to another field or page since: what is typed there is theirs
  if (document.activeElement !== at || !$('section.laps')?.getClientRects().length) typed = null
  if (typed === null || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.key === 'Escape') typed = null
  else if (e.key === 'Backspace') typed = typed.slice(0, -1)
  else if (e.key.length === 1) typed += e.key
  else if (e.key !== 'Enter') return   // not run unseen: the list is looked at first
  e.preventDefault()
  e.stopImmediatePropagation()
}
const openPalette = async (): Promise<void> => {
  if (typed !== null) return
  typed = ''
  at = document.activeElement
  addEventListener('keydown', taken, true)
  await open(async () => {
    const m = await import('./Palette')
    if (typed !== null) m.openPalette(typed)
  })
  typed = null
  removeEventListener('keydown', taken, true)
}
const race = (): Promise<void> => open(async () => (await import('./Race')).toggleRace())
async function open(it: () => Promise<void>): Promise<void> {
  try {
    await it()
  } catch (e) {
    console.error(e)
    store.set({ error: "A part of this page didn't load — reload it." })
  }
}

function onKey(e: KeyboardEvent): void {
  const on = e.target as HTMLElement | null, k = e.key
  // WEB-176: before the browser's own (its address bar), also from a field, but only over the analysis page and no sheet. The
  // full screen is the video's: nothing opens over it, the browser's bar neither.
  if (!e.defaultPrevented && k.toLowerCase() === 'k' && !e.altKey && !e.shiftKey && (MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) &&
    $('section.laps')?.getClientRects().length && !$('dialog[open]')) {
    e.preventDefault()
    if (!e.repeat && !$('.slot-video.fs')) void openPalette()
    return
  }
  if (e.defaultPrevented || e.repeat && !k.startsWith('Page') || e.metaKey || e.ctrlKey || e.altKey || on?.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(on?.tagName ?? '') || $('.slot-video.fs') || !$('section.laps')?.getClientRects().length) return
  if (k === '?') void openCard(on && on !== document.body ? on : $('.keys-hint')!)
  else if (e.shiftKey && k.toLowerCase() === 'r') void open(async () => (await import('./pass')).tell(NO_FOLLOW, true))   // while a race runs the key is its own
  else if (e.shiftKey) return
  else if (k === 'r' || k === 'R') { if (!$('.slot-video.fs')) void race() }
  else if (k === 'PageDown' || k === 'PageUp') {
    if (!on?.closest('section.laps') || on.closest('.lap-foot')) return   // anywhere else it scrolls the page
    page(k === 'PageDown' ? 1 : -1)
  } else if (k === 'g' || k === 'G') {
    const g = $<HTMLDetailsElement>('.gmeter')
    if (!g) return
    if (g.open) g.open = false
    else show('.gmeter')
  } else if (k === '1') laps()
  else if (k === '2') show('.stats', 'lapcorners')
  else if (k === '3') show('.stats')
  else if (k === '4') show('.where:not(.stats, .gmeter, .ref-panel)')
  else if (k === '5') show('.stats', 'marks')
  else return
  e.preventDefault()
}

/** WEB-188: what of the video is past the top of a short window, while it stays there: its picture is that much lower (app.css). */
function shrink(): void {
  const v = $('.slot-video')
  if (!v) return
  const past = -v.getBoundingClientRect().top, most = past > 0 ? -parseFloat(getComputedStyle(v).top) || 0 : 0   // `auto`, wide or at a pass
  const cut = `${Math.max(0, Math.min(past, most))}px`
  if (v.style.getPropertyValue('--cut') !== cut) v.style.setProperty('--cut', cut)
}
const toPair = (until: number): void => {
  // with the pass's controls the video no longer stays in sight (app.css): gone to before them, it was left far above (WEB-190)
  if ($('.slot-video:has(> .cmp-pane) .pass[data-pair]')) $('.slot-video')!.scrollIntoView({ block: 'start' })
  else if (performance.now() < until) requestAnimationFrame(() => toPair(until))
}
/** WEB-183: on a phone a row of the panels under the laps moves a video far above it: from then on the video stays in sight there
 *  too (app.css), until a panel or a tab is opened to be read. The row pressed is not left under it. */
function follow(e: MouseEvent): void {
  const t = e.target as Element, page = t.closest?.<HTMLElement>('.session'), row = t.closest?.<HTMLElement>('.where-rows li, tr:has(.stats-go)')
  // Two pictures at a pass scroll with the page: they are gone to, as soon as the second is there.
  if (page && t.closest('.where-cmp:not([aria-disabled=true])') && matchMedia('(max-width: 700px)').matches) toPair(performance.now() + 3000)
  if (!page || !t.closest('.secondary')) return
  if (row) {
    page.dataset.follow = ''
    requestAnimationFrame(() => row.scrollIntoView({ block: 'nearest' }))
  } else if (t.closest('summary, .stats-tab')) delete page.dataset.follow
}

export function Shortcuts() {
  useEffect(() => {
    addEventListener('keydown', onKey)
    addEventListener('click', follow, true)
    for (const e of ['scroll', 'resize']) addEventListener(e, shrink, { passive: true })
    return () => { for (const e of ['scroll', 'resize']) removeEventListener(e, shrink); removeEventListener('keydown', onKey); removeEventListener('click', follow, true) }
  }, [])
  return <div class="keys-hints">
    <button type="button" class="keys-hint" aria-keyshortcuts="?" onClick={(e) => void openCard(e.currentTarget)}>Keyboard shortcuts <kbd>?</kbd></button>
    <button type="button" class="keys-hint" aria-keyshortcuts={MAC ? 'Meta+K' : 'Control+K'} onClick={() => void openPalette()}>Commands <kbd>{MAC ? '⌘K' : 'Ctrl + K'}</kbd></button>
    <button type="button" class="keys-hint race-hint" aria-keyshortcuts="R" onClick={() => void race()}>Lap race <kbd>R</kbd></button>
  </div>
}
