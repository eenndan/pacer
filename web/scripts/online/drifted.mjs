// Two laps whose GPS drifted, with made-up films of a road (src/analysis/madeFilm.ts) that say where they really were: for laid.mjs and outlasts.mjs. PACER_FFMPEG names the program.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { madeRoad, shot } from '../../src/analysis/madeFilm.ts'
import { WIDE } from '../../src/analysis/pictures.ts'

const dir = mkdtempSync(join(tmpdir(), 'pacer-laid-')), HIGH = 40, N = 401
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
/** A round of an oval, 800 m, with four corners; `east`: how far GPS had it off, m, and it says a part of that itself. */
export function lap(pace, east) {
  const x = [], y = [], t = [], speed = [], off = (f) => east * Math.sin(2 * Math.PI * f)
  for (let i = 0, s = 0; i < N; i++) {
    const f = i / (N - 1), m = f * 800, k = Math.floor(m / 200) % 4, u = m % 200, r = 60 / (Math.PI / 2), turn = Math.max(0, Math.min(1, (u - 140) / 60)), v = (22 - 9 * Math.sin(Math.PI * Math.max(0, Math.min(1, (u - 110) / 90)))) * pace
    if (i) s += 2 / v
    let px = -70 + Math.min(u, 140), py = -70 - r
    if (turn) { const w = (turn * Math.PI) / 2; px = 70 + r * Math.sin(w); py = -70 - r * Math.cos(w) }
    const c = [1, 0, -1, 0][k], d = [0, 1, 0, -1][k]
    x.push(px * c - py * d + off(f)); y.push(px * d + py * c + off(f)); t.push(Math.round(s * 1000) / 1000); speed.push(v)
  }
  return { lengthM: 800, x, y, t, speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed), drift: Array.from({ length: 66 }, (_, i) => Math.round(6 * off(Math.floor(i / 2) / 32))) }
}
const road = madeRoad(960)
export function film(l, name, across) {
  const T = l.t.at(-1), n = Math.round((T + 2) * 30), raw = new Uint8Array(n * WIDE * HIGH), at = (t) => { if (t <= 0) return t * l.speed[0]; if (t >= T) return 800 + (t - T) * l.speed.at(-1); const i = l.t.findIndex((v) => v > t); return 2 * (i - 1 + (t - l.t[i - 1]) / (l.t[i] - l.t[i - 1])) }
  for (let i = 0; i < n; i++) shot(road, HIGH, at(i / 30 - 1), across, 3 * Math.sin(i / 40), Math.sin(i / 23), raw, i * WIDE * HIGH, false)
  const [from, to] = [join(dir, `${name}.raw`), join(dir, `${name}.mp4`)]
  writeFileSync(from, raw)
  const r = spawnSync(process.env.PACER_FFMPEG ?? 'ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${WIDE}x${HIGH}`, '-r', '30', '-i', from, '-vf', 'scale=480:160:flags=neighbor,format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-g', '30', '-map_metadata', '-1', '-movflags', '+faststart', to], { encoding: 'utf8' })
  if (r.status) throw new Error(r.stderr || String(r.error))
  const video = readFileSync(to)
  return { video, figures: { bytes: video.length, width: 480, height: 160, durationS: n / 30, fps: 30, t: l.t.map((t) => t + 1) } }
}
/** Posts it, with its film, by one who is signed in on `page`. */
export async function share(page, ask, l, name, track, caption) {
  const post = await ask('social/share', { key: crypto.randomUUID(), track, lapTimeS: l.t.at(-1), trace: l, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility: 'public' }), f = film(l, name, name === 'one' ? 0.2 : -0.3)
  const key = await page.evaluate(async (b64) => (await (await fetch('/api/blob', { method: 'PUT', body: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) })).json()).value.key, f.video.toString('base64'))
  await ask('social/setMedia', post.id, { state: 'ready', video: { $blob: key }, ...f.figures })
  return post
}
