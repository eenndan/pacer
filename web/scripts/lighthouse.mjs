// Lighthouse on the drop screen (WEB-PLAN §3.8): performance ≥ 95 and Total Blocking Time < 50 ms
// (budgets.json `lighthouse`), with the desktop preset and the default (mobile) preset, against
// `vite preview` of the built site. A local run of the `lighthouse` npm package in the installed
// Chrome: no Lighthouse CI server, no upload, no report sent anywhere — the scores are printed,
// the reports written to dist-report/ (gitignored). The Chrome it launches has its background
// networking, component updates, sync and metrics reporting off, and a throwaway profile.
//
//   npm run build && npm run lighthouse [-- --runs N]
//
// Each preset is run `--runs` times (3); the median score and TBT are judged. Exits 1 if either
// preset misses a budget.

import { spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as chromeLauncher from 'chrome-launcher'
import lighthouse from 'lighthouse'
import desktopConfig from 'lighthouse/core/config/desktop-config.js'

const web = fileURLToPath(new URL('..', import.meta.url))
const budget = JSON.parse(readFileSync(join(web, 'budgets.json'), 'utf8')).lighthouse
const args = process.argv.slice(2)
const runs = args.includes('--runs') ? Number(args[args.indexOf('--runs') + 1]) : 3

const freePort = () =>
  new Promise((res, rej) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => res(port))
    })
    s.on('error', rej)
  })
const port = await freePort()
const url = `http://127.0.0.1:${port}/`
const server = spawn(process.execPath, [`${web}node_modules/vite/bin/vite.js`, 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: web, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes(String(port)) && res())
  server.on('exit', (c) => rej(new Error(`vite preview exited ${c}`)))
})

const median = (xs) => [...xs].sort((a, b) => a - b)[(xs.length - 1) >> 1]
const results = {}
let code = 0
mkdirSync(join(web, 'dist-report'), { recursive: true })
try {
  for (const [preset, config] of [['desktop', desktopConfig], ['mobile', undefined]]) {
    results[preset] = []
    for (let i = 0, retries = 0; i < runs; i++) {
      // A fresh profile per run: a cold load, the service worker not yet installed.
      const profile = mkdtempSync(join(tmpdir(), 'pacer-lh-'))
      const chrome = await chromeLauncher.launch({
        userDataDir: profile,
        chromeFlags: ['--headless=new', '--mute-audio', '--no-first-run', '--disable-background-networking', '--disable-component-update',
          '--disable-sync', '--disable-default-apps', '--metrics-recording-only', '--disable-domain-reliability',
          '--no-default-browser-check', '--disable-client-side-phishing-detection'],
      })
      try {
        const r = await lighthouse(url, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: ['performance'] }, config)
        const lhr = r.lhr
        if (lhr.runtimeError) {
          // A trace Lighthouse could not read (NO_NAVSTART, seen now and then on a first launch)
          // is a failed measurement, not a score: run it again, twice at most per preset.
          console.error(`${preset} run ${i + 1}: ${lhr.runtimeError.code}${retries < 2 ? ', running it again' : ''}`)
          if (retries++ < 2) {
            i--
            continue
          }
        }
        results[preset].push({
          performance: Math.round(lhr.categories.performance.score * 100),
          tbt: lhr.audits['total-blocking-time'].numericValue,
          fcp: lhr.audits['first-contentful-paint'].numericValue,
          lcp: lhr.audits['largest-contentful-paint'].numericValue,
          cls: lhr.audits['cumulative-layout-shift'].numericValue,
          chrome: lhr.environment.hostUserAgent.match(/Chrome\/([\d.]+)/)?.[1],
        })
        if (i === 0) writeFileSync(join(web, 'dist-report', `lighthouse-${preset}.json`), r.report)
      } finally {
        await chrome.kill()
        rmSync(profile, { recursive: true, force: true })
      }
    }
  }
} finally {
  server.kill()
}

const lines = []
for (const [preset, rs] of Object.entries(results)) {
  const perf = median(rs.map((r) => r.performance))
  const tbt = median(rs.map((r) => r.tbt))
  const ok = perf >= budget.performance && tbt < budget.tbt
  if (!ok) code = 1
  lines.push(`| ${preset} | ${perf} (${rs.map((r) => r.performance).join(', ')}) | ${tbt.toFixed(0)} ms (${rs.map((r) => r.tbt.toFixed(0)).join(', ')}) | ` +
    `${median(rs.map((r) => r.fcp)).toFixed(0)} ms | ${median(rs.map((r) => r.lcp)).toFixed(0)} ms | ${median(rs.map((r) => r.cls)).toFixed(3)} | ${ok ? 'ok' : 'OVER'} |`)
}
const md = `| preset | performance (≥ ${budget.performance}) | TBT (< ${budget.tbt} ms) | FCP | LCP | CLS | ok |\n|---|---|---|---|---|---|---|\n${lines.join('\n')}\n\n` +
  `Lighthouse on the drop screen, median of ${runs} cold runs (each value listed), Chrome ${results.desktop?.[0]?.chrome}.\n`
console.log(md)
writeFileSync(join(web, 'dist-report', 'lighthouse.md'), md)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Lighthouse\n\n${md}\n`)
process.exit(code)
