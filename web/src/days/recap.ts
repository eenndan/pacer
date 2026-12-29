// The picture of a day (SRV-46), to keep or to send: where and when, who was there with their best, who has how many corners. Only laps that everybody may see, and the
// reader's own: what is once saved nobody can call back.
import { LANG } from '../kit/lang'
import type { CornerTimes } from '../community/api/corners'
import type { DayPage } from '../community/types'
import { linesOf } from '../compare/apart'
import { isLevel, placeLevel } from '../compare/level'
import { lapTime } from '../app/format'
import { BG, type Ctx, FG, FG2, W, chip, floodlight, helmet, mark, say, time, track } from '../duels/ink'
import type { LapPost } from '../social/contracts'
import { kingsIn } from './kings'
import { dayText } from './when'

const INKS = ['#ff7a1a', '#35c8ff', '#c6f24e', '#ff5fa2', '#b4b4bd', '#b4b4bd', '#b4b4bd', '#b4b4bd']
/** Fit to go out of here. */
export const mayGoOut = (laps: readonly LapPost[]): LapPost[] => laps.filter((p) => p.mine || p.visibility === 'public')
/** "Ben 4 corners, Ana 3, level in 2", if every lap that was laid beside the others may be told of. */
export function cornerLine(t: CornerTimes | null): string {
  if (!t?.ms.length || t.laps.length < 2 || mayGoOut(t.laps).length < t.laps.length) return ''
  const kings = kingsIn(t), won = t.laps.map((p, i) => ({ name: p.author.name, n: kings.filter((k) => k.by.length === 1 && k.by[0] === i).length })).filter((x) => x.n).sort((a, b) => b.n - a.n), even = kings.filter((k) => k.by.length > 1).length
  return [...won.slice(0, 3).map((x, i) => `${x.name} ${x.n}${i ? '' : x.n === 1 ? ' corner' : ' corners'}`), ...(even ? [`level in ${even}`] : [])].join(' · ')
}
export function paintDay(c: Ctx, h: number, d: DayPage, laps: readonly LapPost[], t: CornerTimes | null): void {
  const all = mayGoOut(laps), first = all[0], tall = h > 1500, rows = all.slice(0, tall ? 7 : 5), rowH = tall ? 104 : 96, foot = h - 96, list = foot - 90 - rows.length * rowH
  floodlight(c, h, tall ? 620 : 420)
  say(c, d.track.name, 72, tall ? 230 : 150, { px: 92, weight: 820, most: W - 144 })
  say(c, `${dayText(d.date).replace(/^(Today|Yesterday)$/, () => new Intl.DateTimeFormat(LANG, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d.date}T12:00:00`)))}${first ? `  ·  ${first.vehicleClass}${first.conditions === 'Dry' ? '' : `, ${first.conditions.toLowerCase()}`}` : ''}`, 72, tall ? 298 : 214, { px: 44, weight: 600, ink: FG2, most: W - 144 })
  const top = tall ? 370 : 262
  if (first) track(c, first.trace, { x: 150, y: top, w: W - 300, h: Math.max(160, list - top - 70) }, undefined, tall ? 13 : 10)
  // Its lower end fades, so that the names stand clear of the line.
  const g = c.createLinearGradient(0, list - 110, 0, list - 20)
  g.addColorStop(0, '#0b0b0d00'); g.addColorStop(1, BG)
  c.fillStyle = g; c.fillRect(0, list - 110, W, h - list + 110)
  rows.forEach((p, i) => {
    const y = list + i * rowH, gap = p.lapTimeS - first!.lapTimeS, level = i > 0 && isLevel(gap, placeLevel(p, first!, linesOf(p, first!)))
    helmet(c, 72, y + 8, 78, p.author.avatarSeed, INKS[i]!, false)
    say(c, p.author.name, 176, y + 62, { px: 46, weight: 720, most: 440 })
    if (level) chip(c, 'LEVEL', 640, y + 22, '#2b2b31', FG, 26)
    time(c, lapTime(p.lapTimeS), W - 72, y + 66, { px: 60, align: 'right', ink: i ? FG : INKS[0] })
  })
  const line = cornerLine(t)
  if (line) say(c, line, 72, foot - 40, { px: 34, weight: 600, ink: FG2, most: W - 144 })
  mark(c, 72, foot + 48)
  say(c, d.sample ? 'Sample drivers' : all.length > rows.length ? `and ${all.length - rows.length} more` : '', W - 72, foot + 48, { px: 34, weight: 600, ink: FG2, align: 'right' })
}
