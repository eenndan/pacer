// The charts' x axis (WEB-253), by the reference's metres or its seconds: a place on the lap to a pixel, and back. Either way one upright is one
// place on the track, so every figure read off it is the same. Pure; compare/check.ts holds it.
import { atFraction, fractionAt } from '../social/maths'
import type { ChartLayout } from './chartDraw'

export function xOf(l: ChartLayout, f: number): number {
  const [a, b] = l.window, c = l.clock
  // Outside the lap the clock stands still: a place there is still off the plot.
  const u = c && f >= 0 && f <= 1 ? (atFraction(c, f) - atFraction(c, a)) / (atFraction(c, b) - atFraction(c, a)) : (f - a) / (b - a)
  return l.x0 + u * (l.x1 - l.x0)
}
export function fracAt(l: ChartLayout, px: number): number {
  const [a, b] = l.window, c = l.clock, u = Math.min(1, Math.max(0, (px - l.x0) / (l.x1 - l.x0)))
  return c ? fractionAt(c, atFraction(c, a) + u * (atFraction(c, b) - atFraction(c, a))) : a + u * (b - a)
}
