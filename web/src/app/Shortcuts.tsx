// WEB-161: the desktop's keys that the web lacked and a browser leaves free, and the button that opens the shortcut card
// (ShortcutCard.tsx, fetched when it is first opened). 1–5 the tabs beside the video (G, the dial, is fullscreen.ts's), PgUp / PgDn
// a page of the Laps table, R the lap race (Race.tsx), ? the card, ⌘K the commands (Palette.tsx). A key typed into a field, or with a modifier, is left alone.

import { useEffect } from 'preact/hooks'
import { moveSelection } from './keys'
import { phone, showTab } from './panels'
import { store } from './store'

const MAC = /Mac|iPhone|iPad/.test(navigator.platform)

const $ = <E extends HTMLElement>(sel: string): E | null => document.querySelector<E>(sel)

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
  if (document.activeElement !== at || !$('main.session > .main')?.getClientRects().length) typed = null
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
const race = async (): Promise<void> => { if (!store.get().view) await open(async () => (await import('./Race')).toggleRace()) }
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
    $('main.session > .main')?.getClientRects().length && !$('dialog[open]')) {
    e.preventDefault()
    if (!e.repeat && !$('.slot-video.fs')) void openPalette()
    return
  }
  if (e.defaultPrevented || e.repeat && !k.startsWith('Page') || e.metaKey || e.ctrlKey || e.altKey || on?.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(on?.tagName ?? '') || $('.slot-video.fs') || !$('main.session > .main')?.getClientRects().length) return
  if (k === '?') void openCard(on && on !== document.body ? on : $('.head-acts button')!)
  else if (e.shiftKey && k.toLowerCase() === 'r') void open(async () => (await import('./pass')).tell(NO_FOLLOW, true))   // while a race runs the key is its own
  else if (e.shiftKey) return
  else if (k === 'r' || k === 'R') { if (!$('.slot-video.fs')) void race() }
  else if (k === 'PageDown' || k === 'PageUp') {
    if (!on?.closest('section.laps') || on.closest('.lap-foot')) return   // anywhere else it scrolls the page
    page(k === 'PageDown' ? 1 : -1)
  } else if (k === '1') showTab('laps', undefined, true)
  else if (k === '2') showTab('corners', 'lapcorners', true)
  else if (k === '3') showTab('stats', undefined, true)
  else if (k === '4') showTab('coach', undefined, true)
  else if (k === '5') showTab('marks', undefined, true)
  else return
  e.preventDefault()
}

export function Shortcuts() {
  useEffect(() => {
    // on a phone the map, where the race runs, may be behind another tab
    const run = (): void => { if (phone.matches) showTab('track'); void race() }, find = (): void => void openPalette()
    addEventListener('keydown', onKey)
    addEventListener('pacer:commands', find)
    addEventListener('pacer:race', run)
    return () => { removeEventListener('keydown', onKey); removeEventListener('pacer:commands', find); removeEventListener('pacer:race', run) }
  }, [])
  return null
}
