// WEB-161: Stats ▸ Marks, the desktop's Marks page (studio/marks_panel.py): what Pacer marked on the recording and what the
// driver wrote, with the toolbar that adds, edits, extends and deletes his. A row goes to its second. Its own chunk,
// fetched when the tab is first shown; the marks themselves are app/myMarks.ts's.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { clockOf, FILTERS, merged, rowsOf, shown, sorted, type Row } from '../analysis/ownMarks'
import { plainOut } from '../analysis/joined'
import { Icon } from '../kit/Icon'
import { NoteButton } from './NoteButton'
import { Card } from './statsParts'
import { line, shortNote, words } from '../video/marksBand'
import { add, edit, extend, goTo, now, putBack, remove, select, subscribe } from './myMarks'


export default function Marks({ session: s }: { session: Session }) {
  const [, again] = useState(0), want = useRef('')
  // The button just pressed is off now, before what it did is written: the keyboard stays in the bar.
  useLayoutEffect(() => { const b = want.current ? document.querySelector<HTMLElement>(`.mark-bar [data-do=${want.current}]:not(:disabled)`) : null; if (b) { want.current = ''; b.focus() } })
  useEffect(() => { again((n) => n + 1); return subscribe(() => again((n) => n + 1)) }, [])
  const [filter, setFilter] = useState('all'), [search, setSearch] = useState(''), [late, setLate] = useState(true)   // as the desktop's table opens
  const st = now(), derived = s.stats?.marks
  // a lap left out says why in a driver's words (SRV-30)
  const all = rowsOf(s.laps, merged(derived?.list ?? [], st.marks, clockOf(s)), words).map((r): Row => {
    const [says, why] = r.own || r.lap === null ? [] : r.cells[3]!.split(/^(?:lap left out of the times — )/).slice(1).flatMap((w) => [plainOut(s, r.lap!, w), w])
    return says ? { ...r, cells: [r.cells[0]!, r.cells[1]!, r.cells[2]!, says[0]!.toUpperCase() + says.slice(1)], tip: r.tip.replace(why!, says) } : r
  }), rows = sorted(shown(all, filter, search), 0, late)
  const sel = rows.find((r) => r.key === st.picked), own = sel?.own ?? null
  const go = (r: Row) => (r.mark ? goTo(r.mark[1], line(r.mark, true), r.key) : select(r.key))
  return <Card id="marks" title="Marks" about="What you wrote down about a moment, and what Pacer found. A row goes to its moment in the video. Yours stay in this browser: a shared lap never carries them.">
    <div class="mark-bar" role="toolbar" aria-label="Marks">
      <button type="button" class="mark-add" disabled={!st.drives} onClick={() => void add()} title="Add a mark at the playhead (B): the video pauses while you say what happened"><Icon name="plus" size={18} />Mark this moment</button>
      <button type="button" disabled={!st.undo} hidden={!st.undo} data-do="undo" onClick={() => { want.current = 'delete'; void putBack() }} title="Bring back the mark deleted last"><Icon name="arrow-counter-clockwise" size={18} />Undo delete</button>
    </div>
    <NoteButton session={s} />
    {all.length > 1 ? <div class="mark-bar">
      <div class="seg" role="group" aria-label="Which marks">{FILTERS.map(([v, l]) => <button key={v} type="button" aria-pressed={v === filter} onClick={() => setFilter(v)}>{l.replace(' marks', '').replace('Found by ', 'By ')}</button>)}</div>
      <button type="button" class="mark-order" aria-label={late ? 'Latest first' : 'Earliest first'} title={late ? 'Latest first' : 'Earliest first'} onClick={() => setLate(!late)}><Icon name={late ? 'caret-down' : 'caret-up'} size={18} /></button>
      <label class="mark-find"><Icon name="magnifying-glass" size={18} /><input type="search" aria-label="Search marks" placeholder="Search" value={search} onInput={(e) => setSearch(e.currentTarget.value)} title="In what a mark says, or its type" /></label>
    </div> : null}
    {st.said ? <p class="mark-said">{st.said}</p> : null}
    {rows.length ? <ul class="mark-list">
      {rows.map((r) => (
        <li key={r.key} class={r === sel ? 'sel' : undefined} data-mark={r.key}>
          <button type="button" class="mark-go" title={r.tip} aria-current={r === sel} onClick={() => go(r)}>
            <i class="mark-dot" data-c={r.colour} />
            <span class="mark-what"><b>{r.cells[2]}</b>{r.cells[3] && r.cells[3] !== r.cells[2] ? <span>{r.cells[3]}</span> : null}</span>
            <span class="mark-when">{r.cells[0]}<small>{r.lap === null ? '' : `Lap ${r.cells[1]}`}</small></span>
          </button>
          {r === sel && own ? <div class="mark-does">
            <button type="button" onClick={() => void edit(own, r.t)} title="Its type, colour or note"><Icon name="pencil-simple" size={16} />Edit</button>
            <button type="button" disabled={!r.mark || !st.drives} onClick={() => void extend(own)} title="Make it last until the playhead: for something that took a while rather than happened"><Icon name="arrows-left-right" size={16} />Extend to here</button>
            <button type="button" data-do="delete" onClick={() => { want.current = 'undo'; void remove(own) }} title="Undo delete brings back the last one while this recording is open"><Icon name="trash" size={16} />Delete</button>
          </div> : null}
        </li>
      ))}
    </ul> : <div class="mark-none">
      <Icon name={all.length ? 'magnifying-glass' : 'push-pin'} size={40} />
      <p><b>{all.length ? 'No marks match' : 'Nothing marked yet'}</b></p>
      <p>{all.length ? 'Clear the search, or show all of them again.'
        : 'Press B while the video plays to mark a moment: baulked here, that kerb, that was the one. Pacer adds what it finds by itself, such as a GPS dropout.'}</p>
    </div>}
    {derived?.short ? <p class="sc-note">{shortNote(derived.short)}</p> : null}
  </Card>
}
