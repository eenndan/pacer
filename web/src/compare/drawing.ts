// A drawing on the paused pictures (WEB-206, web/docs/next/video.md §6), kept as shapes and not as a picture: sharp at any size,
// one to four kilobytes, and it can be drawn into a card or a film with the same painter. Pure: no DOM but the canvas it is given.

/** 0..1 of the source picture, before zoom, wipe or line-up; the top left is 0, 0. */
export type Pt = readonly [x: number, y: number]
/** The drivers' own colours, or white: theme names, not hex. */
export type Ink = 'a' | 'b' | 'white'
export type Shape =
  | { k: 'pen' | 'line' | 'arrow'; p: Pt[]; c: Ink; /** Of the picture's height. */ w: number }
  | { k: 'circle'; at: Pt; rx: number; ry: number; c: Ink }
  | { k: 'text'; at: Pt; s: string; c: Ink }
export type Tool = Shape['k']
export interface Drawing {
  v: 1
  /** The place on the reference lap, 0..1: where it is shown again when its clip is not there. */
  at: number
  /** What was drawn on whose picture: a post's id, so it survives the two being swapped, and the clip's exact frame, s. */
  layers: { postId: string; clipS: number; shapes: Shape[] }[]
  /** How long play stops for it, s. */
  holdS: number
}
export const HOLD_S = 2
export const PEN_W = 0.009
const MOST_SHAPES = 40, MOST_POINTS = 200, MOST_TEXT = 140, MOST_BYTES = 16384

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi
const pt = (v: unknown): v is Pt => Array.isArray(v) && v.length === 2 && num(v[0], -0.1, 1.1) && num(v[1], -0.1, 1.1)
const isShape = (s: any): s is Shape => !!s && ['a', 'b', 'white'].includes(s.c) && (
  s.k === 'text' ? pt(s.at) && typeof s.s === 'string' && s.s.length > 0 && s.s.length <= MOST_TEXT
    : s.k === 'circle' ? pt(s.at) && num(s.rx, 0, 1.2) && num(s.ry, 0, 1.2)
      : ['pen', 'line', 'arrow'].includes(s.k) && num(s.w, 0, 0.1) && Array.isArray(s.p) && s.p.length >= 2 && s.p.length <= MOST_POINTS && s.p.every(pt))
/** What came from a store or a file, if it is a drawing: null when anything about it is not. */
export function readDrawing(v: any): Drawing | null {
  if (!v || v.v !== 1 || !num(v.at, 0, 1) || !num(v.holdS, 0, 10) || !Array.isArray(v.layers) || !v.layers.length || v.layers.length > 4) return null
  if (!v.layers.every((l: any) => l && typeof l.postId === 'string' && l.postId.length <= 200 && num(l.clipS, 0, 1e6) && Array.isArray(l.shapes) && l.shapes.every(isShape))) return null
  if (v.layers.reduce((n: number, l: any) => n + l.shapes.length, 0) > MOST_SHAPES || JSON.stringify(v).length > MOST_BYTES) return null
  return v as Drawing
}
export const full = (shapes: readonly Shape[]): boolean => shapes.length >= MOST_SHAPES

/** Douglas-Peucker: the points that matter, `by` of the picture apart. */
export function simplify(p: readonly Pt[], by = 0.002): Pt[] {
  if (p.length < 3) return [...p]
  const [ax, ay] = p[0]!, [bx, by_] = p[p.length - 1]!, dx = bx - ax, dy = by_ - ay, len = Math.hypot(dx, dy)
  let far = 0, at = 0
  for (let i = 1; i < p.length - 1; i++) {
    const [x, y] = p[i]!, d = len ? Math.abs(dx * (y - ay) - dy * (x - ax)) / len : Math.hypot(x - ax, y - ay)
    if (d > far) { far = d; at = i }
  }
  return far <= by ? [p[0]!, p[p.length - 1]!] : [...simplify(p.slice(0, at + 1), by), ...simplify(p.slice(at), by).slice(1)]
}
/** A finished stroke as it is kept: simplified, no more points than a drawing may have, four decimals. */
export function stroke(p: readonly Pt[]): Pt[] {
  let out = simplify(p)
  for (let by = 0.004; out.length > MOST_POINTS; by *= 2) out = simplify(p, by)
  return out.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4])
}
/** A shape from where the pointer went down to where it is; null: too small to have been meant. */
export function shapeOf(k: Exclude<Tool, 'text'>, p: readonly Pt[], c: Ink): Shape | null {
  const a = p[0]!, b = p[p.length - 1]!
  if (k === 'pen') return p.length < 2 ? null : { k, p: stroke(p), c, w: PEN_W }
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.012) return null
  if (k === 'circle') return { k, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], rx: Math.abs(b[0] - a[0]) / 2, ry: Math.abs(b[1] - a[1]) / 2, c }
  return { k, p: [a, b], c, w: PEN_W }
}

/** Paints shapes over a picture of w × h pixels whose top left is the context's origin. */
export function paintShapes(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, shapes: readonly Shape[], w: number, h: number, ink: Record<Ink, string>): void {
  g.lineCap = g.lineJoin = 'round'
  g.shadowColor = '#000b'
  g.shadowBlur = h * 0.008
  for (const s of shapes) {
    g.strokeStyle = g.fillStyle = ink[s.c]
    g.beginPath()
    if (s.k === 'text') {
      g.font = `700 ${Math.max(12, h * 0.055)}px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif`
      g.textBaseline = 'middle'
      g.fillText(s.s, s.at[0] * w, s.at[1] * h)
      continue
    }
    g.lineWidth = Math.max(2, (s.k === 'circle' ? PEN_W : s.w) * h)
    if (s.k === 'circle') { g.ellipse(s.at[0] * w, s.at[1] * h, s.rx * w, s.ry * h, 0, 0, 2 * Math.PI); g.stroke(); continue }
    const p = s.p.map(([x, y]) => [x * w, y * h] as const), [x0, y0] = p[0]!, [x1, y1] = p[p.length - 1]!
    g.moveTo(x0, y0)
    for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(...p[i]!, (p[i]![0] + p[i + 1]![0]) / 2, (p[i]![1] + p[i + 1]![1]) / 2)
    if (s.k !== 'arrow') { g.lineTo(x1, y1); g.stroke(); continue }
    const dir = Math.atan2(y1 - y0, x1 - x0), size = Math.max(10, h * 0.05), back = size * 0.7
    g.lineTo(x1 - back * Math.cos(dir), y1 - back * Math.sin(dir))
    g.stroke()
    g.beginPath()
    g.moveTo(x1, y1)
    for (const by of [0.42, -0.42]) g.lineTo(x1 - size * Math.cos(dir + by), y1 - size * Math.sin(dir + by))
    g.closePath()
    g.fill()
  }
  g.shadowBlur = 0
}
const WORD: Record<Tool, string> = { pen: 'line by hand', line: 'line', arrow: 'arrow', circle: 'circle', text: 'text' }
/** "arrow, circle and text “late apex”": what a screen reader is told. */
export function describe(shapes: readonly Shape[]): string {
  const all = [...new Set(shapes.map((s) => (s.k === 'text' ? `text “${s.s}”` : WORD[s.k])))]
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0] ?? 'nothing'
}
