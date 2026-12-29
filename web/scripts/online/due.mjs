// The page's own records on their way to the server, and what comes in between (SRV-87): PACER_SERVER=http://127.0.0.1:8787 node scripts/online/due.mjs
// online/store.ts itself in a page with nothing else, and a real server behind it. What was written here has to be there in the end, and nothing older over it.
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'esbuild'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', salt = Math.random().toString(36).slice(2, 7), web = fileURLToPath(new URL('../..', import.meta.url)), C = 'cut-notes'
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : ` ${JSON.stringify(more)}`}`) }
/** What Vite gives as an address (`…?url`, `…?worker&url`): none of it is used here. */
const addresses = { name: 'addresses', setup(b) { b.onResolve({ filter: /\?/ }, (a) => ({ path: a.path, namespace: 'address' })); b.onLoad({ filter: /./, namespace: 'address' }, () => ({ contents: "export default ''" })) } }
const js = (await build({ stdin: { contents: `import { collection, restore } from './online/store'\nimport { ask } from './online/wire'\nwindow.T = { notes: collection('${C}'), restore, ask }`, resolveDir: web, loader: 'ts' },
  bundle: true, write: false, format: 'iife', target: 'chrome120', jsx: 'automatic', jsxImportSource: 'preact', define: { 'import.meta.env.VITE_ONLINE': '"1"', 'import.meta.env': '{}', 'import.meta.url': '"http://x/"' }, loader: { '.css': 'empty' }, plugins: [addresses], logLevel: 'error',
})).outputFiles[0].text
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block' })
  await ctx.route('**/due.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><script src="/due.js"></script>' }))
  await ctx.route('**/due.js', (r) => r.fulfill({ contentType: 'text/javascript', body: js }))
  const page = await ctx.newPage(), open = () => page.goto(`${BASE}/due.html`)
  page.on('pageerror', (e) => ok('no error in the page', false, e.message))
  await open()
  const ask = (path, ...args) => page.evaluate(([path, args]) => window.T.ask(path, args), [path, args])
  await ask('more/account/local', `due_${salt}`); const me = (await ask('social/me')).id
  await page.evaluate((id) => localStorage.setItem('pacer.online.who', id), me)
  await open()
  const there = async () => Object.fromEntries((await ask('more/kept/since', null, me)).records.filter((r) => r.c === C).map((r) => [r.id, r.v]))
  const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await page.waitForTimeout(150) } return false }
  const put = (...them) => page.evaluate((them) => window.T.notes.put(...them), them), get = (id) => page.evaluate((id) => window.T.notes.get(id), id)
  await put({ id: 'one', text: 'One' })
  ok('a record goes up', await until(async () => (await there()).one?.text === 'One'), await there())

  /** The page ends with the first of what it writes, as a tab that is closed does. */
  const shut = async (what) => {
    await page.evaluate(async (what) => {
      const real = IDBDatabase.prototype.transaction
      let n = 0
      IDBDatabase.prototype.transaction = function (s, mode, ...more) { if (mode === 'readwrite' && n++) throw new Error('closed'); return real.call(this, s, mode, ...more) }
      const T = window.T
      await ({ put: () => T.notes.put({ id: 'two', text: 'Two' }), change: () => T.notes.change('one', (was) => ({ ...was, text: 'Other' })), remove: () => T.notes.remove('one'), restore: () => T.restore([{ c: T.notes.name, v: { id: 'three', text: 'Three' } }]) })[what]().catch(() => {})
    }, what)
    await open()
  }
  for (const [how, is] of [['put', (all) => all.two?.text === 'Two'], ['change', (all) => all.one?.text === 'Other'], ['restore', (all) => all.three?.text === 'Three'], ['remove', (all) => all.one === null]]) {
    await shut(how)
    ok(`the tab is closed as soon as it is written (${how}): it goes up the next time`, await until(async () => is(await there())), await there())
  }

  // The server takes no id as long as this one.
  const long = 'x'.repeat(401)
  await put({ id: 'a', text: 'A' }, { id: long, text: 'No' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' })
  ok('one that the server does not take holds up no other', await until(async () => { const all = await there(); return all.a && all.b && all.c }), Object.keys(await there()))
  ok('and stays here', (await get(long))?.text === 'No')
  let asked = 0
  await page.route('**/api/more/kept/put', (r) => { asked++; return r.continue() })
  await put({ id: 'd', text: 'D' })
  await until(async () => (await there()).d); await page.waitForTimeout(1500)   // nothing is to come: a second question
  ok('nor is it asked about each time', asked === 1, asked)

  // Another device's word comes down, and it is written again here just as that is looked at.
  await ask('more/kept/put', [{ c: C, id: 'e', v: { id: 'e', text: 'Theirs' }, at: Date.now() }], me)
  await page.evaluate((c) => {
    const real = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (key) {
      const q = real.call(this, key)
      if (key?.[1] === 'e' && key[0].endsWith(c)) { IDBObjectStore.prototype.get = real; void window.T.notes.put({ id: 'e', text: 'Mine' }) }
      return q
    }
    dispatchEvent(new Event('online'))
  }, C)
  ok('what is written as an older one comes down stays, and goes up', await until(async () => (await there()).e?.text === 'Mine') && (await get('e'))?.text === 'Mine', [await get('e'), (await there()).e])
} finally { await browser.close() }
process.exit(bad ? 1 : 0)
