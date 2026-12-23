// The comments pinned to places on a lap, in "Open in analysis" (WEB-109): a ring at each on the map and on the
// chart's floor, laid over the analysis app's own canvases, which know nothing of them; and the comments themselves,
// to read and to go by. They are written on the lap's page. Its own chunk, fetched only for a lap that has some.

import { useEffect, useState, type MutableRef } from 'preact/hooks'
import type { TrackMapView } from '../app/trackMapView'
import { placeName } from './CornersLater'
import type { Comment } from './contracts'
import { M } from './draw'
import type { Corner } from './learn'
import { atFraction } from './maths'
import './pins.css'
import { to } from './routes'
import { Avatar, Edited, Words, day, plural } from './ui'

/** `x`, `y`: the lap's line as the map has it. */
export function OnMap(props: { view: MutableRef<TrackMapView | null>; x: Float64Array; y: Float64Array; n: number; places: number[] }) {
  const { view, x, y, n, places } = props
  const [at, set] = useState<[number, number][]>([])
  useEffect(() => {
    const v = view.current
    if (!v) return
    const lap = (a: Float64Array) => Array.from(a.subarray(0, n)), xs = lap(x), ys = lap(y)
    const put = () => set(places.map((f) => v.toPx(atFraction(xs, f), atFraction(ys, f))))
    put()
    v.onFit = put   // the map's own word that its scale has changed
    return () => { v.onFit = null }
  }, [x, places])
  return <>{at.map(([px, py], i) => <i key={i} class="soc-ring" style={{ left: `${px}px`, top: `${py}px` }} aria-hidden="true" />)}</>
}

/** `share`: how much of the chart's width the lap takes (a longer one beside it sets the axis). */
export const OnChart = (props: { places: number[]; share: number }) => (
  <>{props.places.map((f, i) => <i key={i} class="soc-ring" style={{ left: `calc(${M.l}px + ${f * props.share} * (100% - ${M.l + M.r}px))`, top: `calc(100% - ${M.b}px)` }} aria-hidden="true" />)}</>
)

export function PinList(props: { id: string; pins: Comment[]; corners: readonly Corner[]; lengthM: number; onGo: (f: number) => void }) {
  const { pins, corners, lengthM } = props
  return (
    <section class="soc-panel" aria-labelledby="soc-pins">
      <h2 id="soc-pins">{plural(pins.length, 'comment')} on a place</h2>
      <ul class="soc-comments">
        {pins.map((c) => {
          const place = placeName(corners, c.atM! / lengthM, lengthM)
          return (
            <li key={c.id}>
              <Avatar user={c.author} />
              <div>
                <a href={to.user(c.author.handle)}><b>{c.author.name}</b></a> <time class="note" dateTime={new Date(c.createdAt).toISOString()}>{day(c.createdAt)}</time><Edited at={c.editedAt} />{c.sample ? <> <span class="soc-tag">Sample</span></> : null}
                <p class="at" onClick={() => props.onGo(c.atM! / lengthM)}><button type="button" class="soc-pin" aria-label={`Go to ${place}`}>{place}</button> <Words {...c} /></p>
              </div>
            </li>
          )
        })}
      </ul>
      <p class="note">Answer on <a href={to.lap(props.id)}>the lap's page</a>.</p>
    </section>
  )
}
