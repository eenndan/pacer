// The still of a sample lap as a picture that fades in once it is there; until then (some 20 ms) its place is dark.

import { useEffect, useState } from 'preact/hooks'
import type { LapPost } from '../social/contracts'
import { POSTER_SIZE, posterFor, posterNow, type Ratio } from './poster'
import './world.css'

export function WorldPoster(props: { post: LapPost; ratio: Ratio; alt?: string; class?: string; onNone?: () => void }) {
  const { post, ratio } = props, [url, set] = useState(() => posterNow(post, ratio)), [w, h] = POSTER_SIZE[ratio]
  useEffect(() => {
    let live = true
    set(posterNow(post, ratio))
    posterFor(post, ratio).then((u) => { if (!live) return; if (u) set(u); else props.onNone?.() })
    return () => { live = false }
  }, [post.id, ratio])
  return <img class={`world-poster${url ? ' on' : ''} ${props.class ?? ''}`} src={url ?? undefined} width={w} height={h} alt={props.alt ?? ''} decoding="async" draggable={false} />
}
