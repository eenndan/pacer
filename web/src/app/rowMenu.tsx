// WEB-223: what one row of a table can do (central_view's right-click menus): behind its "⋯", or the right button. A small box at the
// pointer, a sheet on a phone. A lap: play it, set it against another, put it on the chart, its passes against the typical ones, its video,
// a post of it, and what its time was made of. A pass through a corner: the same for that pass. A chunk of its own.

import { render, type ComponentChildren } from 'preact'
import type { Lap, Session } from '../contracts'
import { label, passRefusal } from '../analysis/pass'
import { refusal } from '../analysis/typical'
import { lapsOf } from '../analysis/unseen'
import { cornerBestOf, lapTimeOf, splitOf, type Provenance } from '../analysis/provenance'
import { Icon, type IconName } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { laid } from './chartHands'
import { lapTime } from './format'
import { lapClicked } from './keys'
import { lapCols, setLapCols, useLapCols } from './lapColumns'
import { compareTypical } from './atPass'
import { playLapPass } from './pass'
import { phone } from './panels'
import { besideLap, store } from './store'
import './rowMenu.css'

type From = HTMLElement | readonly [number, number]
interface Item { icon: IconName; text: string; run: () => void; /** Why it cannot be done now. */ no?: string | null | undefined }
const failed = (e: unknown): void => { console.error(e); store.set({ error: "That didn't load. Try again." }) }

const List = ({ items, close }: { items: (Item | null)[]; close: () => void }) => <>
  {items.map((x) => x && (
    <button type="button" role="menuitem" key={x.text} disabled={!!x.no} title={x.no || undefined} onClick={() => { close(); x.run() }}>
      <Icon name={x.icon} size={20} /><span>{x.text}{x.no ? <small>{x.no}</small> : null}</span>
    </button>
  ))}
</>

let shut: (() => void) | null = null
/** The box itself: `body` is told how to close it. */
export function openAt(from: From, title: ComponentChildren, name: string, body: (close: () => void) => ComponentChildren): void {
  const opener = from instanceof HTMLElement ? from : null, again = opener?.getAttribute('aria-expanded') === 'true'
  shut?.()
  if (again) return
  if (phone.matches) return void openSheet({ title: name, bare: true, class: 'rowm-sheet' }, (close) => <div class="rowm" role="menu" aria-label={name}><p class="rowm-head">{title}</p>{body(close)}</div>)
  const box = document.createElement('div'), was = document.activeElement as HTMLElement | null
  box.className = 'rowm float'
  box.setAttribute('role', 'menu')
  box.setAttribute('aria-label', name)
  const away = (e: Event): void => { if (!box.contains(e.target as Node) && !opener?.contains(e.target as Node)) close() }
  const key = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' || e.key === 'Tab') { close(); (opener ?? was)?.focus({ preventScroll: true }) }
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      const all = [...box.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = all.indexOf(document.activeElement as HTMLElement)
      all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
    } else { if (e.key !== 'Enter' && e.key !== ' ') return; e.stopImmediatePropagation(); return }
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  const close = (): void => {
    if (shut !== close) return
    shut = null
    opener?.setAttribute('aria-expanded', 'false')
    removeEventListener('pointerdown', away, true)
    removeEventListener('keydown', key, true)
    removeEventListener('hashchange', close)
    removeEventListener('resize', close)
    render(null, box)
    box.remove()
  }
  shut = close
  opener?.setAttribute('aria-expanded', 'true')
  document.body.append(box)
  render(<><p class="rowm-head">{title}</p>{body(close)}</>, box)
  const r = opener?.getBoundingClientRect(), [x, y] = r ? [r.right - box.offsetWidth, r.bottom + 4] : from as readonly [number, number], h = box.offsetHeight
  box.style.left = `${Math.max(8, Math.min(x, innerWidth - box.offsetWidth - 8))}px`
  box.style.top = `${Math.max(8, y + h > innerHeight - 8 ? (r && r.top - h > 8 ? r.top - h - 4 : innerHeight - h - 8) : y)}px`
  addEventListener('pointerdown', away, true)
  addEventListener('keydown', key, true)
  addEventListener('hashchange', close)
  addEventListener('resize', close)
  box.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true })
}

const inspect = (p: Provenance | null): void => { if (p) void import('./Inspect').then((m) => m.openInspect(p)).catch(failed) }
const exported = (detail: { lap: number; pass?: { lapN: number; key: number } }): void => void dispatchEvent(new CustomEvent('pacer:export', { detail: detail.pass ? { ...detail, what: 'pass' } : { ...detail, what: 'lap' } }))

/** SRV-100: a lap out of every figure by the driver's word, or back. */
export async function count(s: Session, of: Lap | readonly Lap[], yes: boolean): Promise<void> {
  const laps = [of].flat() as Lap[], l = laps[0]!, one = laps.length === 1, name = one ? `lap ${l.n}` : lapsOf(laps.map((x) => x.n)), Name = name[0]!.toUpperCase() + name.slice(1), n = new Set(laps.map((x) => x.n))
  const [{ leaveOut }, { toast }, { focusBack }] = await Promise.all([import('./Sectors'), import('../kit/toast'), import('../kit/back')])
  const at = document.activeElement?.closest('.db-day-line'), line = at && (at.closest('dialog') ? 'dialog.debrief' : '.stats')
  leaveOut(s, laps, !yes, (ok) => {
    if (!ok) return toast(yes ? 'That did not work. Try again.' : `${Name} ${one ? 'stays: without it' : 'stay: without them'} there is no lap that counts, or the last change is still being worked out.`, { bad: true })
    const t = document.querySelector('.laps table')
    focusBack(t, t)   // its row goes, and with it the button that was pressed
    // Pressed in a line that says of which laps the page is (DayLine.tsx), it goes once that is drawn anew: to what stands there then (SRV-103).
    if (line) requestAnimationFrame(() => setTimeout(() => focusBack(document.querySelector(`${line} .db-day-line button`) ?? document.querySelector(`${line} .db-x`) ?? t)))
    toast(yes ? `${Name} ${one ? 'counts' : 'count'} again` : `${Name} ${one ? "doesn't" : "don't"} count any more`, yes ? {} : { ms: 10000, action: { label: 'Undo', run: () => { const now = s.laps.filter((x) => n.has(x.n)); if (now.length) void count(s, now, true) } } })
  })
}

/** `col`: the cell under the pointer: "time", or a sector's "s0". */
export function lapMenu(s: Session, l: Lap, from: From, col?: string): void {
  const st = store.get(), sel = st.selectedLapN, on = laid.current?.on().includes(l.n), k = col?.[0] === 's' ? Number(col.slice(1)) : -1
  const corners = l.valid ? s.corners?.list ?? [] : []
  const split = k >= 0 ? splitOf(s, l, k) : null, made = split ?? (l.valid ? lapTimeOf(s, l, lapTime) : null)
  const pick = (): void => { store.set({ selectedLapN: l.n }) }
  openAt(from, <>Lap {l.n}<b>{lapTime(l.timeS)}</b></>, `Lap ${l.n}`, (close) => <>
    <List close={close} items={[
      { icon: 'play', text: 'Play this lap', run: () => { pick(); lapClicked(l.n) } },
      !l.valid || l.n === sel ? null : { icon: 'square-split-horizontal', text: `Compare lap ${sel} with it`, run: () => besideLap(l.n) },
      !l.valid || l.n === sel || !laid.current ? null : { icon: 'chart-line', text: on ? 'Take it off the chart' : 'Lay it on the chart', run: () => laid.current?.toggle(l.n), no: laid.current.why() },
    ]} />
    {corners.length ? <div class="rowm-corners" role="group" aria-label="Against my typical pass">
      <span>Against my typical pass</span>
      <div>{corners.map((c) => { const no = refusal(s, l.n, c.n); return <button type="button" role="menuitem" key={c.n} aria-disabled={!!no} title={no ?? `Lap ${l.n} beside your typical pass through C${c.n}`} onClick={() => { close(); compareTypical(s, l.n, c.n) }}>C{c.n}</button> })}</div>
    </div> : null}
    <List close={close} items={[
      l.valid ? { icon: 'download-simple', text: 'Export this lap', run: () => { pick(); exported({ lap: l.n }) } } : null,
      l.valid ? { icon: 'paper-plane-tilt', text: 'Share this lap', run: () => { pick(); void import('../social/ShareSheet').then((m) => m.openShareSheet(document.querySelector<HTMLElement>('.head-acts button') ?? document.body, false, l.n)).catch(failed) }, no: st.session?.laps.some((x) => x.n === l.n && x.valid) ? null : 'GPS did not measure it' } : null,
      l.valid && !st.demo ? { icon: 'x', text: "Doesn't count: leave it out", run: () => void count(s, l, false) } : null,
      made ? { icon: 'info', text: split ? `Inspect the S${k + 1} split` : 'Inspect this time', run: () => inspect(made) } : null,
    ]} />
  </>)
}

/** Lap `lapN`'s pass through a corner, or (key below 0) a sector. `best`: the row shows the corner's quickest, which can be looked into. */
export function passMenu(s: Session, lapN: number, key: number, from: From, best = false): void {
  const no = key > 0 ? passRefusal(s, lapN, key) : null, lap = s.laps.find((l) => l.n === lapN), made = best && key > 0 ? cornerBestOf(s, key) : key < 0 && lap ? splitOf(s, lap, -key - 1) : null
  openAt(from, <>{label(key)}<b>lap {lapN}</b></>, `${label(key)} on lap ${lapN}`, (close) => <List close={close} items={[
    key > 0 ? { icon: 'play', text: 'Play this pass', run: () => playLapPass(s, lapN, key), no } : null,
    { icon: 'square-split-horizontal', text: 'Compare with my typical pass', run: () => compareTypical(s, lapN, key), no: refusal(s, lapN, key) },
    { icon: 'download-simple', text: 'Export this pass', run: () => { store.set({ selectedLapN: lapN }); exported({ lap: lapN, pass: { lapN, key } }) }, no },
    made ? { icon: 'info', text: key > 0 ? `Inspect ${label(key)}'s quickest` : 'Inspect this split', run: () => inspect(made) } : null,
  ]} />)
}

function Columns({ s }: { s: Session }) {
  const c = useLapCols()
  const row = (k: keyof typeof c, text: string) => <button type="button" role="switch" class="switch" aria-checked={c[k]} onClick={() => setLapCols({ [k]: !lapCols()[k] })}><span>{text}</span><i /></button>
  return <>{s.stats?.lapS ? row('sectors', 'Sectors') : null}{row('dist', 'Distance')}{row('entry', 'Speed at the line')}</>
}
export const columnsMenu = (s: Session, from: HTMLElement): void => openAt(from, 'Columns', 'Columns', () => <Columns s={s} />)
