// The Stats panel (WEB-36): the desktop Stats page's CORNERS table (studio/stats_corners.py, its
// cells computed in the worker by analysis/statsTables.ts and string-equal to the desktop's), one
// secondary panel collapsed by default (WEB-1), below "Where the time is". A real <table>: column
// and row header scopes, rows at least 44 px, scrolling sideways in its own box at 360 px. A row
// is a button: it moves the marker (and the video) to that corner's entry on the selected lap.

import type { Session } from '../contracts'
import { scrubTo } from './marker'
import { store, useStore } from './store'
import { sampleAtLapDist } from './WhereTime'
import { interp } from '../analysis/lag'

const COLUMNS = ['Corner', 'Best', 'Median', 'σ (s)', 'Med loss', 'Apex best', 'Apex med']
const UNITS = ['', 's', 's', 's', 's', 'km/h', 'km/h']

/** Corner `n`'s entry on lap `lapN`: the best lap's odometer through that lap's warp. */
export function cornerSample(s: Session, lapN: number, n: number): number | null {
  const c = s.corners?.list.find((x) => x.n === n)
  const lap = s.laps.find((l) => l.n === lapN)
  if (!c || !lap) return null
  const w = lap.warpToBest
  const d = w ? interp([c.startDist], w.best, w.lap)[0]
    : lap.n === s.corners!.refLapN ? c.startDist : c.startDist * (lap.distanceM / Math.max(s.corners!.refDistM, 1e-9))
  return sampleAtLapDist(s, lapN, d)
}

export default function StatsPanel(props: { session: Session }) {
  const s = props.session
  const rows = s.stats?.corners
  const lapN = useStore((st) => st.selectedLapN)
  if (!rows?.length) return null
  const target = lapN ?? s.summary.fastestN
  const go = (n: number) => {
    if (target == null) return
    const idx = cornerSample(s, target, n)
    if (idx === null) return
    if (store.get().selectedLapN !== target) store.set({ selectedLapN: target })
    scrubTo(idx)
  }
  return (
    <details class="where stats">
      <summary>
        <span class="where-title">Stats</span>
        <span class="where-head">Corners: best, typical and spread over your clean laps</span>
      </summary>
      <div class="where-body stats-body">
        <h3 class="stats-h">CORNERS · speeds in km/h</h3>
        <div class="stats-scroll" tabIndex={0} role="region" aria-label="Corners table, scrolls sideways">
          <table class="stats-table">
            <caption class="note">Times in seconds over your clean laps; a row shows that corner on lap {target ?? '—'}.
              ◆ marks the corners where your passes vary most and cost most.</caption>
            <thead>
              <tr>{COLUMNS.map((c, k) => <th scope="col" key={c} title={UNITS[k] ? `${c} (${UNITS[k]})` : c}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.n} class={r.marked ? 'marked' : undefined} onClick={() => go(r.n)}>
                  <th scope="row">
                    <button type="button" class="stats-go" onClick={(e) => { e.stopPropagation(); go(r.n) }}
                      aria-label={`${r.cells[0]}, ${r.direction}-hand: show it on lap ${target ?? ''}`}>
                      {r.cells[0]} <span class="stats-dir" aria-hidden="true">{r.direction === 'left' ? '↰' : '↱'}</span>
                    </button>
                  </th>
                  {r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  )
}
