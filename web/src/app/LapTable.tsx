// The laps, one row each: number, time, gap to the fastest. A click selects (mouse, touch and pen
// alike: a touch that scrolls the table is no click, WEB-41); the selected row is kept in view.
// WEB-35: a row's small "vs" (or a Shift+click) makes that lap the one the selected lap is compared
// with; again, or on the chart's chip, back to the fastest.
// WEB-55: with sector lines, one S column per line plus one (lap_table's split columns), their
// texts preformatted by the sectors worker (Session.stats.lapS: the ★ on a session best included,
// blank where a lap has no split) so this boot-chunk table only lays them out.

import { lapClicked, refHint } from './keys'
import { useEffect, useRef } from 'preact/hooks'
import type { Lap, Session } from '../contracts'
import { gap, lapTime } from './format'
import { pickedRef, setRef, store, useStore } from './store'
import { LazyLapNotes } from './lazySlots'

// Why a valid lap is not clean, in a word (the row) and a sentence (its hover) — WEB-30.
type Why = NonNullable<Lap['excludedBy']>
const WORD: Record<Why, string> = { dropout: 'dropout', 'off-line': 'off line', 'missing-chapter': 'chapter gap' }
const WHY: Record<Why, string> = {
  dropout: 'GPS dropped out in this lap, so its time is in doubt: kept out of the bests',
  'off-line': 'This lap left the line your other laps drive: kept out of the bests',
  'missing-chapter': 'This lap was timed across a missing chapter: kept out of the bests',
}

export function LapTable(props: { session: Session }) {
  const { laps, summary, track } = props.session
  const quick = track.provisional ? null : summary.fastestS
  const selected = useStore((s) => s.selectedLapN)
  const ref = useStore(pickedRef)
  useStore((s) => s.sectorsRev)   // WEB-55: the S columns come and go with the lines
  const S = props.session.stats?.lapS
  // WEB-90: a slow lap's culprit cue ("▼ C5", LapTable._cue); WEB-96: its hovers, its click and the
  // finder footer are LapNotes.tsx's, a lazy chunk that sets them on this table's cells
  const slow = props.session.stats?.slow
  const cue = new Map(slow?.notes.map((n) => [n[0], n[1]]))
  const sCols = S ? Array.from({ length: S.cols }, (_, i) => i) : []
  const body = useRef<HTMLTableSectionElement>(null)
  const boxRef = useRef<HTMLElement>(null)

  // Scroll the table's own box only: scrollIntoView would also scroll the page, which on a
  // phone (one column, the table last) jumps past the summary as soon as a session arrives.
  useEffect(() => {
    const box = boxRef.current
    const row = body.current?.querySelector<HTMLElement>('tr.sel')
    if (!box || !row || box.scrollHeight <= box.clientHeight) return
    const head = box.querySelector('thead')?.offsetHeight ?? 0
    const top = row.offsetTop - head
    const bottom = row.offsetTop + row.offsetHeight - box.clientHeight
    if (box.scrollTop > top) box.scrollTop = top
    else if (box.scrollTop < bottom) box.scrollTop = bottom
  }, [selected])

  return (
    // WEB-149: a grid, so ↑/↓ (which select rows from anywhere) have a screen reader say the row they reach.
    // WEB-154: provisional timing has no best (lap_table._fill_delta): no ★, no gap; app.css mutes the rest.
    <section class={(S ? 'laps has-s' : 'laps') + (track.provisional ? ' prov' : '')} ref={boxRef}>
      <table role="grid" aria-label="Laps" tabIndex={0} aria-activedescendant={`lap${selected}`}>
        <thead>
          <tr>
            <th scope="col">Lap</th>
            <th scope="col">Time</th>
            <th scope="col">Gap</th>
            {sCols.map((i) => <th scope="col" class="s" title={`Sector ${i + 1} split (s)`}>S{i + 1}</th>)}
          </tr>
        </thead>
        <tbody ref={body}>
          {laps.map((l) => {
            const fastest = l.n === summary.fastestN, best = fastest && !track.provisional
            const cls = [l.n === selected && 'sel', !l.valid && 'invalid', fastest && 'fastest']
              .filter(Boolean)
              .join(' ')
            return (
              <tr
                key={l.n}
                id={`lap${l.n}`}
                class={cls}
                aria-selected={l.n === selected}
                onClick={(e) => {
                  if (e.button !== 0) return
                  if (e.shiftKey) {
                    if (l.valid) setRef(l.n)
                    return
                  }
                  store.set({ selectedLapN: l.n })
                  lapClicked(l.n) // the video plays this lap from its start (click keeps the activation)
                }}
              >
                <td>
                  {l.n}
                  {best ? <span class="star" title="fastest lap"> ★</span> : null}
                  {cue.get(l.n) ? <span class="mark">  {cue.get(l.n)}</span> : null}
                  {l.valid && !l.clean ? (
                    <span class="mark" title={WHY[l.excludedBy ?? 'dropout']}>
                      {' '}
                      {WORD[l.excludedBy ?? 'dropout']}
                    </span>
                  ) : null}
                  {l.valid ? (
                    // The selected lap against itself is refused (the desktop's enter_pair).
                    <button type="button" class="vs" aria-pressed={l.n === ref} disabled={l.n === selected && l.n !== ref}
                      title={l.n === ref ? 'Compare with the fastest lap again' : `Compare the selected lap with lap ${l.n} (Shift+click)`}
                      aria-label={`vs lap ${l.n}`}
                      onClick={(e) => { e.stopPropagation(); setRef(l.n) }}
                      onPointerEnter={() => refHint(l.n)} onFocus={() => refHint(l.n)} onPointerLeave={() => refHint(null)} onBlur={() => refHint(null)}>
                      vs
                    </button>
                  ) : null}
                </td>
                <td class="num">
                  <span class="t">{lapTime(l.timeS)}</span>
                </td>
                {/* Every gap is to the fastest lap, so it is slower by construction: red, the
                    fastest itself green. An invalid lap says so in words, not only by its grey. */}
                <td class={`num gap${!l.valid ? '' : best ? ' faster' : quick !== null ? ' slower' : ''}`}>
                  {!l.valid ? 'invalid' : best ? 'best' : quick !== null ? gap(l.timeS - quick) : '—'}
                </td>
                {sCols.map((i) => {
                  const t = S!.byN[l.n]?.[i] ?? ''
                  return <td class={t.endsWith('★') ? 'num s sbest' : 'num s'}>{t}</td>
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
      {slow ? <LazyLapNotes session={props.session} /> : null}
    </section>
  )
}
