// WEB-208: the export that is running, or how the last one ended: one at a time, shown by the button on the page and by the dialog alike.
import { useEffect, useState } from 'preact/hooks'
import { setExporting } from '../exporting'
import { left } from './eta'
import type { ExportHandle } from './index'
import type { ExportProgress } from './protocol'

export type Job = { kind: 'idle' } | { kind: 'running'; name: string; p: ExportProgress | null } | { kind: 'saved'; line: string } | { kind: 'error'; line: string }
let job: Job = { kind: 'idle' }, run: ExportHandle | null = null
const subs = new Set<(j: Job) => void>()
const put = (j: Job): void => { job = j; for (const f of [...subs]) f(j) }

export function useJob(): Job {
  const [j, set] = useState(job)
  useEffect(() => { set(job); subs.add(set); return () => void subs.delete(set) }, [])
  return j
}
export const cancelJob = (): void => run?.cancel()
export const clearJob = (): void => { if (job.kind !== 'running') put({ kind: 'idle' }) }
export const failed = (e: unknown): void => put({ kind: 'error', line: e instanceof Error ? e.message : String(e) })

/** Called straight from the click: `start` opens the save dialog before anything awaits. */
export function startJob(name: string, start: (tell: (p: ExportProgress) => void, said: (line: string) => void) => ExportHandle): void {
  if (job.kind === 'running') return
  let line = 'Saved'
  setExporting(true)
  try {
    const mine = start((p) => { if (run === mine) put({ kind: 'running', name, p }) }, (l) => { line = l })
    run = mine
    put({ kind: 'running', name, p: null })
    // SRV-100: with its sheet closed, or on another page, nothing said that it was done (three of three).
    mine.done.then(() => { put({ kind: 'saved', line }); if (!document.querySelector('dialog.xp[open]')) void import('../kit/toast').then((m) => m.toast(`${line}: ${name}`)).catch(console.warn) }, (e: unknown) => (e instanceof DOMException && e.name === 'AbortError' ? put({ kind: 'idle' }) : failed(e)))
      .finally(() => { run = null; setExporting(false) })
  } catch (e) {
    setExporting(false)
    failed(e)
  }
}
/** SRV-100: of a job that has only begun nothing can be told: "12 min left" stood there for ten seconds of three minutes, and two nearly gave up. */
export const leftOf = (p: ExportProgress): string => (p.done >= p.total && p.total ? '' : left(p.etaS))
