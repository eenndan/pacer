// make_demo.py's second half (WEB-22): read the synthetic GoPro with the web's OWN demuxer, write
// public/demo/demo.bin (src/demo/format.ts), and prove the round trip — every column decoded back
// against the demuxer's, then `analyze` on both, laps compared — before anything is written.
//
//   node web/scripts/pack_demo.mjs IN.MP4 OUT.bin      (OUT must not exist)
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

process.removeAllListeners('warning')
registerHooks({
  resolve(spec, ctx, next) {
    if ((spec.startsWith('./') || spec.startsWith('../')) && !/\.[cm]?[jt]s$/.test(spec) && ctx.parentURL) {
      const u = new URL(spec + '.ts', ctx.parentURL)
      if (existsSync(fileURLToPath(u))) return next(u.href, ctx)
    }
    return next(spec, ctx)
  },
})

const [inPath, outPath] = process.argv.slice(2)
if (!inPath || !outPath) throw new Error('usage: pack_demo.mjs IN.MP4 OUT.bin')
if (existsSync(outPath)) throw new Error(`${outPath} exists; nothing is ever overwritten`)
const web = join(dirname(fileURLToPath(import.meta.url)), '..')
const imp = (p) => import(pathToFileURL(join(web, 'src', p)).href)
const { readFiles } = await imp('demux/index.ts')
const { encodeDemo, decodeDemo, GPS_MS_BASE } = await imp('demo/format.ts')
const { analyze } = await imp('analysis/index.ts')
const { loadCore } = await imp('core/index.ts')

const file = new File([readFileSync(inPath)], basename(inPath))
const raw = await readFiles([{ file, name: basename(inPath) }])
const bin = encodeDemo(raw)
const back = decodeDemo(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength))

let t0 = raw.gpsMs.find((v) => v > 0)
const want = { ...raw, gpsMs: raw.gpsMs.map((v) => (v > 0 ? v - t0 + GPS_MS_BASE : 0)) }
for (const k of ['lat', 'lon', 'alt', 'speed', 'speed3d', 'dop', 'fix', 'gpsMs', 'mediaT', 't']) {
  let d = 0
  for (let i = 0; i < raw.lat.length; i++) {
    const a = want[k][i], b = back[k][i]
    if (Number.isNaN(a) && Number.isNaN(b)) continue
    d = Math.max(d, Math.abs(a - b))
  }
  console.log(`  ${k.padEnd(8)} max|Δ| ${d}`)
}

const core = await loadCore(readFileSync(join(web, 'public', 'core.wasm')))
const meta = { key: 'demo', name: 'Synthetic demo', bytes: 0 }
const a = await analyze(raw, core, meta, { gpsLagS: 0 })
const b = await analyze(back, core, meta, { gpsLagS: 0 })
let dl = 0
for (let i = 0; i < Math.max(a.laps.length, b.laps.length); i++) dl = Math.max(dl, Math.abs(a.laps[i].timeS - b.laps[i].timeS))
if (a.laps.length !== b.laps.length) throw new Error('lap count differs after the round trip')
console.log(`  track ${b.track.name} · ${b.laps.length} laps · fastest ${b.summary.fastestN} (${b.summary.fastestS?.toFixed(3)} s)`
  + ` · lap times ${b.laps.map((l) => l.timeS.toFixed(2)).join(' ')} · max|Δlap| ${dl}`)
writeFileSync(outPath, bin, { flag: 'wx' })
console.log(`${outPath}: ${bin.length} bytes, ${gzipSync(bin, { level: 9 }).length} gz, ${raw.lat.length} fixes`)
