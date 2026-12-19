// Dev page (web/dev-export.html, not a production build input): pick a video, lay a fake one-lap
// Session over it — 60 s from 5 s in, a 100 m circle, a sinusoidal speed — and export it through
// the real ExportButton. Also draws one overlay frame on a canvas for a look at the design.
import { h, render } from 'preact'
import type { ChapterFile, Lap, Session } from '../contracts'
import { ExportButton } from './ExportButton'
import { drawOverlay } from './overlay'

const HZ = 10
const LAP0 = 5
const LAP_S = 60
const R = 100

const q = new URLSearchParams(location.search)
const OPFS_NAME = 'dev-export.mp4'

if (q.has('nopicker')) delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
if (q.has('opfs')) {
  // an automated run cannot answer the native dialog: hand back an OPFS file instead
  window.showSaveFilePicker = async () => {
    const root = await navigator.storage.getDirectory()
    return root.getFileHandle(OPFS_NAME, { create: true })
  }
}

declare global {
  interface Window { __devExportFile?: () => Promise<File> }
}
window.__devExportFile = async () => (await (await navigator.storage.getDirectory()).getFileHandle(OPFS_NAME)).getFile()

function videoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.onloadedmetadata = () => { resolve(v.duration); URL.revokeObjectURL(v.src) }
    v.onerror = () => resolve(LAP0 + LAP_S + 5)
    v.src = URL.createObjectURL(file)
  })
}

function fakeSession(file: File, durS: number): Session {
  const n = Math.floor(durS * HZ) + 1
  const t = new Float64Array(n), mediaT = new Float64Array(n)
  const x = new Float64Array(n), y = new Float64Array(n), dist = new Float64Array(n), speed = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const s = i / HZ
    t[i] = s; mediaT[i] = s
    const a = ((s - LAP0) / LAP_S) * 2 * Math.PI
    x[i] = R * Math.sin(a); y[i] = -R * Math.cos(a)
    speed[i] = 15 + 6 * Math.sin(3 * a)
    if (i) dist[i] = dist[i - 1] + speed[i] / HZ
  }
  const lap: Lap = {
    n: 1, startT: LAP0, endT: LAP0 + LAP_S, timeS: LAP_S, startMediaT: LAP0, endMediaT: LAP0 + LAP_S,
    startIdx: LAP0 * HZ, endIdx: (LAP0 + LAP_S) * HZ, distanceM: 2 * Math.PI * R, valid: true, clean: true,
  }
  return {
    key: 'dev', name: file.name, bytes: file.size, t, mediaT, x, y, dist, speed, laps: [lap],
    track: { name: null, provisional: true, line: [0, -R - 10, 0, -R + 10] },
    summary: { fastestN: 1, fastestS: LAP_S, gapToSecondS: null, lapCount: 1, cleanCount: 1, spreadS: null, sigmaS: null },
    raw: {
      t, mediaT, lat: new Float64Array(n), lon: new Float64Array(n), alt: new Float64Array(n), speed,
      dop: new Float32Array(n), fix: new Uint8Array(n).fill(3), chapterFirstIdx: Uint32Array.of(0),
      chapterMediaStartS: Float64Array.of(0), chapterDurationS: Float64Array.of(durS), camera: '', gps: 'GPS9',
    },
  }
}

function preview(s: Session) {
  const c = document.getElementById('preview') as HTMLCanvasElement
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, c.height)
  g.addColorStop(0, '#9cc4e4'); g.addColorStop(0.5, '#d8d4c8'); g.addColorStop(1, '#55584f')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, c.width, c.height)
  const i = (LAP0 + 20) * HZ, i0 = i - 24
  drawOverlay(ctx, c.width, c.height, {
    lapN: 1, lapElapsedS: 20, lapTimeS: LAP_S, isBest: true, speedMs: s.speed[i],
    trackX: Float32Array.from(s.x.subarray(LAP0 * HZ, (LAP0 + LAP_S) * HZ + 1)),
    trackY: Float32Array.from(s.y.subarray(LAP0 * HZ, (LAP0 + LAP_S) * HZ + 1)),
    markerX: s.x[i], markerY: s.y[i],
    tailX: Float32Array.from(s.x.subarray(i0, i + 1)), tailY: Float32Array.from(s.y.subarray(i0, i + 1)),
  })
}

document.getElementById('pick')!.addEventListener('change', async (ev) => {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  const session = fakeSession(file, await videoDuration(file))
  const files: ChapterFile[] = [{ file, name: file.name }]
  preview(session)
  render(h(ExportButton, { session, files }), document.getElementById('ui')!)
})
