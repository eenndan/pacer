// The third and the fourth lap on video beside the two of the player (WEB-271; web/docs/next/video.md P2), all at the same place on the track.
// The player's own engine leads and knows nothing of these: each goes by where that is now. A chunk of its own, loaded when all laps are asked for.
import { useEffect, useRef, type MutableRef } from 'preact/hooks'
import { U, kmh, lapTime } from '../app/format'
import { REST_MS, keyNear } from '../social/clipSync'
import { atFraction } from '../social/maths'
import { type Beside, paceRatio } from '../social/pairSync'
import { useFilm } from '../video/reels'
import { type Film as Playing, SeamFilm } from '../video/seam'
import type { PlayerSide } from './ComparePlayer'
import { useSide } from './CompareStage'
import type { ElementEngine } from './elementEngine'
import { gapTold } from './gapTold'
import type { Studio } from './store'
import type { CompareClip } from './types'
import './Grid.css'

const TAU_S = 0.25, SEEK_S = 0.2, AGAIN_MS = 500, SMOOTH = 0.12
/** Keeps `v` where the leading lap is on the track: steered by its rate as it plays, sought when it is far off or all stand. */
export function follow(v: Playing, t: readonly number[], fps: number, lead: () => { playing: boolean; f: number; t: readonly number[]; rate: number }, keyS?: number): Beside & { stop: () => void } {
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
      const key = run && now - since < REST_MS ? keyNear(want, v.currentTime, keyS, v.duration) : null
      if (quick && stood === f && now - since < REST_MS) return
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

function Film(props: { clip: CompareClip; name: string; sync: MutableRef<ElementEngine | null> }) {
  const { clip } = props, one = useRef<HTMLVideoElement>(null), two = useRef<HTMLVideoElement>(null), src = useFilm(clip.url, one)
  useEffect(() => {
    const all = [one.current!, two.current].flatMap((v) => v ?? []), film = clip.next && two.current ? new SeamFilm([one.current!, two.current], clip.next.at) : one.current!
    for (const v of all) v.muted = true
    let to: ElementEngine | null = null
    const its = follow(film, clip.t, clip.fps, () => { const e = props.sync.current; if (e !== to) { to?.beside.delete(its); e?.beside.add(its); to = e }; if (!e) return { playing: false, f: 0, t: clip.t, rate: 1 }; const { on, ...at } = e.lead; return { playing: on, ...at } }, clip.keyS)
    return () => { its.stop(); to?.beside.delete(its); if (film instanceof SeamFilm) film.close(); for (const v of all) { v.removeAttribute('src'); v.load() } }
  }, [])
  return (
    <div class="cmp-film"><div class="cmp-laid">
      <video disableRemotePlayback ref={one} src={src} poster={clip.poster} preload="auto" muted playsInline disablePictureInPicture aria-label={`${props.name}: the lap's video`} />
      {clip.next ? <video disableRemotePlayback class="off" ref={two} src={clip.next.url} preload="auto" muted playsInline disablePictureInPicture aria-hidden="true" /> : null}
    </div></div>
  )
}

function Pane(props: { st: Studio; slot: number; at: number; level: (slot: number) => number }) {
  const { st, slot, at } = props, side = useSide(st, slot), chip = useRef<HTMLDivElement>(null), sync = st.sync as MutableRef<ElementEngine | null>
  useEffect(() => {
    if (!side) return
    let raf = 0
    const [clock, v, gap] = ['.now', '.v', '.r'].map((k) => chip.current!.querySelector<HTMLElement>(k)!) as [HTMLElement, HTMLElement, HTMLElement], say = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s }
    const level = props.level(slot), paint = () => {
      raf = requestAnimationFrame(paint)
      const f = sync.current?.place ?? 0, ref = st.laps[0]
      say(clock, lapTime(atFraction(side.t, f)))
      if (side.speed) say(v, kmh(atFraction(side.speed, f)))
      if (ref) { const g = gapTold(ref.t, side.t, f, 1, level); say(gap, `${g.text} s`); gap.dataset.is = g.is }
    }
    paint()
    return () => cancelAnimationFrame(raf)
  }, [side])
  if (!side) return null
  const { name, clip, empty } = side as PlayerSide
  return (
    <figure class="cmp-pic more soc-pane" data-i={at} data-slot={slot}>
      {clip ? <Film key={clip.url} clip={clip} name={name} sync={sync} /> : <div class="cmp-empty">{empty ?? <p class="cmp-none">No video</p>}</div>}
      <div ref={chip} class="cmp-chip"><b><i aria-hidden="true">{slot + 1}</i><span>{name}</span></b><span class="now" /><span class="cmp-v"><span class="v" /> {U.speed}</span><span class="r" /></div>
      <button type="button" class="cmp-large" data-large-of={at} aria-label={`${name}: large`} />
    </figure>
  )
}
/** `slots`: those that are not on the player already. */
export const Panes = (props: { st: Studio; slots: readonly number[]; level: (slot: number) => number }) => <>{props.slots.map((s, i) => <Pane key={s} st={props.st} slot={s} at={i + 2} level={props.level} />)}</>
