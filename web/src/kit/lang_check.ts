// Dates, digits and usernames, whatever language the machine speaks (SRV-105): lang.ts, social/handle.ts and scripts/cut-plugin.mjs; and no date in the app is written in the machine's own.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
// @ts-expect-error a plain .mjs build script, no declarations
import { cutCss } from '../../scripts/cut-plugin.mjs'
import { handleOf } from '../social/handle'
import { readTime } from '../social/strive'

const web = fileURLToPath(new URL('../..', import.meta.url)), wrong: string[] = []
for (const f of ['src', 'online'].flatMap((d) => (readdirSync(join(web, d), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/lang(_check)?\.ts$/.test(f)).map((f) => join(d, f))))
  readFileSync(join(web, f), 'utf8').split('\n').forEach((l, i) => { if (/(DateTimeFormat|toLocale(Date|Time)String)\(\s*(\)|undefined|navigator)|new Date\([^)]*\)\.toLocaleString\(\s*(\)|undefined)/.test(l)) wrong.push(`${f}:${i + 1} writes a date in the machine's language: LANG of kit/lang.ts in place of undefined`) })
if (wrong.length) { console.error(wrong.map((w) => `FAIL  ${w}`).join('\n')); process.exit(1) }

// Each on a machine of its own.
const said = (LC_ALL: string) => spawnSync(process.execPath, ['--import', 'tsx', '-e', `import('${join(web, 'src/kit/lang.ts')}').then(({ LANG }) => { const d = new Date(2027, 0, 3, 21, 5); console.log(d.toLocaleDateString(LANG, { weekday: 'long', day: 'numeric', month: 'long' }) + ' | ' + d.toLocaleTimeString(LANG, { hour: 'numeric', minute: '2-digit' })) })`], { cwd: web, encoding: 'utf8', env: { ...process.env, LC_ALL, LANG: LC_ALL } }).stdout.trim().replace(/\u202f/g, ' ')
assert.equal(said('de_DE.UTF-8'), 'Sunday 3 January | 21:05')
assert.equal(said('fi_FI.UTF-8'), 'Sunday 3 January | 21:05')
assert.match(said('ar_EG.UTF-8'), /^Sunday 3 January \| 9:05 pm$/i)
assert.equal(said('en_US.UTF-8'), 'Sunday, January 3 | 9:05 PM')
assert.equal(said('en_GB.UTF-8'), 'Sunday 3 January | 21:05')

for (const t of ['45.3', '45,3', ' 45,3 ', '\u0664\u0665\u066b\u0663', '\u06f4\u06f5,\u06f3', '\uff14\uff15\uff0e\uff13', '\u096a\u096b.\u0969']) assert.equal(readTime(t), 45.3, t)
assert.equal(readTime('\u0661:\u0660\u0662\u066b\u0663\u0664\u0665'), 62.345)
assert.equal(readTime('\uff11\uff1a\uff10\uff12'), 62)
assert.equal(readTime('quick'), null)

for (const [name, is] of [['Bo', 'bo'], ['Jørgen Weiß', 'jorgen_weiss'], ['Юрий Щербаков', 'yurii_shcherbakov'], ['Γιώργος', 'giorgos'], ['🏎️ Max', 'max'], ['İlker', 'ilker'], ['李', 'kart_1007'], ['محمد', 'kart_1007'], ['A', 'kart_1007'], [' ', '']] as const) assert.equal(handleOf(name, 7), is)
for (const [n, s, m] of [['Maximiliane-Theodora von Hohenbrandenburg', 1, 20], ['Østergård-Łukasz', -4.5, 16], ['名', 4294967295, 16]] as const) assert.match(handleOf(n, s, m), new RegExp(`^[a-z0-9_]{2,${m}}$`))

// What is offered may be had: the server keeps some for itself.
const kept = new RegExp(/RESERVED = \/(.*)\/\n/.exec(readFileSync(join(web, '../server/src/domains/account.ts'), 'utf8'))![1]!)
assert.ok(kept.test('driver_1007') && !kept.test(handleOf('李', 7)) && !kept.test(handleOf('محمد', 4294967295, 16)))

assert.equal(cutCss('.a { overflow: hidden; text-overflow: ellipsis; }'), '.a { overflow: hidden; text-overflow: ellipsis; unicode-bidi: plaintext; text-align: -webkit-match-parent; text-align: match-parent; }')
assert.equal(cutCss('.a{text-align:right;text-overflow:ellipsis}.b{color:red}'), '.a{text-align:right;text-overflow: ellipsis; unicode-bidi: plaintext;}.b{color:red}')

// What the server's scripts read of the app they read with plain node, which finds no '../kit/lang' without its ending: every such file, so a new import in one is seen here and not on GitHub alone.
const at = join(web, '../server/scripts'), read = new Set((readdirSync(at, { recursive: true }) as string[]).filter((f) => f.endsWith('.mjs')).flatMap((f) => [...readFileSync(join(at, f), 'utf8').matchAll(/(?:from |import\()'[./]*web\/(src\/[^']+\.ts)'/g)].map((m) => m[1]!)))
assert.ok(read.has('src/days/when.ts'), 'the files the server reads are not found any more')
for (const f of read) { const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import('${join(web, f)}')`], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } }); assert.equal(r.status, 0, `${f} is read by the server's scripts with plain node: ${/Error.*/.exec(r.stderr)?.[0]}`) }
console.log('ok    dates in English with the machine\'s clock, digits of five scripts, usernames of six, and a cut that keeps the beginning')
