/// <reference types="node" />
// One of odd.ts's drives as another logger's file, for a walk or a look by hand: npx tsx src/analysis/odd_file.ts <out.vbo> <club | fast | tight | long> <seed> <a part of its name>
import { writeFileSync } from 'node:fs'
import { vboOf } from '../demux/logger_synth'
import { odd } from './odd'

const [out, name, seed, of] = process.argv.slice(2), one = odd(name!, Number(seed)).find((o) => o.name.includes(of!))
if (!one) throw new Error(`no drive is called that: ${odd(name!, 1).map((o) => o.name).join(' · ')}`)
writeFileSync(out!, vboOf(one.raw))
