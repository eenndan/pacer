// npx tsx online/zip_check.ts: what zip.ts writes the system's own unzip reads, and what the system's zip presses zip.ts reads.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lapsOf } from './fromFile'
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
// One that was made to do harm: 200 MB of nothing in 200 KB, which says that it is 10 bytes long; and one that says how long it is, and is more than there may be.
py("import zipfile, struct; z = zipfile.ZipFile('c.zip', 'w', zipfile.ZIP_DEFLATED); z.writestr('films/x.mp4', bytes(200_000_000)); z.close(); b = bytearray(open('c.zip', 'rb').read()); i = b.rfind(b'PK\\x01\\x02'); struct.pack_into('<I', b, i + 24, 10); open('c.zip', 'wb').write(b)")
py("import zipfile; z = zipfile.ZipFile('d.zip', 'w', zipfile.ZIP_DEFLATED)\nwith z.open('films/x.mp4', 'w') as f:\n  for _ in range(600): f.write(bytes(1_000_000))\nz.close()")
for (const [f, what] of [['c.zip', 'larger than it says'], ['d.zip', 'larger than anything of ours']] as const) ok(`a file that is ${what} is not blown up`, await (await unzip(new Blob([readFileSync(join(dir, f))])))!.get('films/x.mp4')!().then(() => false, () => true))
ok('what is no zip is none', (await unzip(new Blob(['{"value":1}']))) === null)
// Laps out of a file that was changed (fromFile.ts): one that is broken stops no other, and two thousand names over one body are read once.
const lap = { id: 'l1', lap_time_s: 43.2, trace: { t: [0, 43.2] }, track_name: 'Quillmere', created_at: 1.8e12 }, odd = { toString: 1, valueOf: 1 }, data = JSON.stringify({ from: 'Pacer', laps: [lap, null, 7, { ...lap, id: odd }, { ...lap, id: 'l2', track_name: odd, created_at: 'soon', caption: odd }, { ...lap, id: 'l3', lap_time_s: '43' }], pad: 'x'.repeat(4e6) })
const some = await lapsOf([new File([data], 'pacer.json')]).catch(() => [])
ok('laps with what is no text, no time and no day in them: the good ones are there', some.length === 3 && some.some((l) => l.label === '0:43.200 Quillmere, 2027-01-15') && some.some((l) => /, no day$/.test(l.label ?? '')))
writeFileSync(join(dir, 'e.json'), data)
py("import zipfile, struct; z = zipfile.ZipFile('e.zip', 'w', zipfile.ZIP_DEFLATED); z.write('e.json', 'pacer.json'); z.close(); b = open('e.zip', 'rb').read(); i = b.rfind(b'PK\\x01\\x02'); j = b.rfind(b'PK\\x05\\x06'); e = bytearray(b[j:]); n = 2000; struct.pack_into('<HHI', e, 8, n, n, (j - i) * n); open('e.zip', 'wb').write(b[:i] + b[i:j] * n + bytes(e))")
const from = performance.now(), many = await lapsOf([new File([readFileSync(join(dir, 'e.zip'))], 'e.zip')]).catch(() => [])
ok(`two thousand names over one body: read once, ${((performance.now() - from) / 1000).toFixed(1)} s`, many.length === 3 && performance.now() - from < 3000)
process.exit(bad ? 1 : 0)
