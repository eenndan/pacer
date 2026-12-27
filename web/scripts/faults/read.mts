// SRV-100: made-up drivers' recordings (make_faults.py), read as the app reads one: the facts its first page is made of (src/app/lead.ts), a line of JSON each. Then pack.py.
//   node_modules/.bin/tsx scripts/faults/read.mts DIR/fresh000 DIR/fresh001 … >> DIR/read.jsonl
import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { ChapterFile } from '../../src/contracts'

const { analyzeDetailed } = await import('../../src/analysis/index'), { groupRecordings, readRecording } = await import('../../src/demux/index'), { loadCore } = await import('../../src/core/index')
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
for (const dir of process.argv.slice(2)) {
  const name = 'GX019001.MP4', file = new File([readFileSync(join(dir, name))], name) as unknown as ChapterFile['file']
  const raw = await readRecording(groupRecordings([{ file, name } as ChapterFile])[0]!, undefined, { imu: true }), { session: s, analysis: a } = analyzeDetailed(raw, core, { key: 'k', name: 'n', bytes: 1 })
  // Where each corner's apex lies on the Earth, for pack.py to tell which of the driver's it is.
  const { centroid } = a.asTrack(s.track.line, []), ref = s.laps.find((l) => l.n === s.corners?.refLapN)
  const at = (d: number): [number, number] => { let b = ref!.startIdx; for (let i = b; i <= ref!.endIdx; i++) if (Math.abs(s.dist[i]! - s.dist[ref!.startIdx]! - d) < Math.abs(s.dist[b]! - s.dist[ref!.startIdx]! - d)) b = i; return [s.x[b]!, s.y[b]!] }
  const fade = s.stats?.pace?.rows.find((r) => r.caption.startsWith('trend'))
  console.log(JSON.stringify({ id: basename(dir), rows: s.coaching?.page?.rows ?? [], habits: s.coaching?.page?.habits ?? {}, exit: s.stats?.straights?.note ?? '', trend: fade ? [fade.caption, fade.value] : null, centroid,
    corners: s.corners?.list.map((c) => { const k = s.stats?.corners.findIndex((r) => r.n === c.n) ?? -1, tip = s.stats?.cellTip?.crn?.[k]; return { n: c.n, apex: at(c.apexDist), tip: [tip?.[2] ?? 0, tip?.[5] ?? null] } }) ?? [] }))
}
