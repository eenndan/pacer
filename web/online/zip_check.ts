// npx tsx online/zip_check.ts: what zip.ts writes the system's own unzip reads, and what the system's zip presses zip.ts reads.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzip, zip } from './zip'

let bad = 0
const ok = (what: string, is: boolean): void => { console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`); if (!is) bad++ }
const dir = mkdtempSync(join(tmpdir(), 'zip-')), long = new Uint8Array(3e6).map((_, i) => (i * 7919) >> 3), files = [{ name: 'Open me.html', body: new Blob(['<p>é</p>'.repeat(500)]) }, { name: 'films/Köln 0.32.528.mp4', body: new Blob([long]) }, { name: 'empty', body: new Blob([]) }]
writeFileSync(join(dir, 'a.zip'), new Uint8Array(await (await zip(files)).arrayBuffer()))
const py = (code: string): string => execFileSync('python3', ['-I', '-c', code], { cwd: dir, encoding: 'utf8' })
ok('another program finds no fault with it', py("import zipfile; z = zipfile.ZipFile('a.zip'); print(z.testzip(), len(z.namelist()))").trim() === 'None 3')
py("import zipfile; a = zipfile.ZipFile('a.zip'); b = zipfile.ZipFile('b.zip', 'w', zipfile.ZIP_DEFLATED)\nfor n in a.namelist(): b.writestr(n, a.read(n))")
for (const f of ['a.zip', 'b.zip']) {
  const got = (await unzip(new Blob([readFileSync(join(dir, f))])))!
  ok(`${f}: every file is as it was`, got.size === 3 && (await Promise.all(files.map(async ({ name, body }) => Buffer.from(await (await got.get(name)!()).arrayBuffer()).equals(Buffer.from(await body.arrayBuffer()))))).every(Boolean))
}
ok('what is no zip is none', (await unzip(new Blob(['{"value":1}']))) === null)
process.exit(bad ? 1 : 0)
