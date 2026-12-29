// `node online/typecheck.mjs`: the source as the online build reads it (instead.mjs) through tsc: a word put in place of another may name what is not imported (SRV-16).
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WORDS } from './instead.mjs'

const web = fileURLToPath(new URL('..', import.meta.url)), box = join(web, 'node_modules/.cache/online-types'), at = join(box, 'web')
rmSync(box, { recursive: true, force: true })
mkdirSync(at, { recursive: true })
for (const d of ['src', 'online', 'tsconfig.json', 'package.json']) cpSync(join(web, d), join(at, d), { recursive: true })
for (const d of ['src', 'package.json', 'tsconfig.json']) cpSync(join(web, '../server', d), join(box, 'server', d), { recursive: true })
symlinkSync(join(web, 'node_modules'), join(at, 'node_modules'))
symlinkSync(join(web, '../server/node_modules'), join(box, 'server/node_modules'))
for (const [file, from, to] of WORDS) { const f = join(at, 'src', file); writeFileSync(f, readFileSync(f, 'utf8').split(from).join(to)) }
const c = JSON.parse(readFileSync(join(at, 'tsconfig.json'), 'utf8'))
writeFileSync(join(at, 'tsconfig.json'), JSON.stringify({ ...c, compilerOptions: { ...c.compilerOptions, noUnusedLocals: false }, include: ['src', 'online'] }))
const r = spawnSync(process.execPath, [join(web, 'node_modules/typescript/bin/tsc'), '--noEmit', '-p', at], { cwd: at, stdio: 'inherit' })
process.exit(r.status ?? 1)
