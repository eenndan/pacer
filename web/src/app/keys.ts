// The session view's keyboard: ↑/↓ move the lap selection, Space is whatever the video
// package registers (play/pause), Shift+F jumps to the fastest lap (F, the desktop's key, fills the
// screen with the video: WEB-155, app/fullscreen.ts), `c` compares two laps (WEB-35, the
// desktop's C). Keys typed into a field are left alone.

import { besideLap, lapRows, pickedRef, shown, store } from './store'

type LapClick = (lapN: number, clip?: [number, number]) => void
/** WEB-185: the row pressed last while the player's chunk was on its way. */
let early: Parameters<LapClick> | [] = []
const keep: LapClick = (...row) => void (early = row)
/** A lap row was clicked with the pointer (after the selection was set). */
export let lapClicked = keep
/** SRV-103: while a corner is looked at another lap is that lap's pass through it, not its start: it took three presses to be there again. Answers whether it was. */
export const atCorner: { on: () => boolean; to: (lapN: number) => boolean } = { on: () => false, to: () => false }
/** Before the player is there, Space is a press on the lap selected. */
let space = (): void => keep(store.get().selectedLapN!)

/** The video registers "play this lap from its start" and Space's play/pause (WEB-16) here; LapTable calls the first on a pointer
 * click, inside the event (so play() keeps the user activation). WEB-96: with a clip (a slow lap's cue), its [start, end] media
 * seconds instead of the lap's start. Answers with the row pressed before. */
export function setPlayer(lap: LapClick, toggle: () => void): typeof early {
  lapClicked = lap
  space = toggle
  return early
}

function typing(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
}

/** WEB-41: Space belongs to a focused control (a button, a <summary>, a link, a field) or anything
 *  inside one: it activates it, and the player does not take it. */
function ownsSpace(t: EventTarget | null): boolean {
  const el = t as Element | null
  return !!el?.closest?.('button, summary, a[href], input, textarea, select, [role=button], [contenteditable]')
}

/** WEB-41: ↑/↓ scroll a focused scrollable box or move in a form control; the lap table's own box
 *  is the exception, its arrows ARE the selection. */
function ownsArrows(t: EventTarget | null): boolean {
  let el = t as HTMLElement | null
  if (!el?.closest) return false
  if (el.closest('select, textarea, input, [contenteditable]')) return true
  for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (el.matches('section.laps')) return false
    const oy = getComputedStyle(el).overflowY
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return true
  }
  return false
}

/** Moves the selection by `step` laps (clamped), or to the fastest when none is selected. */
export function moveSelection(step: number): void {
  const s = store.get()
  const laps = s.session ? lapRows(s) : []
  if (!laps.length) return
  const i = laps.findIndex((l) => l.n === s.selectedLapN)
  const from = i < 0 ? Math.max(0, laps.findIndex((l) => l.n === shown(s)!.summary.fastestN)) : i + step
  const next = laps[Math.min(laps.length - 1, Math.max(0, from))]!
  if (next.n !== s.selectedLapN && !atCorner.to(next.n)) store.set({ selectedLapN: next.n })
}

/** WEB-35, the desktop's C (CompareController.enter): a pass that is compared is left; else compare the selected lap with the fastest, or — the selected lap being the
 *  fastest — with the next quickest lap kept in the bests (else any other valid lap). */
export function toggleCompare(): void {
  const s = store.get()
  const sess = s.session
  if (!sess || s.view) return
  if (pickedRef(s) !== null) return store.set({ refLapN: null })
  const a = s.selectedLapN ?? sess.summary.fastestN
  const best = sess.summary.fastestN
  if (a === null) return
  if (best !== null && best !== a) return besideLap(best)
  const others = sess.laps.filter((l) => l.valid && l.n !== a)
    .sort((x, y) => Number(!x.clean) - Number(!y.clean) || x.timeS - y.timeS)
  if (others.length) besideLap(others[0]!.n)
}

function onKey(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return
  switch (e.key) {
    case 'ArrowUp':
    case 'ArrowDown':
      // The line over the film says "↓: next lap": so it is in a table that scrolls, too, where one had just pressed a cell.
      if (ownsArrows(e.target) && !(atCorner.on() && !(e.target as Element).closest('input, select, textarea, [role=menu]'))) return
      e.preventDefault()
      moveSelection(e.key === 'ArrowUp' ? -1 : 1)
      break
    case ' ':
      if (ownsSpace(e.target)) return
      e.preventDefault()
      space()
      break
    case 'f':
    case 'F': {
      if (!e.shiftKey) return
      const n = shown(store.get())?.summary.fastestN ?? null
      if (n !== null) store.set({ selectedLapN: n })
      break
    }
    case 'c':
    case 'C':
      toggleCompare()
      break
  }
}

/** Installs the listener; returns its remover. */
export function installKeys(): () => void {
  addEventListener('keydown', onKey)
  return () => removeEventListener('keydown', onKey)
}
