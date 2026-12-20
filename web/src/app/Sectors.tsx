// The map's sector-line controls (WEB-54), a lazy chunk: "Add sector" and "Reset sectors", the
// desktop's two buttons (map_view._add_sector / _reset_sectors). There is no drag yet, so the
// lines are always the suggested ones and Add sector re-spaces the whole set evenly
// (Session.suggest_sectors(n + 1)), as the desktop does while no line has been moved.
//
// A click draws its lines in the same frame (analysis/sectorSuggest.ts, from the Session alone);
// the SECTORS / SPLITS tables follow from a worker (the scan worker's module, in a sectors-only
// instance kept for the session: its first request re-derives the laps from Session.raw, every
// later one is only the timing). The lines and tables ride on the Session (sectorLines,
// stats.sectors / splits), which the Recent cache keeps, so a reopen shows them with no work; the
// Recent record keeps the lines too, so a fresh scan of the same files gets them back.
//
// No undo: the web has no undo mechanism to join; Reset sectors is the way back.

import { useRef } from 'preact/hooks'
import type { Session } from '../contracts'
import { suggestFromSession, type Line4 } from '../analysis/sectorSuggest'
import type { ScanRequest, SectorsWorkerMessage } from '../worker/scan.worker'
import scanWorkerUrl from '../worker/scan.worker?worker&url'
import { saveSectors } from '../store/sessions'
import { coreUrl } from './boot'
import { store, useStore } from './store'

type Tables = Pick<NonNullable<Session['stats']>, 'sectors' | 'splits' | 'lapS' | 'sectorGuides'>
const KEYS = ['sectors', 'splits', 'lapS', 'sectorGuides'] as const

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

function ask(s: Session, req: { lines?: Line4[]; suggest?: number }): void {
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

export function addSector(s: Session): void {
  const n = s.sectorLines?.length ?? 0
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

export default function SectorControls(props: { session: Session }) {
  const s = props.session
  useStore((x) => x.sectorsRev)
  const add = useRef<HTMLButtonElement>(null)
  const n = s.sectorLines?.length ?? 0
  return (
    <div class="sector-ctl" role="group" aria-label="Sector lines">
      <button type="button" ref={add} onClick={() => addSector(s)}
        title={n ? `Split the lap into ${n + 2} even sectors` : 'Split the lap into 2 even sectors'}>
        Add sector
      </button>
      <button type="button" disabled={!n}
        onClick={() => { resetSectors(s); add.current?.focus() /* this button is now disabled */ }}
        title={n ? `Clear the ${n} sector line${n === 1 ? '' : 's'}` : 'No sector lines to clear'}>
        Reset sectors
      </button>
    </div>
  )
}
