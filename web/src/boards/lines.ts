// A track as art (WEB-217): the line of its record lap, in the heat of its speed; without one, its outline, closed.
import { useEffect, useState } from 'preact/hooks'
import type { ArtLine } from '../kit/TrackArt'
import { api } from '../social/api'
import type { LapPost, Track, TrackPage } from '../social/contracts'

/** One object a track, so that its art is drawn once. */
const closed = new WeakMap<Track['outline'], ArtLine>()
export function outlineArt(t: Pick<Track, 'outline'>): ArtLine {
  let l = closed.get(t.outline)
  if (!l) closed.set(t.outline, (l = { x: [...t.outline, t.outline[0]!].map((p) => p[0]), y: [...t.outline, t.outline[0]!].map((p) => p[1]) }))
  return l
}
/** A lap that is kept in this browser is listed without its trace. */
export const lapArt = (p: LapPost | null | undefined): ArtLine | null => ((p as Partial<LapPost> | null | undefined)?.trace?.x.length ? p!.trace : null)
export const pageArt = (p: TrackPage): ArtLine => lapArt(p.record) ?? outlineArt(p.track)

let asked: Promise<Map<string, ArtLine>> | null = null, at = 0
const FRESH_MS = 60_000
/** Every track's art, by id: null while it is asked for. */
export function useArt(): Map<string, ArtLine> | null {
  const [m, set] = useState<Map<string, ArtLine> | null>(null)
  useEffect(() => {
    let on = true
    if (!asked || Date.now() - at > FRESH_MS) { at = Date.now(); asked = api.trackPages().then((all) => new Map(all.map((p) => [p.track.id, pageArt(p)]))); asked.catch(() => (asked = null)) }
    asked.then((x) => on && set(x), () => on && set(new Map()))
    return () => { on = false }
  }, [])
  return m
}
