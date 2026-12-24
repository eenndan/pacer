// WEB-210: the debrief's picture, the best lap as a line of light: brighter where it was quicker, drawn in the way it was driven, then a
// light running the lap. One still is painted per size; a frame only copies it, and with reduced motion there are no frames.

import type { Lap, Session } from '../contracts'

const RAMP = [[184, 58, 24], [255, 90, 31], [255, 180, 94], [255, 243, 214]] as const // --v0 … --v3
const STEPS = 48, DRAW_MS = 1500, REPLAY = 5
const heat = (f: number): string => {
  const x = Math.min(0.9999, Math.max(0, f)) * (RAMP.length - 1), k = Math.floor(x), a = RAMP[k]!, b = RAMP[k + 1]!
  return `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * (x - k))).join(' ')})`
}
const COLOURS = Array.from({ length: STEPS }, (_, i) => heat(i / (STEPS - 1)))

export interface Art { stop(): void }
/** `pad`: CSS px kept free on each side (top, right, bottom, left). `placed` is told where a place on the track lies, each time that changes. */
export function lapArt(canvas: HTMLCanvasElement, s: Session, lap: Lap, pad: () => [number, number, number, number], placed: (at: (x: number, y: number) => [number, number], centre: [number, number]) => void,
  /** WEB-289: where the film beside it is, seconds into the lap; null: there is none, and the light runs by itself. */ film?: () => number | null): Art {
  const g = canvas.getContext('2d')!, a = lap.startIdx, n = Math.max(2, lap.endIdx - a + 1), still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const xs = s.x.subarray(a, a + n), ys = s.y.subarray(a, a + n), v = s.speed.subarray(a, a + n), t = s.t.subarray(a, a + n)
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, lo = Infinity, hi = -Infinity
  for (let i = 0; i < xs.length; i++) {
    if (!Number.isFinite(xs[i]!) || !Number.isFinite(ys[i]!)) continue
    x0 = Math.min(x0, xs[i]!); x1 = Math.max(x1, xs[i]!); y0 = Math.min(y0, ys[i]!); y1 = Math.max(y1, ys[i]!)
    lo = Math.min(lo, v[i]!); hi = Math.max(hi, v[i]!)
  }
  const last = xs.length - 1, step = (i: number): number => Math.round(((v[i]! - lo) / (hi - lo || 1)) * (STEPS - 1))
  const gap = (i: number): boolean => t[i + 1]! - t[i]! > 1.5
  let px: Float64Array, py: Float64Array, w = 0, h = 0, dpr = 1, full: HTMLCanvasElement | null = null, bed: HTMLCanvasElement | null = null
  let raf = 0, began = 0, seen = still, dead = false

  const layer = (k: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
    const q = c.getContext('2d')!
    q.scale(k, k)
    q.lineCap = q.lineJoin = 'round'
    return [c, q]
  }
  const run = (q: CanvasRenderingContext2D, width: number, to = last): void => {
    q.lineWidth = width
    for (let i = 0; i < to; i++) {
      if (gap(i)) continue
      q.strokeStyle = COLOURS[step(i)]!
      q.beginPath(); q.moveTo(px[i]!, py[i]!); q.lineTo(px[i + 1]!, py[i + 1]!); q.stroke()
    }
  }
  const size = (): void => {
    const r = canvas.getBoundingClientRect()
    if (dead || r.width < 40 || r.height < 40) return
    w = r.width; h = r.height; dpr = Math.min(2, devicePixelRatio || 1)
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
    const [pt, pr, pb, pl] = pad(), k = Math.min((w - pl - pr) / (x1 - x0 || 1), (h - pt - pb) / (y1 - y0 || 1))
    const cx = pl + (w - pl - pr) / 2, cy = pt + (h - pt - pb) / 2, mx = (x0 + x1) / 2, my = (y0 + y1) / 2
    const at = (x: number, y: number): [number, number] => [cx + k * (x - mx), cy - k * (y - my)]
    px = xs.map((x) => at(x, 0)[0]); py = ys.map((y) => at(0, y)[1])
    const thick = Math.max(4, Math.min(8, Math.min(w, h) / 80))
    // the asphalt under it
    const [b, q] = layer(dpr)
    q.strokeStyle = '#1b1b20'; q.lineWidth = thick * 3.2
    q.beginPath()
    for (let i = 0; i <= last; i++) q.lineTo(px[i]!, py[i]!)
    q.stroke()
    bed = b
    // the glow: the line drawn small and scaled up, which blurs it alike in every browser
    const [f, l] = layer(dpr)
    l.drawImage(b, 0, 0, w, h)
    l.imageSmoothingQuality = 'high'
    l.globalCompositeOperation = 'lighter'
    for (const [scale, wide, alpha] of [[1 / 32, 36, 0.6], [1 / 8, 14, 0.55]] as const) {
      if (typeof l.filter === 'string') { // Safari has none
        const [sharp, y] = layer(0.5)
        run(y, wide * 0.8)
        l.globalAlpha = alpha
        l.filter = `blur(${wide * 0.7 * dpr}px)`
        l.drawImage(sharp, 0, 0, w, h)
        l.filter = 'none'
        continue
      }
      let [small, z] = layer(scale)
      run(z, wide)
      // twice as large each time: in one go the steps of the small one would show
      for (let k = scale * 2; k <= 1; k *= 2) {
        const [next, y] = layer(k)
        y.imageSmoothingQuality = 'high'
        y.drawImage(small, 0, 0, w, h)
        small = next
      }
      l.globalAlpha = alpha
      l.drawImage(small, 0, 0, w, h)
    }
    l.globalAlpha = 1
    l.globalCompositeOperation = 'source-over'
    run(l, thick)
    // the line it starts from
    const dx = px[Math.min(3, last)]! - px[0]!, dy = py[Math.min(3, last)]! - py[0]!, m = Math.hypot(dx, dy) || 1
    l.strokeStyle = '#fff'; l.lineWidth = 3
    l.beginPath(); l.moveTo(px[0]! - (dy / m) * thick * 2.4, py[0]! + (dx / m) * thick * 2.4); l.lineTo(px[0]! + (dy / m) * thick * 2.4, py[0]! - (dx / m) * thick * 2.4); l.stroke()
    full = f
    placed(at, [cx, cy])
    if (seen) paint(still ? null : 0)
  }
  /** The still, and the light at `sec` seconds into the lap. */
  const paint = (sec: number | null): void => {
    if (!full) return
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.drawImage(full, 0, 0)
    if (sec === null) return
    let i = 0
    const at = t[0]! + sec
    for (let j = last; i < j;) { const m = (i + j) >> 1; if (t[m]! < at) i = m + 1; else j = m }
    const p = Math.max(0, i - 1), u = i ? Math.min(1, Math.max(0, (at - t[p]!) / (t[i]! - t[p]! || 1))) : 0
    dot(px[p]! + (px[i]! - px[p]!) * u, py[p]! + (py[i]! - py[p]!) * u)
  }
  const dot = (x: number, y: number): void => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const c = g.createRadialGradient(x, y, 0, x, y, 26)
    c.addColorStop(0, '#ffffffcc'); c.addColorStop(0.3, '#ffb45e66'); c.addColorStop(1, '#ff5a1f00')
    g.fillStyle = c
    g.beginPath(); g.arc(x, y, 26, 0, 7); g.fill()
    g.fillStyle = '#fff'
    g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill()
  }
  const frame = (now: number): void => {
    if (dead) return
    raf = requestAnimationFrame(frame)
    if (!full || document.hidden) return
    began ||= now
    const e = now - began
    if (e >= DRAW_MS) { seen = true; return paint(film?.() ?? (((e - DRAW_MS) / 1000) * REPLAY) % (t[last]! - t[0]!)) }
    const f = 1 - (1 - e / DRAW_MS) ** 3, to = Math.max(1, Math.round(f * last))
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.drawImage(bed!, 0, 0)
    g.globalAlpha = f ** 2
    g.drawImage(full, 0, 0)
    g.globalAlpha = 1
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.lineCap = 'round'
    run(g, Math.max(4, Math.min(8, Math.min(w, h) / 80)), to)
    dot(px[to]!, py[to]!)
  }
  const ro = new ResizeObserver(size)
  ro.observe(canvas)
  if (!still) raf = requestAnimationFrame(frame)
  return { stop() { dead = true; cancelAnimationFrame(raf); ro.disconnect() } }
}
