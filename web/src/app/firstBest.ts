// SRV-96: the best lap, on the page that waits (index.html #ack), as soon as it is read: what shows the rest of it is still coming over the line, or a second's work for a slow phone. A chunk of its own: Home has app/boot.ts.
import type { Session } from '../contracts'
import { degraded } from '../analysis/timing'
import { lapTime } from './format'

/** Only a time to stand by: where GPS was weak or a part is missing the first page says so beside it (Debrief.tsx), and it waits for that. Resolves once it is drawn. */
export async function show(s: Session): Promise<void> {
  const lap = s.laps.find((l) => l.n === s.summary.fastestN), under = document.getElementById('ack-status')
  if (!lap || !under || !s.timing || degraded(s.timing) || s.raw.absentChapters?.length || s.raw.unreadChapters?.length || s.raw.cutChapters?.length) return
  const p = document.createElement('p'), b = document.createElement('b')
  p.id = 'ack-best'
  p.style.cssText = 'margin:0;font-variant-numeric:tabular-nums'
  b.style.cssText = 'display:block;font-size:56px;line-height:1.1;letter-spacing:-.04em'
  b.textContent = lapTime(lap.timeS)
  p.append('Best lap', b, `Lap ${lap.n} of ${s.laps.length}${s.track.provisional ? '. Laps begin at a line that Pacer chose.' : ''}`)
  under.replaceWith(p)
  // A page out of sight has no frames.
  await new Promise<void>((ok) => { requestAnimationFrame(() => setTimeout(ok)); setTimeout(ok, 200) })
}
