// A drawing as a small picture (WEB-238): the frame it was drawn on, out of the lap's own video, with the shapes over it. Nothing of the
// picture is kept with the comment, only the shapes. Without a video here: the shapes alone.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { Drawing } from '../compare/drawing'
import { describe, paintShapes } from '../compare/ink'
import type { LapPost } from '../social/contracts'
import { useMedia } from '../social/ui'
import { pictured } from '../video/pictured'
import { useFilm } from '../video/reels'
import './drawnPicture.css'

const W = 176
/** Frames already taken, the newest last. */
const frames = new Map<string, HTMLCanvasElement>(), MOST = 24
const keyOf = (post: LapPost, s: number) => `${post.id}|${s.toFixed(3)}`

export default function DrawnPicture(props: { post: LapPost; drawing: Drawing }) {
  const { post, drawing } = props, layer = drawing.layers.find((l) => l.postId === post.id), shapes = layer?.shapes ?? [], key = keyOf(post, layer?.clipS ?? 0)
  const el = useRef<HTMLCanvasElement>(null), [frame, set] = useState(() => frames.get(key) ?? null), [near, come] = useState(false), { media } = useMedia(post), url = media?.video?.url
  useEffect(() => {
    if (near) return
    const w = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) come(true) }, { rootMargin: '200px' })
    w.observe(el.current!)
    return () => w.disconnect()
  }, [near])
  useEffect(() => {
    const c = el.current!, k = Math.min(3, devicePixelRatio || 1), ratio = frame ? frame.height / frame.width : 9 / 16, w = W * Math.min(1, 1.1 / ratio)
    c.width = Math.round(w * k)
    c.height = Math.round(w * ratio * k)
    c.style.setProperty('--ar', String(1 / ratio))
    const g = c.getContext('2d')!, css = getComputedStyle(c)
    g.fillStyle = '#16161a'
    g.fillRect(0, 0, c.width, c.height)
    if (frame) g.drawImage(frame, 0, 0, c.width, c.height)
    paintShapes(g, shapes, c.width, c.height, { a: css.getPropertyValue('--dp-a'), b: css.getPropertyValue('--dp-b'), white: '#fff' })
  }, [frame, drawing])
  return <><canvas class="dp" ref={el} role="img" aria-label={`Drawn: ${describe(shapes)}`} />{near && url && layer && !frame ? <Taken url={url} s={layer.clipS} onFrame={(f) => {
    frames.set(key, f)
    if (frames.size > MOST) frames.delete(frames.keys().next().value!)
    set(f)
  }} /> : null}</>
}

/** A <video> nobody sees, gone as soon as it has given its frame. */
export function Taken(props: { url: string; s: number; /** The frame's width, px. */ w?: number; onFrame: (f: HTMLCanvasElement) => void }) {
  const el = useRef<HTMLVideoElement>(null), src = useFilm(props.url, el)
  useEffect(() => {
    const v = el.current!, off = new AbortController()
    let there = false
    const take = () => {
      if (!there || v.readyState < 2 || !v.videoWidth || !can()) return
      const c = document.createElement('canvas')
      c.width = props.w ?? 2 * W
      c.height = Math.round((c.width * v.videoHeight) / v.videoWidth)
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
      props.onFrame(c)
    }
    const can = pictured(v, take), go = () => { v.currentTime = Math.min(props.s, Math.max(0, v.duration - 0.05)) }
    v.addEventListener('loadedmetadata', go, { signal: off.signal })
    for (const type of ['seeked', 'loadeddata', 'canplay']) v.addEventListener(type, () => { if (type === 'seeked') there = true; take() }, { signal: off.signal })
    if (v.readyState >= 1) go()
    return () => { off.abort(); v.removeAttribute('src'); v.load() }
  }, [])
  return <video ref={el} src={src} class="dp-film" muted playsInline preload="auto" disableRemotePlayback aria-hidden="true" tabIndex={-1} />
}
