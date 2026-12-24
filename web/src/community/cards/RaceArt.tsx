// Two laps on one track, started together (WEB-213): each a light with its tail, in its driver's colour, so the gap is seen growing. Real
// positions at real times, eight times as fast. With reduced motion: as they stood when the quicker one crossed the line.
import { useLayoutEffect, useRef } from 'preact/hooks'
import type { LapTrace } from '../../social/contracts'
import { colours, reducedMotion } from '../../kit/theme'

const FAST = 8, TAIL_S = 2.6, REST_S = 7
export function RaceArt(props: { a: LapTrace; b: LapTrace; turn?: number; foot?: number; label: string; /** Stands still. */ paused?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), stop = useRef(props.paused)
  stop.current = props.paused
  useLayoutEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!, { a, b } = props, ink = colours('dark'), rad = ((props.turn ?? 0) * Math.PI) / 180, ca = Math.cos(rad), sa = Math.sin(rad)
    const turned = (l: LapTrace) => l.x.map((x, i) => [x * ca - l.y[i]! * sa, -(x * sa + l.y[i]! * ca)] as const)
    const A = turned(a), B = turned(b), xs = A.map((p) => p[0]), ys = A.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    let w = 0, h = 0, k = 1, raf = 0, t0 = 0, held = 0
    const still = reducedMotion(), endA = a.t[a.t.length - 1]!, endB = b.t[b.t.length - 1]!, end = Math.max(endA, endB)
    const at = ([x, y]: readonly [number, number]): [number, number] => [w / 2 + k * (x - (x0 + x1) / 2), (h * (1 - (props.foot ?? 0))) / 2 + k * (y - (y0 + y1) / 2)]
    const place = (l: LapTrace, P: readonly (readonly [number, number])[], t: number): [number, number] => {
      let i = 0, z = l.t.length - 1
      while (z - i > 1) { const m = (i + z) >> 1; if (l.t[m]! <= t) i = m; else z = m }
      const f = Math.max(0, Math.min(1, (t - l.t[i]!) / (l.t[z]! - l.t[i]! || 1)))
      return at([P[i]![0] + (P[z]![0] - P[i]![0]) * f, P[i]![1] + (P[z]![1] - P[i]![1]) * f])
    }
    const paint = (t: number) => {
      const dpr = Math.min(3, devicePixelRatio || 1), line = Math.max(3, Math.min(w, h) / 90)
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.fillStyle = '#0b0b0d'
      g.fillRect(0, 0, w, h)
      for (const [x, y, stop] of [[0.2, 0.15, ink.me], [0.85, 0.5, ink.rival]] as const) {
        const r = g.createRadialGradient(w * x, h * y, 0, w * x, h * y, Math.max(w, h) * 0.75)
        r.addColorStop(0, `${stop}26`)
        r.addColorStop(1, `${stop}00`)
        g.fillStyle = r
        g.fillRect(0, 0, w, h)
      }
      g.lineCap = g.lineJoin = 'round'
      g.beginPath()
      A.forEach((p, i) => { const [x, y] = at(p); i ? g.lineTo(x, y) : g.moveTo(x, y) })
      g.strokeStyle = '#ffffff12'
      g.lineWidth = line * 4.4
      g.stroke()
      g.strokeStyle = '#ffffff4d'
      g.lineWidth = line * 0.6
      g.stroke()
      for (const [l, P, colour, stop] of [[b, B, ink.rival, endB], [a, A, ink.me, endA]] as const) {
        const to = Math.min(t, stop), n = 22
        for (let i = 0; i < n; i++) {
          const from = to - TAIL_S * (1 - i / n)
          if (from < 0) continue
          const [x, y] = place(l, P, from), [u, v] = place(l, P, to - TAIL_S * (1 - (i + 1) / n))
          g.globalAlpha = ((i + 1) / n) ** 1.6 * 0.9
          g.strokeStyle = colour
          g.lineWidth = line * (0.5 + (1.1 * (i + 1)) / n)
          g.beginPath()
          g.moveTo(x, y)
          g.lineTo(u, v)
          g.stroke()
        }
        g.globalAlpha = 1
        const [x, y] = place(l, P, to)
        g.shadowColor = colour
        g.shadowBlur = 16 * dpr
        g.fillStyle = '#fff'
        g.beginPath()
        g.arc(x, y, line * 1.35, 0, 7)
        g.fill()
        g.shadowBlur = 0
        g.strokeStyle = colour
        g.lineWidth = line * 0.7
        g.stroke()
      }
    }
    const tick = (ms: number) => {
      t0 ||= ms - held
      if (stop.current) t0 = ms - held
      else { held = ms - t0; paint(((held / 1000) * FAST) % (end + REST_S)) }
      raf = requestAnimationFrame(tick)
    }
    const size = new ResizeObserver(([e]) => {
      w = e!.contentRect.width
      h = e!.contentRect.height
      const dpr = Math.min(3, devicePixelRatio || 1), H = h * (1 - (props.foot ?? 0)), pad = Math.min(w, H) * 0.12
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
      k = Math.min((w - 2 * pad) / Math.max(1, x1 - x0), (H - 2 * pad) / Math.max(1, y1 - y0))
      if (w && h) paint(still ? Math.min(endA, endB) : ((held / 1000) * FAST) % (end + REST_S))
    })
    size.observe(c)
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf)
      t0 = 0
      if (e!.intersectionRatio >= 0.6 && !still) raf = requestAnimationFrame(tick)
    }, { threshold: [0, 0.6] })
    io.observe(c)
    return () => { cancelAnimationFrame(raf); size.disconnect(); io.disconnect() }
  }, [props.a, props.b])
  return <canvas ref={ref} class="fd-race" role="img" aria-label={props.label} />
}
