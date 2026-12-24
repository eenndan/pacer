// Two laps ready to be shown together: matched corner by corner, with their videos once those are there.
import { useMemo } from 'preact/hooks'
import type { PlayerSide } from '../compare/ComparePlayer'
import { askCompare } from '../compare/ask'
import type { CompareAnswer, CompareClip } from '../compare/types'
import { api } from '../social/api'
import { FPS } from '../social/clipSync'
import type { LapPost, Track } from '../social/contracts'
import { atFraction } from '../social/maths'
import { preparing, useAsync, useMedia } from '../social/ui'
import { h } from 'preact'

/** a: the learner's lap; b: the lap it is held against, whose places are everybody's. */
export interface Pair { a: LapPost; b: LapPost; track: Track | undefined; cmp: CompareAnswer; /** b, then a: the player's order. */ sides: readonly [PlayerSide, PlayerSide] }

let tracks: Promise<Track[]> | null = null
export async function trackOf(id: string): Promise<Track | undefined> {
  const found = (await (tracks ??= api.tracks())).find((t) => t.id === id)
  if (!found) tracks = null   // one added since
  return found
}
export async function compared(a: Pick<LapPost, 'id' | 'track'>, b: Pick<LapPost, 'id'>): Promise<{ track: Track | undefined; cmp: CompareAnswer }> {
  const [la, lb, track] = await Promise.all([api.telemetry(a.id), api.telemetry(b.id), trackOf(a.track.id)])
  return { track, cmp: await askCompare({ laps: [lb, la], ref: 0, outline: track?.outline ?? [] }) }
}
const NOBODY = { id: '' } as LapPost

export function usePair(aId: string | null, bId: string | null): { pair: Pair | null; error: string | null; retry: () => void } {
  const got = useAsync(async () => {
    if (!aId || !bId) return null
    const [a, b] = await Promise.all([api.post(aId), api.post(bId)])
    return { a, b, ...(await compared(a, b)) }
  }, [aId, bId])
  const { data } = got, ma = useMedia(data?.a ?? NOBODY), mb = useMedia(data?.b ?? NOBODY)
  const va = ma.media?.video, vb = mb.media?.video, fa = ma.fraction, fb = mb.fraction
  const pair = useMemo((): Pair | null => {
    if (!data) return null
    const side = (post: LapPost, slot: 0 | 1, f: number | null): PlayerSide => {
      const { lap, warp } = data.cmp.laps[slot]!, v = post.media?.video
      const clip: CompareClip | null = v ? { id: post.id, name: '', url: v.url, ...(post.media!.posterUrl ? { poster: post.media!.posterUrl } : {}), width: v.width, height: v.height, fps: v.fps ?? FPS, t: warp.map((w) => atFraction(v.t, w)) } : null
      return { name: post.author.name, clip, t: lap.t, speed: lap.speed, ...(post.media?.state === 'preparing' ? { empty: h('span', { class: 'k-meta' }, preparing(f)) } : {}) }
    }
    return { ...data, sides: [side(data.b, 0, fb), side(data.a, 1, fa)] }
  }, [data, va?.url, vb?.url, va || !data?.a.media ? 0 : fa, vb || !data?.b.media ? 0 : fb])
  return { pair, error: got.error, retry: got.retry }
}
