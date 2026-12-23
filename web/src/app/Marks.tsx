// WEB-161: Stats ▸ Marks, the desktop's Marks page (studio/marks_panel.py): what Pacer marked on the recording and what the
// driver wrote, with the toolbar that adds, edits, extends and deletes his. A row goes to its second. Its own chunk,
// fetched when the tab is first shown; the marks themselves are app/myMarks.ts's.

import { useEffect, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { clockOf, FILTERS, HEADERS, merged, rowsOf, shown, sorted, type Row } from '../analysis/ownMarks'
import { line, shortNote, words } from '../video/marksBand'
import { add, edit, extend, goTo, now, putBack, remove, select, subscribe } from './myMarks'

/** The button just pressed is disabled now: the keyboard stays in the bar. */
const focus = (what: string): void => void requestAnimationFrame(() => document.querySelector<HTMLElement>(`.mark-bar [data-do=${what}]`)?.focus())

export default function Marks({ session: s }: { session: Session }) {
  const [, again] = useState(0)
  useEffect(() => { again((n) => n + 1); return subscribe(() => again((n) => n + 1)) }, [])
  const [filter, setFilter] = useState('all'), [search, setSearch] = useState('')
  const [[col, down], setSort] = useState<[number, boolean]>([0, true])   // as the desktop's table opens
  const st = now(), derived = s.stats?.marks
  const all = rowsOf(s.laps, merged(derived?.list ?? [], st.marks, clockOf(s)), words), rows = sorted(shown(all, filter, search), col, down)
  const sel = rows.find((r) => r.key === st.picked), own = sel?.own ?? null
  const go = (r: Row) => (r.mark ? goTo(r.mark[1], line(r.mark, true), r.key) : select(r.key))
  return <>
    <h3 class="stats-h">MARKS</h3>
    <p class="note stats-cap" id="stats-cap-marks">What you wrote down about a moment, and what Pacer found. A row goes to its moment in the video. Yours stay in this browser: a shared lap never carries them.</p>
    <div class="mark-bar" role="toolbar" aria-label="Marks">
      <button type="button" disabled={!st.drives} onClick={() => void add()} title="Add a mark at the playhead (B) — the video pauses while you say what happened">Add mark</button>
      <select aria-label="Which marks" value={filter} onChange={(e) => setFilter(e.currentTarget.value)}
        title="Which marks to list: everything, only the ones you wrote, or only the ones Pacer derived from what it detected.">
        {FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <input type="search" aria-label="Search marks" placeholder="Search marks…" value={search} onInput={(e) => setSearch(e.currentTarget.value)}
        title="Filter the list by what a mark says, or by its type." />
      <button type="button" disabled={!own} onClick={() => void edit(own!, sel!.t)} title="Edit the selected mark's type, colour or note">Edit</button>
      <button type="button" disabled={!own || !sel!.mark || !st.drives} onClick={() => void extend(own!)}
        title="Extend the selected mark to the playhead — turn it into a RANGE, for something that lasted (a whole corner, a stint behind someone) rather than happened">Extend</button>
      <button type="button" disabled={!own} data-do="delete" onClick={() => void remove(own!).then(() => focus('undo'))} title="Delete the selected mark — Undo delete brings back the last one while this recording is open">Delete</button>
      <button type="button" disabled={!st.undo} data-do="undo" onClick={() => void putBack().then(() => focus('delete'))} title="Bring back the mark deleted last">Undo delete</button>
    </div>
    <p class="note mark-said">{st.said}</p>
    {rows.length ? <div class="stats-scroll" tabIndex={0} role="region" aria-label="Marks table, scrolls sideways">
      <table class="stats-table stats-marks" aria-describedby="stats-cap-marks">
        <thead><tr>{HEADERS.map((h, k) => (
          <th scope="col" key={h} aria-sort={k !== col ? undefined : down ? 'descending' : 'ascending'}>
            <button type="button" onClick={() => setSort([k, k === col && !down])}>{h}{k !== col ? '' : down ? ' ▼' : ' ▲'}</button>
          </th>))}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} title={r.tip} class={r === sel ? 'sel' : undefined} data-mark={r.key} onClick={() => go(r)}>
              <th scope="row"><button type="button" class="stats-go" aria-current={r === sel} onClick={(e) => { e.stopPropagation(); go(r) }}><i class="mark-dot" data-c={r.colour} />{r.cells[0]}</button></th>
              <td>{r.cells[1]}</td><td>{r.cells[2]}</td><td>{r.cells[3]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div> : <div class="mark-none">
      <p><b>{all.length ? 'No marks match this filter.' : 'Nothing marked yet.'}</b></p>
      <p class="note">{all.length ? 'Clear the search box, or switch the filter back to All marks.'
        : 'A mark is where you write down what you concluded — "baulked here", "kerb", "that was the one" — at the second it happened, against the footage that shows it. Press B while the video is playing to drop one at the playhead; , and . jump between them afterwards. Pacer adds its own marks for the things it detects: GPS dropouts, laps it left out of your times, and stretches where the GPS went bad.'}</p>
    </div>}
    {derived?.short ? <p class="note">{shortNote(derived.short)}</p> : null}
  </>
}
