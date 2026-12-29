// WEB-209: what opens from the head's buttons: the ways to share a lap, and the page's settings. One small sheet under its button (from
// below on a phone), closed by Esc, a press beside it or a choice. Its own chunk.

import { render } from 'preact'
import { useState } from 'preact/hooks'
import type { Lap } from '../contracts'
import './menus.css'
import { dragDown, thrown } from '../kit/drag'
import { pickCues } from './Cues'
import { HUE, setUnits, U } from './format'
import { Icon, type IconName } from './icons'
import { phone, resetSizes } from './panels'
import { store } from './store'

export function pickUnits(mph: boolean): void {
  setUnits(mph)
  try { localStorage.setItem('pacer.units', mph ? 'mph' : 'kmh') } catch { /* until this page closes */ }
  dispatchEvent(new Event('pacer-units'))
  store.set({ late: (store.get().late ?? 0) + 1 })
}
const said = (k: string): boolean => { try { return localStorage.getItem(k) !== '0' } catch { return true } }
export function pickSmall(on: boolean): void {
  try { localStorage.setItem('pacer.small-video', on ? '1' : '0') } catch { /* until this page closes */ }
  dispatchEvent(new CustomEvent('pacer-small', { detail: on }))
}

/** As it was measured, whatever times the page shows: one that only the film or the steadier times found is not posted (SRV-48.1). */
const lapNow = (): Lap | null => { const { session: s, selectedLapN: n } = store.get(); return s?.laps.find((l) => l.n === n && l.valid) ?? s?.laps.find((l) => l.n === s.summary.fastestN) ?? null }
const lapPost = (from: HTMLElement, n?: number): void => void import('../social/ShareSheet').then((m) => m.openShareSheet(from, false, n)).catch(failed)
const failed = (e: unknown): void => { console.error(e); store.set({ error: "That didn't load — try again." }) }
export const SHARE: readonly (readonly [IconName, () => string, (from: HTMLElement) => void, boolean?])[] = [
  ['share', () => `Post lap ${lapNow()?.n ?? ''}`, (from) => lapPost(from, lapNow()?.n)],
  ['race', () => 'Post the whole session', (from) => void import('../social/ShareSheet').then((m) => m.openShareSheet(from, true)).catch(failed), true],
  ['whole', () => `Picture of lap ${lapNow()?.n ?? ''}`, (from) => post(from, false)],
  ['frameFwd', () => `Vertical clip of lap ${lapNow()?.n ?? ''}`, (from) => post(from, true)],
]
function post(from: HTMLElement, clip: boolean, n?: number): void {
  const lap = store.get().session?.laps.find((l) => l.n === n) ?? lapNow()
  if (lap && dispatchEvent(new CustomEvent('pacer:post', { cancelable: true, detail: { from, lap, clip } }))) store.set({ error: 'Still loading — try again in a moment.' })
}

function Share({ from, close }: { from: HTMLElement; close: () => void }) {
  const many = (store.get().session?.laps.filter((l) => l.valid).length ?? 0) > 1
  // SRV-100: the lap last looked at was the only one offered, and it went out for the best; so with its film.
  const best = store.get().session?.summary.fastestN ?? null, other = best !== null && lapNow()?.n !== best
  return <div role="menu" aria-label="Share">
    {other ? <button type="button" role="menuitem" onClick={() => { close(); lapPost(from, best) }}><Icon n="share" /><span>Post your best lap, {best}</span></button> : null}
    {other ? <button type="button" role="menuitem" onClick={() => { close(); post(from, true, best) }}><Icon n="frameFwd" /><span>Vertical clip of your best lap, {best}</span></button> : null}
    {SHARE.filter((x) => many || !x[3]).map(([icon, name, run]) => (
      <button type="button" role="menuitem" key={name()} onClick={() => { close(); run(from) }}><Icon n={icon} /><span>{name()}</span></button>
    ))}
  </div>
}

export function Switch(props: { on: boolean; label: string; pick: (on: boolean) => void; title?: string }) {
  return <button type="button" role="switch" class="switch" aria-checked={props.on} title={props.title} onClick={() => props.pick(!props.on)}><span>{props.label}</span><i /></button>
}
function Gear({ close }: { close: () => void }) {
  const [, again] = useState(0), did = <A extends unknown[]>(f: (...a: A) => void) => (...a: A): void => { f(...a); again((n) => n + 1) }
  return <div>
    <h2>Settings</h2>
    {phone.matches && store.get().session?.summary.fastestN != null ? <button type="button" class="menu-act" onClick={() => { close(); void import('./Debrief').then((m) => m.openDebrief(document.querySelector<HTMLElement>('.head-acts button:last-of-type')!)).catch(failed) }}><Icon n="whole" /><span>Session debrief</span></button> : null}
    {phone.matches && !store.get().demo && store.get().session?.summary.fastestN != null && !store.get().session!.track.name ? <button type="button" class="menu-act" onClick={() => { close(); setTimeout(() => void import('./saveTrack').then((m) => m.saveAsTrack(store.get().session!, document.querySelector<HTMLElement>('.head-acts button:last-of-type')!, true)).catch(console.error), 60) }}><Icon n="mark" /><span>Name the track</span></button> : null}
    {phone.matches ? <button type="button" class="menu-act" onClick={() => { close(); dispatchEvent(new Event('pacer:commands')) }}><Icon n="search" /><span>Find a command</span></button> : null}
    <div class="menu-row"><span>Units</span><div class="seg" role="group" aria-label="Units">
      <button type="button" aria-pressed={!U.mph} onClick={did(() => pickUnits(false))}>km/h</button>
      <button type="button" aria-pressed={U.mph} onClick={did(() => pickUnits(true))}>mph</button>
    </div></div>
    <Switch on={HUE.cb} label="Colour-blind colours" title="Blue and orange in place of green and red. The signs and arrows are always there." pick={did(pickCues)} />
    {phone.matches ? null : <Switch on={said('pacer.small-video')} label="Small video when it is out of sight" pick={did(pickSmall)} />}
    <button type="button" class="menu-act" onClick={() => { close(); dispatchEvent(new Event('pacer:add')) }}><Icon n="open" /><span>Open another recording</span></button>
    {phone.matches ? null : <>
      <button type="button" class="menu-act" onClick={() => { close(); resetSizes() }}><Icon n="whole" /><span>First panel sizes</span></button>
      <button type="button" class="menu-act" onClick={() => { close(); dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true })) }}><Icon n="info" /><span>Keyboard shortcuts</span></button>
    </>}
  </div>
}

let shut: (() => void) | null = null
export function openMenu(what: 'share' | 'gear', from: HTMLElement): void {
  const again = from.getAttribute('aria-expanded') === 'true'
  shut?.()
  if (again || !from.getClientRects().length) return
  const box = document.createElement('div'), r = from.getBoundingClientRect()
  box.className = 'menu'
  box.style.setProperty('--y', `${r.bottom + 6}px`)
  box.style.setProperty('--x', `${Math.max(8, innerWidth - r.right)}px`)
  const away = (e: Event): void => { if (!box.contains(e.target as Node) && !from.contains(e.target as Node)) close() }
  const key = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close()
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const all = [...box.querySelectorAll<HTMLElement>('button')], i = all.indexOf(document.activeElement as HTMLElement)
      all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
    } else return
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  const close = (): void => {
    if (shut !== close) return
    shut = null
    from.setAttribute('aria-expanded', 'false')
    removeEventListener('pointerdown', away, true)
    removeEventListener('keydown', key, true)
    removeEventListener('hashchange', close)
    const had = box.contains(document.activeElement)
    render(null, box)
    box.remove()
    if (had) from.focus({ preventScroll: true })   // a sheet chosen here then gives it back there too
  }
  shut = close
  from.setAttribute('aria-expanded', 'true')
  document.body.append(box)
  render(what === 'share' ? <Share from={from} close={close} /> : <Gear close={close} />, box)
  addEventListener('pointerdown', away, true)
  addEventListener('keydown', key, true)
  addEventListener('hashchange', close)
  dragDown(box, { when: () => phone.matches, close: () => thrown(box, close) })
  box.querySelector('button')?.focus({ preventScroll: true })
}
