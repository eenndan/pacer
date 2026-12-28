// Two films stand for want of the line (pairSync.ts `dry`): until when. By itself, for where the line keeps up it is never needed.
// How fast the line brings each is seen while they wait. A corner begins when the rest of it comes in time, and not before: one that ran a second and stood again was worse for who watched than one that waited. Of more than a
// corner four seconds are waited for at the most. On a quick line that is at once; before, four seconds of each were waited for at every corner (SRV-102).
import type { Film } from '../video/seam'
import { line } from './pairSync'

/** As in pairSync.ts: so long both are to play at once, and so long at the most. */
const FIRST_S = 1.5, MORE_S = 4
const SHORT_S = 12, SEEN_S = 0.3   // a stretch no longer than that is waited for whole, where the line is slow; so long the line is looked at
/** The two together (PairSync): `sought` is another each time they are sent elsewhere; `ends`: the second of each at which the stretch ends; `come`: how much of what both wait for has come, 0 to 1. */
interface Pair { readonly speed: number; readonly sought: number; ends(): [number, number]; come: number }

/** So many seconds from where the film is are there. */
function ahead(v: Film): number {
  const { buffered: b, currentTime: t } = v as HTMLVideoElement
  if (!b) return Infinity
  for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.1 && b.end(i) > t) return b.end(i) - t
  return 0
}
/** `on`: whether they are waited for still. */
async function lineWait(films: readonly [Film, Film], p: Pair, on: () => boolean): Promise<void> {
  let from = 0, had: number[] = [], to = p.sought
  for (p.come = 0; on(); await new Promise((ok) => setTimeout(ok, 50))) {
    // Sent elsewhere meanwhile: looked at anew from there.
    if (to !== p.sought) { to = p.sought; from = p.come = 0 }
    // From when both pictures are there: till then nothing is known of the line.
    if (!from) { if (films.every((x) => x.ended || (!x.seeking && x.readyState >= 2))) { from = performance.now(); had = films.map(ahead) } else continue }
    const s = (performance.now() - from) / 1000, v = Math.min(1, p.speed), till = p.ends(), left = films.map((x, i) => Math.max(0, Math.min(till[i]!, x.duration - 0.1) - x.currentTime)), all = films.map((x, i): [boolean, number] => {
      const is = ahead(x), most = left[i]! <= SHORT_S ? left[i]! : MORE_S * v, comes = s > SEEN_S ? Math.max(0, is - had[i]!) / s : 0, need = Math.min(most, Math.max(FIRST_S * v, most * (1 - (0.9 * comes) / v)))
      return [x.ended || (!x.seeking && x.readyState >= 3 && ((x as HTMLVideoElement).networkState !== 2 || is >= (s > SEEN_S ? need : most))), need > 0 && !x.ended ? is / need : 1]
    })
    p.come = Math.min(1, ...all.map(([, part]) => part))
    if (all.every(([ok]) => ok)) return
  }
}
line.wait = lineWait as typeof line.wait
