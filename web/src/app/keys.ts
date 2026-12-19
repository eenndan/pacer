// The session view's keyboard: ↑/↓ move the lap selection, Space is whatever the video
// package registers (play/pause), `f` jumps to the fastest lap. Keys typed into a field
// are left alone.

import { store } from './store'

let spaceHandler: (() => void) | null = null
let lapClickHandler: ((lapN: number) => void) | null = null

/** The video registers "play this lap from its start" here; LapTable calls it on a pointer
 * click, inside the event (so play() keeps the user activation). Null clears it. */
export function setLapClickHandler(fn: ((lapN: number) => void) | null): void {
  lapClickHandler = fn
}

/** A lap row was clicked with the pointer (after the selection was set). */
export function lapClicked(lapN: number): void {
  lapClickHandler?.(lapN)
}

/** WEB-16 registers play/pause here; pass null to clear. */
export function setSpaceHandler(fn: (() => void) | null): void {
  spaceHandler = fn
}

function typing(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
}

/** Moves the selection by `step` laps (clamped), or to the fastest when none is selected. */
export function moveSelection(step: number): void {
  const s = store.get()
  const laps = s.session?.laps
  if (!laps?.length) return
  const i = laps.findIndex((l) => l.n === s.selectedLapN)
  const from = i < 0 ? Math.max(0, laps.findIndex((l) => l.n === s.session!.summary.fastestN)) : i + step
  const next = laps[Math.min(laps.length - 1, Math.max(0, from))]!
  if (next.n !== s.selectedLapN) store.set({ selectedLapN: next.n })
}

function onKey(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return
  switch (e.key) {
    case 'ArrowUp':
      e.preventDefault()
      moveSelection(-1)
      break
    case 'ArrowDown':
      e.preventDefault()
      moveSelection(1)
      break
    case ' ':
      // A focused button would also "click" on Space; the player wins.
      e.preventDefault()
      spaceHandler?.()
      break
    case 'f':
    case 'F': {
      const n = store.get().session?.summary.fastestN ?? null
      if (n !== null) store.set({ selectedLapN: n })
      break
    }
  }
}

/** Installs the listener; returns its remover. */
export function installKeys(): () => void {
  addEventListener('keydown', onKey)
  return () => removeEventListener('keydown', onKey)
}
