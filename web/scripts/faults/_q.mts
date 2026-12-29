import { readFileSync } from 'node:fs'
const { analyzeDetailed } = await import('../../src/analysis/index'), { loadCore } = await import('../../src/core/index'), F = await import('../../src/analysis/asFilmed'), { placeAt, timeAt, seedOf } = await import('../../src/compare/truth'), { unseen, stops } = await import('../../src/analysis/unseen'), { joinedOf, joinedSays } = await import('../../src/analysis/joined'), { degraded, lowGps } = await import('../../src/analysis/timing'), { leadOf } = await import('../../src/app/lead')
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
for (const cn of ['club']) for (const m of F.cases(F.CIRCUITS[cn]!, 3)) for (const known of [false, true]) {
  if (/do not say so/.test(m.name)) continue
  const L = m.circuit.length, { session: s, analysis } = analyzeDetailed(m.raw as any, core, { key: 'k', name: 'n', bytes: 1 }, { gpsLagS: 0, deferG: true, tracks: known ? [seedOf(/other way/.test(m.name) ? F.CIRCUITS[cn]! : m.circuit, /eleven/.test(m.name) ? F.BESIDE_ON_M : 0)] : [] })
  const a = m.at(0.5), whole = Math.floor((placeAt(a.drive, a.drive.t.at(-1)! - 0.2) - 170) / L), valid = s.laps.filter((l) => l.valid), clean = valid.filter((l) => l.clean), best = valid.find((l) => l.n === s.summary.fastestN)
  const says = [...(s.raw.absentChapters?.length ? ['PART MISSING'] : !s.track.provisional && s.timing && degraded(s.timing) ? [lowGps(s.timing) ? 'WEAK' : 'ESTIMATED'] : []), ...unseen(s.raw, s.laps), ...stops(s), joinedSays(joinedOf(s.laps), best?.timeS ?? 0, (x: number) => x.toFixed(3)), s.track.unpassed ? 'UNPASSED' : '', s.notice ?? ''].filter(Boolean)
  console.log(`${known ? 'saved' : 'new  '} ${m.name}: ${valid.length} laps, ${clean.length} count${best?.unsure ? ', BEST UNSURE' : ''}; out ${s.laps.filter((l) => !l.valid).map((l) => `${l.n}:${l.timeS.toFixed(0)}s ${analysis.reasons.get(l.n) ?? '-'}`).join(' ')}\n      ${says.join(' // ')}`)
}
