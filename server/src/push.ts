// A notice on a device while Pacer is closed there (SRV-99.37): "Tell me of new laps" and a club's next day rang nowhere but in a page that is open. Off where the host set no key (docs/DEPLOY.md), and on a device until
// somebody switches it on there. What goes to the browser's maker (Google, Apple, Mozilla, Microsoft: whoever made it says where) is an empty message: no name, no words. The device then asks here, signed in as itself,
// what there is to say (`more/push/what`), so a notice says nothing its reader may not see at that very moment.
import type { ActivityItem } from '../../web/src/social/contracts'
import { type Ctx, type Env, type Me, need, no } from './ctx'
import { newest } from './domains/activity'
import type { Table } from './domains/table'
import { USER, userOf, type UserRow } from './dress'
import { limit } from './limit'
import { localAt } from './ready'
import { hashOf } from './session'
import { list, sql, Sql } from './sql'

const HOUR = 36e5, /** Of one person. */ DEVICES = 10, /** Asked and told by one question, or one round of the clean-up. */ PEOPLE = 40
/** A device hears no more than once in so long, whatever happens; what came meanwhile is told by the clean-up after it. */
export const QUIET_MS = HOUR
const url64 = (b: ArrayBuffer | Uint8Array): string => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/[+/=]/g, (x) => ({ '+': '-', '/': '_', '=': '' })[x]!)
const bytes = (s: string): Uint8Array => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0))
/** The host's own key, as `node scripts/push_key.mjs` makes it. Null: there is none, or none that can be read, and nothing of this is offered. */
export function keyIn(env: Env): (JsonWebKey & { x: string; y: string }) | null {
  try { const k = JSON.parse(env.PUSH_KEY ?? 'null') as JsonWebKey | null; return k?.crv === 'P-256' && [k.x, k.y, k.d].every((v) => typeof v === 'string' && bytes(v).length === 32) ? { kty: 'EC', crv: 'P-256', x: k.x!, y: k.y!, d: k.d! } : null } catch { return null }
}
const publicOf = (k: { x: string; y: string }): string => url64(new Uint8Array([4, ...bytes(k.x), ...bytes(k.y)]))
/** The makers' own hosts alone: the address comes from a page, and this server asks nobody else anything because a visitor says so. */
const MAKERS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/
function there(c: Ctx, v: unknown): string {
  if (typeof v === 'string' && v.length <= 1000) try {
    const u = new URL(v)
    if (!u.username && !u.password && ((u.protocol === 'https:' && !u.port && MAKERS.test(u.hostname)) || (localAt(c.env, c.req) && /^http:\/\/127\.0\.0\.1:/.test(v)))) return u.href
  } catch { /* below */ }
  throw no("This browser's notices can't be used.")
}
/** Who asks, as the makers want it signed: this host's key, for that maker, for some hours. */
async function signed(c: Ctx, k: NonNullable<ReturnType<typeof keyIn>>, to: string): Promise<string> {
  const e = new TextEncoder(), part = (v: object) => url64(e.encode(JSON.stringify(v))), sub = c.env.CONTACT_MAIL ? `mailto:${c.env.CONTACT_MAIL}` : c.env.TERMS_URL ? new URL(c.env.TERMS_URL).origin : 'https://pacer.invalid'
  const said = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(to).origin, exp: Math.floor(c.now / 1000) + 12 * 3600, sub })}`, key = await crypto.subtle.importKey('jwk', k, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  return `vapid t=${said}.${url64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, e.encode(said)))}, k=${publicOf(k)}`
}

/** After an answer, or by the clean-up: of these people those with a device that may hear again, and something new they have not seen. It looks as each of them does, so nothing rings that their bell does not count: not a part they put away, nor while they are away. */
export async function nudge(c: Ctx, who: Iterable<string>): Promise<void> {
  const key = keyIn(c.env), all = [...new Set(who)].slice(0, 200)
  if (!key || !all.length) return
  const people = await c.all<UserRow & { created_at: number; sent: number }>(sql`SELECT ${new Sql(USER.split(', ').map((x) => `u.${x}`).join(', '), [])}, u.created_at, MAX(MAX(p.sent_at, p.at)) AS sent FROM pushes p JOIN sessions s ON s.id = p.session_id AND s.ends_at > ${c.now} AND s.narrow = 0 JOIN users u ON u.id = p.user_id AND u.banned_at IS NULL
    WHERE p.user_id IN ${list(all)} AND p.sent_at <= ${c.now - QUIET_MS} GROUP BY u.id LIMIT ${PEOPLE}`)
  await Promise.all(people.map(async (r) => {
    const me: Me = { id: r.id, user: userOf(r), staff: false, since: r.created_at }, new_ = await newest(c.as(me), r.sent)
    if (!new_.n) return
    // Marked before it is sent: two at once are one notice, and one that fails is not tried again and again.
    const to = await c.all<{ id: string; endpoint: string }>(sql`UPDATE pushes SET sent_at = ${c.now} WHERE user_id = ${r.id} AND sent_at <= ${c.now - QUIET_MS} RETURNING id, endpoint`)
    await Promise.all(to.map(async (p) => {
      try {
        const a = await fetch(p.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000), headers: { TTL: '43200', Urgency: 'normal', 'Content-Length': '0', Authorization: await signed(c, key, p.endpoint) } })
        // The browser is gone, or its owner took it back there.
        if (a.status === 404 || a.status === 410) await c.run(sql`DELETE FROM pushes WHERE id = ${p.id}`)
        else if (!a.ok) c.failed('push', new Error(`the maker said ${a.status}`))
      } catch (e) { c.failed('push', e) }
    }))
  }))
}
/** What came within the hour after a notice, and whatever the clean-up itself told. */
export async function late(c: Ctx): Promise<void> {
  if (keyIn(c.env)) await nudge(c, (await c.all<{ id: string }>(sql`SELECT DISTINCT p.user_id AS id FROM pushes p JOIN users u ON u.id = p.user_id WHERE p.sent_at <= ${c.now - QUIET_MS} AND EXISTS (SELECT 1 FROM news n WHERE n.user_id = p.user_id AND n.at > MAX(p.sent_at, p.at, u.seen_at, ${c.now - 24 * HOUR})) ORDER BY p.sent_at LIMIT 200`)).map((r) => r.id))
}

const day = (on: string): string => new Date(`${on}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
/** In words for a screen that others may see too: who and what, never what somebody wrote. */
function words(i: ActivityItem): string {
  const x = i as unknown as { who?: { name: string }; club?: { name: string }; on?: string; asks?: boolean; off?: boolean; changed?: object }, who = x.who?.name ?? 'Somebody'
  switch (i.kind) {
    case 'posted': return `${who} shared new laps`
    case 'club': return !x.club ? 'News of a club' : x.off ? `${x.club.name}: ${x.on ? day(x.on) : 'a day'} is off` : x.changed ? `${x.club.name}: a day was changed` : x.asks && x.on ? `${x.club.name}: do you come on ${day(x.on)}?` : `News of ${x.club.name}`
    case 'comment': case 'reply': return `${who} wrote about a lap`
    case 'mention': return `${who} mentioned you`
    case 'beaten': return `${who} took your record`
    case 'rival': return `${who} went past you`
    case 'duel': return `${who} asks you for a duel`
    case 'review-asked': return `${who} asks what you think of a lap`
    case 'reviewed': return `${who} answered your question`
    case 'follow': return `${who} follows you`
    case 'like': return `${who} likes your lap`
    default: return 'Something new in Activity'
  }
}
export const push = {
  /** Null: this server sends none. `on`: that this browser (by the address it has for them) is told, and that it is this reader who is. */
  key: async (c: Ctx, endpoint?: unknown) => {
    const k = keyIn(c.env)
    return { key: k && publicOf(k), on: !!(k && c.me && typeof endpoint === 'string' && endpoint.length <= 1000 && await c.one(sql`SELECT 1 FROM pushes WHERE id = ${await hashOf(endpoint)} AND user_id = ${c.who}`)) }
  },
  /** A browser has one address, whoever is signed in there: it is told of the last who switched it on. From now: not of what came before. */
  on: async (c: Ctx, endpoint: unknown) => {
    const me = need(c), to = there(c, endpoint)
    if (!keyIn(c.env) || !c.session) throw no('This server sends no notices.')
    await limit(c, 'push', 20, HOUR)
    await c.batch([
      sql`INSERT INTO pushes (id, user_id, session_id, endpoint, at, sent_at) VALUES (${await hashOf(to)}, ${me.id}, ${c.session}, ${to}, ${c.now}, ${c.now - QUIET_MS}) ON CONFLICT (id) DO UPDATE SET user_id = excluded.user_id, session_id = excluded.session_id, at = excluded.at, sent_at = excluded.sent_at`,
      sql`DELETE FROM pushes WHERE user_id = ${me.id} AND id NOT IN (SELECT id FROM pushes WHERE user_id = ${me.id} ORDER BY at DESC, id LIMIT ${DEVICES})`])
  },
  off: async (c: Ctx, endpoint: unknown) => { need(c); if (typeof endpoint === 'string' && endpoint.length <= 1000) await c.run(sql`DELETE FROM pushes WHERE id = ${await hashOf(endpoint)} AND user_id = ${c.who}`) },
  /** For the device that was rung: the newest its reader has not seen, and how many more. Null: nothing (seen meanwhile, or signed out). */
  what: async (c: Ctx) => {
    if (!c.me) return null
    const { n, item } = await newest(c, 0)
    return item ? { title: words(item), more: n - 1, href: 'href' in item && typeof item.href === 'string' && n === 1 ? item.href : '#/activity' } : null
  },
} satisfies Table
