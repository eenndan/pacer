// What is said and dropped along a lap, live (WEB-219). Every part of a page asks here, so that a comment written in the sheet is on the player at once.
import { slotLevel } from '../compare/level'
import { useEffect, useState } from 'preact/hooks'
import { PLACES, gistAt, placeReactions } from '../community/api/places'
import type { PlaceReaction } from '../community/types'
import { type Live, useLive } from '../community/use'
import { api } from '../social/api'
import { askCorners } from '../social/askCorners'
import type { Comment, LapPost } from '../social/contracts'
import type { Corner } from '../social/learn'
import { atFraction } from '../social/maths'
import { LEVEL_S } from '../compare/types'
import { askCompare } from '../compare/ask'

/** Of very many those the lap shows (`gistAt`). */
export const useThread = (postId: string): Live<Comment[]> => useLive(async () => (await gistAt(postId)).items, [postId], PLACES)
export const useReactions = (postId: string): Live<PlaceReaction[]> => useLive(() => placeReactions(postId), [postId], PLACES)

const NONE: Corner[] = []
/** The lap's corners: the page's own, or asked for once they are needed. */
export function useCorners(post: Pick<LapPost, 'id' | 'track'>, given?: readonly Corner[]): readonly Corner[] {
  const [got, set] = useState<{ id: string; list: Corner[] } | null>(null), ask = given === undefined
  useEffect(() => {
    if (!ask) return
    let on = true
    Promise.all([api.telemetry(post.id), api.track(post.track.id)]).then(([a, t]) => askCorners({ a, b: null, outline: t.track.outline })).then(({ corners }) => { if (on) set({ id: post.id, list: corners }) }, () => {})
    return () => void (on = false)
  }, [post.id, ask])
  return given ?? (got?.id === post.id ? got.list : NONE)
}

export interface Beside { name: string; /** This lap minus the other at a place, or over a stretch, s; minus: this one is quicker. */ delta: (f: number, to?: number) => number; /** Under this many seconds the two laps are level. */ levelS: number }
/** The lap a comment compares with: its driver, and Δ at places of `post`, matched by corner. Null until known, or gone. */
export function useBeside(post: Pick<LapPost, 'id' | 'track'>, vs: string | null | undefined): Beside | null {
  const [got, set] = useState<{ key: string; is: Beside } | null>(null), key = `${post.id} ${vs}`
  useEffect(() => {
    if (!vs || vs === post.id) return
    let on = true
    Promise.all([api.post(vs), api.telemetry(post.id), api.telemetry(vs), api.track(post.track.id)]).then(async ([other, a, b, t]) => {
      if (other.track.id !== post.track.id) return
      const { laps: [x, y], asks } = await askCompare({ laps: [a, b], ref: 0, outline: t.track.outline })
      const at = (f: number) => atFraction(x!.lap.t, f) - atFraction(y!.lap.t, f)
      if (on) set({ key, is: { name: other.author.name, delta: (f, to) => (to === undefined ? at(f) : at(to) - at(f)), levelS: slotLevel({ asks }) } })
    }).catch(() => {})
    return () => void (on = false)
  }, [key])
  return got?.key === key ? got.is : null
}
/** Δ in words of a chip, at a place or over a stretch: under what GPS can tell apart it is level. */
export const deltaWords = (b: Beside, f: number, to?: number): string => deltaSaid(b.delta(f, to), to === undefined ? b.levelS : LEVEL_S)
const deltaSaid = (s: number, level: number): string => (Math.abs(s) < level ? 'level' : `${s < 0 ? '−' : '+'}${Math.abs(s).toFixed(2)} s`)
