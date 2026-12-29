// WEB-161: what the desktop's Laps table does beyond its cells (studio/lap_table.py; the figures and words are
// analysis/lapTable.ts's), a lazy chunk mounted at the end of the table's box, which sets it on the cells LapTable.tsx draws:
//   the sort — a click on a column's head, or ← → Home End and Space on the head (one Tab stop after the table), up first,
//     again the other way round; blanks last. Kept when the laps are cut anew, not from one recording to the next;
//   the Δbest bar behind the figures, and the hovers;
//   the chart by hand and the laps laid over each other (chartHands.ts, a chunk of its own);
//   the foot — what the gaps are against while a lap of another recording is the reference (WEB-171: not that lap), the slow-lap finder (LapNotes.tsx, a chunk of its own) and the strip of the laps left out, each with its reason.

import type { ComponentType } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { deltaCells, excludedStrip, headTip, LAP, PROVISIONAL_TIP, sorted, starTip } from '../analysis/lapTable'
import { joinedNote, joinedOf, plainOut } from '../analysis/joined'
import { clock } from '../analysis/ownLaps'
import { degraded, detail } from '../analysis/timing'
import type { Hands } from './chartHands'
import { useLapCols } from './lapColumns'
import './lapPlus.css'
import { showTab } from './panels'
import { Steadier } from './Steadier'
import { store, useStore } from './store'

/** The sort now: the column, downwards, and the recording it was chosen on. */
let by = { col: LAP, down: false, key: '' }

/** WEB-190: a busy machine may have no idle moment (setTimeout takes it for 0). */
const LATEST = { timeout: 2000 } as IdleRequestOptions & number

type Notes = { default: ComponentType<{ session: Session }> }
function SlowNotes({ session }: { session: Session }) {
  const [P, set] = useState<Notes['default'] | null>(null)
  useEffect(() => { void import('./LapNotes').then((m: Notes) => set(() => m.default)) }, [])
  return P ? <P session={session} /> : null
}

/** WEB-172: its session record; the demo is nobody's recording. */
function Diary({ session }: { session: Session }) {
  const [P, set] = useState<Notes['default'] | null>(null)
  useEffect(() => { void import('./DiaryLine').then((m: Notes) => set(() => m.default)) }, [])
  return P ? <P session={session} /> : null
}

/** WEB-289: the desktop leaves the gaps out while the start line is a guess; here they are printed (LapTable.tsx), so they are sorted by and drawn as bars too. */
const gapsOf = (s: Session): Session => (s.track.provisional ? Object.create(s, { track: { value: { ...s.track, provisional: false } } }) as Session : s)

export default function LapPlus({ session }: { session: Session }) {
  return session.estimate ? <div class="lap-foot"><Steadier session={Object.getPrototypeOf(session) as Session} /></div> : <Plus session={session} />
}
function Plus({ session: s }: { session: Session }) {
  const foot = useRef<HTMLDivElement>(null)
  const [, again] = useState(0)
  const [open, setOpen] = useState(false)
  const rev = useStore((x) => x.sectorsRev), late = useStore((x) => x.late), selected = useStore((x) => x.selectedLapN)
  const order = useStore((x) => x.lapOrder), ref = useStore((x) => x.reference)
  // WEB-200: on a phone the finder's line lies in the page: while it may still come its place is kept, and stays if it does not.
  const room = useMemo(() => !s.kept && !s.stats?.report, [s])
  const table = (): HTMLTableElement => foot.current!.closest('section.laps')!.querySelector('table')!
  const cols = useLapCols()
  // the columns there is something to sort by: not the chart's, nor the menus'
  const heads = (): HTMLTableCellElement[] => [...table().tHead!.querySelectorAll<HTMLTableCellElement>('th[data-col]')]
  const colOf = (th: HTMLElement): number => Number(th.dataset.col)

  // The rows: laid in lap order, then by the sort kept (LapTable.refresh). A split column that is gone was no sort of anything.
  useLayoutEffect(() => {
    if (by.key !== s.key || !heads().some((th) => colOf(th) === by.col)) by = { col: LAP, down: false, key: s.key }
    store.set({ lapOrder: by.col || by.down ? sorted(gapsOf(s), s.laps.filter((l) => l.valid), by.col, by.down) : undefined })
    again((n) => n + 1)
  }, [s, rev, cols])

  // The heads: one Tab stop, on the column it is sorted by.
  useLayoutEffect(() => {
    const all = heads(), box = table().tHead!
    const mark = (focus = by.col): void => all.forEach((th) => {
      const i = colOf(th)
      th.tabIndex = i === focus ? 0 : -1
      th.title = headTip(i).replace(/ Blank while timing is provisional.*$/, '')
      if (i === by.col) th.setAttribute('aria-sort', by.down ? 'descending' : 'ascending')
      else th.removeAttribute('aria-sort')
    })
    const sort = (col: number): void => {
      by = { ...by, col, down: by.col === col && !by.down }
      // from the rows as they are: equal ones keep the order of the sort before (a header click of Qt's)
      store.set({ lapOrder: sorted(gapsOf(s), store.get().lapOrder ?? s.laps.filter((l) => l.valid), col, by.down) })
      mark()
    }
    const at = (e: Event): number => all.indexOf((e.target as Element).closest('th') as HTMLTableCellElement)
    const click = (e: Event): void => { const i = at(e); if (i >= 0) sort(colOf(all[i]!)) }
    const key = (e: KeyboardEvent): void => {
      const i = at(e), k = e.key
      if (i < 0 || e.metaKey || e.ctrlKey || e.altKey) return
      const to = k === 'ArrowLeft' ? Math.max(0, i - 1) : k === 'ArrowRight' ? Math.min(all.length - 1, i + 1) : k === 'Home' ? 0 : k === 'End' ? all.length - 1 : -1
      if (to >= 0) { mark(colOf(all[to]!)); all[to]!.focus() } else if (k === ' ' || k === 'Enter') sort(colOf(all[i]!))
      else return
      e.preventDefault()
    }
    mark()
    box.addEventListener('click', click)
    box.addEventListener('keydown', key)
    return () => {
      box.removeEventListener('click', click)
      box.removeEventListener('keydown', key)
    }
  }, [s, rev, cols])

  // The cells: LapTable never sets a title on them, nor these attributes.
  useLayoutEffect(() => {
    const cells = deltaCells(gapsOf(s)), guess = s.track.provisional ? `${PROVISIONAL_TIP}\n` : ''
    for (const tr of table().tBodies[0]!.querySelectorAll<HTMLTableRowElement>('tr[id]')) {
      const l = s.laps.find((x) => x.n === Number(tr.id.slice(3))), td = tr.cells[2]!, c = l && cells.get(l.n), star = tr.querySelector<HTMLElement>('.star')
      if (star) star.title = starTip(s, l!)
      if (!c) continue
      td.title = `${guess}${c.tip}`.trim()
      td.toggleAttribute('data-clipped', !!c.bar?.[1])
      if (c.bar) { td.dataset.bar = c.bar[2]; td.style.setProperty('--share', String(c.bar[0])) } else delete td.dataset.bar
    }
  }, [s, rev, late, order])

  // The selected row clears the foot, which lies over the box's last rows.
  useEffect(() => {
    const b = foot.current!.closest<HTMLElement>('section.laps')!, tr = b.querySelector('tr.why') ?? b.querySelector('tr.sel'), f = foot.current!
    if (tr && f.offsetHeight && b.scrollHeight > b.clientHeight) b.scrollTop += Math.max(0, tr.getBoundingClientRect().bottom - f.getBoundingClientRect().top)
  }, [selected, order])

  // WEB-169: the chart by hand, and the ticks that lay laps over each other; fetched when the page is idle.
  const hands = useRef<Hands | null>(null)
  useEffect(() => {
    let live = true
    ;(window.requestIdleCallback ?? setTimeout)(() => {
      if (live) void import('./chartHands').then((m) => { if (live) hands.current = m.attach(s) }).catch((e) => { console.error(e); store.set({ error: "A part of this page didn't load — reload it." }) })
    }, LATEST)
    return () => { live = false; hands.current?.stop(); hands.current = null }
  }, [s, s.laps])   // WEB-184: laps cut anew (a start line moved) are put onto the same Session, and all it holds is of the ones before
  // WEB-186: the map by hand. Not anew with the laps: a line is dragged on the map while it is zoomed.
  useEffect(() => {
    let live = true, stop: (() => void) | null = null
    ;(window.requestIdleCallback ?? setTimeout)(() => {
      if (live) void Promise.all([import('./mapHands'), import('./chartHands')]).then(([m, c]) => { if (live) stop = m.attach(s, c.DASH) }).catch((e) => { console.error(e); store.set({ error: "A part of this page didn't load — reload it." }) })
    }, LATEST)
    return () => { live = false; stop?.() }
  }, [s])
  useLayoutEffect(() => hands.current?.marks(), [s, rev, late, order, selected, cols])

  const x = excludedStrip(s), joined = joinedNote(joinedOf(s.laps)), why = s.stats?.lapsTbl?.excl
  const words = x && <>{x.head ? <b>{x.head}</b> : null}{joined ? <span>{joined}</span> : null}{x.note ? <span>{x.note}</span> : null}</>
  return (
    <div class="lap-foot" ref={foot}>
      {s.timing && degraded(s.timing) ? (
        <button type="button" class="lap-trust" title={detail(s.timing)} onClick={() => showTab('stats', 'trust', true)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2 14.300 13.300H1.700ZM8 6.500v3.200M8 11.500v.01" /></svg>{s.timing.media ? 'Estimated timing' : 'GPS low'}
        </button>
      ) : null}
      <Steadier session={s} />
      {ref ? <p class="lap-ref">“To best” is against your own best lap, not the reference.</p> : null}
      {s.raw.logger?.own?.best ? <p class="lap-ref">The logger’s own quickest lap: {clock(s.raw.logger.own.best, s.raw.logger.own.dp)}, at its own line. Everything here goes by Pacer’s times.</p> : null}
      <div class={room ? 'slow-room kept' : 'slow-room'}>{s.stats?.slow ? <SlowNotes session={s} /> : null}</div>
      {x ? (
        <div class={x.warn ? 'lap-out warn' : 'lap-out'} title={x.tip}>
          {x.laps.length ? (
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M3.8 3.8l8.4 8.4" /></svg>
              <span>{words}</span>
              <svg viewBox="0 0 16 16" aria-hidden="true" class="caret"><path d="M6 3.5L10.5 8 6 12.5" /></svg>
            </button>
          ) : <p>{words}</p>}
          {open && x.laps.length ? <ul tabIndex={0} aria-label="Laps left out">{x.laps.map((l, i) => { const e = why?.[i]; return <li key={l}>{e?.[3] ? l.slice(0, -e[3].length) + plainOut(s, e[0], e[3]) : l}{(() => { const lap = e && s.laps.find((q) => q.n === e[0]); return lap?.hand ? <> <button type="button" class="count-it" onClick={() => void import('./rowMenu').then((m) => m.count(s, lap, true)).catch(console.error)}>Count it again</button></> : null })()}</li> })}</ul> : null}
        </div>
      ) : null}
      {store.get().demo ? null : <Diary session={s} />}
    </div>
  )
}
