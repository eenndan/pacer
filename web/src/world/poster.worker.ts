// Draws the stills of the sample world away from the page: one stage, one picture after another.

import type { ClipAsk } from './clip.worker'
import { Film, type Lap } from './film'
import type { PosterJob, PosterDone } from './poster'
import { Stage } from './stage'
import { LANG } from '../kit/lang'

let stage: Stage | null = null
const queue: PosterJob[] = []
let busy = false

async function next(): Promise<void> {
  if (busy) return
  busy = true
  for (let job = queue.pop(); job; job = queue.pop()) {   // what was asked for last is on the screen now
    try {
      stage ??= new Stage(new OffscreenCanvas(16, 16))
      const { lap, w, h, cam, corner, dice, s } = job, film = new Film(stage, lap as Lap), all = film.corners()
      const at = corner < 0 ? 0 : cam === 'grid' ? 0.985 : all.length ? all[corner % Math.min(all.length, 5)]! : 0.1
      film.draw(s ?? film.timeAt(at) - (cam === 'onboard' && corner >= 0 ? 0.75 : 0), w, h, cam, { dice, taps: 14 })
      const blob = await stage.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.84 })
      postMessage({ key: job.key, blob } satisfies PosterDone)
    } catch (e) {
      postMessage({ key: job.key, line: e instanceof Error ? e.message : String(e) } satisfies PosterDone)
    }
  }
  busy = false
}
/** The videos are drawn by a worker of this same file (WEB-267): the world is in it once, and what writes them comes when the first is asked for. */
let clips: Promise<typeof import('./clip.worker')> | null = null
onmessage = ({ data }: MessageEvent<PosterJob | ClipAsk>) => {
  if (!('ask' in data)) { queue.push(data); return void next() }
  void (clips ??= import('./clip.worker')).then((m) => m.asked(data), (e) => setTimeout(() => { throw e }))   // out of the promise, or the page is told of no error
}

// The first date that is written in a browser takes a slow phone a sixth of a second, in which nothing else moves, and what it is made of is there once for the page and its workers: on Home, which has time for it, this one writes it (SRV-100).
void new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'short' })
