// The picture of a lap, wherever the lap is the thing (WEB-260): its video's still, or one out of the sample's world, or its line under the lights. And
// two of them against each other, cut on the kerb's slant with a seam of heat: the picture this place has for "these two".
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { TrackArt } from '../kit/TrackArt'
import type { LapPost } from '../social/contracts'
import { faceFor } from '../world/face'
import type { Ratio } from '../world/poster'
import { usePoster } from '../world/WorldPoster'
import { lapsOf } from './reader'
import './shot.css'

/** The laps by their ids, whole; one that is not to be seen, or not there yet: absent. */
export function useLaps(...ids: (string | null | undefined)[]): ReadonlyMap<string, LapPost> {
  const [all, set] = useState<ReadonlyMap<string, LapPost>>(new Map()), key = ids.filter(Boolean).join(' ')
  useEffect(() => {
    let on = true
    if (key) lapsOf(key.split(' ')).then((m) => { if (on) set(m) }, () => {})
    return () => void (on = false)
  }, [key])
  return all
}

/** Fills its box. `who`: the driver, for where there is no lap to show: their helmet instead. */
export function Shot(props: { post?: LapPost | null; who?: { avatarSeed: number }; ratio?: Ratio }) {
  const { post, who } = props, made = usePoster(post, props.ratio ?? '1:1'), url = post?.media?.posterUrl ?? made
  return (
    <span class="sh" aria-hidden="true">
      {url ? <img key={url} src={url} alt="" draggable={false} decoding="async" /> : post ? <TrackArt line={post.trace} foot={0.2} /> : who ? <img class="face" src={faceFor(who)} alt="" draggable={false} /> : null}
    </span>
  )
}

/** `tall`: one over the other. What lies over each half is `left` and `right`; over both, the children. */
export function Duo(props: { a?: LapPost | null; b?: LapPost | null; whoA?: { avatarSeed: number }; whoB?: { avatarSeed: number }; ratio?: Ratio; look?: 'wide' | 'tall' | 'fit'; class?: string; children?: ComponentChildren }) {
  return (
    <span class={`sh-duo ${props.look ?? 'wide'} ${props.class ?? ''}`} data-theme="dark">
      <span class="sh-half a"><Shot post={props.a} who={props.whoA} ratio={props.ratio} /></span>
      <span class="sh-half b"><Shot post={props.b} who={props.whoB} ratio={props.ratio} /></span>
      {props.children}
    </span>
  )
}
