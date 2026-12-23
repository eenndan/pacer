// The corner table's place (WEB-107): the room it will take, until its chunk and the two laps are in.

import { useEffect, useState } from 'preact/hooks'
import type { LapPost, Track } from './contracts'
import type { Corner } from './learn'
import type { Ref } from './refs'
import { Failed } from './ui'

/** `mine`: `vs` is a lap of the user's own; `film`: there is a video to play the corner in;
 *  `other`: whose lap `vs` is, where it is neither the record nor one's own (WEB-112). */
export interface CornersProps {
  post: LapPost; outline: Track['outline']; vs: Ref | null; mine: boolean; isMine: boolean; other?: string; film: boolean; at: number | null
  onCorners: (c: Corner[]) => void; onGo: (c: Corner) => void; onComment?: (c: Corner) => void
}
type View = typeof import('./Corners').default

export function CornersLater(props: CornersProps) {
  const [V, set] = useState<View | null>(null)
  const [error, say] = useState(false)
  useEffect(() => { import('./Corners').then((m) => set(() => m.default), (e) => { console.error(e); say(true) }) }, [])
  if (V) return <V {...props} />
  return props.vs ? <section class="soc-panel soc-corners" aria-label="Where the time goes" aria-busy={!error}>{error ? <Failed line="The corners didn't load — check the connection and open the lap again." /> : null}</section> : null
}

/** Brings what a corner is shown in (the video, or else the trace) into the window, where it is out of it. */
export function showStage(from: Element | null): void {
  const el = from?.querySelector('.soc-video, .soc-lap-chart'), r = el?.getBoundingClientRect()
  if (!r || (r.top + r.height / 2 > 52 && r.top + r.height / 2 < innerHeight)) return
  el!.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
