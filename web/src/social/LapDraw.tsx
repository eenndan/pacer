// Drawing on a lap's paused picture (WEB-238): the comparison's glass and pens (compare/DrawLayer.tsx) over the stage of a lap's page, for a
// comment. Shapes, limits and painter are compare/drawing.ts's. A chunk of its own: the first press on the pencil, or the first drawing.

import type { RefObject } from 'preact'
import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import '../compare/ComparePlayer.css'
import { DrawTools, Glass, type Pen } from '../compare/DrawLayer'
import { HOLD_S, type Drawing, type Shape, readDrawing } from '../compare/drawing'
import { toast } from '../kit/toast'
import type { LapPost } from './contracts'
import type { Cursor } from './lapCursor'
import './lapDraw.css'

const PHONE = matchMedia('(max-width: 767px)')
/** `shown`: to be looked at; null: one is drawn, and `onDone` gets it, or null. */
export default function LapDraw(props: { post: LapPost; video: RefObject<HTMLVideoElement>; cursor: Cursor; shown: Drawing | null; onDone: (d: Drawing | null) => void }) {
  const { post, shown } = props, [pen, setPen] = useState<Pen>({ tool: 'pen', ink: 'a' }), [shapes, set] = useState<Shape[]>([])
  // The picture inside its element: all of it is shown, so there may be bands beside it.
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const v = props.video.current
    if (!v) return
    const look = () => { if (!v.videoWidth || !v.clientWidth) return; const own = v.videoWidth / v.videoHeight, its = v.clientWidth / v.clientHeight, w = Math.min(1, own / its), h = Math.min(1, its / own); setBox({ x: (1 - w) / 2, y: (1 - h) / 2, w, h }) }
    const watch = new ResizeObserver(look)
    look()
    watch.observe(v)
    v.addEventListener('loadedmetadata', look)
    return () => { watch.disconnect(); v.removeEventListener('loadedmetadata', look) }
  }, [])
  useEffect(() => {
    if (shown) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); props.onDone(null) } else if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); set((s) => s.slice(0, -1)) } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [!shown])
  const done = () => {
    const d = readDrawing({ v: 1, at: props.cursor.at, holdS: HOLD_S, layers: [{ postId: post.id, clipS: props.video.current?.currentTime ?? 0, shapes }] })
    if (d) props.onDone(d)
    else toast('That is too much for one drawing. Undo a little.', { bad: true })
  }
  const its = shown ? shown.layers.filter((l) => l.postId === post.id).flatMap((l) => l.shapes) : shapes
  return (
    <div class="cmp ld" data-phone={PHONE.matches || undefined} data-theme="dark">
      <div class={`ld-pic ${shown ? '' : 'making'}`}>{box ? <Glass shapes={its} pen={shown ? null : pen} box={box} name={post.author.name} onShape={(s) => set((all) => [...all, s])} /> : null}</div>
      {shown ? null : <div class="ld-tools"><DrawTools quiet pen={pen} onPen={setPen} count={shapes.length} onUndo={() => set(shapes.slice(0, -1))} onClear={() => set([])} onCancel={() => props.onDone(null)} onSave={done} /></div>}
    </div>
  )
}
