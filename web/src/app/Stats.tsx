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
const BRAKE_COLUMNS = ['Corner', 'n', 'Onset σ m', 'Span m', 'Commit %', 'Bound m (est)']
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
  const braking = s.stats?.braking
  if (!rows?.length && !braking?.length) return null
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
        <span class="where-head">Corners and braking: best, typical and spread over your clean laps</span>
      </summary>
      <div class="where-body stats-body">
        {rows?.length ? <>
        <h3 class="stats-h">CORNERS · speeds in km/h</h3>
        <p class="note stats-cap" id="stats-cap-corners">Times in seconds over your clean laps; a row shows that corner on lap {target ?? '—'}.
          ◆ marks the corners where your passes vary most and cost most.</p>
        <div class="stats-scroll" tabIndex={0} role="region" aria-label="Corners table, scrolls sideways">
          <table class="stats-table" aria-describedby="stats-cap-corners">
            <thead>
              <tr>{COLUMNS.map((c, k) => <th scope="col" key={c} title={UNITS[k] ? `${c} (${UNITS[k]})` : c}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {rows!.map((r) => (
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
        </> : null}
        {braking?.length ? <>
          <h3 class="stats-h">BRAKING</h3>
          <p class="note stats-cap" id="stats-cap-braking">Your brake-onset point over the clean laps: its scatter (σ, max − min) in metres,
            the median brake's peak as a % of your session's hardest, and how far past your onset a stop held at that
            peak all the way to the apex would begin — a model's bound, not a brake point to aim for.</p>
          <div class="stats-scroll" tabIndex={0} role="region" aria-label="Braking table, scrolls sideways">
            <table class="stats-table stats-braking" aria-describedby="stats-cap-braking">
              <thead>
                <tr>{BRAKE_COLUMNS.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {braking.map((r) => (
                  <tr key={r.n} onClick={() => go(r.n)}>
                    <th scope="row">
                      <button type="button" class="stats-go" onClick={(e) => { e.stopPropagation(); go(r.n) }}
                        aria-label={`${r.cells[0]}: show it on lap ${target ?? ''}`}>{r.cells[0]}</button>
                    </th>
                    {r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </> : null}
      </div>
    </details>
  )
}
