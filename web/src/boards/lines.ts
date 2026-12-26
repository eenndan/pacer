// A track as art (WEB-217): the line of its record lap, in the heat of its speed; without one, its outline, closed.
import { useEffect, useState } from 'preact/hooks'
import type { ArtLine } from '../kit/TrackArt'
import type { LapPost, Track, TrackPage } from '../social/contracts'
import { artOf } from './pages'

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

const known = new Map<string, { at: number; line: Promise<ArtLine | undefined> }>(), FRESH_MS = 60_000, MOST = 400
let together: { ids: string[]; all: Promise<Record<string, ArtLine>> } | null = null
/** What the cards of a page ask for in one moment is one question. */
function artAt(id: string): Promise<ArtLine | undefined> {
  const had = known.get(id)
  if (had && Date.now() - had.at < FRESH_MS) return had.line
  if (!together) { const ids: string[] = []; together = { ids, all: new Promise((go) => setTimeout(go)).then(() => { together = null; return artOf(ids) }) } }
  together.ids.push(id)
  const line = together.all.then((all) => all[id])
  known.delete(id)
  known.set(id, { at: Date.now(), line })
  if (known.size > MOST) known.delete(known.keys().next().value!)
  line.catch(() => known.delete(id))
  return line
}
/** The art of these tracks, by id: null while it is asked for. */
export function useArt(tracks: readonly (string | null | undefined)[]): Map<string, ArtLine> | null {
  const [m, set] = useState<Map<string, ArtLine> | null>(null), ids = [...new Set(tracks.filter((x): x is string => !!x))]
  useEffect(() => {
    let on = true
    if (ids.length) Promise.all(ids.map(async (id) => [id, await artAt(id)] as const)).then((all) => on && set(new Map(all.flatMap(([id, l]) => (l ? [[id, l] as const] : [])))), () => on && set(new Map()))
    return () => { on = false }
  }, [ids.join('\n')])
  return m
}
