// WEB-170: what an export can be of — the desktop's Scope row (export_controller._EXPORT_SCOPE_OPTIONS, export_video.build_scope_specs):
// a lap, the best lap, every counted lap as a file each, the whole recording, or the pass being studied — and the overlay's
// two options. DOM-free but for the pickers; ExportScopes.tsx shows it, check.mjs holds it to the desktop (dump_export_scopes.py).
import type { ChapterFile, Lap, Session } from '../contracts'
import { HUE, U } from '../app/format'
import { deltaAlongLap } from '../analysis/delta'
import { label, mediaAt } from '../analysis/pass'
import { stretchOf } from '../analysis/typical'
import type { ExportHandle } from './index'
import type { ExportProgress, LapJob, LapSpan } from './protocol'
import { chaptersOf, runExport, type Done } from './run'
import { overlayName, stemOf } from './saveTo'

export type Scope = 'lap' | 'best' | 'laps' | 'session' | 'pass'
/** The rows, their words and order; the pass's comes last and only while one is studied, and is never remembered. */
export const SCOPES: [Exclude<Scope, 'pass'>, string][] = [['lap', 'This lap'], ['best', 'Best lap'], ['laps', 'All laps — one file per lap'], ['session', 'Full session — the whole recording']]
export interface Pass { lapN: number; key: number }
export interface Options { bar: boolean; g: boolean }
/** localStorage: the scope's row, the Δ bar, the g-meter: "0 0 0". */
export const KEPT = 'pacer.export'
export const parseKept = (v: string | null): [number, number, number] => {
  const [s, bar, g] = (v ?? '').split(' ')
  return [/^\d$/.test(s ?? '') && +s! < SCOPES.length ? +s! : 0, bar === '1' ? 1 : 0, g === '1' ? 1 : 0]
}

const BITS = 15.2e6 // the worker's video rate and a GoPro's sound
const USUAL = 3 // × real time, until this visit has timed an export: a laptop made 3.4 to 6.8
let timed: number | null = null

/** export_video.pass_window_for_export, media seconds, and the time printed for it; null where the lap has no timed pass there. */
export function passOf(s: Session, { lapN, key }: Pass): { cut: { from: number; to: number }; pass: NonNullable<LapJob['pass']> } | null {
  const e = stretchOf(s, lapN, key), lap = s.laps.find((l) => l.n === lapN)
  const timeS = key > 0 ? lap?.corners?.[s.corners!.list.findIndex((c) => c.n === key)]?.timeS
    : s.stats?.splits?.rows.some((r) => r.n === lapN) ? s.stats.lapS?.raw?.[lapN]?.[-key - 1] : null
  if (!e || timeS == null || !Number.isFinite(timeS)) return null
  const [entry, exit, a, b] = e.map((t) => mediaAt(s, t)) as [number, number, number, number]
  const from = Math.min(entry, Math.max(0, a)), to = Math.max(exit, Math.min(b, footageS(s)))
  return from <= entry && entry < exit && exit <= to ? { cut: { from, to }, pass: { label: label(key), timeS, entry, exit } } : null
}
/** The recording's length: its last chapter's end. */
export const footageS = (s: Session): number => {
  const { chapterMediaStartS: st, chapterDurationS: d } = s.raw, k = st.length - 1
  return (st[k] ?? 0) + (d[k] ?? 0)
}

function span(s: Session, lap: Lap): LapSpan {
  const { fastestN, fastestS } = s.summary, best = lap.n === fastestN
  const along = !best && fastestN !== null && fastestS !== null ? deltaAlongLap(s, lap.n, fastestN) : null
  return { n: lap.n, timeS: lap.timeS, startMediaT: lap.startMediaT, endMediaT: lap.endMediaT, isBest: best, flagged: !lap.clean,
    ...(along ? { delta: { ...along, gapS: lap.timeS - fastestS! } } : {}) }
}

export type Telemetry = Omit<LapJob, 'type' | 'mode' | 'chapters' | 'out'>
/** What the worker draws of a lap, of a pass of it, or (`what` null) of the whole recording. */
export function telemetryOf(s: Session, what: Lap | Pass | null, o: Options): Telemetry {
  const all = what === null, p = what && 'key' in what ? passOf(s, what) : null
  const lap = all ? null : s.laps.find((l) => l.n === (what && 'key' in what ? what.lapN : what!.n))!
  if (what && 'key' in what && !p) throw new Error(`Lap ${what.lapN} has no timed pass through ${label(what.key)} to export.`)
  const laps = all ? s.laps.filter((l) => l.valid).map((l) => span(s, l)) : undefined
  // the lap's samples plus one either side, and the pass's run-up and run-off where they reach out of the lap
  let i0 = all ? 0 : Math.max(0, lap!.startIdx - 1), i1 = all ? s.mediaT.length : Math.min(s.mediaT.length, lap!.endIdx + 2)
  if (p) {
    while (i0 > 0 && s.mediaT[i0]! > p.cut.from) i0--
    while (i1 < s.mediaT.length && s.mediaT[i1 - 1]! < p.cut.to) i1++
  }
  return {
    lap: lap ? span(s, lap) : { n: 0, timeS: 0, startMediaT: 0, endMediaT: footageS(s), isBest: false },
    ...(all ? { cut: { from: 0, to: footageS(s) }, laps } : p ?? {}),
    mediaT: s.mediaT.slice(i0, i1), x: Float32Array.from(s.x.subarray(i0, i1)), y: Float32Array.from(s.y.subarray(i0, i1)), speed: Float32Array.from(s.speed.subarray(i0, i1)),
    bar: o.bar && !p, ...(o.g && s.g ? { g: { g: s.g, t: s.t, mediaT: s.mediaT, gpsLagS: s.gpsLagS } } : {}),
  }
}

/** The laps a scope makes a file of; none for the pass and the whole recording. */
export const lapsOf = (s: Session, scope: Scope, lap: Lap): Lap[] => scope === 'laps' ? s.laps.filter((l) => l.valid)
  : scope === 'best' ? s.laps.filter((l) => l.n === s.summary.fastestN) : scope === 'lap' ? [lap] : []

const size = (b: number): string => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`)
const long = (s: number): string => (s < 90 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`)

/** What to expect: [what it renders, its size and how long it takes, its bytes]. */
export function expect(s: Session, scope: Scope, lap: Lap, pass: Pass | null): [string, string, number] {
  const laps = lapsOf(s, scope, lap), p = scope === 'pass' && pass ? passOf(s, pass) : null
  const seconds = scope === 'session' ? footageS(s) : p ? p.cut.to - p.cut.from : laps.reduce((a, l) => a + l.endMediaT - l.startMediaT, 0)
  const out = laps.filter((l) => !l.clean).length
  const what = p ? `Lap ${pass!.lapN}'s pass through ${p.pass.label}, from its lead-in to 1 s after the exit, with ${p.pass.label}'s time and no lap clock.`
    : scope === 'session' ? 'The whole recording; the overlay follows the laps.'
      : scope === 'laps' ? `${laps.length} laps, one file each${out ? ` · ⚠ ${out} not counted` : ''}.` : `Lap ${laps[0]!.n}${out ? ' · ⚠ not counted' : ''}.`
  return [what, `${long(seconds)} of video: about ${size(seconds * BITS / 8)}, about ${long(seconds / (timed ?? USUAL))} to make.`, seconds * BITS / 8]
}

type DirPicker = (o?: { id?: string; mode?: 'readwrite'; startIn?: string }) => Promise<FileSystemDirectoryHandle>
const LEFT_OUT = / has no video track$|^This lap crosses two video files/

/** Starts it, inside the click: the save dialog, or for all laps the folder's, needs its activation. `said`: how a batch ended. */
export function startScope(s: Session, files: ChapterFile[], scope: Scope, lap: Lap, pass: Pass | null, o: Options,
  onProgress: (p: ExportProgress) => void, said: (line: string) => void): ExportHandle {
  const one = (name: string, what: Lap | Pass | null, seconds: number, to: (() => Promise<FileSystemFileHandle | null>) | undefined, tell: typeof onProgress) => runExport({
    name, to, onProgress: tell,
    job: (out) => {
      const t = telemetryOf(s, what, o), { from, to: end } = t.cut ?? { from: t.lap.startMediaT, to: t.lap.endMediaT }
      const chapters = chaptersOf(s, files, from, end)
      if (!chapters.length) throw new Error('There is no video there.')
      return { job: { type: 'start', mode: 'overlay', chapters, ...t, out, mph: U.mph, cb: HUE.cb }, move: [t.mediaT.buffer, t.x.buffer, t.y.buffer, t.speed.buffer] }
    },
    said: (m: Done) => {
      timed = seconds / m.wallS
      return `[export] ${name}: ${m.frames} frames in ${m.wallS.toFixed(2)} s (${m.encoder}), ${timed.toFixed(2)}x real time`
    },
  })
  const first = files[0]!.name
  if (scope !== 'laps') {
    const p = scope === 'pass' ? passOf(s, pass!) : null, l = lapsOf(s, scope, lap)[0] ?? null
    if (scope === 'pass' && !p) throw new Error(`Lap ${pass!.lapN} has no timed pass through ${label(pass!.key)} to export.`)
    const run = one(overlayName(first, scope === 'session' ? null : p ? pass!.lapN : l!.n, p?.pass.label), p ? pass : l,
      p ? p.cut.to - p.cut.from : l ? l.endMediaT - l.startMediaT : footageS(s), undefined, onProgress)
    return { done: run.done.then(() => {}), cancel: run.cancel }
  }

  // a file per lap, one after another into the folder picked (or as downloads): a stop keeps the laps that are whole
  const laps = lapsOf(s, scope, lap), total = laps.reduce((a, l) => a + l.timeS, 0)
  const pick = (window as unknown as { showDirectoryPicker?: DirPicker }).showDirectoryPicker
  let stop = false, now: { cancel(): void } | null = null, saved = 0
  const left: string[] = []
  const kept = () => `${saved} of ${laps.length} laps ${saved === 1 ? 'is' : 'are'} saved`
  const done = (async () => {
    const dir = window.showSaveFilePicker && pick ? await pick.call(window, { id: 'pacer-laps', mode: 'readwrite', startIn: 'videos' }) : null
    let past = 0
    const t0 = performance.now()
    for (const [k, l] of laps.entries()) {
      if (stop) break
      const tell = (p: ExportProgress): void => {
        const at = (past + (p.done / p.total) * l.timeS) / total
        onProgress({ done: at, total: 1, etaS: at > 0 ? ((performance.now() - t0) / 1000) * (1 - at) / at : NaN, of: `Lap ${l.n}, file ${k + 1} of ${laps.length}` })
      }
      const name = overlayName(first, l.n), run = one(name, l, l.endMediaT - l.startMediaT, () => (dir ? unused(dir, name) : Promise.resolve(null)), tell)
      now = run
      try {
        await run.done
        saved++
      } catch (e) {
        const line = e instanceof Error ? e.message : String(e)
        if ((e as Error).name === 'AbortError') {
          if (!saved) throw e
          throw new Error(`Stopped: ${kept()}.`)
        }
        if (!LEFT_OUT.test(line)) throw new Error(saved ? `${line} (${kept()})` : line)
        left.push(`lap ${l.n} (${line.replace(/^Export failed: |\.$/g, '')})`)
      }
      past += l.timeS
    }
    if (!saved) throw new Error(`No lap could be exported: ${left.join(', ')}.`)
    said(`${saved} lap${saved === 1 ? '' : 's'} saved${dir ? ` in ${dir.name}` : ''}.${left.length ? ` Left out: ${left.join(', ')}.` : ''}`)
  })()
  return { done, cancel() { stop = true; now?.cancel() } }
}

/** A new file in the folder: one already there keeps its name and its content. */
async function unused(dir: FileSystemDirectoryHandle, name: string): Promise<FileSystemFileHandle> {
  for (let k = 1; ; k++) {
    const n = k === 1 ? name : `${stemOf(name)} (${k}).mp4`
    const there = await dir.getFileHandle(n).then(() => true, (e: Error) => { if (e.name === 'NotFoundError') return false; if (e.name === 'TypeMismatchError') return true; throw e })
    if (!there) return dir.getFileHandle(n, { create: true })
  }
}
