/// <reference types="node" />
// WEB-152: what comes from outside, where it needs no browser to show it: the characters of a stranger's text, the size a picture
// claims, what the service worker keeps, what the policy forbids. (Whole lap files: the edge cases `lapfile-hostile` and
// `lapfile-stranger`. Recordings: demux/hostile.ts.) Exit 0: all held.
//
//   cd web && npx tsx src/social/hostile.ts

import { readFileSync } from 'node:fs'
import vm from 'node:vm'
// @ts-expect-error a plain .mjs build script, no declarations
import { contentSecurityPolicy } from '../../scripts/csp-plugin.mjs'
import { jpegSize, plainText } from './outside'

let bad = 0
const same = (what: string, got: unknown, want: unknown) => {
  const [g, w] = [got, want].map((v) => JSON.stringify(v))
  if (g !== w) { bad++; console.log(`FAIL ${what}: ${g}, not ${w}`) }
}

// ---- text ---------------------------------------------------------------------------------------------
for (const [what, given, want] of [
  ['turned about', 'Anna\u202egnirevlis\u2066', 'Annagnirevlis'], ['marks of direction', '\u200fAnna\u200e\u061c', 'Anna'],
  ['a twin of Anna', 'An\u200bna\u200d\ufeff\u00ad\u2060\ufe0f', 'Anna'], ['nothing but what cannot be seen', '\u200b\u3164\u2800\u00a0\u115f\u{e0041}', ''],
  ['a line and a paragraph', 'Bo\u2028b\u2029\ny', 'Bo b y'], ['half an emoji', 'a\ud83db\udc00', 'ab'], ['a tower of marks', `Z${'\u0300'.repeat(30)}a`, `Z${'\u0300'.repeat(4)}a`],
  ['words hidden in a flag', `\u{1f3f4}${'\u{e0061}'.repeat(40)}\u{e007f}`, '\u{1f3f4}'],
  // What people write stays as they wrote it.
  ...['Anna Öz', 'a < b, <3 & &lt;b&gt;', '👨‍👩‍👧 👍🏽 ❤️ 1️⃣ 🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f} 🏳️‍🌈', 'می‌خواهم', 'क्‍ष', '葛\u{e0100}城', 'נהג מהיר', 'Nguyễn Thị', 'ภูมิพล', 'e\u0301\u0323', '…'].map((s) => [`"${s}"`, s, s]),
] as [string, string, string][]) same(`text, ${what}`, plainText(given), want)
// Of this process's own time: on a machine with forty checks at once five seconds of the clock went by for nothing it did (SRV-94).
const t0 = process.cpuUsage()
plainText('\u200b'.repeat(2 ** 20))
if (process.cpuUsage(t0).user > 5e6) { bad++; console.log('FAIL text: a million characters nobody sees take seconds') }

// ---- a picture ------------------------------------------------------------------------------------------
const frame = (kind: number, w: number, h: number) => [0xff, kind, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 17, 0]
const jpeg = (...b: number[]) => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, ...b])
same('a picture of 640 × 360', jpegSize(jpeg(...frame(0xc0, 640, 360))), [640, 360])
same('a progressive one', jpegSize(jpeg(0xff, 0xc4, 0, 3, 0, 0xff, ...frame(0xc2, 65535, 65500))), [65535, 65500])
for (const [what, b] of Object.entries({ 'no frame': jpeg(0xff, 0xda, 0, 3, 0), 'a part of no length': jpeg(0xff, 0xe1, 0, 0, 0, 0, 0, 0, 0), 'cut short': jpeg(0xff, 0xc0, 0), 'a page': new TextEncoder().encode('<svg onload=alert(1)>'), nothing: new Uint8Array(0) })) same(`a picture, ${what}`, jpegSize(b), null)

// ---- the service worker's store -------------------------------------------------------------------------
{
  const kept: string[] = [], heard: Record<string, (e: unknown) => void> = {}, types: Record<string, string> = { '/': 'text/html', '/assets/a-12345678.js': 'text/html; charset=utf-8', '/assets/late-12345678.js': 'text/html', '/core.wasm': 'application/wasm' }
  const cache = { put: async (k: string) => void kept.push(new URL(k).pathname), match: async () => undefined }
  const self = { location: { href: 'https://pacer.test/sw.js' }, addEventListener: (k: string, f: (e: unknown) => void) => (heard[k] = f), skipWaiting: async () => {}, registration: {}, clients: { claim: async () => {} } }
  class Req { url: string; method = 'GET'; mode = 'cors'; headers = new Headers(); constructor(u: string) { this.url = u } }
  const box = { self, URL, Set, Headers, Response, Request: Req, Object, Promise, Error, caches: { open: async () => cache, keys: async () => [], match: async () => undefined },
    fetch: async (r: Req) => new Response('x', { headers: { 'content-type': types[new URL(r.url).pathname]! } }) }
  const sw = (files: object[]) => vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8').replace('self.__PACER_MANIFEST__', JSON.stringify(files)).replace('self.__PACER_CACHE__', '"pacer-x"'), { ...box })
  const install = async () => { let p: Promise<unknown> = Promise.resolve(); heard.install!({ waitUntil: (x: Promise<unknown>) => (p = x) }); return p.then(() => 'installed', () => 'refused') }
  sw([{ url: './' }, { url: 'core.wasm' }, { url: 'assets/late-12345678.js', late: true }])
  same('the service worker, a late file answered with the start page', [await install(), kept.sort()], ['installed', ['/', '/core.wasm']])
  let answer: Promise<Response> | null = null
  heard.fetch!({ request: new Req('https://pacer.test/assets/late-12345678.js'), respondWith: (p: Promise<Response>) => (answer = p) })
  await answer
  same('and asked for again', kept, ['/', '/core.wasm'])
  // WEB-187: the version there says when it was last asked for something; the clock put back an hour since is no reason to wait an hour.
  const waits: number[] = [], there = (ms: number) => ({ active: { postMessage: (_: string, [port]: { say(v: number): void }[]) => port!.say(ms) } })
  class Channel { port1: { onmessage?: (e: object) => void } = {}; port2 = { say: (v: number) => this.port1.onmessage!({ data: v }) } }
  Object.assign(box, { Math, Date, MessageChannel: Channel, setTimeout: (f: (v?: unknown) => void, ms: number, v?: unknown) => { if (v === undefined) waits.push(ms); queueMicrotask(() => f(v)) } })
  for (const ms of [5000, 400, -3600e3]) {
    Object.assign(self, { registration: there(ms) })
    waits.length = 0
    sw([{ url: './' }])
    same(`a new version, the one there last asked ${ms} ms ago`, [await install(), waits.length, waits.every((w) => w <= 1000)], ['installed', ms > 1000 ? 0 : 60, true])
  }
  Object.assign(self, { registration: {} })
  sw([{ url: './' }, { url: 'assets/a-12345678.js' }])
  same('the service worker, a script answered with the start page', await install(), 'refused')
}

// ---- the policy ------------------------------------------------------------------------------------------
{
  const csp: string = contentSecurityPolicy('<script>1</script><style>a{}</style>'), of = (k: string) => csp.split('; ').find((d) => d.startsWith(`${k} `))?.slice(k.length + 1)
  same('the policy', ['default-src', 'connect-src', 'object-src', 'form-action', 'frame-ancestors'].map(of), ["'self'", "'self'", "'none'", "'none'", "'none'"])
  same('no script or style but the page\'s own', /unsafe-(inline|eval)|\*|https?:/.test(csp.replace("'wasm-unsafe-eval'", '')), false)
  same('_headers', ['nosniff', 'no-referrer', '__PACER_CSP__'].filter((w) => !readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8').includes(w)), [])
}

console.log(bad ? `${bad} did not hold` : 'text, pictures, the service worker and the policy: all held')
process.exit(bad ? 1 : 0)
