// Whether this server may answer at all (docs/DEPLOY.md, section 0). On a developer's machine always; anywhere else nothing is answered, not even the page,
// while a condition of a release is missing. Which one is said in the log alone.
import type { Env } from './ctx'
import { told } from './log'

/** A developer's own machine: by the setting and by the address both. */
export const localAt = (env: Env, req: Request): boolean => env.STAGE === 'local' && /^(localhost|127\.0\.0\.1)$/.test(new URL(req.url).hostname)

const web = (v: unknown): boolean => { try { return typeof v === 'string' && new URL(v).protocol === 'https:' } catch { return false } }
const SAMPLE = ['users', 'tracks', 'clubs', 'challenges'] as const
async function missing(env: Env): Promise<string[]> {
  const age = Number(env.LEAST_AGE), out = [
    env.STAGE === 'local' && 'STAGE is "local", and this is no developer\'s machine',
    !(typeof env.EMAIL?.send === 'function' && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.MAIL_FROM ?? '')) && 'a mail sender: the binding EMAIL and the address MAIL_FROM',
    !(typeof env.CODE_KEY === 'string' && env.CODE_KEY.length >= 32) && 'the secret CODE_KEY, of 32 characters or more',
    !web(env.TERMS_URL) && 'TERMS_URL, the https address of the terms',
    !web(env.PRIVACY_URL) && 'PRIVACY_URL, the https address of the privacy text',
    !(Number.isInteger(age) && age >= 13 && age <= 21) && 'LEAST_AGE, a whole number of years from 13 to 21',
  ].filter((x) => x !== false)
  const some = await env.DB.prepare(`SELECT ${SAMPLE.map((t) => `EXISTS (SELECT 1 FROM ${t} WHERE sample = 1) AS ${t}`).join(', ')}`).first<Record<string, number>>()
  const invented = SAMPLE.filter((t) => some?.[t])
  return invented.length ? [...out, `a database without sample rows: there are some in ${invented.join(', ')}`] : out
}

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
    } catch (e) {
      // Not known is not ready. A moment later it is asked again.
      known = { ok: false, until: Date.now() + 2000 }
      console.error(JSON.stringify({ at: 'ready', ...told(e) }))
    }
  }
  return known.ok ? null : new Response('Pacer is not open yet.\n', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Retry-After': '300' } })
}
