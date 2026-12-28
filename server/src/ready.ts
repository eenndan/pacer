// Whether this server may answer at all (docs/DEPLOY.md, section 0). On a developer's machine always; anywhere else nothing is answered, not even the page,
// while a condition of a release is missing. Which one is said in the log alone.
import type { Env } from './ctx'
import { told } from './log'

/** What the clean-up says it was asked by (cron.ts): no visitor has this address, for a server that says "local" answers none that is not this machine's. */
export const CRON = 'https://cron.invalid/'
/** A developer's own machine: by the setting and by the address both. */
export const localAt = (env: Env, req: Request): boolean => env.STAGE === 'local' && /^(localhost|127\.0\.0\.1)$/.test(new URL(req.url).hostname)

/** Asked in the clear at an address of the world: the page is sent to https, and nothing else is answered, so that no session is begun, read or sent where others may listen (SRV-91).
 *  Null: go on. The host can do so too (docs/DEPLOY.md); this does not wait for a setting. */
export function inTheClear(req: Request): Response | null {
  const url = new URL(req.url)
  if (url.protocol !== 'http:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname)) return null
  url.protocol = 'https:'
  return (req.method === 'GET' || req.method === 'HEAD') && !/^\/(api|media)\//.test(url.pathname) ? new Response(null, { status: 308, headers: { Location: url.href } })
    : new Response('Only over https.\n', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}

const web = (v: unknown): boolean => { try { return typeof v === 'string' && new URL(v).protocol === 'https:' } catch { return false } }
const worded = (v: unknown): v is string => typeof v === 'string' && /^[\w.-]{1,40}$/.test(v)
const years = (v: unknown): number | null => { const n = Number(v); return Number.isInteger(n) && n >= 13 && n <= 21 ? n : null }
export interface Texts { terms: string; privacy: string; version: string; age: number }
/** What a new account accepts, where all of it is set; on a developer's machine it usually is not. */
export function textsOf(env: Env): Texts | null {
  const age = years(env.LEAST_AGE)
  return web(env.TERMS_URL) && web(env.PRIVACY_URL) && worded(env.TEXTS_VERSION) && age ? { terms: env.TERMS_URL!, privacy: env.PRIVACY_URL!, version: env.TEXTS_VERSION, age } : null
}
/** Of the migrations this Worker was made with, those that are not in the database: `wrangler deploy` does not look, and each question of a table that is not there yet is an error in somebody's face (SRV-102). Not the last
 *  alone: a lower number may come later. */
async function unmigrated(env: Env): Promise<string[]> {
  const all = (env.NEEDS ?? '').split(' ').filter(Boolean)
  if (!all.length) return []
  const had = new Set((await env.DB.prepare('SELECT name FROM d1_migrations').all<{ name: string }>().catch((e: unknown) => { if (/no such table/i.test(String(e))) return { results: [] }; throw e })).results.map((r) => r.name))
  return all.filter((x) => !had.has(x))
}
const SAMPLE = ['users', 'tracks', 'clubs', 'challenges'] as const
async function missing(env: Env): Promise<string[]> {
  const out = [
    env.STAGE === 'local' && 'STAGE is "local", and this is no developer\'s machine',
    !(typeof env.EMAIL?.send === 'function' && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.MAIL_FROM ?? '')) && 'a mail sender: the binding EMAIL and the address MAIL_FROM',
    !(typeof env.CODE_KEY === 'string' && env.CODE_KEY.length >= 32) && 'the secret CODE_KEY, of 32 characters or more',
    !web(env.TERMS_URL) && 'TERMS_URL, the https address of the terms',
    !web(env.PRIVACY_URL) && 'PRIVACY_URL, the https address of the privacy text',
    !worded(env.TEXTS_VERSION) && 'TEXTS_VERSION, which wording of them it is',
    !years(env.LEAST_AGE) && 'LEAST_AGE, a whole number of years from 13 to 21',
    !env.TURNSTILE_SITE_KEY !== !env.TURNSTILE_SECRET && 'the other half of Turnstile: TURNSTILE_SITE_KEY and the secret TURNSTILE_SECRET go together',
    env.TURNSTILE_AT !== undefined && 'nothing in place of Turnstile: TURNSTILE_AT is for a developer\'s machine',
  ].filter((x) => x !== false)
  const less = await unmigrated(env)
  if (less.length) return [...out, `${less.length} of the migrations in the database, from ${less[0]} to ${less.at(-1)}: "wrangler d1 migrations apply" brings them in`]
  const some = await env.DB.prepare(`SELECT ${SAMPLE.map((t) => `EXISTS (SELECT 1 FROM ${t} WHERE sample = 1) AS ${t}`).join(', ')}`).first<Record<string, number>>()
  const invented = SAMPLE.filter((t) => some?.[t])
  return invented.length ? [...out, `a database without sample rows: there are some in ${invented.join(', ')}`] : out
}

/** What a server for invited friends can do without, and one for anybody cannot (docs/SAFETY.md). It is open all the same: staff see it (health.ts), and the log says it once. */
export const forStrangers = (env: Env): string[] => [
  !env.TURNSTILE_SITE_KEY && 'Turnstile before a code is sent (TURNSTILE_SITE_KEY, TURNSTILE_SECRET)',
  !(env.RATE && env.RATE_MEDIA) && 'Cloudflare\'s rate limiting (the bindings RATE and RATE_MEDIA)',
  !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.CONTACT_MAIL ?? '') && 'an address people can write to (CONTACT_MAIL)',
].filter((x) => x !== false)

/** The one thing a module keeps: that all is there, for good, or that it is not, for a minute (rows can go without a new version, settings cannot). Of no request. */
let known: { ok: boolean; until: number } | null = null
/** Null: go on. What was found is kept, never the promise: a request cannot wait for another one's database. */
export async function shutHere(env: Env, req?: Request): Promise<Response | null> {
  if (req ? localAt(env, req) : env.STAGE === 'local') return null
  if (!known || Date.now() > known.until) {
    try {
      const lacks = await missing(env)
      known = lacks.length ? { ok: false, until: Date.now() + 6e4 } : { ok: true, until: Infinity }
      if (lacks.length) console.error(JSON.stringify({ at: 'ready', missing: lacks }))
      else if (forStrangers(env).length) console.warn(JSON.stringify({ at: 'ready', open: true, notForStrangersWithout: forStrangers(env) }))
    } catch (e) {
      // Not known is not ready. A moment later it is asked again.
      known = { ok: false, until: Date.now() + 2000 }
      console.error(JSON.stringify({ at: 'ready', ...told(e) }))
    }
  }
  return known.ok ? null : new Response('Pacer is not open yet.\n', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Retry-After': '300' } })
}
