// SRV-103: make_day.py's pairs of runs, read as the app reads them: what is measured between the two (src/app/runs.ts factsOf), a line of JSON each, and what truly changed.
//   node_modules/.bin/tsx scripts/faults/pairs.mts DIR d000 d001 … >> DIR/pairs.jsonl; then make_day.py --set pack --out DIR > web/scripts/faults/pairs.json
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ChapterFile } from '../../src/contracts'
const { analyzeDetailed } = await import('../../src/analysis/index'), { groupRecordings, readRecording } = await import('../../src/demux/index'), { loadCore } = await import('../../src/core/index'), { factsOf } = await import('../../src/app/runs'), { firstOf } = await import('../../src/app/lead')
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), [dir, ...ids] = process.argv.slice(2)
const read = async (id: string) => { const name = 'GX019001.MP4', file = new File([readFileSync(join(dir!, id, name))], name) as unknown as ChapterFile['file']; return analyzeDetailed(await readRecording(groupRecordings([{ file, name } as ChapterFile])[0]!, undefined, { imu: true }), core, { key: id, name: id, bytes: 1 }) }
for (const id of ids) {
  const { session: then, analysis } = await read(`${id}a`), { session: now } = await read(`${id}b`), asTrack = analysis.asTrack(then.track.line, []), truth = JSON.parse(readFileSync(join(dir!, `${id}.json`), 'utf8')), { lead } = firstOf(then, then.coaching?.page?.rows ?? []), f = await factsOf(then, now, lead)
  // Where each corner's apex lies on the Earth, for make_day.py to tell which of them the fault is at.
  const { centroid } = asTrack, ref = then.laps.find((l) => l.n === then.corners?.refLapN)!, at = (d: number): [number, number] => { let b = ref.startIdx; for (let i = b; i <= ref.endIdx; i++) if (Math.abs(then.dist[i]! - then.dist[ref.startIdx]! - d) < Math.abs(then.dist[b]! - then.dist[ref.startIdx]! - d)) b = i; return [then.x[b]!, then.y[b]!] }
  console.log(JSON.stringify({ id, kind: truth.kind, fault: truth.fault, size: truth.size, centroid, corners: then.corners?.list.map((c) => ({ n: c.n, apex: at(c.apexDist) })) ?? [], lap: truth.lap, brought: truth.still - truth.loss, lead: lead && [lead.n, lead.why], f }, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? Number(v.toFixed(7)) : v)))
}
