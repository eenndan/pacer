// Dev page for the Player (web/dev-video.html, `npm run dev` → /dev-video.html). Choose one or
// more video files (taken as chapters in name order): a fake Session is built over their
// durations — 10 Hz samples with mediaT = t, a lap every 19.7 s from 0.5 s — and each lap click reports the
// ms from the click to the first presented frame. Not part of the production build.

import { h, render } from 'preact'
import { useRef, useState } from 'preact/hooks'
import type { ChapterFile, Lap, Session } from '../contracts'
import { mark } from '../perf'
import { Player } from './Player'
import type { VideoSync } from './videoSync'

const LAP_S = 19.7 // not a multiple of the GOP: lap starts land mid-GOP, as on real footage
const FIRST_LAP_S = 0.5
const HZ = 10

function durationOf(file: File): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    const url = URL.createObjectURL(file)
    v.preload = 'metadata'
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(url)
      resolve(v.duration)
    }
    v.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(0)
    }
    v.src = url
  })
}

function fakeSession(files: ChapterFile[], durations: number[]): Session {
  const total = durations.reduce((a, b) => a + b, 0)
  const n = Math.floor(total * HZ) + 1
  const t = new Float64Array(n)
  for (let i = 0; i < n; i++) t[i] = i / HZ
  const starts = new Float64Array(durations.length)
  for (let k = 1; k < durations.length; k++) starts[k] = starts[k - 1]! + durations[k - 1]!
  const laps: Lap[] = []
  for (let s = FIRST_LAP_S, k = 1; s + LAP_S <= total + 1e-6; s += LAP_S, k++) {
    laps.push({
      n: k, startT: s, endT: s + LAP_S, timeS: LAP_S, startMediaT: s, endMediaT: s + LAP_S,
      startIdx: Math.round(s * HZ), endIdx: Math.round((s + LAP_S) * HZ), distanceM: 0, valid: true, clean: true,
    })
  }
  const z = new Float64Array(n)
  return {
    key: 'dev', name: files.map((f) => f.name).join(' + '), bytes: files.reduce((a, f) => a + f.file.size, 0),
    t, mediaT: t, x: z, y: z, dist: z, speed: z, laps,
    track: { name: null, provisional: true, line: [0, 0, 0, 0] },
    summary: { fastestN: null, fastestS: null, gapToSecondS: null, lapCount: laps.length, cleanCount: laps.length, spreadS: null, sigmaS: null },
    raw: {
      t, mediaT: t, lat: z, lon: z, alt: z, speed: z, dop: new Float32Array(n), fix: new Uint8Array(n),
      chapterFirstIdx: new Uint32Array(durations.length), chapterMediaStartS: starts, chapterDurationS: Float64Array.from(durations),
      camera: '', gps: 'none',
    },
  }
}

function Dev() {
  const [state, setState] = useState<{ session: Session; files: ChapterFile[] } | null>(null)
  const [lapN, setLapN] = useState<number | null>(null)
  const [idx, setIdx] = useState(-1)
  const [log, setLog] = useState<string[]>([])
  const api = useRef<VideoSync | null>(null)
  const idxRef = useRef<HTMLSpanElement>(null)

  // Each choice ADDS chapters (one picker per file works too); "reset" starts over.
  const chosen = useRef<File[]>([])
  const choose = async (e: Event): Promise<void> => {
    chosen.current = [...chosen.current, ...((e.target as HTMLInputElement).files ?? [])]
    const list = [...chosen.current].sort((a, b) => a.name.localeCompare(b.name))
    const files = list.map((file) => ({ file, name: file.name }))
    const durations = await Promise.all(list.map(durationOf))
    setState({ session: fakeSession(files, durations), files })
    setLog([`chapters: ${durations.map((d) => d.toFixed(3)).join(', ')} s`])
  }

  const clickLap = (lap: Lap): void => {
    mark('drop') // the perf baseline: first-frame is measured from here
    const t0 = performance.now()
    setLapN(lap.n)
    const sync = api.current
    if (!sync) return
    sync.onSeekFrame = (ms) => {
      sync.onSeekFrame = null
      const total = performance.now() - t0
      setLog((l) => [`lap ${lap.n}: seek→frame ${ms.toFixed(0)} ms, click→frame ${total.toFixed(0)} ms`, ...l].slice(0, 40))
    }
    sync.playLap(lap)
  }

  const gap = (): void => {
    const s = api.current
    if (s) setLog((l) => [`chapter gap: ${s.lastChapterGapMs?.toFixed(0) ?? '—'} ms`, ...l])
  }

  const picker = h('div', null,
    h('span', null, 'Add video(s) — chapters, in name order: '),
    h('input', { type: 'file', multiple: true, accept: 'video/*', onChange: choose }),
    h('button', { type: 'button', onClick: () => { chosen.current = []; setState(null); setLapN(null) } }, 'reset'))
  if (!state) return picker
  return [
    h('div', { style: 'min-height:0;display:flex' },
      h(Player, {
        session: state.session, files: state.files, lapN, apiRef: api,
        onFrame: (i: number) => {
          if (idxRef.current) idxRef.current.textContent = String(i)
          if (i < 0) setIdx(i)
        },
        onUnsupported: () => setLog((l) => ['unsupported', ...l]),
      })),
    h('div', { style: 'overflow:auto' },
      picker,
      h('div', null, 'sample ', h('span', { ref: idxRef, id: 'idx' }, String(idx))),
      h('button', { type: 'button', onClick: gap }, 'show chapter gap'),
      h('ol', { style: 'padding-left:20px' }, state.session.laps.map((lap) =>
        h('li', { key: lap.n },
          h('button', { type: 'button', onClick: () => clickLap(lap), 'data-lap': lap.n },
            `Lap ${lap.n} (${lap.startMediaT.toFixed(1)}–${lap.endMediaT.toFixed(1)} s)`)))),
      h('pre', { id: 'log', style: 'white-space:pre-wrap;font-size:12px' }, log.join('\n'))),
  ]
}

render(h(Dev, null), document.getElementById('root')!)
