// A track as a picture (WEB-259): from the air, else a lap driven there, else its line under the lights. The line alone made ten tracks one.
import { type ArtLine, TrackArt } from '../kit/TrackArt'
import type { LapPost, Track } from '../social/contracts'
import { type Ratio, isSample } from '../world/poster'
import { usePoster, useTrackPoster } from '../world/WorldPoster'
import './trackPic.css'

export function TrackPic(props: { track: Pick<Track, 'id' | 'name' | 'lengthM'>; lap?: LapPost | null; line: ArtLine | null; ratio?: Ratio; foot?: number; run?: boolean; /** The line too, small, in the corner. */ mini?: boolean }) {
  const { line, ratio = '16:9' } = props, air = useTrackPoster(props.track, ratio), lap = usePoster(air === null ? props.lap : null, ratio), url = air ?? lap
  // A lap of one's own has no drawn picture: the line, not an empty box (WEB-297).
  if (air === null && !lap && !(props.lap && isSample(props.lap))) return line ? <TrackArt line={line} foot={props.foot} run={props.run} /> : null
  return (
    <span class="trk-pic">
      <img class={url ? 'on' : ''} src={url ?? undefined} alt="" decoding="async" draggable={false} />
      {props.mini && line ? <span class="trk-mini"><TrackArt line={line} bare run={props.run} /></span> : null}
    </span>
  )
}
