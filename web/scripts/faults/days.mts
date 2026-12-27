// SRV-103: make_day.py's days of four runs, read as the app reads them: what is measured of each run beside the others (src/app/dayRuns.ts), a line of JSON a day.
//   node_modules/.bin/tsx scripts/faults/days.mts DIR e000 e001 … >> DIR/days.jsonl; then make_day.py --set packdays --out DIR > web/scripts/faults/days.json
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ChapterFile } from '../../src/contracts'
const { analyzeDetailed } = await import('../../src/analysis/index'), { groupRecordings, readRecording } = await import('../../src/demux/index'), { loadCore } = await import('../../src/core/index'), { runsOf } = await import('../../src/app/dayRuns'), { firstOf } = await import('../../src/app/lead')
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), [dir, ...ids] = process.argv.slice(2)
const read = async (id: string) => { const name = 'GX019001.MP4', file = new File([readFileSync(join(dir!, id, name))], name) as unknown as ChapterFile['file']; return analyzeDetailed(await readRecording(groupRecordings([{ file, name } as ChapterFile])[0]!, undefined, { imu: true }), core, { key: id, name: id, bytes: 1 }) }
for (const id of ids) {
  const all = await Promise.all([1, 2, 3, 4].map((q) => read(`${id}${q}`))), ones = all.map(({ session: s }, k) => ({ s, at: `${9 + 2 * k}:00`, lead: firstOf(s, s.coaching?.page?.rows ?? []).lead })), { runs, numbers } = await runsOf(ones, 3)
  // Where the corners they are all measured on lie, for make_day.py to tell which of them a fault is at.
  const at = runs.findIndex((r) => !r.facts), { session: s, analysis } = all[at]!, { centroid } = analysis.asTrack(s.track.line, []), ref = s.laps.find((l) => l.n === s.corners?.refLapN)!
  const point = (d: number): [number, number] => { let b = ref.startIdx; for (let i = b; i <= ref.endIdx; i++) if (Math.abs(s.dist[i]! - s.dist[ref.startIdx]! - d) < Math.abs(s.dist[b]! - s.dist[ref.startIdx]! - d)) b = i; return [s.x[b]!, s.y[b]!] }
  console.log(JSON.stringify({ id, centroid, corners: s.corners!.list.map((c) => ({ n: c.n, apex: point(c.apexDist) })), numbers, runs }, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? Number(v.toFixed(7)) : v)))
}
