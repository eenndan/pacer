// The conformance suite of the social contract (WEB-110): every method of `SocialApi` (src/social/contracts.ts), asked
// through the interface alone, held to what the views rely on. contract/suite.ts has the cases, contract/targets.ts the
// implementations; the page is built into a `mktemp -d` directory (nothing of it is in dist/), served on a free port and
// driven in the installed Chrome, each case in a fresh profile. A request beyond the page's origin fails its case. For the
// target 'reference' (WEB-146) each case has a server of its own on 127.0.0.1 too, which hands out the same page; so for 'server' (SRV-13),
// the backend in server/, which is asked only by its name: it needs `npm install` there.
//
//   npm run contract [-- --only name,name] [--target name] [--repeat N] [--throttle X] [--jobs N] [--list] [--log]
//
// Four cases at a time (WEB-163: they share nothing, a profile and a store each), told in their order; --jobs 1 for one by one.
// With every case run, a method no case called fails the run too.

import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { buildServer, start } from './reference/build.mjs'
import { prepare, start as startServer } from '../../server/scripts/contract.mjs'

const args = process.argv.slice(2), opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d)
const only = opt('--only', '')?.split(',').filter(Boolean), repeat = Number(opt('--repeat', 1)), throttle = Number(opt('--throttle', 1)), target = opt('--target', ''), jobs = Number(opt('--jobs', 4))
if (!Number.isInteger(jobs) || jobs < 1) throw new Error('--jobs takes a whole number from 1')
const root = fileURLToPath(new URL('..', import.meta.url)), tmp = mkdtempSync(join(tmpdir(), 'pacer-contract-')), outDir = join(tmp, 'page'), code = join(tmp, 'server')
const TIMEOUT_MS = 120_000

/** Below those that the system gives to whatever goes out: one of these was taken before the server had it (as ../server/scripts/own.mjs has it). */
const freePort = async () => { for (;;) { const port = 11_000 + Math.floor(Math.random() * 20_000); if (await new Promise((ok) => { const s = createServer(); s.once('error', () => ok(false)); s.listen(port, '127.0.0.1', () => s.close(() => ok(true))) })) return port } }
const late = (ms) => new Promise((_, no) => setTimeout(() => no(new Error(`no answer in ${ms / 1000} s`)), ms).unref())

let failed = 0, server = null, browser = null
try {
  const common = { root, configFile: false, base: './', logLevel: 'warn', worker: { format: 'es' } }
  await build({ ...common, publicDir: false, build: { target: 'es2022', outDir, emptyOutDir: true, reportCompressedSize: false, rollupOptions: { input: join(root, 'scripts/contract/index.html') } } })
  server = await preview({ ...common, build: { outDir }, preview: { port: await freePort(), strictPort: true, host: '127.0.0.1' } })
  const local = server.resolvedUrls.local[0]
  browser = await chromium.launch({ channel: 'chrome', headless: true })

  /** Runs `f` on the suite's page in a new profile; what the page did wrong meanwhile is a failure. */
  const onPage = async (f, url = local) => {
    const origin = new URL(url).origin
    // Less motion: the app then makes no films ahead by itself, whose looks into the store come in the middle of a case (twoClients.ts, `between`).
    const ctx = await browser.newContext({ reducedMotion: 'reduce' })
    try {
      const page = await ctx.newPage(), wrong = []
      if (throttle > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle })
      ctx.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).origin !== origin) wrong.push(`a request to ${r.url()}`) })
      page.on('pageerror', (e) => wrong.push(`page error: ${e.message}`))
      await page.goto(`${url}scripts/contract/index.html`)
      await page.waitForFunction(() => !!window.contract)
      const out = await Promise.race([f(page), late(target === 'server' ? 5 * TIMEOUT_MS : TIMEOUT_MS)])
      if (wrong.length) throw new Error(wrong.join(' | '))
      return out
    } finally {
      await ctx.close()
    }
  }
  const all = await onPage((p) => p.evaluate(() => ({ targets: contract.targets, cases: contract.cases, methods: contract.methods })))
  if (args.includes('--list')) console.log(all.cases.join('\n'))
  else {
    const chosen = only.length ? all.cases.filter((c) => only.includes(c)) : all.cases, against = all.targets.filter((t) => (target ? t === target : t !== 'server'))
    if (!chosen.length || !against.length || chosen.length < only.length) throw new Error(`no such case or target; cases: ${all.cases.join(' ')}; targets: ${all.targets.join(' ')}`)
    if (against.includes('reference')) await buildServer(code)
    const seeded = against.includes('server') ? prepare(tmp) : null
    for (const t of against) for (let n = 0; n < repeat; n++) {
      const called = new Set()
      let bad = 0
      const said = []
      let next = 0, told = 0
      const one = async (c) => {
        let own = null
        try {
          own = t === 'reference' ? await start({ code, site: outDir, tmp, test: true }) : t === 'server' ? await startServer({ seeded, site: outDir, tmp, port: freePort }) : null
          const r = await onPage((p) => p.evaluate(([a, b]) => contract.run(a, b), [t, c]), own?.url)
          for (const m of r.called) called.add(m)
          return `ok    ${t} · ${c}: ${r.said}`
        } catch (e) {
          bad++
          return `FAIL  ${t} · ${c}: ${e.message.split('\n')[0].replace(/^page\.evaluate: (Error: )?/, '')}${args.includes('--log') && own?.said ? `\n${own.said()}` : ''}`
        } finally {
          await own?.stop()
        }
      }
      await Promise.all(Array.from({ length: Math.min(jobs, chosen.length) }, async () => {
        while (next < chosen.length) {
          const i = next++
          said[i] = await one(chosen[i])
          for (; said[told]; told++) console.log(said[told])
        }
      }))
      if (told !== chosen.length) throw new Error(`${told} of ${chosen.length} cases have an answer`)
      const not = all.methods.filter((m) => !called.has(m))
      if (!only.length && !bad && not.length) { bad++; console.log(`FAIL  ${t}: no case calls ${not.join(', ')}`) }
      failed += bad
    }
    console.log(failed ? `${failed} failed` : `the contract holds: ${chosen.length} cases, ${against.join(' and ')}${repeat > 1 ? `, ${repeat} times` : ''}; 0 requests beyond the page's origin`)
  }
} finally {
  await browser?.close()
  await server?.close()
  rmSync(tmp, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
