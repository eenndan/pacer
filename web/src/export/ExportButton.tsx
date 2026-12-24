// The one export control of the MVP (WEB-PLAN §1 step 6): "Export fastest lap" becomes a
// progress bar with %, ETA and Cancel while it runs, then "Saved ✓". "Quick clip (no overlay)"
// is the quiet secondary, behind "More"; its label says it cuts on keyframes (WEB-48: "may start
// early and end late" — export.worker.ts `quick` starts at the key packet at/before the lap's
// start and ends at the first one at/after its end, so both ends widen by up to one keyframe
// interval, which is the file's, not a fixed 1 s: ~1 s on a GoPro at 59.94 fps). A failure is
// one line under the button, never a dead end: the button stays usable. The look is app.css's `.export` (WEB-27): every state is the
// same height, so the summary strip never moves; lazySlots.tsx's stand-in has the same markup.
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ChapterFile, Lap, Session } from '../contracts'
import { pickedRef, useStore } from '../app/store'
import { comparable } from '../analysis/compare'
import { setExporting } from '../exporting'
import { canExport, startExport, type ExportHandle, type ExportMode, type ExportOptions, type ExportProgress } from './index'

type State =
  | { kind: 'idle' }
  | { kind: 'running'; mode: ExportMode; p: ExportProgress | null; sel?: boolean }
  | { kind: 'saved'; mode: ExportMode; sel?: boolean }
  | { kind: 'error'; line: string }

const fmtEta = (s: number) => {
  if (!Number.isFinite(s)) return ''
  const r = Math.max(0, Math.round(s))
  return r >= 60 ? `${Math.floor(r / 60)} min ${r % 60} s left` : `${r} s left`
}


export function ExportButton({ session, files, autoStart, more }: {
  session: Session
  files: ChapterFile[]
  /** Further secondary lines for the "More" box (the other recordings in the drop). */
  more?: ComponentChildren
  /** Start this export on mount: the lazy stand-in was clicked before this chunk arrived (the
   * click's transient activation still covers the save picker). */
  autoStart?: ExportMode
}) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const job = useRef<ExportHandle | null>(null)
  const selectedN = useStore((s) => s.selectedLapN)
  useEffect(() => {
    // `go` exists only past the early returns below; they hold for the button's whole life.
    // WEB-185: the chunk came after the click had run out: the picker would refuse it in the browser's own words.
    const late = autoStart && window.showSaveFilePicker && navigator.userActivation?.isActive === false
    if (late) setState({ kind: 'error', line: 'It is ready now — press it again.' })
    if (autoStart && !late && canExport() && session.laps.some((l) => l.n === session.summary.fastestN)) go(autoStart)
    else if (autoStart) setExporting(false) // the stand-in's click set it; nothing to start
  }, [])

  if (!canExport()) return <div class="export-line wrap">Export needs Chrome, Edge, Safari 17+ or Firefox on a computer</div>

  const lap = session.laps.find((l) => l.n === session.summary.fastestN) ?? null
  if (!lap) return null

  // WEB-31: a selected lap that is not the fastest exports too, its overlay carrying the Δ.
  const selLap = selectedN !== lap.n ? session.laps.find((l) => l.n === selectedN && l.valid) ?? null : null

  // WEB-97: while two laps are compared, the pair exports as one video (the desktop's File ▸ Export
  // comparison video…, enabled only then): the selected lap over the reference.
  const refN = useStore(pickedRef)
  const ref = useStore((s) => s.reference)
  // WEB-192: or over the lap of another recording that is in the second pane
  const other = useStore((s) => (s.cross && s.reference?.pair) || null)
  const lapA = session.laps.find((l) => l.n === selectedN), bN = other ? other.n : refN
  const pair = lapA && bN !== null && (other ? lapA.valid : comparable(session, lapA.n, bN)) ? { a: lapA, b: bN } : null

  const [choices, setChoices] = useState<typeof import('./CompareChoices') | null>(null)
  useEffect(() => {
    if (pair) void import('./CompareChoices').then(setChoices)
  }, [!pair])

  // WEB-170: what else there is to export, fetched as "More" is first opened
  const [scopes, setScopes] = useState<typeof import('./ExportScopes') | null>(null)

  const go = (mode: ExportMode, which: Lap = lap, vs?: ExportOptions['pair'], start?: (tell: ExportOptions['onProgress']) => ExportHandle) => {
    if (state.kind === 'running') return
    const sel = which !== lap && !vs
    // called straight from the click: startExport opens the save picker before anything awaits
    let h: ExportHandle
    setExporting(true)
    try {
      const onProgress = (p: ExportProgress) => setState({ kind: 'running', mode, p, sel })
      h = start ? start(onProgress) : startExport({ files, session, lap: which, mode, pair: vs, ref, onProgress })
    } catch (e) {
      setExporting(false)
      setState({ kind: 'error', line: e instanceof Error ? e.message : String(e) })
      return
    }
    job.current = h
    setState({ kind: 'running', mode, p: null, sel })
    h.done.then(
      () => setState({ kind: 'saved', mode, sel }),
      (e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') setState({ kind: 'idle' })
        else setState({ kind: 'error', line: e instanceof Error ? e.message : String(e) })
      },
    ).finally(() => {
      if (job.current === h) job.current = null
      setExporting(false)
    })
  }

  // social/nav.ts opens the sheet; it is there from the first idle moment on.
  const toPost = (clip: boolean) => (e: MouseEvent) => {
    if (dispatchEvent(new CustomEvent('pacer:post', { cancelable: true, detail: { from: e.currentTarget, lap: selLap ?? lap, clip } })))
      setState({ kind: 'error', line: 'Still loading — try again in a moment.' })
  }

  // An export goes on in the background for minutes: its end is said, wherever the reader is by then (WEB-149).
  const end = <span key="end" role="status" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>{state.kind === 'saved' ? 'The video is saved' : ''}</span>

  if (state.kind === 'running') {
    const p = state.p
    const frac = p && p.total > 0 ? p.done / p.total : 0
    return (
      <div class="export" data-export="running">
        {end}
        <div class="export-run" role="progressbar" aria-label="Export progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)}>
          <i style={{ width: `${(frac * 100).toFixed(1)}%` }} />
          <span>
            {p ? `${state.mode === 'quick' ? 'Clipping' : 'Exporting'} ${Math.round(frac * 100)}%  ${fmtEta(p.etaS)}` : 'Choose where to save…'}
          </span>
          <button type="button" onClick={() => job.current?.cancel()}>Cancel</button>
        </div>
        <div class="export-line" aria-live="polite">{state.mode === 'quick' ? 'Quick clip, no overlay' : `${p?.of ? `${p.of} · in` : 'In'} the background — keep this tab open`}</div>
      </div>
    )
  }

  return (
    <div class="export" data-export={state.kind}>
      {end}
      <button type="button" class="primary" onClick={() => go('overlay')}>
        {state.kind === 'saved' && state.mode === 'overlay' && !state.sel ? 'Saved ✓' : 'Export fastest lap'}
      </button>
      <div class="export-foot">
        {/* reopened on a selected lap's "saved", which only shows in here */}
        <details class="more" open={state.kind === 'saved' && (state.sel || state.mode === 'compare' || state.mode === 'scope')}
          onToggle={(e) => { if (e.currentTarget.open && !scopes) void import('./ExportScopes').then(setScopes) }}>
          <summary>More</summary>
          <div class="more-body">
            <button type="button" onClick={() => go('quick')}>
              {state.kind === 'saved' && state.mode === 'quick' ? 'Clip saved ✓' : 'Quick clip (no overlay, may start early and end late)'}
            </button>
            {selLap && (
              <button type="button" onClick={() => go('overlay', selLap)}>
                {state.kind === 'saved' && state.sel ? 'Lap saved ✓' : `Export selected lap (${selLap.n})`}
              </button>
            )}
            {/* WEB-128: the selected lap, or the fastest, to post somewhere */}
            <button type="button" onClick={toPost(false)}>Save a picture of lap {(selLap ?? lap).n}…</button>
            <button type="button" onClick={toPost(true)}>Save a vertical clip of lap {(selLap ?? lap).n}…</button>
            {pair && choices && (
              <choices.CompareChoices session={session} files={files} a={pair.a.n} b={pair.b} other={other} saved={state.kind === 'saved' && state.mode === 'compare'}
                onExport={(p) => go('compare', pair.a, p)} />
            )}
            {scopes && (
              <scopes.ExportScopes session={session} files={files} lap={selLap ?? lap} saved={state.kind === 'saved' && state.mode === 'scope'}
                onExport={(start) => go('scope', lap, undefined, start)} />
            )}
            {more}
          </div>
        </details>
        {state.kind === 'error' && <div class="export-line err" role="alert" title={state.line}>{state.line}</div>}
      </div>
    </div>
  )
}
