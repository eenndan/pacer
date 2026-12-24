// WEB-170: "Choose what to export" in the export box's "More": the desktop dialog's Scope row, the overlay's two options and
// what to expect. A chunk of its own, fetched when "More" is first opened; the box floats over the page, so it moves nothing.
import { useEffect, useReducer, useRef, useState } from 'preact/hooks'
import type { ChapterFile, Lap, Session } from '../contracts'
import { subject } from '../app/pass'
import { store, useStore } from '../app/store'
import type { ExportHandle, ExportProgress } from './index'
import { roomLine, roomNow } from './estimate'
import { expect, KEPT, parseKept, passOf, SCOPES, type Pass, type Scope } from './scopes'
import { startScope } from './scopesRun'
import { sweepTemp } from './tempFile'
import { label } from '../analysis/pass'

let ended = '' // how the last batch went: the box is made anew after an export
const kept = (): string | null => { try { return localStorage.getItem(KEPT) } catch { return null } }

/** `onExport` runs inside the click: the save dialog needs its activation. */
export function ExportScopes({ session, files, lap, saved, onExport }: {
  session: Session; files: ChapterFile[]; lap: Lap; saved: boolean; onExport(start: (p: (p: ExportProgress) => void) => ExportHandle): void
}) {
  const [at, setAt] = useState(() => parseKept(kept()))
  const [onPass, setOnPass] = useState<boolean | null>(null) // null: not said, so the pass while there is one
  const [changed, setChanged] = useState(false) // since the last file: the button offers another
  const [room, setRoom] = useState<number | null>(window.showSaveFilePicker ? null : Infinity)
  const [, look] = useReducer((n: number) => n + 1, 0)
  const box = useRef<HTMLFieldSetElement>(null)
  const ref = useStore((s) => s.reference) // WEB-192: a lap's Δ is then against it
  useEffect(() => {
    if (!window.showSaveFilePicker) void sweepTemp().then(roomNow).then(setRoom, () => {})
    // A pass is played or left while the box stands open: seen again as the reader comes back to it.
    const more = box.current!.closest('details')!
    const on = ['toggle', 'pointerenter', 'focusin']
    for (const e of on) more.addEventListener(e, look)
    return () => { for (const e of on) more.removeEventListener(e, look) }
  }, [])

  const now = subject(), pass: Pass | null = now && passOf(session, now) ? now : null
  const scope: Scope = pass && onPass !== false ? 'pass' : SCOPES[at[0]]![0]
  const [what, cost, bytes] = expect(session, scope, lap, pass, store.get().demo ? null : files.reduce((n, f) => n + f.file.size, 0))
  const put = (next: [number, number, number]): void => {
    setAt(next)
    setChanged(true)
    try { localStorage.setItem(KEPT, next.join(' ')) } catch { /* storage off: this visit only */ }
  }
  const n = scope === 'best' ? session.summary.fastestN : lap.n
  const name = scope === 'pass' ? `${label(pass!.key)}, lap ${pass!.lapN}` : scope === 'session' ? 'the whole recording' : scope === 'laps' ? 'all laps' : `lap ${n}`
  const go = (): void => {
    ended = ''
    setChanged(false)
    onExport((tell) => startScope(session, files, scope, lap, pass, { bar: !!at[1], g: !!at[2], ref }, tell, (line) => { ended = line }))
  }
  const tick = (i: 1 | 2, text: string, no?: string) => (
    <label class="note" title={no} style={{ display: 'flex', gap: 'var(--s2)', alignItems: 'center', minHeight: '44px' }}>
      <input type="checkbox" data-scope={i === 1 ? 'bar' : 'g'} checked={!no && !!at[i]} disabled={!!no}
        onChange={(e) => put(i === 1 ? [at[0], +e.currentTarget.checked, at[2]] : [at[0], at[1], +e.currentTarget.checked])} />
      {text}
    </label>
  )
  return (
    <fieldset ref={box} data-scopes style={{ border: 0, borderTop: '1px solid var(--line)', margin: 0, padding: 'var(--s2) 0 0', minWidth: 0, display: 'grid' }}>
      <label class="note" style={{ display: 'grid', gap: '2px' }}>
        Choose what to export
        <select data-scope="what" value={scope} style={{ minHeight: '44px', width: '100%' }}
          onChange={(e) => {
            const v = e.currentTarget.value as Scope
            setOnPass(v === 'pass')
            if (v === 'pass') setChanged(true)
            else put([SCOPES.findIndex((x) => x[0] === v), at[1], at[2]])
          }}>
          {SCOPES.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
          {pass && <option value="pass">{`This pass — ${label(pass.key)}, lap ${pass.lapN}`}</option>}
        </select>
      </label>
      {tick(1, `Δ bar: the gap to ${ref ? 'the reference' : 'your best'} lap`, scope === 'pass' ? 'A pass shows its own time, and no gap' : undefined)}
      {tick(2, 'G-meter', session.g ? undefined : 'No accelerometer data in this recording')}
      <p class="note" id="scope-cost" data-scope="cost" style={{ margin: 0 }}>
        {what} {cost}{roomLine(bytes, room)}
      </p>
      <button type="button" data-scope="go" aria-describedby="scope-cost" onClick={go}>{saved && !changed ? 'Saved ✓' : `Export ${name}…`}</button>
      {saved && ended && <p class="note" data-scope="ended" style={{ margin: 0 }}>{ended}</p>}
    </fieldset>
  )
}
