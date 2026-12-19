// The laps, one row each: number, time, gap to the fastest. A click selects (pointer events,
// so touch and pen work the same); the selected row is kept in view.

import { useEffect, useRef } from 'preact/hooks'
import type { Session } from '../contracts'
import { gap, lapTime } from './format'
import { store, useStore } from './store'

export function LapTable(props: { session: Session }) {
  const { laps, summary } = props.session
  const selected = useStore((s) => s.selectedLapN)
  const body = useRef<HTMLTableSectionElement>(null)

  useEffect(() => {
    const row = body.current?.querySelector<HTMLElement>('tr.sel')
    row?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  return (
    <section class="laps" aria-label="Laps">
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
                onPointerDown={(e) => {
                  if (e.button === 0) store.set({ selectedLapN: l.n })
                }}
              >
                <td>
                  {l.n}
                  {fastest ? <span class="star" title="fastest lap"> ★</span> : null}
                  {l.valid && !l.clean ? (
                    <span class="mark" title="not a clean lap">
                      {' '}
                      ◦
                    </span>
                  ) : null}
                </td>
                <td class="num">{lapTime(l.timeS)}</td>
                <td class="num">
                  {!l.valid ? 'invalid' : fastest ? '' : summary.fastestS !== null ? gap(l.timeS - summary.fastestS) : '—'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
