// Draws the stills of the sample world away from the page: one stage, one picture after another.

import { Film, type Lap } from './film'
import type { PosterJob, PosterDone } from './poster'
import { Stage } from './stage'

let stage: Stage | null = null
const queue: PosterJob[] = []
let busy = false

async function next(): Promise<void> {
  if (busy) return
  busy = true
  for (let job = queue.pop(); job; job = queue.pop()) {   // what was asked for last is on the screen now
    try {
      stage ??= new Stage(new OffscreenCanvas(16, 16))
      const { lap, w, h, cam, corner, dice } = job, film = new Film(stage, lap as Lap), all = film.corners()
      const at = corner < 0 ? 0 : cam === 'grid' ? 0.985 : all.length ? all[corner % Math.min(all.length, 5)]! : 0.1
      film.draw(film.timeAt(at) - (cam === 'onboard' && corner >= 0 ? 0.75 : 0), w, h, cam, { dice, taps: 14 })
      const blob = await stage.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.84 })
      postMessage({ key: job.key, blob } satisfies PosterDone)
    } catch (e) {
      postMessage({ key: job.key, line: e instanceof Error ? e.message : String(e) } satisfies PosterDone)
    }
  }
  busy = false
}
onmessage = (e: MessageEvent<PosterJob>) => { queue.push(e.data); void next() }
