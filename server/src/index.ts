// The backend of the social pages (SRV-1; docs/BACKEND-PLAN.md): one address, the page's own. /api/social/<method>, /api/community/<file>/<function> and
// /api/more/<group>/<name> are questions (POST, JSON); /api/blob takes bytes; /api/live is what is told; /media/ hands out files; the rest is the page.
import { SocialError, type SocialErrorCode } from '../../web/src/social/contracts'
import { checkHere, checkPage, tooFast } from './check'
import { clean } from './cron'
import { Ctx, type Env } from './ctx'
import { community, more, social } from './domains'
import { FILE, FREE, NO_ROOM, admit, charge, dear, layIn, limit, writes } from './limit'
import { ASKS_LINES, READS_WHOLE, packing } from './lines'
import { toldNow } from './hears'
import { tell } from './live'
import { LOOKS, lookOf, only } from './look'
import { nameOf } from './log'
import { media, takeBlob } from './media'
import { anotherWording } from './domains/account/texts'
import { inTheClear, shutHere } from './ready'
import { isFull } from './sql'
import { callIfStopped } from './health'
import { WithCookie, whoAsks } from './session'
import { argsOf } from './wire'

export { Live } from './live'

const STATUS: Record<SocialErrorCode, number> = { 'not-found': 404, 'signed-out': 401, invalid: 400, taken: 409, changed: 409, forbidden: 403, unavailable: 503 }
/** From here on staff see that a question was slow. */
const SLOW_MS = 1000
/** After these the reader, or what is theirs, is another: their other pages, which else go by what they heard last (web/online/reader.ts), hear that it is. */
const OTHER = new Set(['follow', 'mute', 'block', 'updateMe', 'setPrivacy', 'share', 'setMedia', 'editPost', 'setVisibility', 'importPost', 'remove', 'removeAll', 'renameTrack', 'unweigh'])
const json = (v: unknown, status = 200, headers: Record<string, string> = {}, lines = false): Response => new Response(lines ? JSON.stringify(v, packing) : JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } })
const own = <T extends object>(o: T, k: string | undefined): T[keyof T] | undefined => (k !== undefined && Object.hasOwn(o, k) ? o[k as keyof T] : undefined)

/** Only the page of this very address may ask: a browser names where a request comes from, and another site cannot leave it out. */
const fromHere = (req: Request, url: URL): boolean => req.headers.get('origin') === url.origin && (req.headers.get('sec-fetch-site') ?? 'same-origin') === 'same-origin'

async function answer(c: Ctx, url: URL): Promise<Response> {
  const [, , kind, a, b, more1] = url.pathname.split('/')
  if (kind === 'live') {
    if (c.req.headers.get('upgrade') !== 'websocket' || !fromHere(c.req, url)) return json({ error: { code: 'invalid', message: 'Nothing here.' } }, 426)
    if (c.me) await limit(c, 'live', 120, 6e4)
    return c.me ? c.env.LIVE.get(c.env.LIVE.idFromName(c.who)).fetch(c.req) : json({ error: { code: 'signed-out', message: 'Sign in first.' } }, 401)
  }
  if (!fromHere(c.req, url)) throw new SocialError('forbidden', 'Only the page itself may ask.')
  if (kind === 'blob' && c.req.headers.has(LOOKS)) throw only()
  if (kind === 'blob' && c.req.method === 'PUT') { await admit(c); return json({ value: await takeBlob(c) }) }
  if (c.req.method !== 'POST' || !c.req.headers.get('content-type')?.startsWith('application/json') || more1 !== undefined) throw new SocialError('invalid', 'That could not be read.')
  const f = kind === 'social' && b === undefined ? own(social, a) : kind === 'community' ? own(own(community, a) ?? {}, b) : kind === 'more' ? own(own(more, a) ?? {}, b) : undefined
  if (typeof f !== 'function') throw new SocialError('not-found', 'There is no such question.')
  const path = url.pathname.slice(5)
  const seen = lookOf(c, path)
  c.reads = !writes(path) || path === 'more/account/takeOut'
  for (const x of [seen, c.shut]) if (x) x.reads = c.reads
  await admit(c, { free: FREE.has(path) && !seen, writes: writes(path) })
  const args = await argsOf(c, c.req)
  await dear(c, path, args)
  if (writes(path)) await layIn(c)
  const from = Date.now(), v = await (f as (c: Ctx, ...args: unknown[]) => Promise<unknown>)(seen ?? c, ...args).finally(() => { if (seen) c.add(seen) }), took = Date.now() - from
  if (took > SLOW_MS) c.count('slow', nameOf(url.pathname), took)
  if (c.me && kind === 'social' && OTHER.has(a!)) tell(c, [c.who], { names: ['reader'] })
  if (c.told.size) c.later(toldNow(c).then((who) => tell(c, who, { names: ['activity'] })))
  // For scripts/cost.mjs: what each statement cost, and in full where that is asked (for its plan). There is none but on a developer's machine (ctx.ts).
  const cost: Record<string, string> = c.cost.length ? { 'X-Cost': JSON.stringify([...c.cost.slice(0, 60), ...(c.cost.length > 60 ? [c.cost.slice(60).reduce((n, x) => [n[0] + x[0], n[1] + x[1], n[2] + x[2], 'the rest'], [0, 0, 0, ''])] : [])].map(([r, w, t, q]) => [r, w, t, q.replace(/[^ -~]+/g, ' ').slice(0, 90)])) } : {}
  if (anotherWording(c)) cost['X-Texts'] = '1'
  // An answer too long to be held at once (account/leave.ts), or put together already.
  if (v instanceof Response) { for (const k in cost) v.headers.set(k, cost[k]!); return v }
  const asked = c.cost.length && c.req.headers.has('x-asked') ? { asked: c.cost.map((x) => x[3]) } : {}
  const lines = ['1', READS_WHOLE].includes(c.req.headers.get(ASKS_LINES) ?? '')
  if (!(v instanceof WithCookie)) return json({ value: v, ...asked }, 200, cost, lines)
  const out = json({ value: v.value, ...asked }, 200, cost)
  for (const s of v.cookies) out.headers.append('Set-Cookie', s)
  return out
}

export default {
  async fetch(req, env, exec): Promise<Response> {
    if (checkHere(env, req)) return checkPage(env, req)!
    const shut = (await shutHere(env, req)) ?? inTheClear(req)
    if (shut) return shut
    const url = new URL(req.url)
    // Whatever is asked of it, it is not the page, nor its server.
    if (url.hostname.startsWith('check.')) return checkPage(env, req)!
    if (!/^\/(api|media)\//.test(url.pathname)) return checkPage(env, req) ?? env.ASSETS.fetch(req)
    let c = new Ctx(env, null, req, exec)
    const held = await tooFast(c, url.pathname.startsWith('/media/'))
    if (held) return held
    try {
      c = await whoAsks(env, req, exec)
      const file = url.pathname.startsWith('/media/')
      if (file) c.reads = true
      callIfStopped(c)
      try { return file ? await media(c, url.pathname.slice(7)) : await answer(c, url) } finally { charge(c, file ? FILE : 0) }
    } catch (e) {
      if (e instanceof SocialError) return json({ error: { code: e.code, message: e.message, ...(e.now ? { now: e.now } : {}) } }, STATUS[e.code])
      c.failed(nameOf(url.pathname), e)
      if (isFull(e)) return json({ error: { code: 'forbidden', message: NO_ROOM } }, STATUS.forbidden)
      return json({ error: { code: 'unavailable', message: "That didn't work. Try again in a moment." } }, 500)
    }
  },
  async scheduled(_, env, exec): Promise<void> { if (!(await shutHere(env))) exec.waitUntil(clean(env, exec)) },
} satisfies ExportedHandler<Env>
