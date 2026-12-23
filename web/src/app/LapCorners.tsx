// WEB-150: Stats ▸ Lap corners, the desktop's Corners ▸ "Lap N" view (lap_table.CornerTable) for the selected lap: how
// that lap took each corner against the best lap, or against the lap of another recording loaded as the reference (WEB-171). Its cells are analysis/lapCorners.ts's; a row plays that lap's pass
// (./pass.ts), as there. Its own chunk, fetched when the tab is first shown.

import type { Session } from '../contracts'
import { lapCorners } from '../analysis/lapCorners'
import { playLapPass } from './pass'
import { useStore } from './store'

const TONE = { 1: 'var(--slower)', [-1]: 'var(--faster)' } as Record<number, string>

export default function LapCorners({ session: s, lapN }: { session: Session; lapN: number }) {
  const ref = useStore((x) => x.reference), v = lapCorners(s, lapN, ref)
  return <>
    <h3 class="stats-h">LAP {lapN} · CORNERS</h3>
    <p class="note stats-cap" id="stats-cap-lapcorners">{v
      ? <>{v.self ? <>{v.self} </> : null}{ref ? v.heads.includes('Δref') ? `Δref is against the reference recording: ${ref.label}. ` : 'Against your own best lap, not the reference. ' : null}{v.caption}. ★ marks the session's quickest pass; a bold Δ is a gap past the timing's own step. A row plays this lap's pass through that corner.</>
      : `Lap ${lapN} has no corner times: only complete laps are timed through the corners.`}</p>
    {v ? <div class="stats-scroll" tabIndex={0} role="region" aria-label="This lap's corners table, scrolls sideways">
      <table class="stats-table stats-lapcorners" aria-describedby="stats-cap-lapcorners">
        <thead>
          <tr>{v.heads.map((c, k) => <th scope="col" key={c} title={v.tips[k]}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {v.rows.map((r) => (
            <tr key={r.n} onClick={() => playLapPass(s, lapN, r.n)}>
              <th scope="row">
                <button type="button" class="stats-go" onClick={(e) => { e.stopPropagation(); playLapPass(s, lapN, r.n) }}
                  aria-label={`C${r.n}, ${r.direction}-hand: play lap ${lapN}'s pass`}>
                  C{r.n} <span class="stats-dir" aria-hidden="true">{r.direction === 'left' ? '↰' : '↱'}</span>
                </button>
              </th>
              {r.cells.slice(1).map((c, k) => (
                <td key={k} title={c.tip} class={c.muted ? 'muted' : undefined}
                  style={c.best ? { color: 'var(--best, #b794f6)', fontWeight: 650 } : c.tone && !c.muted ? { color: TONE[c.tone], fontWeight: 650 } : undefined}>{c.text}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div> : null}
  </>
}
