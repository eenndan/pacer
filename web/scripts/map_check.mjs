// Which file is which, in index.html (map-plugin.mjs, SRV-100): what the page's own line makes of it is what the build and the policy think it makes, and what a file is called does not hang on what others there are.
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { called, filesOf, mapOf, writeMap } from './map-plugin.mjs'

const of = { LapPage: 'aB-_9', 'LapPage.css': '01234', s5w: 'zzzzz' }, html = `<body>${writeMap(Object.entries(of))}</body>`
const all = { LapPage: './assets/LapPage-aB-_9.js', 'LapPage.css': './assets/LapPage-01234.css', s5w: './assets/s5w-zzzzz.js' }, page = { document: { createElement: () => ({}), currentScript: { after: (s) => { page.made = s } } } }
page.self = page
runInNewContext(/<script>(.*)<\/script>/.exec(html)[1], page)
assert.equal(page.made.type, 'importmap')
assert.equal(page.made.textContent, mapOf(html))   // to the letter: the policy has its hash
assert.equal(mapOf(html), JSON.stringify({ imports: { LapPage: all.LapPage, s5w: all.s5w } }))   // nobody imports a style sheet
assert.equal(JSON.stringify(page.pacerFiles), JSON.stringify(all))
assert.deepEqual(filesOf(html), all)
assert.equal(mapOf('<body></body>'), null)

const files = [['1', 's', 'src/b.ts'], ['2', 's', 'src/a.ts'], ['3', 'Line.css', 'src/x.tsx'], ['4', 'Line.css', 'src/y.tsx'], ['5', 'say', 'src/say.ts']].map(([file, stem, from]) => ({ file, stem, from })), is = called(files)
assert.equal(new Set(is.values()).size, 5)
assert.equal(is.get('5'), 'say')
for (const f of ['3', '4']) assert.match(is.get(f), /^Line\w\w\.css$/)
assert.deepEqual([...called([...files].reverse())].sort(), [...is].sort())
const more = called([...files, { file: '6', stem: 's', from: 'src/c.ts' }])
for (const f of ['1', '2', '3', '4', '5']) assert.equal(more.get(f), is.get(f))
console.log('ok    the map of files: made in the page as the build has it, and each keeps what it is called when another comes')
