// How a film beside the two of the player keeps their place on the track (WEB-271): the third and the fourth lap on video (Grid.tsx). Apart from it, so that
// a check can drive it without a page.
import { REST_MS, keyNear } from '../social/clipSync'
import { atFraction } from '../social/maths'
import { type Beside, paceRatio } from '../social/pairSync'
import type { Film } from '../video/seam'

const TAU_S = 0.25, SEEK_S = 0.2, AGAIN_MS = 500, SMOOTH = 0.12
/** Whether this film may ask for its next picture now. */
export type Turn = (v: Film, now: number) => boolean
/** From one picture of theirs to the next at the least, ms: what it was best with, for three laps and for four (4K60, made up). */
const APART_MS = 100
/** While the bar is dragged the films beside the two leading ones ask one after another: all share one decoder, and what these take of it the two in front
 *  wait for. Where the bar rests, no turn is asked for. */
export function turns(): Turn {
  const asked = new Map<Film, number>(), went = new Map<Film, number>(), last = (v: Film) => went.get(v) ?? -Infinity
  let at = -Infinity
  return (v, now) => {
    asked.set(v, now)
    if (now - at < APART_MS) return false
    // Another's is on its way still (one that hangs is not waited for), or another waits as well and went longer ago.
    for (const [u, when] of asked) if (u !== v && ((u.seeking && now - last(u) < AGAIN_MS) || (now - when < REST_MS && last(u) < last(v)))) return false
    went.set(v, (at = now))
    return true
  }
}
/** Keeps `v` where the leading lap is on the track: steered by its rate as it plays, sought when it is far off or all stand. */
export function follow(v: Film, t: readonly number[], fps: number, lead: () => { playing: boolean; f: number; t: readonly number[]; rate: number }, keyS?: number, turn: Turn = () => true): Beside & { stop: () => void } {
  let raf = 0, sought = 0, err = 0, stood: number | null = null, asked = 0, since = 0, run = false, quick = false
  const go = (s: number, now: number) => { sought = now; err = 0; v.currentTime = Math.max(0, s) }
  const look = (now: number) => {
    raf = requestAnimationFrame(look)
    const { playing, f, t: ta, rate } = lead(), want = atFraction(t, f)
    if (!playing) {
      if (!v.paused) v.pause()
      if (f !== asked) { asked = f; run = now - since < REST_MS; since = now }
      if (v.seeking || v.readyState < 1 || (stood === f && !quick)) return
      // As the two others do in a drag (clipSync.ts): key frames, and at rest its own.
      const moves = run && now - since < REST_MS
      if (moves && ((quick && stood === f) || !turn(v, now))) return
      const key = moves ? keyNear(want, v.currentTime, keyS, v.duration) : null
      stood = f
      quick = key !== null
      if (key !== null) return go(key + 0.001, now)
      return go((Math.floor(want * fps + 1e-3) + 0.5) / fps, now)   // the middle of its frame, as the two others stand
    }
    stood = null
    quick = false
    if (v.seeking || v.readyState < 2) return
    const off = want - v.currentTime
    if (Math.abs(off) > SEEK_S * Math.max(rate, 0.5)) { if (now - sought > AGAIN_MS) go(want, now) } else {
      err += SMOOTH * (off - err)
      const ahead = rate * paceRatio(ta, t, f), r = Math.min(4, Math.max(0.0625, ahead * 0.5, Math.min(ahead * 2, ahead + err / TAU_S)))
      if (Math.abs(r - v.playbackRate) > 0.01 * rate) v.playbackRate = r
    }
    if (v.paused && !v.ended) void v.play().catch(() => {})
  }
  raf = requestAnimationFrame(look)
  return {
    stop: () => { cancelAnimationFrame(raf); v.pause() },
    ready: () => !!v.error || (stood === lead().f && !quick && !v.seeking && v.readyState >= 3),
    go: () => {
      const { f, t: ta, rate } = lead()
      if (v.error || v.readyState < 3) return
      stood = null
      v.playbackRate = Math.min(4, Math.max(0.0625, rate * paceRatio(ta, t, f)))
      void v.play().catch(() => {})
    },
  }
}
