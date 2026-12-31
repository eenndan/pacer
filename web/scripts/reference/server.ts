// The reference server (WEB-146): `SocialApi` over HTTP on 127.0.0.1, for developers alone. It shows what has to be true between a
// page and a server for docs/social/BACKEND.md to hold; it is no server to run for anybody. No password, no encryption, everything in
// a temporary directory that run.mjs deletes.
//
//   PACER_REFERENCE_DIR=<an empty directory> node server.mjs --serve <a built page> [--test]
//
// It hands out the page as well, so page and server are one origin: the page's Content-Security-Policy stands as it is, and no
// CORS header is ever sent. --test opens what the contract suite needs (targets.ts) and nobody else may have.

import './node'
import { randomUUID } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, normalize } from 'node:path'
import { Readable } from 'node:stream'
import type { ReadableStream } from 'node:stream/web'
import { SocialError, type SocialErrorCode } from '../../src/social/contracts'
import { sweep } from '../../src/social/inOut'
import { clipFile, clipNames, pathOf, removeClip, statOf } from './files'
import { Reader, begin, goneSince, idOf, viewOf, whoIs, type View } from './reader'
import { rowsUpTo, test } from './store'
import { METHODS, PATH, inPlace, pack, unpack } from './wire'

const args = process.argv.slice(2), site = args[args.indexOf('--serve') + 1]!, testing = args.includes('--test')
/** More than a clip of a lap of ten minutes. */
const BODY_MAX = 400e6
const STATUS: Record<SocialErrorCode, number> = { 'not-found': 404, 'signed-out': 401, invalid: 400, taken: 409, changed: 409, forbidden: 403, unavailable: 503 }
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.bin': 'application/octet-stream' }

/** The pages that listen (httpApi.ts `liveApi`): whose they are, and what they could see when they were last told. `out`: null while the
 *  connection is lost; one that comes back within KEPT_MS is told what went meanwhile. */
interface Listener { who: string; was: View; out: ServerResponse | null }
const KEPT_MS = 5 * 60e3
const pages = new Map<string, Listener>()

let origin = '', cookie = ''

function say(res: ServerResponse, status: number, body: string | Buffer, type = 'application/json'): void {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body)
}
/** Only the server's own page may ask: by its address and no other name for it (a name of somebody's that leads here is another Host),
 *  and from no other page (a browser says whose a question is). */
function own(req: IncomingMessage): boolean {
  const { host, origin: from } = req.headers, site = req.headers['sec-fetch-site']
  return `http://${host}` === origin && (from === undefined ? req.method === 'GET' : from === origin) && (site === undefined || site === 'same-origin' || (site === 'none' && req.method === 'GET'))
}
const keyOf = (req: IncomingMessage): string => new RegExp(`(?:^|; )${cookie}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1] ?? ''

async function answer(name: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const session = keyOf(req), account = whoIs(session)
  if (name === 'hello') {
    if (!account) {
      const key = randomUUID()
      await begin(key)
      res.setHeader('Set-Cookie', `${cookie}=${key}; Path=${PATH}; HttpOnly; SameSite=Strict`)
    }
    return say(res, 200, '{}')
  }
  const as = req.headers['x-pacer-as'], who = testing && as ? idOf(String(as)) : account
  if (!who) return say(res, 401, JSON.stringify({ error: { code: 'no-session', message: 'Nobody here knows this browser.' } }))
  if (!Object.hasOwn(METHODS, name)) return say(res, 404, JSON.stringify({ error: { code: 'not-found', message: 'There is no such question.' } }))
  if (Number(req.headers['content-length'] ?? 0) > BODY_MAX) return say(res, 413, JSON.stringify({ error: { code: 'invalid', message: 'That is too large.' } }))
  const page = pages.get(String(req.headers['x-pacer-page'])), mine = page?.who === who ? page : undefined
  let status = 200, value: unknown, error: { code: SocialErrorCode; message: string } | undefined
  try {
    const asked = await unpack(new Request(origin, { method: 'POST', headers: { 'content-type': req.headers['content-type'] ?? '' }, body: Readable.toWeb(req) as BodyInit, duplex: 'half' } as RequestInit)) as Record<string, unknown>
    const reader = new Reader(who) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>
    value = await reader[name]!(...inPlace(asked))
  } catch (e) {
    if (!(e instanceof SocialError)) console.error(`[reference] ${name}:`, e)
    error = e instanceof SocialError ? { code: e.code, message: e.message } : { code: 'unavailable', message: 'The server made a mistake.' }
    status = STATUS[error.code]
  }
  const gone = METHODS[name as keyof typeof METHODS] === 'writes' && pages.size ? await tellPages(mine) : null
  const body = pack({ value, error, ...(gone ? { gone } : {}) })
  if (typeof body === 'string') return say(res, status, body)
  const form = new Response(body)
  res.writeHead(status, { 'Content-Type': form.headers.get('content-type')!, 'Cache-Control': 'no-store' })
  Readable.fromWeb(form.body as ReadableStream).pipe(res)
}

/** After a change: each page that listens is told which laps it is to forget; the one that made the change gets them with its answer. */
async function tellPages(mine?: Listener) {
  let own = null
  for (const p of pages.values()) {
    if (!p.out) continue
    const now = await viewOf(p.who), gone = goneSince(p.was, now)
    p.was = now
    if (!gone) continue
    if (p === mine) own = gone
    else p.out.write(`data: ${JSON.stringify(gone)}\n\n`)
  }
  return own
}

async function listen(url: URL, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const who = whoIs(keyOf(req)), page = url.searchParams.get('page') ?? ''
  if (!who || !page) return say(res, 401, '')
  const now = await viewOf(who), before = pages.get(page), me: Listener = { who, was: now, out: res }, gone = before?.who === who ? goneSince(before.was, now) : null
  pages.set(page, me)
  req.on('close', () => {
    me.out = null
    setTimeout(() => { if (pages.get(page) === me) pages.delete(page) }, KEPT_MS).unref()
  })
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }).write(gone ? `data: ${JSON.stringify(gone)}\n\n` : ':\n\n')
}

/** A clip or a poster, whole or in part, for whoever may see its lap at this moment; for anybody else there is none. */
async function clip(name: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const [, id = '', ext = ''] = /^(.+)\.(mp4|jpg)$/.exec(name) ?? [], who = whoIs(keyOf(req)), s = who && await new Reader(who).state()
  const file = s && [...s.posts, ...s.own].some((p) => p.id === id) ? statOf(id, ext) : null
  if (!file) return say(res, 404, '')
  const [, a = '', b = ''] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '') ?? [], part = a || b, last = file.size - 1
  const from = a ? +a : b ? Math.max(0, file.size - +b) : 0, to = a && b ? Math.min(+b, last) : last
  if (part && from > to) { res.setHeader('Content-Range', `bytes */${file.size}`); return say(res, 416, '') }
  res.writeHead(part ? 206 : 200, { 'Content-Type': TYPES[`.${ext}`], 'Content-Length': to - from + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(part ? { 'Content-Range': `bytes ${from}-${to}/${file.size}` } : {}) })
  createReadStream(pathOf(id, ext), { start: from, end: to }).on('error', () => res.destroy()).pipe(res)
}

/** The built page, under the headers it has everywhere (public/_headers, csp-plugin.mjs). */
const policy = existsSync(join(site, '_headers')) ? /Content-Security-Policy: (.*)/.exec(readFileSync(join(site, '_headers'), 'utf8'))?.[1] : undefined
function pageFile(path: string, res: ServerResponse): void {
  const file = join(site, normalize(path.endsWith('/') ? `${path}index.html` : path)), type = TYPES[extname(file)]
  if (!type || !statSync(file, { throwIfNoEntry: false })?.isFile()) return say(res, 404, '')
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', ...(policy ? { 'Content-Security-Policy': policy } : {}) })
  createReadStream(file).pipe(res)
}

if (testing) console.warn = () => {}   // localApi.ts says why it could not keep something: there, on purpose

// ---- for the contract suite (targets.ts) ---------------------------------------------------------------------------------------
let gate: { reached: Promise<void>; go: () => void } | null = null
const busy = new Map<string, () => void>()
const hooks: Record<string, (a: any) => unknown> = {
  later: ({ ms }) => { const now = Date.now; Date.now = () => now() + ms },
  holds: ({ text }) => test.holds(text),
  files: async ({ id }) => (await clipNames()).filter((n) => n.includes(id)),
  lose: ({ id }) => removeClip(id),
  break: () => { test.broken = true },
  room: ({ records }) => { test.room = records ?? Infinity },
  hold: () => {
    let reached = () => {}, go = () => {}
    const open = new Promise<void>((r) => (go = r))
    gate = { reached: new Promise<void>((r) => (reached = r)), go }
    test.gate = { reached, open }
  },
  reached: () => gate?.reached,
  go: () => { test.gate = null; gate?.go() },
  sweep: () => sweep(),
  orphan: async ({ id, ext }) => { const w = await (await clipFile(id, ext, true)).createWritable(); await w.write(new Uint8Array(9)); await w.close() },
  busy: ({ id }) => new Promise<void>((held) => void navigator.locks.request(`pacer-clip:${id}`, () => new Promise<void>((free) => { busy.set(id, free); held() }))),
  free: ({ id }) => busy.get(id)?.(),
  records: () => Object.fromEntries(rowsUpTo<{ id: string }>('\uffff').map((r) => [`social ${r.id}`, r])),
}

const server = createServer((req, res) => void (async () => {
  if (!own(req)) return say(res, 403, 'This server answers its own page alone.\n', 'text/plain')
  const url = new URL(req.url ?? '/', origin), path = decodeURIComponent(url.pathname)
  if (!path.startsWith(PATH)) return req.method === 'GET' ? pageFile(path, res) : say(res, 405, '')
  const name = path.slice(PATH.length)
  if (req.method === 'GET') return name === 'events' ? listen(url, req, res) : name.startsWith('clip/') ? clip(name.slice(5), req, res) : say(res, 404, '')
  if (req.method !== 'POST') return say(res, 405, '')
  if (testing && name.startsWith('test/') && Object.hasOwn(hooks, name.slice(5))) return say(res, 200, JSON.stringify(await hooks[name.slice(5)]!(await unpack(new Request(origin, { method: 'POST', body: Readable.toWeb(req) as BodyInit, duplex: 'half' } as RequestInit))) ?? null))
  return answer(name, req, res)
})().catch((e) => { console.error('[reference]', e); if (res.headersSent) res.destroy(); else say(res, 500, '') }))

// This machine and nothing beyond it: no option says otherwise.
server.listen(0, '127.0.0.1', () => {
  const { port } = server.address() as AddressInfo
  origin = `http://127.0.0.1:${port}`
  cookie = `pacer-reference-${port}`   // a browser keeps one jar for all ports of an address
  process.send?.({ url: `${origin}/` })
})
process.once('disconnect', () => process.exit(0))   // run.mjs is gone
void sweep().catch(() => {})
