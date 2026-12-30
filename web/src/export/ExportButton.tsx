// The one export control of the page: a button that opens the Export dialog (WEB-208) and, while an export runs behind it, shows how
// far it is. The look is app.css's `.export` (WEB-27): every state is the same height, so the summary strip never moves;
// lazySlots.tsx's stand-in has the same markup. Anything else on the page opens the dialog with `pacer:export` (detail: OpenWith).
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ChapterFile, Session } from '../contracts'
import { store } from '../app/store'
import type { OpenWith } from './ExportDialog'
import { canExport } from './index'
import { leftOf, useJob } from './job'

type Mod = typeof import('./ExportDialog')

export function ExportButton({ session, files, autoStart, more }: {
  session: Session
  files: ChapterFile[]
  /** A further line under the button (the other recordings in the drop). */
  more?: ComponentChildren
  /** The lazy stand-in was pressed before this chunk arrived: open at once. */
  autoStart?: boolean
}) {
  const [open, setOpen] = useState<OpenWith | null>(autoStart ? {} : null), [mod, setMod] = useState<Mod | null>(null)
  const button = useRef<HTMLButtonElement>(null), job = useJob()
  const load = (): void => { if (!mod) void import('./ExportDialog').then((m) => setMod(m), () => store.set({ error: "A part of this page didn't load — reload it." })) }
  useEffect(() => {
    if (open) load()
    const on = (e: Event): void => { load(); setOpen((e as CustomEvent<OpenWith | null>).detail ?? {}) }
    addEventListener('pacer:export', on)
    return () => removeEventListener('pacer:export', on)
  }, [])

  if (!canExport()) return <div class="export"><button type="button" class="primary" aria-disabled="true" onClick={() => void import('../kit/toast').then(({ toast }) => toast('Export needs Chrome, Edge, Safari 17+ or Firefox on a computer'), () => {})}>Export</button></div>
  if (!session.laps.some((l) => l.valid)) return null
  const p = job.kind === 'running' ? job.p : null, frac = p && p.total > 0 ? p.done / p.total : 0
  return (
    <div class="export" data-export={job.kind} onPointerEnter={load}>
      <button ref={button} type="button" class="primary xp-open" onClick={() => { load(); setOpen({ from: button.current }) }}>
        {job.kind === 'running' && <i style={{ transform: `scaleX(${frac})` }} />}
        <span>{job.kind === 'running' ? <><b class="xp-word">Exporting </b>{Math.round(100 * frac)}%</> : 'Export'}</span>
      </button>
      <div class="export-foot">
        {job.kind === 'running' ? <div class="export-line">{p ? leftOf(p) : ''}</div>
          : job.kind === 'saved' ? <div class="export-line" role="status">{job.line} ✓</div>
            : job.kind === 'error' ? <div class="export-line err" role="alert" title={job.line}>{job.line}</div> : more}
      </div>
      {open && mod && <mod.ExportDialog session={session} files={files} open={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
