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
// WEB-154: the start/finish line has the same two handles and road (CentralView._on_lines / _retime): the release (or an
// arrow key) asks the worker for the Session as that line cuts it, on what the scan measured, and the answer goes onto the
// SAME Session object. A compare is left first; the video stays where it is, and the page shows the lap it is in when a
// lap moved. A move confirms the timing. One undo stack for both kinds of line, a state pushed only while the recording
// has a lap, so that one ⌘Z takes back a line that leaves none; such a line is never kept. Revert puts the loader's line
// back. Unconfirmed on an unknown track, the map says so: the desktop's dashed line, its caption and its amber sentence.
//
import { Icon } from '../kit/Icon'
import { RULES } from '../analysis/rules'
import { straightsOf } from './finish'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Lap, Session } from '../contracts'
import { suggestFromSession, type Line4 } from '../analysis/sectorSuggest'
import { near, pushState, sameLaps, spread, startMoved, undoLine, type TimingState } from '../analysis/retime'
import type { Cut, ScanRequest, SectorsWorkerMessage } from '../worker/scan.worker'
import scanWorkerUrl from '../worker/scan.worker?worker&url'
import type { TrackSeed } from '../analysis/track'
import { type Earth, Elsewhere, LINE_TABLES, earthOf, heldLines, holdLines, isHeld, readAt, wentAlong, untimed, outOf, saveEarth, saveLines, type StoredLines } from '../store/sessions'
import { toast } from '../kit/toast'
import { coreUrl } from './boot'
import { refLapOf, store, useStore } from './store'
import { mapSectors, markerIdx, setMarker } from './marker'
import './Sectors.css'

type Tables = Pick<NonNullable<Session['stats']>, 'sectors' | 'splits' | 'lapS' | 'sectorGuides' | 'quickestS'>
const KEYS = LINE_TABLES

let worker: Worker | null = null
/** Whose laps the worker holds. By the Session, not its key (WEB-162): two cards' GX010070 have one key, and the same files opened again
 *  are another Session, which the answers are for. */
let workerOf: Session | null = null
/** Whether it was given what the late message brought: a cut needs that. */
let workerWhole = false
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

const hasLap = (s: Session): boolean => s.laps.some((l) => l.valid)

/** Nothing of the demo, nobody's session (WEB-22), nor of lines that leave no lap: the last good ones stay (_save_sidecar). */
function persist(s: Session, cut = false, at?: Omit<TrackSeed, 'name'>, files = store.get().files): void {
  if (store.get().demo || cutting?.s === s) return   // the cut on its way is kept with its laps
  if (!hasLap(s)) return void holding.get(s)?.()
  const where = at ? Promise.resolve(at) : placeOf(s), { fitted, confirmed } = s.track   // asked now: the next edit may be one that is refused
  where.catch(() => {})
  const now = Date.now()
  const free = holdLines(s, files, now, cut)
  requestAnimationFrame(() => setTimeout(() => void saveLines(s, files, known.get(s), now).then(async (rec) => {
    free()
    known.set(s, Math.max(now, known.get(s) ?? 0))
    void where.then(({ start, sectors = [] }) => saveEarth(s, files, { ...(fitted ? { start } : {}), sure: confirmed ? 1 : 0, sectors })).catch((e) => console.warn('[sectors] not kept for the whole recording:', e))
    if (!cut || !rec) return
    const pb = await (await import('../store/pbs')).updatePb(s, rec.id, rec.date)
    if (store.get().session === s) store.set({ pb })
  }).catch((e) => {
    if (!(e instanceof Elsewhere)) {
      console.warn('[sectors] not saved:', e)
      if (!isHeld(now)) toast('This browser has no room for that change: it is gone when this page is closed.', { bad: true, ms: 15_000 })
      return
    }
    free()
    toast('These lines were changed in another tab meanwhile, so yours are not kept yet', { ms: 15_000, action: { label: 'Keep mine', run: () => { known.set(s, Date.now()); persist(s, cut, at, files) } } })
  })))
}
/** What takes a line or a lap that is being timed off what is held of it (store/sessions.ts): it is refused, or leaves no lap. */
const holding = new WeakMap<Session, () => void>()
/** SRV-103: what the page had no time to keep, or no room, is laid on again. */
async function fromHeld(s: Session): Promise<void> {
  const st = store.get(), h = st.demo || s.videoOnly ? null : await heldLines(s, st.files)
  if (!h || store.get().session !== s || cutting?.s === s || history(s).length) return
  s.sectorLines = h.sectors
  bump()
  if (h.start || `${h.out ?? s.out ?? []}` !== `${s.out ?? []}`) {
    const was = s.out, line = h.start
    s.out = h.out ?? s.out
    return retime(s, line ? [line[0], line[1], line[2], line[3]] : s.track.line, line ? !!line[4] : !!s.track.confirmed, true, undefined, !!line && !h.went, was, !line)
  }
  if (h.sectors.length) ask(s, { lines: h.sectors }); else clear(s)
}
/** When this tab last set or read a recording's lines. */
export const knownAt = (s: Session): number | undefined => known.get(s)
const known = new WeakMap<Session, number>()

type Track = Session['track']
/** A start line on its way to the worker: what was there, whether one that leaves no lap is refused, and what then follows. */
let cutting: { s: Session; was: Track; guard: boolean; done?: ((ok: boolean) => void) | undefined; /** The driver moved it, just now. */ hand?: boolean; /** Session.out before it. */ out?: number[] | undefined; /** The line lies where it lay, and only the laps that count are others: whose it is stays as it was. */ same?: boolean; seq?: number; req?: Lines } | null = null
type Lines = { lines?: Line4[]; suggest?: number; keep?: Line4[]; asTrack?: boolean; steady?: boolean; local?: Earth['sectors']; /** Not one for lines to draw: its answer's own number, below 0. */ at?: number }
/** One that may be refused is still being answered: nothing else is done with the lines. Another recording's holds nobody up (WEB-162). */
const busy = (s: Session): boolean => cutting?.s === s && cutting.guard

/** The late message has been in: until then the g-meter and the brake threshold are the scan's to bring. */
const settled = (s: Session): boolean => !!s.stats?.trust
const whenSettled = (s: Session, f: () => void): void => {
  if (settled(s)) return f()
  const off = store.subscribe((st) => {
    if (st.session === s && !settled(s)) return
    off()
    if (st.session === s) queueMicrotask(f)
  })
}

function ask(s: Session, req: Lines, warm = false): void {
  const cut = !warm && req.at === undefined && cutting?.s === s ? cutting : null, { at: _at, ...r } = req, whole = settled(s)
  if (cut && !whole) return void (cut.req = req)   // cut before the late message, the laps would have the old line's figures put on them by it
  const n = req.at ?? (warm ? 0 : ++seq)
  if (!warm && !cut && req.at === undefined && s.sectorLines && !store.get().demo) holdLines(s, store.get().files, Date.now())   // on the map already, and kept once they are timed
  if (cut) cut.seq = n
  const fresh = !worker || workerOf !== s || (cut && !workerWhole)
  let w = worker
  if (!w || fresh) {
    w?.terminate()
    w = worker = new Worker(scanWorkerUrl, { type: 'module' })
    workerOf = s
    workerWhole = whole
    w.onmessage = (e: MessageEvent<SectorsWorkerMessage>) => onAnswer(s, e.data)
    w.onerror = (e) => {
      console.error('[sectors]', e.message)
      if (worker !== w) return
      worker = null
      if (cutting?.s === s) refuse(s)
    }
  }
  const msg: ScanRequest = { files: [], coreUrl: coreUrl(), sectors: { seq: n, key: s.key, ...(fresh ? { raw: s.raw, kept: { imu: s.kept, g: s.g, thetaB: s.thetaB, lagS: s.gpsLagS ?? 0 }, home: { name: s.track.name, line: s.track.fitted ?? s.track.line, ...(s.track.unlike ? { unlike: s.track.unlike } : {}), ...(s.track.unpassed ? { unpassed: s.track.unpassed } : {}) } } : {}),
    ...(s.track.fitted || req.asTrack || (cut && cutting?.same) ? { start: s.track.line, confirmed: s.track.confirmed } : {}), ...(cut ? { retime: true } : {}), ...(s.out?.length ? { out: s.out } : {}), ...r } }
  w.postMessage(msg)
}

function onAnswer(s: Session, m: SectorsWorkerMessage): void {
  if ('needRaw' in m) return // a fresh worker always gets the raw GPS with its first request
  if (m.seq < 0) { asked.get(m.seq)?.(m); asked.delete(m.seq); return }
  if (m.seq !== seq || store.get().session !== s) return
  if (cutting?.s === s && cutting.seq === m.seq) {
    const { guard, done, hand, same, was: track } = cutting, had = s.corners, was = s.laps
    if (!m.cut || (guard && !m.cut.laps.some((l) => l.valid))) return refuse(s)
    cutting = null
    take(s, m.cut, m.tables, same ? track : undefined)
    persist(s, true, m.circuit)
    // SRV-100: what was kept to do in a corner goes with it. Not where a line of before is only put back: there it lies right already.
    if (hand && had && !sameLaps(was, s.laps)) void import('./keepNext').then((k) => k.moved(s, had)).then(() => wentAlong(s, store.get().files)).catch((e) => console.warn('[sectors] what was kept for the next session has its old place:', e)).finally(() => done?.(true))
    else done?.(true)
    return
  }
  if (!s.sectorLines?.length && m.lines.length) s.sectorLines = m.lines as Line4[] // the worker placed them
  if (!s.sectorLines?.length) return
  setTables(s, m.tables)
  bump()
  persist(s, false, m.circuit)
}

// ---- WEB-172: the lines as a track of the user's own (saveTrack.ts) -----------------------------------------

type Placed = Extract<SectorsWorkerMessage, { lines: unknown }>
const asked = new Map<number, (m: Placed) => void>()
let askedN = 0
/** What the worker says of places: it has the recording's frame. */
const inquire = (s: Session, req: Lines): Promise<Placed> => new Promise((ok, no) => {
  const at = --askedN, late = setTimeout(() => { asked.delete(at); no(new Error('no answer')) }, 20_000)
  asked.set(at, (m) => { clearTimeout(late); ok(m) })
  ask(s, { ...req, at })
})
/** Where the lines are on the Earth. */
export const placeOf = async (s: Session): Promise<Omit<TrackSeed, 'name'>> => {
  const { circuit } = await inquire(s, { lines: s.sectorLines ?? [], asTrack: true })
  if (!circuit) throw new Error('no place')
  return circuit
}
/** SRV-35: the passes of the line, the drift taken out; undefined: the laps were cut by another line meanwhile. */
export const steadied = async (s: Session): Promise<Session['steady']> => {
  const { laps } = s, { steady = null } = await inquire(s, { steady: true })
  return s.laps === laps ? steady : undefined
}
/** WEB-179: the lines set on this recording when other chapters of it were open (Session.restore_saved_timing_lines), kept Session or new. */
async function fromEarth(s: Session): Promise<void> {
  const st = store.get(), e = st.demo || s.videoOnly || !hasLap(s) ? null : await earthOf(s, st.files), untouched = (): boolean => store.get().session === s && cutting?.s !== s && !history(s).length
  if (!e || !untouched()) return
  const { local } = await inquire(s, { local: [...(e.start ? [e.start] : []), ...e.sectors] })
  if (!local || !untouched()) return
  s.out ??= await outOf(s, st.files)
  if (!untouched()) return
  const had = s.sectorLines, lines = local.map((l) => [...l] as unknown as Line4), start = e.start && lines.shift()
  if (!start && s.out?.length) { s.sectorLines = lines; return retime(s, s.track.line, !!s.track.confirmed, true, undefined, false, undefined, true) }
  if (!start) return lines.length ? setLines(s, lines) : had?.length ? clear(s) : undefined
  s.sectorLines = lines
  retime(s, start, !!e.sure, true, (ok) => {
    if (ok) return
    s.sectorLines = had
    say("Your saved timing lines don't match these files, so they were not used.")
  })
}
/** The recording is of that track now, timed by its line as it lies (Session.adopt_track); then `done`. */
export function adopt(s: Session, name: string, done: () => void): void {
  const as = (): void => {
    s.track = { name, line: s.track.line, provisional: false }
    if (undo?.s === s) undo.stack = []
    if (workerOf === s) { worker?.terminate(); worker = workerOf = null }   // it knows the recording by the line it had
    store.set({ late: (store.get().late ?? 0) + 1 })
    bump()
    mapSectors.current?.rebuild()
    done()
  }
  if (!s.track.provisional) return as()
  retime(s, s.track.line, true, false, () => as())
}
/** SRV-100: laps begin on this line, the driver says: another straight's, or the one there is. */
export function setLine(s: Session, line: Line4, done: (ok: boolean | null) => void): void {
  if (busy(s)) return done(null)   // the last one is still being answered
  lastKey = null
  push(s, true)
  retime(s, line, true, true, (ok) => { if (!ok) undo?.stack.pop(); done(ok) }, true)
}
/** Whether there is anything to save: lines of a recording with laps that no track has already. */
const savable = (s: Session): boolean => !store.get().demo && hasLap(s) && (!s.track.name || (!!s.track.fitted && !near(s.track.line, s.track.fitted)))

/** The line goes back to where it was: it leaves no lap, or no answer came. */
function refuse(s: Session): void {
  const { was, done, out } = cutting!
  cutting = null
  s.track = was
  s.out = out
  holding.get(s)?.()
  bump()
  mapSectors.current?.rebuild()
  done?.(false)
}

/** The Session as the new line cuts it, onto the shown one (a new object would rebuild the player). */
function take(s: Session, cut: Cut, tables: Tables | null, /** Only other laps count: the line, and what was found of its passes, are what they were. */ same?: Track): void {
  const was = s.laps, { name } = s.track, i = markerIdx(), st = store.get(), into = s as unknown as Record<string, unknown>
  for (const [k, v] of Object.entries(cut)) if (v === undefined) delete into[k]; else into[k] = v
  s.track = same ?? { ...s.track, name }   // WEB-184: the worker has the one from before the track was renamed (social/Logbook.tsx)
  if (!same) { delete s.drifted; delete s.steady; delete s.film }   // SRV-35: of the line before
  s.rules = RULES   // SRV-100: the worker reads by those of today, and what there was to ask is answered
  if (st.view || st.older) store.set({ view: null, older: undefined })
  setTables(s, tables)
  // CentralView._rebuild_keeping_pick: the lap picked stays when no lap moved; else the one the playhead is in, or the best
  const at = i === null ? undefined : s.laps.find((l) => l.valid && i >= l.startIdx && i < l.endIdx)
  const n = sameLaps(was, s.laps) && s.laps.some((l) => l.valid && l.n === st.selectedLapN) ? st.selectedLapN : at?.n ?? s.summary.fastestN
  passes?.hold(n)
  store.set({ selectedLapN: n, refLapN: null, late: (st.late ?? 0) + 1, sectorsRev: (st.sectorsRev ?? 0) + 1 })
  const best = refLapOf(store.get())
  mapSectors.current?.setLaps(n, best === n ? null : best)
  // a new pick puts the marker on its first fix (Views): the picture has not moved, nor does the marker
  requestAnimationFrame(() => setTimeout(() => { if (store.get().session === s) setMarker(i) }))
}

let passes: typeof import('./pass') | null = null
/** The worker's first answer needs the recording read once: before the hand lets go of the line. */
function warm(s: Session): void {
  void import('./pass').then((m) => (passes = m)).catch(() => {})
  if (settled(s) && (!worker || workerOf !== s)) ask(s, {}, true)
}

/** Draws the line at once and has the laps cut by it. */
function retime(s: Session, line: Line4, confirmed: boolean, guard = false, done?: (ok: boolean) => void, hand = false, /** What was out before. */ out = s.out, same = false): void {
  const t = s.track, was = cutting?.s === s ? cutting.was : t
  same &&= !t.due
  cutting = { s, was, guard, done, hand, same, out: cutting?.s === s ? cutting.out : out }
  s.track = same ? { ...t, due: true } : { ...t, line, fitted: t.fitted ?? t.line, confirmed, due: true }
  if (!store.get().demo) holding.set(s, holdLines(s, store.get().files, Date.now(), true))
  if (store.get().refLapN != null) store.set({ refLapN: null })   // the pair goes before its laps do
  bump()
  mapSectors.current?.rebuild()
  whenSettled(s, () => { if (cutting?.s === s) ask(s, cutting.req ?? { lines: s.sectorLines ?? [] }) })
}

/** SRV-100: `laps` do not count, or do again: the driver knows of the kart that lay across the track. Every figure is of the others then, the best too. */
export function leaveOut(s: Session, laps: readonly Lap[], on: boolean, done: (ok: boolean) => void): void {
  if (busy(s)) return done(false)
  const was = s.out, rest = (was ?? []).filter((t) => !laps.some((l) => t > l.startT && t < l.endT))
  push(s, true)
  s.out = on ? [...rest, ...laps.map((l) => (l.startT + l.endT) / 2)] : rest
  retime(s, s.track.line, !!s.track.confirmed, true, (ok) => { if (!ok) undo?.stack.pop(); done(ok) }, false, was, true)
}

/** Session.revert_timing_to_fitted: the loader's start line, unconfirmed; the sector lines stay. */
export function revert(s: Session): void {
  const home = s.track.fitted
  if (!home || near(s.track.line, home) || busy(s)) return
  lastKey = null
  push(s, true)
  retime(s, home, false, true, (ok) => {
    if (!ok) undo?.stack.pop()
    say(ok ? 'Put the start/finish line back where it was when this recording was opened (⌘Z undoes this).' : '')
  }, true)
}

// What the last undo or revert did, over the map's foot for 6 s (map_view.NOTICE_MS).
let said = '', hush = 0
export function say(text: string): void {
  clearTimeout(hush)
  said = text
  if (text) hush = window.setTimeout(say, 6000, '')
  bump()
}

// The undo stack (Session._timing_undo): the lines before each edit, for one recording: opened again, it has them still.
type State = TimingState<Line4>
let undo: { s: Session; stack: State[] } | null = null
let lastKey: string | null = null   // a run of arrow keys on one end is one edit
const moved = new WeakSet<Session>()  // a drag happened where no main-thread suggestion answers

function history(s: Session): State[] {
  const u = undo?.s
  if (u !== s) undo = { s, stack: u && u.key === s.key && u.x.length === s.x.length && u.x[0] === s.x[0] ? undo!.stack : [] }
  return undo!.stack
}
function push(s: Session, always = false): void {
  pushState(history(s), { line: s.track.line, confirmed: !!s.track.confirmed, sectors: (s.sectorLines ?? []).map((l) => [...l] as Line4), out: s.out }, always || hasLap(s))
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
  const stack = history(s), prev = stack[stack.length - 1]
  if (!prev) return false
  if (busy(s)) return true   // the last one is still being answered
  lastKey = null
  const was = s.track, delta = prev.sectors.length - (s.sectorLines?.length ?? 0)
  const out = s.out, laps = `${prev.out ?? []}` !== `${out ?? []}`, told = (): void => { stack.pop(); say(laps ? 'The laps count as they did before.' : undoLine(spread(prev.line, was.line) > 0.05, delta)) }, here = !spread(prev.line, was.line) && prev.confirmed === !!was.confirmed
  if (laps) s.out = prev.out && [...prev.out]
  if (here && laps) { s.sectorLines = prev.sectors; retime(s, prev.line, prev.confirmed, true, (ok) => { if (ok) told() }, false, out, true); return true }
  if (here) {
    setLines(s, prev.sectors)
    told()
    return true
  }
  const mine = s.sectorLines
  s.sectorLines = prev.sectors
  retime(s, prev.line, prev.confirmed, true, (ok) => {
    if (ok) return told()
    s.sectorLines = mine
    bump()
  }, true, out)
  return true
}

function clear(s: Session): void {
  seq++ // an answer still in flight is for lines that are gone
  s.sectorLines = []
  setTables(s, null)
  bump()
  if (cutting?.s === s) ask(s, { lines: [] })   // the laps are still to come
  persist(s)
}

/** A fresh scan of a recording whose Recent record has lines: draw them, then time them. A start line that leaves no lap is
 *  refused, and the sector lines kept with it (apply_timing_lines_latlon). */
export function restore(s: Session, { start, sectors, out }: StoredLines): void {
  if (store.get().session !== s || s.sectorLines?.length || s.track.fitted) return
  if (out) s.out ??= out
  if (sectors.length) { s.sectorLines = sectors; bump() }
  if (!start) return s.out?.length ? retime(s, s.track.line, !!s.track.confirmed, true, undefined, false, undefined, true) : ask(s, { lines: sectors })
  retime(s, [start[0], start[1], start[2], start[3]], !!start[4], true, (ok) => {
    if (!ok) { delete s.sectorLines; bump() }
  })
}

// ---- WEB-211: "Edit track": the handles and what is done with the lines, in one mode of the map ----
let editing = false, snap = false
export function setEditing(on: boolean): void {
  editing = on
  holds = on ? [-1, 0] : null   // the arrows are there from the start: which end they move is lit
  document.querySelector('.slot-map')?.classList.toggle('editing', on)
  bump()
}
/** Session.nearest_index: the place driven nearest to (x, y) (map_view._snap_to_trace: a released end jumps there while "Snap to track" is on). */
function snapped(s: Session, x: number, y: number): [number, number] {
  let best = Infinity, at = 0
  for (let i = 0; i < s.x.length; i++) { const d = (s.x[i]! - x) ** 2 + (s.y[i]! - y) ** 2; if (d < best) { best = d; at = i } }
  return [s.x[at]!, s.y[at]!]
}

/** Line i with end e (0: x1, y1; 1: x2, y2) at (x, y). */
const withEnd = (l: Line4, e: number, x: number, y: number): Line4 => e ? [l[0], l[1], x, y] : [x, y, l[2], l[3]]

function commit(s: Session, i: number, line: Line4): void {
  if (i < 0) return retime(s, line, !!s.track.confirmed || startMoved(s.track.line, line), false, undefined, true)
  const cur = s.sectorLines ?? []
  if (!cur[i] || same([cur[i]!], [line])) return
  moved.add(s)
  setLines(s, cur.map((l, k) => (k === i ? line : l)))
}

/** Line i as it stands: the start/finish line is −1. */
const lineAt = (s: Session, i: number): Line4 | undefined => i < 0 ? s.track.line : s.sectorLines?.[i]

/** A pointer drag of one end: the line follows every move on the canvas; the release commits. */
function drag(ev: PointerEvent, s: Session, i: number, e: number): void {
  const view = mapSectors.current, el = ev.currentTarget as HTMLElement, from = lineAt(s, i)
  if (ev.button !== 0 || !view || !from || busy(s)) return
  if (i < 0) warm(s)
  ev.preventDefault()
  el.focus()
  try { el.setPointerCapture(ev.pointerId) } catch { /* a synthetic pointer has no capture */ }
  const box = el.parentElement!.getBoundingClientRect()
  const left = el.style.left, top = el.style.top
  let line = from
  // a start handle stands off its end where the two would lie on each other: the end moves as far as the hand does
  const [ex, ey] = view.toPx(from[2 * e]!, from[2 * e + 1]!), dx = parseFloat(left) - ex, dy = parseFloat(top) - ey
  view.setDrag(i)
  el.classList.add('on')
  hold(i, e)
  const move = (m: PointerEvent) => {
    if (line === from && Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) < SLIP) return   // a press, not a drag: a thumb never stands still, and each such metre timed every lap anew
    const px = m.clientX - box.left, py = m.clientY - box.top
    const at = view.toLocal(px - dx, py - dy), [x, y] = snap ? snapped(s, at[0], at[1]) : at   // seen on the way, not at the release alone (WEB-225)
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
    removeEventListener('blur', cancel)
    el.classList.remove('on')
    const kept = keep && line !== from
    if (kept) { lastKey = null; push(s); commit(s, i, line) }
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
  addEventListener('blur', cancel)   // the app is left mid-drag: nothing was meant
}

const SLIP = 6
/** The end that was pressed last: the arrows under the map move it, a press a metre. A drag wants an exact place of a thumb in a glove (SRV-105). */
let holds: [line: number, end: number] | null = null
const hold = (i: number, e: number): void => { if (holds?.[0] !== i || holds[1] !== e) { holds = [i, e]; bump() } }

const STEP: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }

function nudge(ev: KeyboardEvent, s: Session, i: number, e: number): void {
  const d = STEP[ev.key], l = lineAt(s, i)
  if (!d || !l || ev.metaKey || ev.ctrlKey || ev.altKey) return
  ev.preventDefault()
  ev.stopPropagation()   // the arrows also step laps (keys.ts): not from a handle
  by(s, i, e, d, ev.shiftKey ? 5 : 1)
}
function by(s: Session, i: number, e: number, d: [number, number], m = 1): void {
  const l = lineAt(s, i)
  if (!l || busy(s)) return
  const id = `${i}:${e}`
  if (lastKey !== id) push(s)
  lastKey = id
  commit(s, i, withEnd(l, e, l[2 * e]! + d[0] * m, l[2 * e + 1]! + d[1] * m))
}

const PROVISIONAL_TIP = "The start/finish line was auto-fitted because this track isn't in the database, so every lap time, split and 'best' is " +
  "measured from an arbitrary point. Drag the line on the map to where a lap begins to fix the timing; it's then remembered for this recording."
const CELL_TIP = 'Provisional timing — see the map to set the start/finish line.'

/** The provisional cue at the line (map_view._update_provisional_cue): the dashed accent line over it, and the caption under
 *  it, or over it at the map's foot, 6 px inside the edges. */
function Cue({ p }: { p: number[] }) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!, box = el.parentElement!, w = el.offsetWidth, h = el.offsetHeight, low = Math.max(p[1]!, p[3]!) + 8
    const top = low + h > box.clientHeight - 6 ? Math.min(p[1]!, p[3]!) - 8 - h : low
    el.style.left = `${Math.max(6, Math.min(box.clientWidth - 6 - w, (p[0]! + p[2]! - w) / 2))}px`
    el.style.top = `${Math.max(6, top)}px`
  })
  return (
    <>
      <svg class="start-dash" aria-hidden="true"><line x1={p[0]} y1={p[1]} x2={p[2]} y2={p[3]} /></svg>
      <span class="start-cue" ref={ref}>{editing ? 'Drag an end to where a lap begins, or press it and use the arrows' : 'Laps begin here'}</span>
    </>
  )
}

/** The start handles' centres: on the line's ends, or as far beyond them as keeps the two targets off each other. */
function apart([x0, y0, x1, y1]: number[]): number[] {
  const need = matchMedia('(hover: none)').matches ? 46 : 24, len = Math.hypot(x1! - x0!, y1! - y0!)
  const ux = len > 1e-6 ? (x1! - x0!) / len : 0, uy = len > 1e-6 ? (y1! - y0!) / len : 1, off = Math.max(0, need - len) / 2
  return [x0! - ux * off, y0! - uy * off, x1! + ux * off, y1! + uy * off]
}

/** The ends of every line, over the map: 32 px targets (44 on a touch screen), shown while the
 *  pointer is over the map, on focus, or always where there is no hover (the desktop shows them
 *  on hover and after an Add sector); the start line's always while it wants moving. */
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
  const l = s.track.line, prov = s.track.provisional && !s.track.confirmed
  const bar = [...view.toPx(l[0], l[1]), ...view.toPx(l[2], l[3])], at = apart(bar)
  return (
    <div class="sector-hs" data-cutting={cutting?.s === s ? '' : undefined}>
      {prov ? <Cue p={bar} /> : null}
      {(editing ? s.sectorLines ?? [] : []).flatMap((l, i) => [0, 1].map((e) => {
        const [px, py] = view.toPx(l[2 * e]!, l[2 * e + 1]!)
        return (
          <button type="button" key={`${i}:${e}`} class={holds?.[0] === i && holds[1] === e ? 'sector-h held' : 'sector-h'} style={{ left: `${px}px`, top: `${py}px` }}
            aria-label={`Sector line ${i + 1}, end ${e + 1}`} data-line={i} data-end={e}
            title="Drag to move this end of the sector line; arrow keys move it 1 m (Shift: 5 m)"
            onFocus={() => hold(i, e)} onPointerDown={(ev) => drag(ev, s, i, e)} onKeyDown={(ev) => nudge(ev, s, i, e)} />
        )
      }))}
      {(editing || !hasLap(s) ? [0, 1] : []).map((e) => (
        <button type="button" key={`s:${e}`} class={`sector-h start${prov || !hasLap(s) ? ' want' : ''}${(editing || !hasLap(s)) && holds?.[0] === -1 && holds[1] === e ? ' held' : ''}`} style={{ left: `${at[2 * e]}px`, top: `${at[2 * e + 1]}px` }}
          aria-label={`Start/finish line, end ${e + 1}`} aria-describedby={prov ? 'start-why' : undefined} data-line="-1" data-end={e}
          title="Drag to move this end of the start/finish line, where a lap begins; arrow keys move it 1 m (Shift: 5 m)"
          onPointerEnter={() => warm(s)} onFocus={() => { warm(s); hold(-1, e) }}
          onPointerDown={(ev) => drag(ev, s, -1, e)} onKeyDown={(ev) => nudge(ev, s, -1, e)} />
      ))}
    </div>
  )
}

export default function SectorControls(props: { session: Session }) {
  const s = props.session
  useStore((x) => x.sectorsRev)
  const add = useRef<HTMLButtonElement>(null)
  const n = s.sectorLines?.length ?? 0, prov = s.track.provisional && !s.track.confirmed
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
  useEffect(() => () => { editing = false; holds = null; document.querySelector('.slot-map')?.classList.remove('editing') }, [s])
  useEffect(() => { if (!known.has(s)) known.set(s, readAt.get(s) ?? Date.now()); if (untimed.delete(s) && s.sectorLines?.length) ask(s, { lines: s.sectorLines }) }, [s])
  useEffect(() => { void fromHeld(s).catch((e) => console.warn('[sectors] what was not kept yet is not put on:', e)).then(() => fromEarth(s)).catch((e) => console.warn('[sectors] the recording\'s lines were not put on:', e)) }, [s])
  // lap_table._apply_highlights: every cell the line decides says so on a hover, unless it has something nearer to say
  const provRow = s.track.provisional
  useEffect(() => {
    for (const td of document.querySelectorAll<HTMLElement>('.laps tbody td:not(:first-child)'))
      if (provRow ? !td.title : td.title === CELL_TIP) td.title = provRow ? CELL_TIP : ''
  })
  // WEB-289: a line that Pacer guessed is asked about, here where it lies: it is right, or it is moved; then the track has a name to be given.
  const name = (from: HTMLElement): void => {
    if (!savable(s) || s.track.name) return
    void import('./saveTrack').then((m) => m.saveAsTrack(s, from, true)).catch((x) => { console.error(x); say("That didn't load — try again.") })
  }
  const right = (from: HTMLElement): void => {
    setEditing(false)
    const box = from.closest('.slot-map'), then = (): void => name(box?.querySelector<HTMLElement>('.map-ctl button') ?? from)
    if (!s.track.provisional || s.track.confirmed) return then()
    if (busy(s)) return
    lastKey = null
    push(s)
    retime(s, s.track.line, true, false, (ok) => { if (ok) { say('The start line is set.'); requestAnimationFrame(() => then()) } })
  }
  const asks = prov && hasLap(s) && !editing
  const undoable = history(s).length > 0, home = s.track.fitted, away = !!home && !near(s.track.line, home)
  return (
    <>
    <Handles session={s} />
    {prov ? <p id="start-why" class="soc-sr start-why">{PROVISIONAL_TIP}</p> : null}
    <p class="map-say" role="status">{said}</p>
    <div class={editing ? 'map-ctl chip-row' : asks ? 'map-ctl map-ask' : 'map-ctl'} {...(asks ? { role: 'group', 'aria-label': 'Do laps begin there?' } : {})}>
    {asks ? <>
      <b title={PROVISIONAL_TIP}>Do laps begin there?</b>
      <button type="button" class="tool-chip main-act" disabled={cutting?.s === s} onPointerEnter={() => warm(s)} onClick={(e) => right(e.currentTarget)}>Yes</button>
      <button type="button" class="tool-chip" onPointerEnter={() => warm(s)} onClick={() => { warm(s); if (straightsOf(s).length > 1) void import('./Debrief').then((m) => m.openDebrief(null, true)).catch((x) => { console.error(x); say("That didn't load — try again.") }); else setEditing(true) }}>No</button>
    </> : !editing ? (
      <button type="button" class="tool-chip" title="Move the start/finish line and the sector lines, add one, keep them as a track" onClick={() => setEditing(true)}>Edit track</button>
    ) : <button type="button" class="tool-chip main-act" onClick={(e) => { if (hasLap(s) && !s.track.name && !s.track.provisional && !store.get().demo) right(e.currentTarget); else setEditing(false) }}>Done</button>}
    {(editing || !hasLap(s)) && holds && lineAt(s, holds[0]) ? <div class="line-pad" role="group" aria-label={`Move end ${holds[1] + 1} of ${holds[0] < 0 ? 'the start line' : `sector line ${holds[0] + 1}`} by a metre`}>
      {(['Left', 'Up', 'Down', 'Right'] as const).map((w) => <button key={w} type="button" class="tool-chip" aria-label={w} onClick={() => by(s, ...holds!, STEP[`Arrow${w}`]!)}><Icon name={`caret-${w.toLowerCase()}` as 'caret-up'} size={20} /></button>)}
    </div> : null}
    {editing ? <button type="button" class="tool-chip" aria-pressed={snap} title="Snap to track: when on, a released timing-line handle jumps to the nearest place driven" onClick={() => { snap = !snap; bump() }}>Snap to track</button> : null}
    {editing && (undoable || away || savable(s)) ? (
      <div class="line-edit" role="group" aria-label="Timing lines">
        {undoable ? <button type="button" class="tool-chip" onClick={() => undoSector(s)} title="Undo the last start/finish or sector line edit (⌘Z)">Undo</button> : null}
        {away ? (
          <button type="button" class="tool-chip" onClick={() => revert(s)} aria-label={`Revert start/finish line to ${s.track.name ? "the track's line" : 'auto-fitted'}`}
            title={'Put the start/finish line back where it was placed when this recording was opened' + (s.track.name ? '' : ', and go back to treating the lap times as provisional') + '. Sector lines are not affected.'}>
            Revert
          </button>
        ) : null}
        {savable(s) ? (
          <button type="button" class="tool-chip" disabled={busy(s) || cutting?.s === s} title="Give this start/finish line, and the sector lines, a name: later recordings here are timed by them without asking"
            onClick={(e) => { const b = e.currentTarget; void import('./saveTrack').then((m) => m.saveAsTrack(s, b)).catch((x) => { console.error(x); say("That didn't load — try again.") }) }}>
            Save as track…
          </button>
        ) : null}
      </div>
    ) : null}
    {editing && (s.summary.fastestN != null || n) ? (
    <div class="sector-ctl" role="group" aria-label="Sector lines">
      <button type="button" class="tool-chip" ref={add} onClick={() => addSector(s)}
        title={isMoved(s) ? 'Add one more sector line; the lines you moved stay where they are'
          : `Split the lap into ${n + 2} even sectors`}>
        Add sector
      </button>
      <button type="button" class="tool-chip" disabled={!n}
        onClick={() => { resetSectors(s); add.current?.focus() /* this button is now disabled */ }}
        title={n ? `Clear the ${n} sector line${n === 1 ? '' : 's'}` : 'No sector lines to clear'}>
        Reset sectors
      </button>
    </div>
    ) : null}
    </div>
    </>
  )
}
