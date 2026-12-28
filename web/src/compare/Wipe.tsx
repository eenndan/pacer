// The wipe's seam (WEB-206): a slider over the two pictures. Its moves write one custom property; nothing renders.
import { useRef } from 'preact/hooks'
import { clamp } from './cssCompositor'
import './Wipe.css'

export default function Wipe(props: { axis: 'x' | 'y'; at: () => number; onAt: (v: number) => void; names: readonly [string, string] }) {
  const { axis } = props, el = useRef<HTMLDivElement>(null)
  const put = (v: number) => {
    const to = clamp(v, 0, 1)
    props.onAt(to)
    el.current!.setAttribute('aria-valuenow', String(Math.round(to * 100)))
  }
  const from = (e: PointerEvent) => {
    const r = el.current!.parentElement!.getBoundingClientRect()
    put(axis === 'x' ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height)
  }
  const key = (e: KeyboardEvent) => {
    const by = e.shiftKey ? 0.1 : 0.02, to = { ArrowLeft: props.at() - by, ArrowUp: props.at() - by, ArrowRight: props.at() + by, ArrowDown: props.at() + by, Home: 0, End: 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    e.stopPropagation()
    put(to)
  }
  return (
    <div ref={el} class="cmp-wiper" role="slider" tabIndex={0} aria-label={`Seam: ${props.names[0]} before it, ${props.names[1]} after`} aria-orientation={axis === 'x' ? 'horizontal' : 'vertical'}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(props.at() * 100)} onKeyDown={key} onDblClick={() => put(0.5)}
      onPointerDown={(e) => { if (e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) from(e) }}>
      <i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 7l-5 5 5 5M15 7l5 5-5 5" /></svg></i>
    </div>
  )
}
