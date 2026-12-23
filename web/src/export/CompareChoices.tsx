// WEB-113.10: "Export comparison video" and its three choices, in the export box's "More" while a
// pair is picked. Its own chunk, fetched when a pair is first picked; the box floats over the page, so
// its arrival moves nothing.
import { useEffect, useState } from 'preact/hooks'
import type { ChapterFile, Session } from '../contracts'
import { label } from '../analysis/pass'
import { useStore } from '../app/store'
import { CHOICES, CHOICES_KEY, configOf, expectPair, KEYS, pairExport, parseChoices, passPair, type OtherPane, type Pair } from './compareOptions'
import { roomLine, roomNow } from './estimate'

const kept = (): string | null => { try { return localStorage.getItem(CHOICES_KEY) } catch { return null } }
const keep = (v: string): void => { try { localStorage.setItem(CHOICES_KEY, v) } catch { /* storage off: this visit only */ } }

/** `onExport` runs inside the click: the save picker needs its activation. */
export function CompareChoices({ session, files, a, b, other, saved, onExport }: {
  session: Session; files: ChapterFile[]; a: number; b: number; other: OtherPane | null; saved: boolean; onExport(p: ReturnType<typeof pairExport>): void
}) {
  const [at, setAt] = useState(() => parseChoices(kept()))
  const [changed, setChanged] = useState(false) // since the last file: the button offers another
  // WEB-170: a comparison at one pass offers that pass first; never remembered, as on the desktop
  const pass = passPair(session, useStore((s) => (s.at?.a === a && s.at.b === b && !s.cross ? s.at : null)))
  const [whole, setWhole] = useState(false), only = pass && !whole ? pass : null, laps = `lap ${a} against lap ${b}`
  const video = useStore((s) => s.video), demo = useStore((s) => !!s.demo)
  const [room, setRoom] = useState<number | null>(window.showSaveFilePicker ? null : Infinity)
  useEffect(() => void roomNow().then(setRoom, () => {}), [])
  // WEB-192: with another recording in the second pane, its lap over this one's
  const pair: Pair = { session, files, a, b, pass: only, other }, [cost, bytes] = expectPair(pair, configOf(at), video, demo)
  const pick = (i: number, v: number) => {
    const next = at.map((x, k) => (k === i ? v : x))
    setAt(next)
    setChanged(true)
    keep(next.join(' '))
  }
  return (
    <>
      <button type="button" aria-describedby="compare-cost" onClick={() => onExport(pairExport(pair, configOf(at), video))}>
        {saved && !changed ? 'Comparison saved ✓' : `Export comparison video (${only ? `${label(only.key)}, ` : ''}lap ${a} vs ${other ? 'ref ' : ''}lap ${b})`}
      </button>
      <p class="note" id="compare-cost" data-compare="cost" style={{ margin: 0 }}>{cost}{roomLine(bytes, room, 'pick a smaller resolution')}</p>
      {pass && (
        <label class="note" style={{ display: 'grid', gap: '2px' }}>
          Export
          <select data-compare="scope" value={whole ? 1 : 0} onChange={(e) => { setWhole(e.currentTarget.value === '1'); setChanged(true) }} style={{ minHeight: '44px', width: '100%' }}>
            <option value={0}>{`This pass — ${label(pass.key)}, ${laps}`}</option>
            <option value={1}>{`Both whole laps — ${laps}`}</option>
          </select>
        </label>
      )}
      {KEYS.map((k, i) => (
        <label key={k} class="note" style={{ display: 'grid', gap: '2px' }}>
          {CHOICES[k].label}
          <select data-compare={k} value={at[i]} onChange={(e) => pick(i, Number(e.currentTarget.value))}
            style={{ minHeight: '44px', width: '100%' }}>
            {CHOICES[k].options.map(([text], v) => <option key={v} value={v}>{text}</option>)}
          </select>
        </label>
      ))}
    </>
  )
}
