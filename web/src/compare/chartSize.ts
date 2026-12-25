// How tall the charts are (chartDraw.ts): apart, so that their place is held before they are there (parts.tsx, WEB-348).
import { TEXT } from '../kit/textSize'
import type { Channel } from './types'

export const PLOT = { l: 40 * TEXT, r: 12, t: 48 * TEXT, b: 22 * TEXT, gap: 14 }
export const WANT: Record<Channel, number> = { delta: 80, speed: 158, diff: 70, across: 70, along: 70, pedals: 0 }, STRIP = 12 * TEXT, STRIP_GAP = 4
export const pedalsH = (laps: number): number => laps * STRIP + (laps - 1) * STRIP_GAP
/** The height at which the rows have their own sizes; a phone's are lower. */
export function chartHeight(channels: readonly Channel[], laps: number, phone = false): number {
  const rows = channels.reduce((a, c) => a + (c === 'pedals' ? pedalsH(laps) : WANT[c] * (phone ? 0.88 : 1)), 0)
  return Math.round(PLOT.t + PLOT.b + rows + PLOT.gap * Math.max(0, channels.length - 1))
}
