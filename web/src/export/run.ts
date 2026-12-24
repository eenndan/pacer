// The page side of one run of export.worker.ts: asks where to save FIRST (the picker needs the user's click, so this must
// run inside one), then hands the job over and reports back. The worker, and mediabunny with it, is only fetched here.
import { mark } from '../perf'
import type { ExportFromWorker, ExportProgress, ExportToWorker } from './protocol'
import { hold } from './pageFile'
import { download } from './saveTo'

export { chaptersOf } from './chapters'

interface SavePickerOptions {
  suggestedName?: string
  startIn?: string
  types?: { description?: string; accept: Record<string, string[]> }[]
}
declare global {
  interface Window {
    showSaveFilePicker?: (o?: SavePickerOptions) => Promise<FileSystemFileHandle>
  }
}

export interface Run {
  /** The name offered. */
  name: string
  /** WEB-170: gives the file (new, so an export that ends early takes it away) instead of the save dialog; null: a download. */
  to?(): Promise<FileSystemFileHandle | null>
  /** Made once the file is picked; `move`: what it hands over instead of copying. */
  job(out: FileSystemFileHandle | null): Work | Promise<Work>
  onProgress(p: ExportProgress): void
  /** One line for the console. */
  said(m: Done): string
}
export interface Work { job: Exclude<ExportToWorker, { type: 'cancel' }>; move?: Transferable[] }
export type Done = Extract<ExportFromWorker, { type: 'done' }>

export interface RunHandle {
  /** What was made: the file picked, or, where there is no save dialog, what was downloaded. */
  done: Promise<FileSystemFileHandle | Blob>
  cancel(): void
}

/** True when this browser can run an export at all. */
export const canExport = (): boolean =>
  typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined'

const abortError = () => new DOMException('The export was cancelled.', 'AbortError')

/** WEB-41: the picked file is created (empty) by the picker; an export that never completed must
 *  not leave it behind. FileSystemHandle.remove() where the browser has it, else the entry is
 *  removed from its folder when that folder is the origin's private one (resolve() finds it);
 *  anywhere else the file stays — nothing else can reach it. Never called after a completion. */
async function removeUnfinished(handle: FileSystemFileHandle): Promise<void> {
  // The page has let go of it by then (pageFile.ts); what else may look at it for a moment, a virus scanner say, is waited for.
  for (const later of [100, 300, 900, 2700, 0]) {
    if (await removed(handle) || !later) return
    await new Promise((ok) => setTimeout(ok, later))
  }
}
/** Whether there is nothing more to do: false while something still holds the file. */
async function removed(handle: FileSystemFileHandle): Promise<boolean> {
  const h = handle as FileSystemFileHandle & { remove?: () => Promise<void> }
  try {
    if (h.remove) { await h.remove(); return true }
    const root = await navigator.storage?.getDirectory?.()
    const path = root ? await root.resolve(handle) : null
    if (!root || !path?.length) return true
    let dir = root
    for (const part of path.slice(0, -1)) dir = await dir.getDirectoryHandle(part)
    await dir.removeEntry(path.at(-1)!)
    return true
  } catch (e) {
    return ['NotFoundError', 'NotAllowedError', 'SecurityError'].includes((e as Error).name)   // gone already, or not ours to remove: leave it
  }
}

export function runExport(run: Run): RunHandle {
  let worker: Worker | null = null
  let cancelledEarly = false
  let rejectDone: ((e: unknown) => void) | null = null

  mark('export-start')
  let picked: FileSystemFileHandle | null = null
  let completed = false
  let held: ReturnType<typeof hold> | null = null
  // A reload or a closed tab mid-export: the removal is started; it may or may not finish. What
  // it can leave is the EMPTY file the picker created, never a partial one: the writable writes a
  // swap file that replaces the picked file only on close (edge case reload-mid-export). WEB-42
  // measured the alternative — export into an OPFS temp file, copy to the handle at the end: the
  // copy is cheap (113 MB, a 60 s lap at 15 Mbit/s: ~140 ms OPFS to OPFS, under 1 % of a 18–27 s
  // export) but it changes nothing, since the picker has already created the empty file by then,
  // and it doubles the disk use. So the write stays direct, and a later start does nothing: the
  // page holds no permission to the user's folder after a reload.
  // One that is kept to be come back to goes on.
  const onHide = (e: PageTransitionEvent) => { if (!e.persisted && picked && !completed) { void held?.letGo(); void removeUnfinished(picked) } }
  addEventListener('pagehide', onHide)
  const done = (async () => {
    // The picker opens before anything else awaits, while the click still counts as a gesture.
    // startIn 'videos', never the footage's folder: an export must not land beside the source.
    let handle: FileSystemFileHandle | null = null
    if (run.to) picked = handle = await run.to()
    else if (window.showSaveFilePicker) {
      handle = await window.showSaveFilePicker({
        suggestedName: run.name,
        startIn: 'videos',
        types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
      }) // an AbortError here is the user closing the picker; it propagates as-is
      picked = handle
    }
    if (cancelledEarly) throw abortError()

    const { job, move } = await run.job(handle)
    if (cancelledEarly) throw abortError()
    const png = 'png' in job && job.png, to = png || handle
    if (to instanceof MessagePort) throw new Error('a run holds its own file')
    held = to && hold(to)
    worker = new Worker(new URL('./media.worker.ts', import.meta.url), { type: 'module', name: 'export' })
    const w = worker
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      rejectDone = reject
      w.onmessage = (ev: MessageEvent<ExportFromWorker>) => {
        const m = ev.data
        if (m.type === 'progress') run.onProgress({ done: m.done, total: m.total, etaS: m.etaS })
        else if (m.type === 'done') {
          console.info(run.said(m))
          resolve(m.blob)
        } else if (m.type === 'cancelled') reject(abortError())
        else if (m.type === 'error') reject(new Error(m.line))
      }
      w.onerror = (ev) => reject(new Error(`Export failed: ${ev.message || 'the export worker stopped'}`))
      w.postMessage(held ? { ...job, ...(png ? { png: held.port } : { out: held.port }) } : job, [...(move ?? []), ...(held ? [held.port] : [])])
    }).finally(() => w.terminate())
    completed = true

    if (blob) download(blob, run.name)
    mark('export-done')
    return handle ?? blob!
  })().catch(async (e) => {
    await held?.letGo()
    if (picked && !completed) await removeUnfinished(picked)
    throw e
  }).finally(() => removeEventListener('pagehide', onHide))

  return {
    done,
    cancel() {
      cancelledEarly = true
      if (held) { worker?.terminate(); rejectDone?.(abortError()) }   // the file is ours: nobody need wait for the worker
      else if (worker) {
        // It has a file of the browser's own storage to put away.
        worker.postMessage({ type: 'cancel' })
        // a worker stuck inside a codec call still has to let go
        const w = worker, rej = rejectDone
        setTimeout(() => { w.terminate(); rej?.(abortError()) }, 3000)
      }
    },
  }
}
