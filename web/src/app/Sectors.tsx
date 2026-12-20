// The map's sector-line controls (WEB-54), a lazy chunk: "Add sector" and "Reset sectors", the
// desktop's two buttons (map_view._add_sector / _reset_sectors). Add sector re-spaces the whole set
// evenly (Session.suggest_sectors(n + 1)) while the lines are still exactly the suggested ones;
// once one has been moved it appends one line (suggest_sector(n)) and leaves the others alone.
//
// WEB-55: each line's two ends are handles (map_view._TimingLine: free endpoints, no snap — the
// desktop's "Snap to track" is off by default). A pointer drag (mouse, touch, pen) moves the end
// every pointermove straight on the map canvas (TrackMapView.moveDrag: one blit and one line, no
// worker, no render); the release commits it and the tables follow from the worker; Esc or a
// cancelled pointer puts it back. Focused, the arrow keys move an end 1 m (Shift: 5 m). ⌘Z /
// Ctrl+Z undoes the last sector edit (add, reset, move): one stack, this session's only.
//
// A click draws its lines in the same frame (analysis/sectorSuggest.ts, from the Session alone);
// the SECTORS / SPLITS tables follow from a worker (the scan worker's module, in a sectors-only
// instance kept for the session: its first request re-derives the laps from Session.raw, every
// later one is only the timing). The lines and tables ride on the Session (sectorLines,
// stats.sectors / splits), which the Recent cache keeps, so a reopen shows them with no work; the
// Recent record keeps the lines too, so a fresh scan of the same files gets them back.
//
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { suggestFromSession, type Line4 } from '../analysis/sectorSuggest'
import type { ScanRequest, SectorsWorkerMessage } from '../worker/scan.worker'
import scanWorkerUrl from '../worker/scan.worker?worker&url'
import { saveSectors } from '../store/sessions'
import { coreUrl } from './boot'
import { store, useStore } from './store'
import { mapSectors } from './marker'

type Tables = Pick<NonNullable<Session['stats']>, 'sectors' | 'splits' | 'lapS' | 'sectorGuides' | 'quickestS'>
const KEYS = ['sectors', 'splits', 'lapS', 'sectorGuides', 'quickestS'] as const

let worker: Worker | null = null
let workerKey: string | null = null
let seq = 0
/** The last tables applied, by session: the late message replaces Session.stats wholesale. */
let applied: { session: Session; tables: Tables | null } | null = null

function bump(): void {
  store.set({ sectorsRev: (store.get().sectorsRev ?? 0) + 1 })
}

function setTables(s: Session, t: Tables | null): void {
  const st = s.stats
  applied = { session: s, tables: t }
  if (!st) return
  for (const k of KEYS) {
    delete st[k]
    if (t?.[k]) (st as Record<string, unknown>)[k] = t[k]
  }
}

// WEB-36's late message swaps Session.stats for a new object: carry the tables onto it.
store.subscribe((st) => {
  const a = applied
  if (a && st.session === a.session && a.session.stats && a.tables?.lapS && !a.session.stats.lapS) {
    setTables(a.session, a.tables)
    bump()
  }
})

function persist(s: Session): void {
  if (store.get().demo) return // nobody's session: nothing is kept (WEB-22)
  const files = store.get().files
  requestAnimationFrame(() => setTimeout(() => void saveSectors(s, files).catch((e) => console.warn('[sectors] not saved:', e))))
}

function ask(s: Session, req: { lines?: Line4[]; suggest?: number; keep?: Line4[] }): void {
  const n = ++seq
  const fresh = !worker || workerKey !== s.key
  let w = worker
  if (!w || fresh) {
    w?.terminate()
    w = worker = new Worker(scanWorkerUrl, { type: 'module' })
    workerKey = s.key
    w.onmessage = (e: MessageEvent<SectorsWorkerMessage>) => onAnswer(s, e.data)
    w.onerror = (e) => console.error('[sectors]', e.message)
  }
  const msg: ScanRequest = { files: [], coreUrl: coreUrl(), sectors: { seq: n, key: s.key, ...(fresh ? { raw: s.raw } : {}), ...req } }
  w.postMessage(msg)
}

function onAnswer(s: Session, m: SectorsWorkerMessage): void {
  if (m.seq !== seq || store.get().session !== s) return
  if ('needRaw' in m) return // a fresh worker always gets the raw GPS with its first request
  if (!s.sectorLines?.length && m.lines.length) s.sectorLines = m.lines as Line4[] // the worker placed them
  if (!s.sectorLines?.length) return
  setTables(s, m.tables)
  bump()
  persist(s)
}

// The undo stack: the line sets before each edit, for one session.
let undo: { s: Session; stack: Line4[][] } | null = null
let lastKey: string | null = null   // a run of arrow keys on one end is one edit
const moved = new WeakSet<Session>()  // a drag happened where no main-thread suggestion answers

function push(s: Session): void {
  if (undo?.s !== s) undo = { s, stack: [] }
  undo.stack.push((s.sectorLines ?? []).map((l) => [...l] as Line4))
  if (undo.stack.length > 100) undo.stack.shift()
}

function setLines(s: Session, lines: Line4[]): void {
  if (!lines.length) return clear(s)
  s.sectorLines = lines
  bump()
  ask(s, { lines })
}

/** map_view._segs_equal: the same endpoints within a micron. */
const same = (a: Line4[], b: Line4[]) =>
  a.length === b.length && a.every((l, k) => l.every((v, e) => Math.abs(v - b[k]![e]!) <= 1e-6))

/** map_view._add_sector's test: the lines are no longer exactly suggest_sectors(n). */
function isMoved(s: Session): boolean {
  const cur = s.sectorLines ?? [], n = cur.length
  const sug = n ? suggestFromSession(s, n) : null
  return n > 0 && (sug ? !same(cur, sug) : moved.has(s))
}

export function addSector(s: Session): void {
  lastKey = null
  push(s)
  const cur = s.sectorLines ?? []
  const n = cur.length
  if (isMoved(s)) {
    const next = suggestFromSession(s, n + 1)
    if (next) setLines(s, [...cur, next[n]!])
    else { s.sectorLines = undefined; ask(s, { suggest: n + 1, keep: cur }) }
    return
  }
  const lines = suggestFromSession(s, n + 1)
  if (lines) {
    s.sectorLines = lines
    bump()
    ask(s, { lines })
  } else {
    // The best lap's ends would be read (a very short lap), or no clean lap: the worker places them.
    s.sectorLines = undefined
    ask(s, { suggest: n + 1 })
  }
}

export function resetSectors(s: Session): void {
  lastKey = null
  push(s)
  clear(s)
}

/** ⌘Z: the line set before the last sector edit; false with nothing to undo. */
export function undoSector(s: Session): boolean {
  const prev = undo?.s === s ? undo.stack.pop() : undefined
  if (!prev) return false
  lastKey = null
  setLines(s, prev)
  return true
}

function clear(s: Session): void {
  seq++ // an answer still in flight is for lines that are gone
  s.sectorLines = []
  setTables(s, null)
  bump()
  persist(s)
}

/** A fresh scan of a recording whose Recent record has lines: draw them, then time them. */
export function restore(s: Session, lines: Line4[]): void {
  if (store.get().session !== s || s.sectorLines?.length) return
  s.sectorLines = lines
  bump()
  ask(s, { lines })
}

/** Line i with end e (0: x1, y1; 1: x2, y2) at (x, y). */
const withEnd = (l: Line4, e: number, x: number, y: number): Line4 => e ? [l[0], l[1], x, y] : [x, y, l[2], l[3]]

function commit(s: Session, i: number, line: Line4): void {
  const cur = s.sectorLines ?? []
  if (!cur[i] || same([cur[i]!], [line])) return
  moved.add(s)
  setLines(s, cur.map((l, k) => (k === i ? line : l)))
}

/** A pointer drag of one end: the line follows every move on the canvas; the release commits. */
function drag(ev: PointerEvent, s: Session, i: number, e: number): void {
  const view = mapSectors.current, el = ev.currentTarget as HTMLElement, from = s.sectorLines?.[i]
  if (ev.button !== 0 || !view || !from) return
  ev.preventDefault()
  el.focus()
  try { el.setPointerCapture(ev.pointerId) } catch { /* a synthetic pointer has no capture */ }
  const box = el.parentElement!.getBoundingClientRect()
  const left = el.style.left, top = el.style.top
  let line = from
  view.setDrag(i)
  el.classList.add('on')
  const move = (m: PointerEvent) => {
    const px = m.clientX - box.left, py = m.clientY - box.top
    const [x, y] = view.toLocal(px, py)
    line = withEnd(line, e, x, y)
    view.moveDrag(line)
    el.style.left = `${px}px`
    el.style.top = `${py}px`
  }
  const end = (keep: boolean) => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', cancel)
    removeEventListener('keydown', esc, true)
    el.classList.remove('on')
    if (keep && line !== from) { lastKey = null; push(s); commit(s, i, line) }
    else { el.style.left = left; el.style.top = top }
    view.setDrag(null)
  }
  const up = () => end(true)
  const cancel = () => end(false)
  const esc = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); end(false) } }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', cancel)
  addEventListener('keydown', esc, true)
}

const STEP: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }

function nudge(ev: KeyboardEvent, s: Session, i: number, e: number): void {
  const d = STEP[ev.key], l = s.sectorLines?.[i]
  if (!d || !l || ev.metaKey || ev.ctrlKey || ev.altKey) return
  ev.preventDefault()
  ev.stopPropagation()   // the arrows also step laps (keys.ts): not from a handle
  const m = ev.shiftKey ? 5 : 1
  const id = `${i}:${e}`
  if (lastKey !== id) push(s)
  lastKey = id
  commit(s, i, withEnd(l, e, l[2 * e]! + d[0] * m, l[2 * e + 1]! + d[1] * m))
}

/** The ends of every line, over the map: 32 px targets (44 on a touch screen), shown while the
 *  pointer is over the map, on focus, or always where there is no hover (the desktop shows them
 *  on hover and after an Add sector). */
function Handles(props: { session: Session }) {
  const s = props.session
  const view = mapSectors.current
  const [, refit] = useState(0)
  useEffect(() => {
    if (!view) return
    view.onFit = () => refit((k) => k + 1)
    return () => { if (view.onFit) view.onFit = null }
  }, [view])
  if (!view) return null
  return (
    <div class="sector-hs">
      {(s.sectorLines ?? []).flatMap((l, i) => [0, 1].map((e) => {
        const [px, py] = view.toPx(l[2 * e]!, l[2 * e + 1]!)
        return (
          <button type="button" key={`${i}:${e}`} class="sector-h" style={{ left: `${px}px`, top: `${py}px` }}
            aria-label={`Sector line ${i + 1}, end ${e + 1}`} data-line={i} data-end={e}
            title="Drag to move this end of the sector line; arrow keys move it 1 m (Shift: 5 m)"
            onPointerDown={(ev) => drag(ev, s, i, e)} onKeyDown={(ev) => nudge(ev, s, i, e)} />
        )
      }))}
    </div>
  )
}

export default function SectorControls(props: { session: Session }) {
  const s = props.session
  useStore((x) => x.sectorsRev)
  const add = useRef<HTMLButtonElement>(null)
  const n = s.sectorLines?.length ?? 0
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z' || e.defaultPrevented) return
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (undoSector(s)) e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [s])
  return (
    <>
    <Handles session={s} />
    <div class="sector-ctl" role="group" aria-label="Sector lines">
      <button type="button" ref={add} onClick={() => addSector(s)}
        title={isMoved(s) ? 'Add one more sector line; the lines you moved stay where they are'
          : `Split the lap into ${n + 2} even sectors`}>
        Add sector
      </button>
      <button type="button" disabled={!n}
        onClick={() => { resetSectors(s); add.current?.focus() /* this button is now disabled */ }}
        title={n ? `Clear the ${n} sector line${n === 1 ? '' : 's'}` : 'No sector lines to clear'}>
        Reset sectors
      </button>
    </div>
    </>
  )
}
