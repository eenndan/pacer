// A telemetry in full by lines.ts: each of the sample world's comes out as the very numbers that went in; how large, how large once compressed as well, and how long (SRV-99). No server: npx tsx scripts/wholes_try.ts
import { isDeepStrictEqual as eq } from 'node:util'
import { brotliCompressSync, constants } from 'node:zlib'
import { worldInSteps } from '../../web/src/social/synthetic'
import { answerIn, packedWhole, wholeAnswer } from '../src/lines'

const full = new Map<string, () => object>()
for (const _ of worldInSteps(undefined, full as never)) { /* all of it */ }
const all = [...full].map(([id, f]) => [id, JSON.stringify(f())] as const), kb = (s: string) => `${(s.length / 1024).toFixed(1)} KB (${(brotliCompressSync(s, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length / 1024).toFixed(1)} compressed)`
const plain = `{"value":{${all.map(([id, t]) => `${JSON.stringify(id)}:${t}`).join()}}}`
let short = '', back: unknown, put = Infinity, read = Infinity
for (let i = 0; i < 15; i++) {
  const a = performance.now()
  short = wholeAnswer(`{${all.map(([id, t]) => `${JSON.stringify(id)}:${JSON.stringify(packedWhole(JSON.parse(t) as object))}`).join()}}`, 'each')
  const b = performance.now()
  back = answerIn(JSON.parse(short) as { value: unknown }).value
  put = Math.min(put, b - a); read = Math.min(read, performance.now() - b)
}
const same = eq(back, (JSON.parse(plain) as { value: unknown }).value)
console.log(`${same ? 'ok  ' : 'FAIL'} ${all.length} telemetries: ${kb(plain)}, ${kb(short)} as lines; for 20 of them ${((put * 20) / all.length).toFixed(1)} ms to make short, ${((read * 20) / all.length).toFixed(1)} to read`)
if (!same || short.includes('"across":[') || short.includes('"speed":[')) process.exit(1)
