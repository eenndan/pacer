// The scripts of the server and of the page run where people have them: `~/Library/…`, "My Drive", a folder with an umlaut. A file's own place taken from its address by `.pathname` has %20 in it there, and `npm run dev`
// ended without a word (SRV-102). By `fileURLToPath` alone. Started for real in such a folder: server/scripts/first_try.mjs.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url)), wrong = []
for (const dir of ['server/scripts', 'web/scripts', 'web/online', 'web/src']) for (const f of readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(m?[jt]s|tsx)$/.test(f))) {
  readFileSync(join(root, dir, f), 'utf8').split('\n').forEach((l, i) => { if (/import\.meta\.url\)+\.pathname/.test(l)) wrong.push(`${dir}/${f}:${i + 1}`) })
}
if (wrong.length) { console.error(`A place on the disk is fileURLToPath(new URL(…, import.meta.url)), not its .pathname: a space in it is %20 there.\n${wrong.map((w) => `  ${w}`).join('\n')}`); process.exit(1) }
console.log('ok    no script takes its place on the disk by the .pathname of import.meta.url')
