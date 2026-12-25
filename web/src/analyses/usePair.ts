// Two laps ready to be shown together: matched corner by corner, with their videos once those are there.
import { useMemo } from 'preact/hooks'
import type { PlayerSide } from '../compare/ComparePlayer'
import type { CompareAnswer, CompareClip } from '../compare/types'
import { api } from '../social/api'
import { FPS } from '../social/clipSync'
import type { LapPost, Track } from '../social/contracts'
import { atFraction } from '../social/maths'
import { useAsync, useMedia } from '../social/ui'
import { nameOf } from '../compare/names'
import { compared } from './compared'

/** a: the learner's lap; b: the lap it is held against, whose places are everybody's. */
export interface Pair { a: LapPost; b: LapPost; track: Track | undefined; cmp: CompareAnswer; /** b, then a: the player's order. */ sides: readonly [PlayerSide, PlayerSide] }

const NOBODY = { id: '' } as LapPost

/** `of`: the post they are of. `given`: laps that are in no post yet, in the studio's hands (WEB-268). */
export function usePair(aId: string | null, bId: string | null, given?: () => Promise<Omit<Pair, 'sides'>>, of?: string): { pair: Pair | null; error: string | null; retry: () => void } {
  const got = useAsync(async () => {
    if (given) return given()
    if (!aId || !bId) return null
    const [a, b] = await Promise.all([api.post(aId), api.post(bId)])
    return { a, b, ...(await compared(a, b, of)) }
  }, [aId, bId])
  const { data } = got, ma = useMedia(data?.a ?? NOBODY), mb = useMedia(data?.b ?? NOBODY)
  const va = ma.media?.video, vb = mb.media?.video
  const pair = useMemo((): Pair | null => {
    if (!data) return null
    const side = (post: LapPost, slot: 0 | 1): PlayerSide => {
      const { lap, warp } = data.cmp.laps[slot]!, v = post.media?.video
      const clip: CompareClip | null = v ? { id: post.id, name: '', url: v.url, ...(post.media!.posterUrl ? { poster: post.media!.posterUrl } : {}), width: v.width, height: v.height, fps: v.fps ?? FPS, t: warp.map((w) => atFraction(v.t, w)) } : null
      return { name: slot || data.a.author.id !== data.b.author.id ? nameOf(post) : post.mine ? 'Your other lap' : 'Other lap', clip, t: lap.t, speed: lap.speed }
    }
    return { ...data, sides: [side(data.b, 0), side(data.a, 1)] }
  }, [data, va?.url, vb?.url])
  return { pair, error: got.error, retry: got.retry }
}
