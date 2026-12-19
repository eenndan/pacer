// The one export control of the MVP (WEB-PLAN §1 step 6): "Export fastest lap" becomes a
// progress bar with %, ETA and Cancel while it runs, then "Saved ✓". "Quick clip (no overlay)"
// is the quiet secondary. A failure is one line under the button, never a dead end: the button
// stays usable.
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ChapterFile, Session } from '../contracts'
import { canExport, startExport, type ExportHandle, type ExportMode, type ExportProgress } from './index'

type State =
  | { kind: 'idle' }
  | { kind: 'running'; mode: ExportMode; p: ExportProgress | null }
  | { kind: 'saved'; mode: ExportMode }
  | { kind: 'error'; line: string }

const fmtEta = (s: number) => {
  if (!Number.isFinite(s)) return ''
  const r = Math.max(0, Math.round(s))
  return r >= 60 ? `${Math.floor(r / 60)} min ${r % 60} s left` : `${r} s left`
}

const css = {
  wrap: 'display:flex;flex-direction:column;gap:6px;align-items:flex-start;font:14px/1.4 system-ui,-apple-system,sans-serif',
  primary: 'padding:9px 16px;border:0;border-radius:8px;background:#3ea6ff;color:#0e1013;font-weight:600;cursor:pointer',
  secondary: 'padding:2px 0;border:0;background:none;color:#8a9099;text-decoration:underline;cursor:pointer;font-size:13px',
  bar: 'position:relative;width:260px;height:8px;border-radius:4px;background:#2a2f36;overflow:hidden',
  line: 'color:#8a9099;font-size:13px',
}

export function ExportButton({ session, files, autoStart }: {
  session: Session
  files: ChapterFile[]
  /** Start this export on mount: the lazy stand-in was clicked before this chunk arrived (the
   * click's transient activation still covers the save picker). */
  autoStart?: ExportMode
}) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const job = useRef<ExportHandle | null>(null)
  useEffect(() => {
    // `go` exists only past the early returns below; they hold for the button's whole life.
    if (autoStart && canExport() && session.laps.some((l) => l.n === session.summary.fastestN)) go(autoStart)
  }, [])

  if (!canExport()) return <div style={css.line}>Export needs Chrome, Edge or Safari 17+</div>

  const lap = session.laps.find((l) => l.n === session.summary.fastestN) ?? null
  if (!lap) return null

  const go = (mode: ExportMode) => {
    if (state.kind === 'running') return
    // called straight from the click: startExport opens the save picker before anything awaits
    let h: ExportHandle
    try {
      h = startExport({ files, session, lap, mode, onProgress: (p) => setState({ kind: 'running', mode, p }) })
    } catch (e) {
      setState({ kind: 'error', line: e instanceof Error ? e.message : String(e) })
      return
    }
    job.current = h
    setState({ kind: 'running', mode, p: null })
    h.done.then(
      () => setState({ kind: 'saved', mode }),
      (e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') setState({ kind: 'idle' })
        else setState({ kind: 'error', line: e instanceof Error ? e.message : String(e) })
      },
    ).finally(() => { if (job.current === h) job.current = null })
  }

  if (state.kind === 'running') {
    const p = state.p
    const frac = p && p.total > 0 ? p.done / p.total : 0
    return (
      <div style={css.wrap} data-export="running">
        <div style={css.bar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)}>
          <div style={`position:absolute;inset:0 auto 0 0;width:${(frac * 100).toFixed(1)}%;background:#3ea6ff`} />
        </div>
        <div style={css.line}>
          {p ? `${state.mode === 'quick' ? 'Clipping' : 'Exporting'} ${Math.round(frac * 100)}%  ${fmtEta(p.etaS)}` : 'Choose where to save…'}
          {' '}
          <button type="button" style={css.secondary} onClick={() => job.current?.cancel()}>Cancel</button>
        </div>
      </div>
    )
  }

  return (
    <div style={css.wrap} data-export={state.kind}>
      <button type="button" style={css.primary} onClick={() => go('overlay')}>
        {state.kind === 'saved' && state.mode === 'overlay' ? 'Saved ✓' : 'Export fastest lap'}
      </button>
      <button type="button" style={css.secondary} onClick={() => go('quick')}>
        {state.kind === 'saved' && state.mode === 'quick' ? 'Clip saved ✓' : 'Quick clip (no overlay)'}
      </button>
      {state.kind === 'error' && <div style={css.line} role="alert">{state.line}</div>}
    </div>
  )
}
