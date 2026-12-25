// Two laps' videos on the lap page (WEB-105), since WEB-206 the comparison's own player (compare/ComparePlayer.tsx): this lap's in
// real time, the other's locked to the same place on the track. The map and the trace under it carry the same cursor.

import { lapLevel, ownLevel } from '../compare/level'
import { composeHref } from '../analyses/compose'
import { useEffect, useMemo, type MutableRef } from 'preact/hooks'
import ComparePlayer, { type Mark, type PlayerSide } from '../compare/ComparePlayer'
import type { CompareClip, CompareEngine } from '../compare/types'
import { api } from './api'
import { FPS, type Clip, type Stretch } from './clipSync'
import type { LapPost, LapTrace } from './contracts'
import type { Corner } from './learn'
import { Waiting } from './LapVideo'
import { warped } from './maths'
import type { Ref } from './refs'
import { to } from './routes'
import { usePoster } from '../world/WorldPoster'
import { Failed, useAsync, useMedia } from './ui'
import './SideBySide.css'

/** `warp`: where the page's lap has its samples on this one, once the two are matched by corner (WEB-205). */
const clipOf = (post: LapPost, name: string, first: string | null, warp?: number[]): CompareClip | null => {
  const v = post.media?.video
  return v ? { id: post.id, name, url: v.url, poster: post.media!.posterUrl ?? first ?? undefined, width: v.width, height: v.height, fps: v.fps ?? FPS, t: warp ? warped(v.t, warp) : v.t } : null
}
/** One lap for the player. */
function useSide(post: LapPost, trace: LapTrace, name: string, fraction: number | null, warp?: number[]): PlayerSide {
  const url = post.media?.video?.url, first = usePoster(post.media?.posterUrl ? null : post, '16:9', 'start')
  return useMemo(() => ({ name, clip: clipOf(post, name, first, warp), t: trace.t, speed: trace.speed, empty: url || !post.media ? undefined : <Waiting post={post} fraction={fraction} /> }), [post, trace, warp, name, url, first, fraction, post.media?.state, post.media?.posterUrl])
}

export default function SideBySide(props: { post: LapPost; fraction: number | null; vs: Ref; vsName: string; at: number | null; onAt: (f: number) => void; sync: MutableRef<Clip | null>; stretch?: Stretch; corners?: readonly Corner[]; onClose: () => void }) {
  const theirs = useAsync(() => api.post(props.vs.id), [props.vs.id])
  return (
    <section class="soc-video soc-pair" aria-label="Two laps side by side">
      {theirs.error ? <Failed line={theirs.error} retry={props.onClose} label="One video" /> : theirs.data ? <Two {...props} other={theirs.data} /> : <div class="soc-screen soc-wait" aria-busy="true" />}
    </section>
  )
}

function Two(props: Parameters<typeof SideBySide>[0] & { other: LapPost }) {
  const { post, other, corners } = props, their = useMedia(other)
  const name = props.vsName === 'Record' ? other.author.name : props.vsName
  const a = useSide(post, post.trace, post.author.name, props.fraction), b = useSide(other, props.vs.trace, name, their.fraction, props.vs.warp)
  const marks = useMemo((): Mark[] => (corners ?? []).map((c) => ({ name: `C${c.n}`, at: c.apex, from: c.enter, to: c.exit })), [corners])
  // The page's cursor is tied to whatever stands here, one video or two.
  const sync = props.sync as MutableRef<CompareEngine | null>
  useEffect(() => () => { sync.current = null }, [])
  return (
    <ComparePlayer a={a} b={b} at={props.at ?? 0} onPlace={props.onAt} sync={sync} window={props.stretch} marks={props.stretch ? undefined : marks} level={(post.author.id === other.author.id ? ownLevel : lapLevel)(post, other)}
      actions={<><a class="cmp-t" href={composeHref(props.post.lapTimeS < props.vs.lapTimeS ? { a: props.vs.id, b: props.post.id } : { a: props.post.id, b: props.vs.id })}>Post comparison</a><a class="cmp-t" href={to.lap(props.vs.id)}>Open {name === 'Your lap' ? 'your lap' : `${name}'s lap`}</a><button type="button" class="cmp-t soc-pair-off" onClick={props.onClose}>One video</button></>} />
  )
}
