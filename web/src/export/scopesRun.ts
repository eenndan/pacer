// WEB-170: starts what ./scopes.ts describes: one file through the save dialog, or every counted lap into a folder.
import type { ChapterFile, Lap, Session } from '../contracts'
import { HUE, U } from '../app/format'
import { label } from '../analysis/pass'
import type { ExportHandle } from './index'
import type { ExportProgress } from './protocol'
import { chaptersOf, runExport, type Done } from './run'
import { overlayName, stemOf } from './saveTo'
import { filmFrom, footageS, took } from './estimate'
import { lapsOf, passOf, telemetryOf, type Options, type Pass, type Scope } from './scopes'

type DirPicker = (o?: { id?: string; mode?: 'readwrite'; startIn?: string }) => Promise<FileSystemDirectoryHandle>
const LEFT_OUT = / has no video track$|^This lap crosses two video files/

/** Starts it, inside the click: the save dialog, or for all laps the folder's, needs its activation. `said`: how a batch ended. */
export function startScope(s: Session, files: ChapterFile[], scope: Scope, lap: Lap, pass: Pass | null, o: Options,
  onProgress: (p: ExportProgress) => void, said: (line: string) => void): ExportHandle {
  let frames: FileSystemDirectoryHandle | null = null
  const one = (name: string, what: Lap | Pass | null, seconds: number, to: (() => Promise<FileSystemFileHandle | null>) | undefined, tell: typeof onProgress) => runExport({
    name, to, onProgress: tell,
    job: (out) => {
      const t = telemetryOf(s, what, { ...o, ...(o.extrasOf ? { extras: o.extrasOf(what) } : {}) }), { from, to: end } = t.cut ?? { from: t.lap.startMediaT, to: t.lap.endMediaT }
      const chapters = chaptersOf(s, files, from, end)
      if (!chapters.length) throw new Error('There is no video there.')
      return { job: { type: 'start', mode: o.quick ? 'quick' : 'overlay', chapters, ...t, ...(frames ? { png: frames } : {}), out, mph: U.mph, cb: HUE.cb }, move: [t.mediaT.buffer, t.x.buffer, t.y.buffer, t.speed.buffer] }
    },
    said: (m: Done) => {
      const x = seconds / m.wallS
      if (!o.quick && !frames) took(x, s, m.bytes ? m.bytes / seconds : null, o.asked)
      return `[export] ${name}: ${m.frames} frames in ${m.wallS.toFixed(2)} s (${m.encoder}), ${x.toFixed(2)}x real time`
    },
  })
  const pick = (window as unknown as { showDirectoryPicker?: DirPicker }).showDirectoryPicker
  const first = files[0]!.name, tail = 2 * (scope === 'pass' || scope === 'session' ? 0 : o.lead ?? 0)
  const named = (n: number | null, pass?: string): string => (o.quick ? overlayName(first, n, pass).replace('_overlay.', '_clip.') : overlayName(first, n, pass))
  if (o.png) {
    // a folder of its own in the one picked, taken away again if it is not finished
    if (!pick) throw new Error('A folder of pictures needs Chrome or Edge.')
    const p = scope === 'pass' ? passOf(s, pass!) : null, l = lapsOf(s, scope, lap)[0] ?? null
    let run: { done: Promise<unknown>; cancel(): void } | null = null, off = false
    const done = (async () => {
      const dir = await pick.call(window, { id: 'pacer-frames', mode: 'readwrite', startIn: 'videos' })
      const base = stemOf(named(scope === 'session' ? null : p ? pass!.lapN : l!.n, p?.pass.label)) + '_frames'
      let name = base
      for (let k = 2; await dir.getDirectoryHandle(name).then(() => true, () => false); k++) name = `${base} (${k})`
      frames = await dir.getDirectoryHandle(name, { create: true })
      if (off) throw new DOMException('The export was cancelled.', 'AbortError')
      run = one(name, p ? pass : l, p ? p.cut.to - p.cut.from : l ? l.endMediaT - l.startMediaT + tail : footageS(s) - filmFrom(s), () => Promise.resolve(null), onProgress)
      try { await run.done } catch (e) { await dir.removeEntry(name, { recursive: true }).catch(() => {}); throw e }
      said(`Saved in ${dir.name}/${name}`)
    })()
    return { done, cancel() { off = true; run?.cancel() } }
  }
  if (scope !== 'laps') {
    const p = scope === 'pass' ? passOf(s, pass!) : null, l = lapsOf(s, scope, lap)[0] ?? null
    if (scope === 'pass' && !p) throw new Error(`Lap ${pass!.lapN} has no timed pass through ${label(pass!.key)} to export.`)
    const run = one(named(scope === 'session' ? null : p ? pass!.lapN : l!.n, p?.pass.label), p ? pass : l,
      p ? p.cut.to - p.cut.from : l ? l.endMediaT - l.startMediaT + tail : footageS(s) - filmFrom(s), undefined, onProgress)
    return { done: run.done.then(() => {}), cancel: run.cancel }
  }

  // a file per lap, one after another into the folder picked (or as downloads): a stop keeps the laps that are whole
  const laps = lapsOf(s, scope, lap), total = laps.reduce((a, l) => a + l.timeS, 0)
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
      const name = named(l.n), run = one(name, l, l.endMediaT - l.startMediaT + tail, () => (dir ? unused(dir, name) : Promise.resolve(null)), tell)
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
