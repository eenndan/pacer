// The picture of a duel (WEB-221): two halves in the drivers' colours, their times, the track in the colour of who is quicker where, and who won.
import type { Duel } from '../community/types'
import type { LapPost } from '../social/contracts'
import { type Cut, deciderOf } from './faceOff'
import { BG, chip, type Ctx, FG, FG2, helmet, mark, say, SIDES, time, track, W } from './ink'
import { FORMATS, headline, leadOf, leftOf, otherOf, scoreText } from './words'
import { lapTime } from '../app/format'

export function paintDuel(c: Ctx, h: number, d: Duel, laps: readonly [LapPost | null, LapPost | null], cuts: readonly Cut[]): void {
  const left = leftOf(d), sides = [d[left], d[otherOf(left)]] as const, lead = leadOf(d), win = lead?.who ? (lead.who === left ? 0 : 1) : null, tall = h > 1700, top = tall ? 200 : 70, arena = tall ? 900 : 700
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.fillStyle = BG
  c.fillRect(0, 0, W, h)
  const slant = 110
  SIDES.forEach((ink, i) => {
    c.save()
    c.beginPath()
    if (i) { c.moveTo(W / 2 + slant / 2 + 6, 0); c.lineTo(W, 0); c.lineTo(W, arena); c.lineTo(W / 2 - slant / 2 + 6, arena) } else { c.moveTo(0, 0); c.lineTo(W / 2 + slant / 2 - 6, 0); c.lineTo(W / 2 - slant / 2 - 6, arena); c.lineTo(0, arena) }
    c.closePath()
    c.clip()
    const g = c.createRadialGradient(W * (i ? 0.78 : 0.22), top + 260, 0, W * (i ? 0.78 : 0.22), top + 260, 620), dim = win !== null && win !== i && d.state === 'finished'
    g.addColorStop(0, `${ink}${dim ? '40' : '88'}`)
    g.addColorStop(1, `${ink}0a`)
    c.fillStyle = g
    c.fillRect(0, 0, W, arena)
    c.restore()
  })
  mark(c, 64, top + 34)
  say(c, `${d.track.name} · ${d.vehicleClass}`, W - 64, top + 32, { px: 36, weight: 600, align: 'right', ink: FG, most: 640, track: 0 })
  const hy = top + (tall ? 130 : 90)
  sides.forEach((s, i) => {
    const x = i ? W - 64 : 64, align = i ? 'right' as const : 'left' as const, mid = i ? W - 250 : 250
    helmet(c, mid - 150, hy, 300, s.user.avatarSeed, SIDES[i]!, !!i)
    say(c, s.user.name, x, hy + 330, { px: 46, weight: 700, align, most: 430 })
    if (d.format === 'corners') { say(c, scoreText(d, s), x, hy + 480, { px: 150, weight: 800, align }); say(c, lapTime(s.lap?.lapTimeS), x, hy + 535, { px: 40, weight: 600, ink: FG2, align, track: 0 }) }
    else time(c, scoreText(d, s), x, hy + 455, { px: 112, align, most: 445 })
  })
  chip(c, 'VS', W / 2, hy + 130, FG, BG, 46, 'center')
  const at = arena + (tall ? 90 : 56), done = d.state === 'finished', line = done ? headline({ ...d, me: undefined }) : headline({ ...d, me: undefined })
  say(c, line, W / 2, at + 30, { px: 58, weight: 800, align: 'center', most: W - 128, ink: win === null ? FG : SIDES[win]! })
  const best = win === null ? null : deciderOf(cuts, win), decided = done && best ? `Decided in C${best.corner}, by ${(Math.abs(best.ms) / 1000).toFixed(2)} s` : FORMATS[d.format].title
  say(c, decided, W / 2, at + 86, { px: 38, weight: 600, align: 'center', ink: FG2, track: 0, most: W - 128 })
  const lap = laps[0] ?? laps[1], foot = tall ? 300 : 60
  if (lap) {
    const point = track(c, lap.trace, { x: 130, y: at + 140, w: W - 260, h: h - foot - at - 160 }, cuts.length ? (f) => { const k = cuts.find((x) => f >= x.from && f <= x.to); return k && k.by !== null ? SIDES[k.by] : '#7c7c86' } : undefined)
    if (done && best) { const [x, y] = point((best.from + best.to) / 2); chip(c, `C${best.corner}`, x, y - 28, FG, BG, 32, 'center') }
  }
  if (d.sample) say(c, 'Sample drivers', W / 2, h - (tall ? 240 : 26), { px: 26, weight: 600, align: 'center', ink: '#8b8b96', track: 0 })
}
