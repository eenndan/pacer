// WEB-150: Stats ▸ Lap corners, the desktop's Corners ▸ "Lap N" view (lap_table.CornerTable) for the selected lap: how
// that lap took each corner against the best lap, or against the lap of another recording loaded as the reference (WEB-171). Its cells are analysis/lapCorners.ts's; a row plays that lap's pass
// (./pass.ts), as there. Its own chunk, fetched when the tab is first shown.

import type { Session } from '../contracts'
import { lapCorners } from '../analysis/lapCorners'
import { playLapPass } from './pass'
import { Card, CornerName, Grid, placeOf } from './statsParts'
import { useStore } from './store'

const sec = (v: number): string => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)} s`
/** SRV-100: the corners add up to less than the lap, and nothing said where the rest went (three of four asked). */
function between(s: Session, lapN: number): string {
  const lap = s.laps.find((l) => l.n === lapN), best = s.laps.find((l) => l.n === s.corners?.refLapN)
  if (!lap?.corners || !best?.corners || lap.corners.length !== best.corners.length) return ''
  const cs = (v: number): number => Math.round(100 * v) / 100, all = cs(lap.timeS - best.timeS), corners = cs(lap.corners.reduce((t, c, i) => t + cs(c.timeS - best.corners![i]!.timeS), 0))   // of the figures as they stand in the table: who adds them up gets this
  return `The whole lap: ${sec(all)}. In the corners ${sec(corners)}, on the way between them ${sec(all - corners)}.`
}

export default function LapCorners({ session: s, lapN }: { session: Session; lapN: number }) {
  const ref = useStore((x) => x.reference), v = lapCorners(s, lapN, ref)
  const rest = v && !v.self && !v.heads.includes('Δref') ? between(s, lapN) : ''
  if (!v) return <Card id="lapcorners" title={`Lap ${lapN}`}><p class="stats-empty">Lap {lapN} has no corner times: only complete laps are timed through the corners.</p></Card>
  return <Card id="lapcorners" title={`Lap ${lapN} · ${v.heads.includes('Δref') ? `against ${ref!.label}` : v.self ? 'your best' : 'against your best'}`}
    about={<>{v.self ? <>{v.self} </> : null}{ref ? v.heads.includes('Δref') ? `Δref is against the reference recording: ${ref.label}. ` : 'Against your own best lap, not the reference. ' : null}{v.caption}. ★ marks the session's quickest pass; a coloured Δ is a gap past the timing's own step. ▶ plays this lap's pass through that corner.</>}>
    <Grid name="This lap's corners" class="stats-lapcorners" by="stats-cap-lapcorners" heads={v.heads} tips={v.tips}
      more={(r, e) => { const at = placeOf(e); void import('./rowMenu').then((m) => m.passMenu(s, lapN, r.key as number, at)) }}
      rows={v.rows.map((r) => ({ key: r.n, onClick: () => playLapPass(s, lapN, r.n), head: <CornerName name={`C${r.n}`} way={r.direction} play={() => playLapPass(s, lapN, r.n)} says={`C${r.n}, ${r.direction}-hand: play lap ${lapN}'s pass`} />,
        cells: r.cells.slice(1).map((c, k) => (
          <td key={k} title={c.tip} class={[c.muted && 'muted', c.best && 'best', c.tone && !c.muted && (c.tone > 0 ? 'loss' : 'gain')].filter(Boolean).join(' ') || undefined}>{c.text}</td>
        )) }))} />
    {rest ? <p class="sc-note">{rest}</p> : null}
  </Card>
}
