// A recap's card as a picture (WEB-221), the same facts as on the page.
import { lapTime } from '../app/format'
import { SPREAD } from '../compare/spread'
import { BG, chip, type Ctx, FG, FG2, floodlight, helmet, mark, ME, RIVAL, say, time, track, W } from '../duels/ink'
import { cutsOf } from '../duels/faceOff'
import { HEAT, HEAT_N } from '../kit/theme'
import { alone, type CardKind, gainLine, placeLine, whose } from './words'
import type { Tale } from './work'

export function paintRecap(c: Ctx, h: number, t: Tale, card: CardKind): void {
  const tall = h > 1700, top = tall ? 220 : 80, foot = h - (tall ? 290 : 70), M = 80, most = W - 2 * M
  c.setTransform(1, 0, 0, 1, 0, 0)
  floodlight(c, h, h * 0.45, card === 'near' ? '#0b2430' : '#2f1507')
  mark(c, M, top + 30)
  say(c, t.time ? t.who.name : t.title, W - M, top + 28, { px: 36, weight: 600, align: 'right', ink: FG2, track: 0, most: 600 })
  const title = (text: string, y = top + 160) => say(c, text, M, y, { px: 72, weight: 800, most, track: -0.03 })
  const under = (text: string, y = top + 220) => say(c, text, M, y, { px: 40, weight: 550, ink: FG2, most, track: 0 })
  const b = t.best
  if (card === 'best' && b) {
    title(t.time ? `Best lap of ${t.title}` : `${whose(t)} best lap`)
    track(c, b.line, { x: M + 20, y: top + 260, w: most - 40, h: foot - 330 - top - 260 })
    time(c, lapTime(b.timeS), M - 6, foot - 110, { px: 220, most })
    if (t.place) { const w = chip(c, `P${t.place.rank}`, M, foot - 74, t.place.rank === 1 ? '#c07bff' : FG, BG, 40); say(c, placeLine(t), M + w + 40, foot - 28, { px: 42, weight: 600, most: most - w - 40, track: 0 }) } else under(placeLine(t), foot - 28)
  } else if (card === 'laps' && t.session) {
    const { laps, bestN } = t.session, first = laps.find((l) => !l.off)!, best = laps.find((l) => l.n === bestN)!, on = laps.filter((l) => !l.off).map((l) => l.timeS), lo = Math.min(...on), hi = Math.max(...on)
    title(`${laps.length} laps`)
    under(first.n === bestN ? `Quickest on lap ${bestN}` : `${(first.timeS - best.timeS).toFixed(3)} s from the first to the best`)
    const y0 = foot - 40, y1 = top + 330, gap = 10, w = (most + gap) / laps.length - gap
    laps.forEach((l, i) => {
      const f = 1 - Math.min(1, (Math.min(l.timeS, hi) - lo) / (hi - lo || 1)), bh = 60 + f * (y0 - y1 - 120), x = M + i * (w + gap)
      c.globalAlpha = l.off ? 0.35 : 1
      c.fillStyle = l.n === bestN ? '#fff3d6' : HEAT[Math.round(f * 0.72 * (HEAT_N - 1))]!
      c.beginPath(); c.roundRect(x, y0 - bh, w, bh, Math.min(14, w / 3)); c.fill()
      c.globalAlpha = 1
      if (l.n === bestN) time(c, lapTime(l.timeS), Math.min(W - M - 180, Math.max(M + 180, x + w / 2)), y0 - bh - 26, { px: 84, align: 'center' })
    })
  } else if (card === 'gain') {
    const g = gainLine(t), cut = t.gain?.cut, third = t.gain?.third, line = t.gain?.face?.laps[0] ?? b?.line
    title(g.head)
    under(g.line)
    const part = cut ? [cut.from, cut.to] : third ? [(third.n - 1) / 3, third.n / 3] : null
    if (line) { const at = track(c, line, { x: M + 20, y: top + 320, w: most - 40, h: foot - top - 620 }, part ? (f) => (f >= part[0]! && f <= part[1]! ? '#2ee27d' : '#55555f') : undefined); if (cut) { const [x, y] = at((cut.from + cut.to) / 2); chip(c, `C${cut.corner}`, x, y - 30, '#2ee27d', '#04200f', 40, 'center') } }
    if (t.gain && b) { time(c, lapTime(t.gain.firstS), M, foot - 60, { px: 92, ink: FG2, most: most / 2 - 50 }); say(c, '→', W / 2, foot - 66, { px: 64, align: 'center', ink: FG2 }); time(c, lapTime(b.timeS), W - M, foot - 60, { px: 92, align: 'right', most: most / 2 - 50 }) }
  } else if (card === 'near' && t.near && b) {
    const n = t.near, cuts = n.face ? cutsOf(n.face.answer) : []
    title(`${n.user.name} is next`)
    under(`${n.level ? `${n.byS.toFixed(3)} s ahead, too close to be sure,` : `${n.byS.toFixed(3)} s ahead`} at ${n.post.track.name}`)
    track(c, b.line, { x: M + 20, y: top + 290, w: most - 40, h: foot - top - 790 }, cuts.length ? (f) => { const k = cuts.find((x) => f >= x.from && f <= x.to); return k && k.by !== null ? (k.by ? RIVAL : ME) : '#6c6c76' } : undefined)
    helmet(c, M, foot - 440, 230, t.who.avatarSeed, ME, false)
    helmet(c, W - M - 230, foot - 440, 230, n.user.avatarSeed, RIVAL, true)
    ;([[t.mine ? 'You' : t.who.name, b.timeS, M, 'left', ME], [n.user.name, n.timeS, W - M, 'right', RIVAL]] as const).forEach(([name, s, x, align, ink]) => { say(c, name, x, foot - 160, { px: 42, weight: 650, align, ink, most: 430 }); time(c, lapTime(s), x, foot - 50, { px: 104, align, most: 440 }) })
  } else if (card === 'grounds' && t.time) {
    title('Quicker where it counts')
    const rows = t.time.grounds.slice(0, tall ? 4 : 3), rh = (foot - top - 260) / rows.length
    rows.forEach((g, i) => { const y = top + 250 + i * rh; track(c, g.line, { x: M, y: y + 10, w: 260, h: rh - 60 }, undefined, 8); say(c, g.name, M + 310, y + rh / 2 - 70, { px: 46, most: most - 310 }); time(c, lapTime(g.bestS), M + 310, y + rh / 2 + 20, { px: 82, most: most - 310 }); say(c, g.gainS ? `▲ −${g.gainS.toFixed(3)} s` : g.laps > 1 || g.two.before ? `${g.laps} ${g.laps === 1 ? 'lap' : 'laps'}` : 'First time here', M + 310, y + rh / 2 + 76, { px: 40, weight: 700, ink: g.gainS ? '#2ee27d' : FG2, track: 0 }) })
  } else if (card === 'time' && t.time) {
    say(c, t.title, M, top + 230, { px: 150, weight: 850, track: -0.04, most })
    if (b) { c.globalAlpha = 0.9; track(c, b.line, { x: M + 20, y: top + 290, w: most - 40, h: h * 0.3 }); c.globalAlpha = 1 }
    const cells = numbers(t), y0 = top + 330 + h * 0.3, rh = (foot - y0) / Math.ceil(cells.length / 2)
    cells.forEach(([v, name], i) => { const x = M + (i % 2) * (most / 2), y = y0 + Math.floor(i / 2) * rh + rh * 0.62; say(c, String(v), x, y, { px: 130, weight: 800, track: -0.04 }); say(c, name, x + 4, y + 50, { px: 36, weight: 550, ink: FG2, track: 0 }) })
  } else {
    title(t.next ? `Next: C${t.next.corner}` : t.near ? 'Next: the small ones' : alone(t).head)
    under(t.next && t.near ? `${t.near.user.name} is ${(-t.next.ms / 1000).toFixed(2)} s quicker there` : t.near ? SPREAD : alone(t).line)
    if (b) { const line = t.near?.face?.laps[0] ?? b.line, at = track(c, line, { x: M + 20, y: top + 320, w: most - 40, h: foot - top - 400 }, t.next ? (f) => (f >= t.next!.from && f <= t.next!.to ? '#ffb21e' : '#55555f') : undefined); if (t.next) { const [x, y] = at((t.next.from + t.next.to) / 2); chip(c, `C${t.next.corner}`, x, y - 34, '#ffb21e', BG, 46, 'center') } }
  }
  if (t.sample || t.near?.post) say(c, 'Sample drivers', W / 2, h - (tall ? 236 : 24), { px: 24, weight: 600, align: 'center', ink: '#8b8b96', track: 0 })
}
/** The big numbers of a month or a season; what there was none of is left out. */
export function numbers(t: Tale): [number | string, string][] {
  const m = t.time!, one = (n: number, a: string, b: string) => (n === 1 ? a : b)
  return ([[m.timed, one(m.timed, 'lap', 'laps')], [m.days, one(m.days, 'day out', 'days out')], [t.recap.tracks, one(t.recap.tracks, 'track', 'tracks')], ...(m.records ? [[m.records, one(m.records, 'record', 'records')]] : []), ...(m.duels.won + m.duels.lost ? [[`${m.duels.won}:${m.duels.lost}`, 'in duels']] : [])] as [number | string, string][]).slice(0, 4)
}
