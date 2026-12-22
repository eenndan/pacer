// The picture of a sample lap (WEB-105): the invented drivers have no camera, so their video is drawn here,
// the road ahead from the lap's own line, by the export worker's encoder. Every frame carries its number,
// in figures and as 16 black or white cells along its bottom edge (bit 0 first): what an edge case reads
// to know which frame is on the screen. Nothing in it comes from a recording.

import { atFraction, fractionAt } from '../social/maths'
import { SAMPLE_FPS, SAMPLE_H, SAMPLE_W } from '../social/clipStore'
import type { SampleJob } from './protocol'

const BITS = 16

const HALF_ROAD = 4, KERB = 0.7, EYE = 1.1, FAR = 90   // metres
const HORIZON = 0.42 * SAMPLE_H, FOCAL = 0.62 * SAMPLE_W

export function drawSample(c: OffscreenCanvasRenderingContext2D, job: SampleJob, k: number): void {
  const n = job.x.length - 1, step = job.lengthM / n
  // A place in metres along the lap, on the ground: the line is closed, so it runs on past the finish.
  const at = (m: number): [number, number] => {
    const f = (((m / job.lengthM) % 1) + 1) % 1
    return [atFraction(job.x, f), atFraction(job.y, f)]
  }
  const f = fractionAt(job.t, k / SAMPLE_FPS), m0 = f * job.lengthM
  const [cx, cy] = at(m0), [ax, ay] = at(m0 + 7), [bx, by] = at(m0 - 1)
  const h = Math.atan2(ay - by, ax - bx), cos = Math.cos(h), sin = Math.sin(h)
  /** The screen place of the point `side` metres left of the line, `m` metres along the lap; null behind the eye. */
  const see = (m: number, side: number, up = 0): [number, number, number] | null => {
    const [px, py] = at(m), [qx, qy] = at(m + step), l = Math.hypot(qx - px, qy - py) || 1
    const dx = px - ((qy - py) / l) * side - cx, dy = py + ((qx - px) / l) * side - cy
    const ahead = dx * cos + dy * sin, left = dy * cos - dx * sin
    return ahead < 0.8 ? null : [SAMPLE_W / 2 - (left / ahead) * FOCAL, HORIZON + ((EYE - up) / ahead) * FOCAL, FOCAL / ahead]
  }
  c.fillStyle = '#2b3a52'
  c.fillRect(0, 0, SAMPLE_W, HORIZON)
  c.fillStyle = '#26402f'
  c.fillRect(0, HORIZON, SAMPLE_W, SAMPLE_H)
  // Strips of road from far to near, each 2 m of the lap: two laps at one place show the same ones.
  const strip = (m: number, a: number, b: number, ink: string) => {
    const p = see(m, a), q = see(m, b), r = see(m + 2, b), s = see(m + 2, a)
    if (!p || !q || !r || !s) return
    c.fillStyle = ink
    c.beginPath()
    c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.lineTo(r[0], r[1]); c.lineTo(s[0], s[1])
    c.fill()
  }
  for (let j = Math.floor((m0 + FAR) / 2); j * 2 > m0; j--) {
    const m = 2 * j
    strip(m, -HALF_ROAD, HALF_ROAD, j % 2 ? '#4a4e57' : '#50545e')
    strip(m, HALF_ROAD, HALF_ROAD + KERB, j % 2 ? '#d9483b' : '#e8e8e8')
    strip(m, -HALF_ROAD - KERB, -HALF_ROAD, j % 2 ? '#d9483b' : '#e8e8e8')
    if (Math.abs(((m + 1) % job.lengthM) - 1) < 1.01) strip(m, -HALF_ROAD, HALF_ROAD, '#ffffff')   // the start line
    if (m % 50 === 0) {
      const p = see(m, HALF_ROAD + 2, 1.6)
      if (p) {
        const w = 1.9 * p[2], b = 0.8 * p[2]
        c.fillStyle = '#ffb21e'
        c.fillRect(p[0] - w / 2, p[1], w, b)
        c.fillStyle = '#15181e'
        c.font = `700 ${0.62 * p[2]}px sans-serif`
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillText(String(Math.round(m % job.lengthM)), p[0], p[1] + b / 2)
      }
    }
  }
  c.fillStyle = '#15181e'
  c.fillRect(0, SAMPLE_H - 28, SAMPLE_W, 28)
  c.fillStyle = '#dde1e8'
  c.font = '600 12px sans-serif'
  c.textBaseline = 'middle'
  c.textAlign = 'left'
  c.fillText('Sample lap, drawn by this browser', 8, SAMPLE_H - 20)
  c.textAlign = 'right'
  c.fillText(`frame ${k}`, SAMPLE_W - 8, SAMPLE_H - 20)
  const w = SAMPLE_W / BITS
  for (let b = 0; b < BITS; b++) {
    c.fillStyle = (k >> b) & 1 ? '#ffffff' : '#000000'
    c.fillRect(b * w, SAMPLE_H - 12, w, 12)
  }
}
