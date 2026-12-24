// The corner table's place (WEB-107): the room it will take, until its chunk and the two laps are in.

import { useEffect, useState } from 'preact/hooks'
import { metres } from '../app/format'
import type { Aligned } from '../compare/types'
import type { LapPost, LapTelemetry, Track } from './contracts'
import type { Corner } from './learn'
import type { Ref } from './refs'
import { Failed } from './ui'

export interface Laid { of: string; b: Aligned }
/** `mine`: `vs` is a lap of the user's own; `film`: there is a video to play the corner in;
 *  `other`: whose lap `vs` is, where it is neither the record nor one's own (WEB-112); `both`: the two laps themselves,
 *  where neither was shared (WEB-127). */
export interface CornersProps {
  post: Pick<LapPost, 'id'>; outline: Track['outline']; vs: Pick<Ref, 'id'> | null; mine: boolean; isMine: boolean; other?: string; both?: [LapTelemetry, LapTelemetry]; film: boolean; at: number | null
  /** `b`: the other lap laid on this one, `of` its id. */
  onCorners: (c: Corner[], b: Laid | null) => void; onGo: (c: Corner) => void; onComment?: (c: Corner) => void
}
type View = typeof import('./Corners').default

export function CornersLater(props: CornersProps) {
  const [V, set] = useState<View | null>(null)
  const [error, say] = useState(false)
  useEffect(() => { import('./Corners').then((m) => set(() => m.default), (e) => { console.error(e); say(true) }) }, [])
  if (V) return <V {...props} />
  return props.vs ? <section class="soc-panel soc-corners" aria-label="Where the time goes" aria-busy={!error}>{error ? <Failed line="The corners didn't load — check the connection and open the lap again." /> : null}</section> : null
}

/** On the way into a corner is at it: as far ahead as the analysis looks for its braking. */
const LEAD_M = 30
/** The corner a place on the lap belongs to. */
export const cornerAt = (corners: readonly Corner[], f: number, lengthM: number): Corner | undefined =>
  corners.find((k) => k.enter <= f && f <= k.exit) ?? corners.find((k) => k.enter - LEAD_M / lengthM <= f && f < k.enter)
/** A place on the lap in words: "C4 · 412 m", or the distance alone. */
export function placeName(corners: readonly Corner[], f: number, lengthM: number): string {
  const c = cornerAt(corners, f, lengthM)
  return `${c ? `C${c.n} · ` : ''}${metres(f * lengthM)}`
}

/** Brings what a corner is shown in (the video, or else the trace) into the window, where it is out of it. */
export function showStage(from: Element | null): void {
  const el = from?.querySelector('.soc-video, .soc-lap-chart'), r = el?.getBoundingClientRect()
  if (!r || (r.top + r.height / 2 > 52 && r.top + r.height / 2 < innerHeight)) return
  el!.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
