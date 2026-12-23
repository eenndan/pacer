// WEB-176: the demo's video (scripts/make_demo_video.py: drawn, not filmed), fetched once the demo's first lap is on the page and
// the page is idle: 2.3 MB for whoever opens the demo, nothing for anybody else. Where the browser cannot play it, or it does
// not come whole, the demo keeps its drawn view.

import url from './demo.mp4?url'
import { store } from '../app/store'
import type { SyncApi } from '../app/VideoPanel'
import type { VirtualClockSync } from './virtualClock'

const NAME = 'Synthetic demo.mp4', TYPE = 'video/mp4'
const VIDEO = { codec: 'avc1', width: 1280, height: 720, fps: 30000 / 1001, hasAudio: false, hasGpmf: false }

async function fetched(): Promise<File | null> {
  if (!document.createElement('video').canPlayType(`${TYPE}; codecs="avc1.64001f"`)) return null
  const r = await fetch(url), b = await r.blob()
  // A host that has not got it may answer with its start page.
  return r.ok && await b.slice(4, 8).text() === 'ftyp' ? new File([b], NAME, { type: TYPE, lastModified: 0 }) : null
}
let got: Promise<File | null> | null = null
/** The file, or null where there is none to be had; asked for once, and again at the next demo if it did not come. */
export const film = (): Promise<File | null> => (got ??= fetched().catch((e) => (console.warn('[demo] no video:', e), null))
  .then((f) => { if (!f) got = null; return f }))

/** Not while the drawn view fills the screen, plays a pass or a note is being written on it: the change would take that away. */
const free = (sync: VirtualClockSync): boolean => sync.stopAtT === null && !store.get().at &&
  !document.querySelector('.slot-video.fs, .slot-video :is(input, textarea, select):focus')

/** Puts the film in the drawn view's place, as soon as that takes nothing away; `carry` gets what the player is to go on
 *  from. Returns its stop. */
export function change(sync: VirtualClockSync, f: File, carry: (go: (to: SyncApi) => void) => void): () => void {
  const now = (): void => {
    if (!free(sync)) return
    clearInterval(timer)
    const { currentT: t, playing, rate, lapN } = sync, held = document.activeElement?.closest('.slot-video .player')
    carry((to) => {
      to.rate = rate
      to.lapN = lapN
      to.seek(t)
      if (playing) to.play()
      if (held) document.querySelector<HTMLElement>('.slot-video .player-btn')?.focus({ preventScroll: true })
    })
    store.set({ files: [{ file: f, name: NAME }], video: [VIDEO] })
  }
  const timer = setInterval(now, 200)
  now()
  return () => clearInterval(timer)
}
