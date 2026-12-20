// The laps, one row each: number, time, gap to the fastest. A click selects (mouse, touch and pen
// alike: a touch that scrolls the table is no click, WEB-41); the selected row is kept in view.

import { lapClicked } from './keys'
import { useEffect, useRef } from 'preact/hooks'
import type { Lap, Session } from '../contracts'
import { gap, lapTime } from './format'
import { store, useStore } from './store'

// Why a valid lap is not clean, in a word (the row) and a sentence (its hover) — WEB-30.
type Why = NonNullable<Lap['excludedBy']>
const WORD: Record<Why, string> = { dropout: 'dropout', 'off-line': 'off line', 'missing-chapter': 'chapter gap' }
const WHY: Record<Why, string> = {
  dropout: 'GPS dropped out in this lap, so its time is in doubt: kept out of the bests',
  'off-line': 'This lap left the line your other laps drive: kept out of the bests',
  'missing-chapter': 'This lap was timed across a missing chapter: kept out of the bests',
}

export function LapTable(props: { session: Session }) {
  const { laps, summary } = props.session
  const selected = useStore((s) => s.selectedLapN)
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
    // tabIndex: the box scrolls on its own, so it takes focus (↑/↓ select rows from anywhere).
    <section class="laps" aria-label="Laps" ref={boxRef} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Lap</th>
            <th scope="col">Time</th>
            <th scope="col">Gap</th>
          </tr>
        </thead>
        <tbody ref={body}>
          {laps.map((l) => {
            const fastest = l.n === summary.fastestN
            const cls = [l.n === selected && 'sel', !l.valid && 'invalid', fastest && 'fastest']
              .filter(Boolean)
              .join(' ')
            return (
              <tr
                key={l.n}
                class={cls}
                aria-selected={l.n === selected}
                onClick={(e) => {
                  if (e.button !== 0) return
                  store.set({ selectedLapN: l.n })
                  lapClicked(l.n) // the video plays this lap from its start (click keeps the activation)
                }}
              >
                <td>
                  {l.n}
                  {fastest ? <span class="star" title="fastest lap"> ★</span> : null}
                  {l.valid && !l.clean ? (
                    <span class="mark" title={WHY[l.excludedBy ?? 'dropout']}>
                      {' '}
                      {WORD[l.excludedBy ?? 'dropout']}
                    </span>
                  ) : null}
                </td>
                <td class="num">
                  <span class="t">{lapTime(l.timeS)}</span>
                </td>
                {/* Every gap is to the fastest lap, so it is slower by construction: red, the
                    fastest itself green. An invalid lap says so in words, not only by its grey. */}
                <td class={`num gap${!l.valid ? '' : fastest ? ' faster' : summary.fastestS !== null ? ' slower' : ''}`}>
                  {!l.valid ? 'invalid' : fastest ? 'best' : summary.fastestS !== null ? gap(l.timeS - summary.fastestS) : '—'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
