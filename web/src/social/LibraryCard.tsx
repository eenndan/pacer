// A recording as a poster (WEB-218): its best lap's line under floodlights, the time large, the track; what the library, the way to post and
// every picker of one's own recordings draw.

import { LANG } from '../kit/lang'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { Icon } from '../kit/Icon'
import { type SessionRecord, nameOf, trackAt, unsure } from '../store/sessions'
import { known } from './libraryWork'
import './libraryCard.css'

const lines = new WeakMap<object, { x: number[]; y: number[]; speed?: number[] }>()
/** Its best lap's line, if this browser has read it. */
export function artOf(r: SessionRecord): { x: number[]; y: number[]; speed?: number[] } | null {
  const shape = known(r) ? r.lib!.shape : null
  if (!shape) return null
  let l = lines.get(shape)
  if (!l) {
    const o = r.lib!.heat
    lines.set(shape, (l = o ? { x: o.x, y: o.y, speed: o.v } : { x: [...shape.outline, shape.outline[0]!].map((p) => p[0]), y: [...shape.outline, shape.outline[0]!].map((p) => p[1]) }))
  }
  return l
}

export function Poster({ rec, foot = 0.34, titled }: { rec: SessionRecord; foot?: number; /** Its name stands under it. */ titled?: boolean }) {
  const art = artOf(rec)
  return (
    <span class="lib-art" data-theme="dark">
      {art ? <TrackArt line={art} foot={foot} /> : <span class="lib-noart"><Icon name="flag-checkered" size={32} /></span>}
      <span class="lib-over"><LapTime s={rec.fastestS} size="m" class={unsure(rec) ? 'prov' : ''} /><span>{titled ? trackAt(rec) ?? 'My track' : [trackAt(rec), rec.wall ? new Date(rec.wall).toLocaleString(LANG, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : nameOf(rec), rec.driver].filter(Boolean).join(' · ')}</span></span>
    </span>
  )
}
