// A small celebration (WEB-221): some forty slanted chips in the winner's colours, once, over in two seconds. None with reduced motion.
import { reducedMotion } from '../kit/theme'
export function burst(box: HTMLElement, inks: readonly string[]): () => void {
  if (reducedMotion()) return () => {}
  const c = document.createElement('canvas'), w = box.clientWidth, h = box.clientHeight, dpr = Math.min(2, devicePixelRatio), x = c.getContext('2d')!
  c.className = 'du-burst'
  c.setAttribute('aria-hidden', 'true')
  c.width = w * dpr
  c.height = h * dpr
  x.scale(dpr, dpr)
  box.append(c)
  const bits = Array.from({ length: 44 }, (_, i) => { const side = i % 2 ? 1 : -1; return { x: w / 2 - side * w * 0.46, y: h * 0.72, vx: side * (90 + 260 * Math.random()), vy: -(260 + 300 * Math.random()), a: Math.random() * 6, va: 4 - 8 * Math.random(), s: 5 + 6 * Math.random(), ink: inks[i % inks.length]! } })
  let id = 0, was = 0, t = 0
  const step = (now: number) => {
    const dt = was ? Math.min(0.05, (now - was) / 1000) : 0
    was = now
    t += dt
    x.clearRect(0, 0, w, h)
    x.globalAlpha = Math.max(0, Math.min(1, (2.2 - t) / 0.7))
    for (const b of bits) {
      b.vy += 620 * dt; b.vx *= 1 - 0.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt
      x.save(); x.translate(b.x, b.y); x.rotate(b.a); x.transform(1, 0, -0.21, Math.cos(b.a * 1.7), 0, 0); x.fillStyle = b.ink; x.fillRect(-b.s / 2, -b.s, b.s, b.s * 1.7); x.restore()
    }
    if (t < 2.2) id = requestAnimationFrame(step)
    else c.remove()
  }
  id = requestAnimationFrame(step)
  return () => { cancelAnimationFrame(id); c.remove() }
}
