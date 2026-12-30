// SRV-96: the best lap, on the page that waits (index.html #ack), as soon as it is read: what shows the rest of it is still coming over the line, or a second's work for a slow phone. A chunk of its own: Home has app/boot.ts.
import type { ScanWorkerMessage } from '../worker/scan.worker'
import { lapTime } from './format'

/** Resolves once it is drawn. `name`: of the file it is in, where several were chosen. The worker tells only of one to stand by: where GPS was weak or a part is missing the first page says so beside it (Debrief.tsx), and it waits for that. */
export async function show(m: Extract<ScanWorkerMessage, { type: 'best' }>, name: string): Promise<void> {
  const under = document.getElementById('ack-status')
  if (!under) return
  const p = document.createElement('p'), b = document.createElement('b')
  p.id = 'ack-best'
  p.style.cssText = 'margin:0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere'
  b.style.cssText = 'display:block;font-size:56px;line-height:1.1;letter-spacing:-.04em'
  b.textContent = lapTime(m.timeS)
  p.append('Best lap', b, `Lap ${m.n} of ${m.of}${name && ` in ${name}`}${m.provisional ? '. Laps begin at a line that Pacer chose.' : ''}`)
  under.replaceWith(p)
  // A page out of sight has no frames.
  await new Promise<void>((ok) => { requestAnimationFrame(() => setTimeout(ok)); setTimeout(ok, 200) })
}
