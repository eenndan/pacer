// WEB-191: what a press plays is seen. Above 700 px the view's first screen holds the video, and Stats' tables lie up to 1,900 px below
// it: a press there moves the video out of sight. While it does, the video itself (the same element, its place left empty) is a small
// picture in a corner of the window (inSight.css), until its place is back in sight or it is closed. A phone's stays at the top (app.css).
//
// Told of every seek and play by app/pass.ts (VideoSync's onDrive); one that no press led to, a loop's or the clip's own end, brings
// nothing. WEB-194: nor does any while the tick under Stats and on Me (Cues.tsx) is off. The picture takes the corner, lower or upper, where it does not lie over the row pressed or what the Tab key has reached.

import './inSight.css'
import type { VideoSync } from '../video/videoSync'
import { store } from './store'

/** A press's work may wait for a chunk or for the selection's effects: this long, its seek is still its own. */
const PRESS_MS = 2000
const GAP = 12   // --s3, the picture's distance from the window's edges

let live = 0   // a player gives way to the next (the demo's film): the picture stays through that

export interface InSight {
  /** The video was sent somewhere. */
  moved(): void
  /** Esc, or the button: the picture goes and the video stops, for it would play unseen. False: there was none. */
  close(): boolean
  stop(): void
}

export function inSight(sync: Pick<VideoSync, 'playing' | 'toggle'> & Partial<Pick<VideoSync, 'playWanted'>>): InSight {
  const slot = document.querySelector<HTMLElement>('.slot-video')!, wide = matchMedia('(min-width: 701px)')
  const x = document.createElement('button'), said = document.createElement('span')
  x.type = 'button'
  x.className = 'aside-x'
  x.textContent = '×'
  x.ariaLabel = 'Close the small video'
  x.title = 'Close the small video (Esc). Settings turn it off for good'
  said.className = 'aside-said'
  said.role = 'status'
  slot.append(x, said)
  live++
  let wanted = true
  let from: Element | null = null, by: Element | null = null, at = -Infinity
  const on = (): boolean => slot.classList.contains('aside')
  /** Half of the video's place is in the window: the map, beside it, is as tall and stays. */
  const home = (): boolean => {
    const max = document.querySelector<HTMLElement>('.main')?.dataset.max   // WEB-209: another panel fills the page
    if (max) return max === 'video'
    const r = document.querySelector('.slot-map')?.getBoundingClientRect()
    return !r?.height || Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) >= r.height / 2
  }
  const place = (el: Element | null): void => {
    const r = el?.getBoundingClientRect(), w = slot.offsetWidth + GAP, h = slot.offsetHeight + GAP
    if (!r?.width || r.right <= innerWidth - w || el!.contains(slot)) return
    const low = r.bottom > innerHeight - h, high = r.top < h
    if (low !== high) slot.classList.toggle('high', low)
  }
  // The page is that much longer from the first picture on, so that its last rows can be scrolled clear of it; it is given back where that moves nothing.
  const room = (px: number): void => { const s = document.querySelector<HTMLElement>('.secondary'); if (s) s.style.paddingBottom = px ? `${px}px` : '' }
  const leave = (): void => { slot.classList.remove('aside', 'high'); said.textContent = '' }
  const look = (): void => {
    if (on() && (!wide.matches || home())) leave()
    const extra = parseFloat(document.querySelector<HTMLElement>('.secondary')?.style.paddingBottom || '0')
    if (extra && !on() && scrollY + innerHeight + extra <= document.documentElement.scrollHeight) room(0)
  }
  const press = (e: Event): void => {
    const key = (e as KeyboardEvent).key
    if (key === 'Tab' || key === 'Escape') return
    const t = key ? document.activeElement : e.target as Element
    if (t && slot.contains(t)) return
    from = t === document.body ? null : t?.closest('tr, li') ?? t?.closest('button, select, summary') ?? null
    at = performance.now()
  }
  const reached = (e: FocusEvent): void => { const t = e.target as Element; if (on() && !slot.contains(t) && t.matches(':focus-visible')) place(t) }
  const read = (e?: Event): void => {
    const said = (e as CustomEvent<boolean> | undefined)?.detail
    try { wanted = typeof said === 'boolean' ? said : localStorage.getItem('pacer.small-video') !== '0' } catch { /* as it was */ }
    if (!wanted) me.close()
  }
  const me: InSight = {
    moved() {
      if (!wanted || performance.now() - at > PRESS_MS || !wide.matches || slot.classList.contains('fs') || home() || slot.querySelector('.player > .player-row[hidden]')) return
      if (!on()) {
        slot.classList.add('aside')
        room(slot.offsetHeight + 2 * GAP)
        said.textContent = 'The video plays in the corner of the window. Escape closes it. Settings turn it off.'
      }
      place(by = from)
    },
    close() {
      if (!on()) return false
      const back = slot.contains(document.activeElement)
      // also where it only waits to play on: the next chapter being opened, two videos put back to a loop's start
      const { at } = store.get()
      if (at?.driven) at.stop()
      else if (sync.playWanted ?? sync.playing) sync.toggle()
      leave()
      if (back) (by?.matches('button') ? by as HTMLElement : by?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
      return true
    },
    stop() {
      for (const k of ['pointerdown', 'keydown', 'click']) removeEventListener(k, press, true)
      for (const k of ['scroll', 'resize']) removeEventListener(k, look)
      removeEventListener('focusin', reached)
      for (const k of ['pacer-small', 'pacer-units']) removeEventListener(k, read)
      x.remove()
      said.remove()
      live--
      setTimeout(() => { if (!live) { leave(); room(0) } })
    },
  }
  x.onclick = () => void me.close()
  for (const k of ['pointerdown', 'keydown', 'click']) addEventListener(k, press, true)
  for (const k of ['scroll', 'resize']) addEventListener(k, look, { passive: true })
  addEventListener('focusin', reached)
  for (const k of ['pacer-small', 'pacer-units']) addEventListener(k, read)
  read()
  return me
}
