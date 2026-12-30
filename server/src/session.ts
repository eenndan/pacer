// The cookie: a random secret the page cannot read; the database has its hash alone.
import { Ctx, type Env, type Me } from './ctx'
import { USER, userOf, type UserRow } from './dress'
import { sql, Sql } from './sql'

export const DAYS = 90
/** So long after signing in it counts as shown who one is. */
export const RECENT = 6e5
/** Who takes all of theirs along out of a closed account: the films come one after another, and many take longer than that (SRV-102). */
const LONGER = 72e5
/** Over https it has the beginning that a browser takes from this very host alone, for all of it and never in the clear: an address beside it under the same domain cannot lay a
 *  session of its own into somebody's browser (SRV-91). Plain http there is on a developer's machine only (ready.ts `inTheClear`). */
const secured = (req: Request): boolean => new URL(req.url).protocol === 'https:'
const nameFor = (req: Request): string => (secured(req) ? '__Host-pacer_session' : 'pacer_session')
export const hashOf = async (s: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')
/** The same with the host's key: for what is short enough to be tried out by whoever has the database. */
export async function keyed(c: Ctx, s: string): Promise<string> {
  const e = new TextEncoder(), key = await crypto.subtle.importKey('raw', e.encode(c.env.CODE_KEY ?? 'a developer\'s machine'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, e.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export const secret = (bytes = 32): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/[+/=]/g, (x) => ({ '+': '-', '/': '_', '=': '' })[x]!)

const inCookie = (req: Request, name = nameFor(req)): string | null => new RegExp(`(?:^|;\\s*)${name}=([\\w-]{20,100})`).exec(req.headers.get('cookie') ?? '')?.[1] ?? null
export async function whoAsks(env: Env, req: Request, exec: Pick<ExecutionContext, 'waitUntil'>): Promise<Ctx> {
  const token = inCookie(req), out = new Ctx(env, null, req, exec)
  if (!token) return out
  const id = await hashOf(token), r = await out.one<UserRow & { staff: number; texts_version: string | null; created_at: number; used_at: number; made_at: number; narrow: number; banned_at: number | null }>(sql`SELECT ${new Sql(USER.split(', ').map((x) => `u.${x}`).join(', '), [])}, u.staff, u.texts_version, u.banned_at, u.created_at, s.made_at, s.used_at, s.narrow FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ${id} AND s.ends_at > ${out.now}`)
  // A browser forgets its cookie when the session's time is up: with one and without a session, it was ended.
  if (!r) { out.ended = true; return out }
  const me: Me = { id: r.id, user: userOf(r), staff: !!r.staff, since: r.created_at, texts: r.texts_version }, c = new Ctx(env, me, req, exec, id)
  c.cost.push(...out.cost)
  c.read = out.read
  // Nobody everywhere but where `shut` is asked for.
  if (r.banned_at !== null || r.narrow) { if (r.made_at > c.now - (new URL(req.url).pathname.startsWith('/media/') ? LONGER : RECENT)) out.shut = c; return out }
  if (c.now - r.used_at > 36e5) c.later(c.run(sql`UPDATE sessions SET used_at = ${c.now}, ends_at = ${c.now + DAYS * 864e5} WHERE id = ${id}`))
  return c
}
/** Signs `userId` in: the header for the answer. `at`: when they showed who they are, if that was not just now. `narrow`: for nothing but taking everything out and closing. */
export async function begin(c: Ctx, userId: string, { at = c.now, narrow = false, known = null as string | null, instead = null as string | null } = {}): Promise<string> {
  const token = secret(), lasts = narrow ? RECENT : DAYS * 864e5
  const id = await hashOf(token), made = sql`INSERT INTO sessions (id, user_id, made_at, used_at, ends_at, device, narrow, known) VALUES (${id}, ${userId}, ${at}, ${c.now}, ${c.now + lasts}, ${(c.req.headers.get('user-agent') ?? '').slice(0, 200)}, ${narrow ? 1 : 0}, ${known})`
  // Notices on this device hang on the session, and who only showed once more that it is them would have lost them with the old one, unsaid (SRV-99).
  if (instead) await c.batch([made, sql`UPDATE pushes SET session_id = ${id} WHERE session_id = ${instead} AND user_id = ${userId}`]); else await c.run(made)
  return cookie(c, token, lasts / 1000)
}
export const cookie = (c: Ctx, token: string, maxAge: number, name = nameFor(c.req)): string => `${name}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secured(c.req) ? '; Secure' : ''}`
/** A method that signs in or out answers with this: its value, and the cookies beside it. */
export class WithCookie { readonly cookies: string[]; constructor(readonly value: unknown, ...cookies: string[]) { this.cookies = cookies } }

// ---- browsers an account was signed in with (SRV-98)
/** As long as a browser keeps a cookie at the most. */
export const KNOWN = 400 * 864e5
const KNOWN_MOST = 50
const knownName = (req: Request): string => (secured(req) ? '__Host-pacer_known' : 'pacer_known')
/** This browser, as `known` would have it: a visitor may have made it up. Whether it is one of an account's, its rows say. */
export async function browserOf(c: Ctx): Promise<string | null> { const t = inCookie(c.req, knownName(c.req)); return t && hashOf(t) }
/** Notes that `userId` signed in with this browser. `had`: it was known for this account. The secret is another after each time, for all who sign in here: one that was copied, or laid there by somebody else, is worth nothing then. */
export async function know(c: Ctx, userId: string): Promise<{ hash: string; had: boolean; cookie: string }> {
  const given = inCookie(c.req, knownName(c.req)), of = given && await hashOf(given), rows = of ? await c.all<{ user_id: string; at: number }>(sql`SELECT user_id, at FROM known WHERE hash = ${of} AND at > ${c.now - KNOWN}`) : []
  const token = secret(), hash = await hashOf(token)
  await c.batch([...(rows.length ? [sql`UPDATE known SET hash = ${hash} WHERE hash = ${of}`, sql`UPDATE sessions SET known = ${hash} WHERE known = ${of}`] : []), sql`INSERT INTO known (id, hash, user_id, at) VALUES (${crypto.randomUUID()}, ${hash}, ${userId}, ${c.now}) ON CONFLICT DO UPDATE SET at = excluded.at`,
    sql`DELETE FROM known WHERE user_id = ${userId} AND at < (SELECT at FROM known WHERE user_id = ${userId} ORDER BY at DESC LIMIT 1 OFFSET ${KNOWN_MOST})`])
  return { hash, had: rows.some((r) => r.user_id === userId), cookie: cookie(c, token, KNOWN / 1000, knownName(c.req)) }
}
export const forgetOld = (c: Ctx): Sql => sql`DELETE FROM known WHERE at < ${c.now - KNOWN}`
