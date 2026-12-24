// The still of a sample lap as a picture that fades in once it is there; until then (some 20 ms) its place is dark.

import { useEffect, useState } from 'preact/hooks'
import type { LapPost } from '../social/contracts'
import { POSTER_SIZE, isSample, posterFor, posterNow, type As, type Ratio } from './poster'
import './world.css'

/** The address of a sample lap's still, null until there is one; for a component that takes a picture's address (kit's Media). No post, or one that is not the sample's: null. */
export function usePoster(post: LapPost | null | undefined, ratio: Ratio, as?: As): string | null {
  const p = post && isSample(post) ? post : null, [url, set] = useState(() => p && posterNow(p, ratio, as))
  useEffect(() => {
    let live = true
    set(p && posterNow(p, ratio, as))
    if (p) void posterFor(p, ratio, as).then((u) => { if (live) set(u) })
    return () => { live = false }
  }, [p?.id, ratio])
  return url
}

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
