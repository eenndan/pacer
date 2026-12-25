// The third and the fourth lap on video beside the two of the player (WEB-271; web/docs/next/video.md P2), all at the same place on the track.
// The player's own engine leads and knows nothing of these: each goes by where that is now. A chunk of its own, loaded when all laps are asked for.
import { useEffect, useRef, useState, type MutableRef } from 'preact/hooks'
import { U, kmh, lapTime } from '../app/format'
import { atFraction } from '../social/maths'
import { useFilm } from '../video/reels'
import { SeamFilm } from '../video/seam'
import type { PlayerSide } from './ComparePlayer'
import { useSide } from './CompareStage'
import type { ElementEngine } from './elementEngine'
import { follow, type Turn, turns } from './follow'
import { gapTold } from './gapTold'
import type { Studio } from './store'
import type { CompareClip } from './types'
import './Grid.css'

function Film(props: { clip: CompareClip; name: string; sync: MutableRef<ElementEngine | null>; turn: Turn }) {
  const { clip } = props, one = useRef<HTMLVideoElement>(null), two = useRef<HTMLVideoElement>(null), src = useFilm(clip.url, one)
  useEffect(() => {
    const all = [one.current!, two.current].flatMap((v) => v ?? []), film = clip.next && two.current ? new SeamFilm([one.current!, two.current], clip.next.at) : one.current!
    for (const v of all) v.muted = true
    let to: ElementEngine | null = null
    const its = follow(film, clip.t, clip.fps, () => { const e = props.sync.current; if (e !== to) { to?.beside.delete(its); e?.beside.add(its); to = e }; if (!e) return { playing: false, f: 0, t: clip.t, rate: 1 }; const { on, ...at } = e.lead; return { playing: on, ...at } }, clip.keyS, props.turn)
    return () => { its.stop(); to?.beside.delete(its); if (film instanceof SeamFilm) film.close(); for (const v of all) { v.removeAttribute('src'); v.load() } }
  }, [])
  return (
    <div class="cmp-film"><div class="cmp-laid">
      <video disableRemotePlayback ref={one} src={src} poster={clip.poster} preload="auto" muted playsInline disablePictureInPicture aria-label={`${props.name}: the lap's video`} />
      {clip.next ? <video disableRemotePlayback class="off" ref={two} src={clip.next.url} preload="auto" muted playsInline disablePictureInPicture aria-hidden="true" /> : null}
    </div></div>
  )
}

function Pane(props: { st: Studio; slot: number; at: number; level: (slot: number) => number; turn: Turn }) {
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
      {clip ? <Film key={clip.url} clip={clip} name={name} sync={sync} turn={props.turn} /> : <div class="cmp-empty">{empty ?? <p class="cmp-none">No video</p>}</div>}
      <div ref={chip} class="cmp-chip"><b><i aria-hidden="true">{slot + 1}</i><span>{name}</span></b><span class="now" /><span class="cmp-v"><span class="v" /> {U.speed}</span><span class="r" /></div>
      <button type="button" class="cmp-large" data-large-of={at} aria-label={`${name}: large`} />
    </figure>
  )
}
/** `slots`: those that are not on the player already. */
export const Panes = (props: { st: Studio; slots: readonly number[]; level: (slot: number) => number }) => {
  const [turn] = useState(turns)
  return <>{props.slots.map((s, i) => <Pane key={s} st={props.st} slot={s} at={i + 2} level={props.level} turn={turn} />)}</>
}
