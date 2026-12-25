// Both pictures at the place under the pointer (WEB-255), over the time bar, while the large ones stay where they are. Two small <video>s of their own,
// in the page only while the bar is pointed at; they are sent to one place at a time, the last one asked for. A finger has the large pictures: they
// follow it. What moves is written straight into the page.
import { useEffect, useLayoutEffect, useRef, type MutableRef } from 'preact/hooks'
import { REST_MS, keyNear } from '../social/clipSync'
import { atFraction } from '../social/maths'
import { useFilm } from '../video/reels'
import type { CompareClip } from './types'
import './Thumbs.css'

export type Peek = (f: number, share: number, said: string, is: string) => void

function One(props: { clip: CompareClip; on: MutableRef<(f: number) => void>; ink: string }) {
  const { clip } = props, one = useRef<HTMLVideoElement>(null), two = useRef<HTMLVideoElement>(null), src = useFilm(clip.url, one)
  useLayoutEffect(() => {
    const all = [one.current, two.current].flatMap((v) => v ?? []), off = new AbortController()
    let want: number | null = null, rest: ReturnType<typeof setTimeout> | undefined, moving = false
    const go = () => {
      if (want === null) return
      const i = clip.next && want >= clip.next.at ? 1 : 0, v = all[i]
      if (!v || v.seeking || v.readyState < 1) return
      const t = want - (i ? clip.next!.at : 0)
      want = null
      // While the pointer moves, the key frame nearest: these two are decoded beside the large ones.
      v.currentTime = (keyNear(t, v.currentTime, moving ? clip.keyS : undefined, v.duration) ?? t) + 0.001
      all.forEach((x, k) => x.classList.toggle('off', k !== i))
    }
    for (const v of all) for (const e of ['seeked', 'loadedmetadata']) v.addEventListener(e, () => requestAnimationFrame(go), { signal: off.signal })
    props.on.current = (f) => { const t = want = atFraction(clip.t, f); moving = true; clearTimeout(rest); rest = setTimeout(() => { moving = false; want = t; go() }, REST_MS); go() }
    return () => { off.abort(); clearTimeout(rest); props.on.current = () => {}; for (const v of all) { v.removeAttribute('src'); v.load() } }
  }, [])
  const film = (el: MutableRef<HTMLVideoElement | null>, url: string | undefined) => <video ref={el} src={url} muted playsInline preload="auto" disableRemotePlayback disablePictureInPicture tabIndex={-1} />
  return <span class="cmp-thumb" data-ink={props.ink}>{film(one, src)}{clip.next ? film(two, clip.next.url) : null}</span>
}

export function Thumbs(props: { a: CompareClip | null; b: CompareClip | null; api: MutableRef<Peek | null> }) {
  const { a, b } = props, box = useRef<HTMLDivElement>(null), onA = useRef<(f: number) => void>(() => {}), onB = useRef<(f: number) => void>(() => {}), said = useRef<HTMLElement>(null)
  useEffect(() => {
    props.api.current = (f, share, text, is) => {
      const e = box.current!, half = e.offsetWidth / 2, room = e.offsetParent?.clientWidth ?? 0
      e.style.setProperty('--x', `${Math.min(Math.max(share * room, half), Math.max(half, room - half))}px`)
      e.dataset.on = '1'
      said.current!.textContent = text
      said.current!.dataset.is = is
      onA.current(f)
      onB.current(f)
    }
    return () => { props.api.current = null }
  }, [])
  return <div ref={box} class="cmp-thumbs" aria-hidden="true"><div>{a ? <One clip={a} on={onA} ink="a" /> : null}{b ? <One clip={b} on={onB} ink="b" /> : null}</div><b ref={said} /></div>
}
