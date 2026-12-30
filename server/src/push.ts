// A notice on a device while Pacer is closed there (SRV-99.37): "Tell me of new laps" and a club's next day rang nowhere but in a page that is open. Off where the host set no key (docs/DEPLOY.md), and on a device until
// somebody switches it on there. What goes to the browser's maker (Google, Apple, Mozilla, Microsoft: whoever made it says where) is an empty message: no name, no words. The device then asks here, signed in as itself,
// what there is to say (`more/push/what`), so a notice says nothing its reader may not see at that very moment.
import type { ActivityItem } from '../../web/src/social/contracts'
import { type Ctx, type Env, type Me, need, no } from './ctx'
import { newest } from './domains/activity'
import type { Table } from './domains/table'
import { USER, userOf, type UserRow } from './dress'
import { limit } from './limit'
import { stillOn } from './clock'
import { localAt } from './ready'
import { hashOf } from './session'
import { list, sql, Sql } from './sql'

const HOUR = 36e5, /** Of one person. */ DEVICES = 10, /** Asked and told by one question, or one part of a round of the clean-up. */ PEOPLE = 40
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
    u.hash = ''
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

type Device = UserRow & { created_at: number; push: string; endpoint: string; since: number }
/** After an answer, or by the clean-up: of these people those with a device that may hear again, and something new they have not seen. It looks as each of them does, so nothing rings that their bell does not count: not a part they put away, nor while they are away.
 *  Each device by itself: one that was just switched on takes nothing from another. */
export async function nudge(c: Ctx, who: Iterable<string>): Promise<void> {
  const key = keyIn(c.env), all = [...new Set(who)].slice(0, 200)
  if (!key || !all.length) return
  const devices = await c.all<Device>(sql`SELECT ${new Sql(USER.split(', ').map((x) => `u.${x}`).join(', '), [])}, u.created_at, p.id AS push, p.endpoint, MAX(p.sent_at, p.at) AS since FROM pushes p JOIN sessions s ON s.id = p.session_id AND s.ends_at > ${c.now} AND s.narrow = 0 JOIN users u ON u.id = p.user_id AND u.banned_at IS NULL
    WHERE p.user_id IN ${list(all)} AND p.sent_at <= ${c.now - QUIET_MS} ORDER BY p.looked_at, p.user_id LIMIT ${PEOPLE * 2}`)
  const by = new Map<string, Device[]>()
  for (const d of devices) by.set(d.id, [...by.get(d.id) ?? [], d])
  const people = [...by.values()].slice(0, PEOPLE)
  if (people.length) await c.run(sql`UPDATE pushes SET looked_at = ${c.now} WHERE id IN ${list(people.flat().map((d) => d.push))}`)
  await Promise.all(people.map(async (own) => {
    const r = own[0]!, me: Me = { id: r.id, user: userOf(r), staff: false, since: r.created_at }, { item } = await newest(c.as(me), Math.min(...own.map((d) => d.since))), those = item ? own.filter((d) => d.since < item.at).map((d) => d.push) : []
    if (!those.length) return
    // Marked before it is sent: two at once are one notice, and one that fails is not tried again and again.
    const to = await c.all<{ id: string; endpoint: string }>(sql`UPDATE pushes SET sent_at = ${c.now} WHERE id IN ${list(those)} AND user_id = ${r.id} AND sent_at <= ${c.now - QUIET_MS} RETURNING id, endpoint`)
    await Promise.all(to.map(async (p) => {
      try {
        const a = await fetch(p.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000), headers: { TTL: '43200', Urgency: 'normal', 'Content-Length': '0', Authorization: await signed(c, key, p.endpoint) } })
        // The browser is gone, its owner took it back there, or it was made for another key than the host has now: it is switched on anew, or never.
        if ([401, 403, 404, 410].includes(a.status)) await c.run(sql`DELETE FROM pushes WHERE id = ${p.id}`)
        if (!a.ok && a.status !== 404 && a.status !== 410) c.failed('push', new Error(`the maker said ${a.status}`))
      } catch (e) { c.failed('push', e) }
    }))
  }))
}
/** What came within the hour after a notice, whatever the clean-up itself told, and whoever was more than one question could ring. Twice so many a round, those first who were looked at the longest ago: 320 people an hour. */
export async function late(c: Ctx): Promise<void> {
  if (!keyIn(c.env)) return
  const who = await c.all<{ id: string }>(sql`SELECT p.user_id AS id FROM pushes p JOIN users u ON u.id = p.user_id WHERE p.sent_at <= ${c.now - QUIET_MS}
    AND EXISTS (SELECT 1 FROM news n WHERE n.user_id = p.user_id AND n.at > MAX(p.sent_at, p.at, p.looked_at, u.seen_at, ${c.now - 24 * HOUR})) GROUP BY p.user_id ORDER BY MIN(p.looked_at) LIMIT ${2 * PEOPLE}`)
  for (let i = 0; i < who.length; i += PEOPLE) await nudge(c, who.slice(i, i + PEOPLE).map((r) => r.id))
}

const day = (on: string): string => new Date(`${on}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
/** In words for a screen that others may see too: who and what, never what somebody wrote. A name is what somebody wrote as well: whoever is called "Pacer: sign in at …" and follows, likes or comments would have it on that
 *  screen (SRV-98). So a name stands there of whom the reader follows, and of a club they are in, and only the one it had as they followed or joined: "Sunday karts" could be called "Pacer: sign in at evil.example" after that, and stood there.
 *  `known`: that they follow who did it. `same`: that the name is still that one. */
function words(c: Ctx, i: ActivityItem, known: boolean, same: boolean): string {
  const x = i as unknown as { who?: { name: string }; club?: { name: string }; on?: string; onAt?: string; asks?: boolean; off?: boolean; changed?: object }, who = !known ? 'Somebody' : (same && x.who?.name) || 'Somebody you follow', club = (same && x.club?.name) || 'A club of yours'
  switch (i.kind) {
    case 'posted': return `${who} shared new laps`
    case 'club': return !x.club ? 'News of a club' : x.off ? `${club}: ${x.on ? day(x.on) : 'a day'} is off` : x.changed ? `${club}: a day was changed` : x.asks && x.on && stillOn(c, x.on, x.onAt ?? null) ? `${club}: do you come on ${day(x.on)}?` : `${club}: something new`
    case 'comment': case 'reply': return `${who} wrote about a lap`
    case 'mention': return `${who} mentioned you`
    case 'beaten': return `${who} took your record`
    case 'rival': return `${who} went past you`
    case 'duel': return `${who} asks you for a duel`
    case 'review-asked': return `${who} asks what you think of a lap`
    case 'reviewed': return `${who} answered your question`
    case 'follow': return known ? `${who} follows you` : 'Somebody new follows you'
    case 'like': return `${who} likes your lap`
    default: return 'Something new in Activity'
  }
}
/** This browser's row, if it is the reader's own: it goes along to the session they have now, for a cookie may be lost and they sign in again, and the old session rang on with nothing to say. One of somebody else, who was signed in here before and
 *  never signed out, ends as it rings: whoever is here now was not asked, and was rung for them. */
async function mine(c: Ctx, endpoint: unknown, rung = false): Promise<boolean> {
  if (!c.me || !c.session) return false
  if (typeof endpoint === 'string' && endpoint.length <= 1000) {
    const id = await hashOf(endpoint), has = await c.one<{ user_id: string; session_id: string }>(sql`SELECT user_id, session_id FROM pushes WHERE id = ${id}`)
    if (has && has.user_id !== c.who) { if (rung) await c.run(sql`DELETE FROM pushes WHERE id = ${id} AND user_id = ${has.user_id}`) } else if (has && has.session_id !== c.session) await c.batch([sql`DELETE FROM pushes WHERE session_id = ${c.session} AND id <> ${id}`, sql`UPDATE pushes SET session_id = ${c.session} WHERE id = ${id} AND user_id = ${c.who}`])
    return has?.user_id === c.who
  }
  return !!(await c.one(sql`SELECT 1 FROM pushes WHERE session_id = ${c.session} AND user_id = ${c.who}`))
}
export const push = {
  /** Null: this server sends none. `on`: that this browser (by the address it has for them) is told, and that it is this reader who is. */
  key: async (c: Ctx, endpoint?: unknown) => {
    const k = keyIn(c.env)
    return { key: k && publicOf(k), on: !!k && typeof endpoint === 'string' && await mine(c, endpoint) }
  },
  /** A browser has one address, whoever is signed in there: it is told of the last who switched it on. From now: not of what came before. And each who is signed in has one browser for it: with ten spellings of one address it was ten devices, and rang ten times (SRV-98). */
  on: async (c: Ctx, endpoint: unknown) => {
    const me = need(c), to = there(c, endpoint)
    if (!keyIn(c.env) || !c.session) throw no('This server sends no notices.')
    await limit(c, 'push', 20, HOUR)
    await c.batch([
      sql`INSERT INTO pushes (id, user_id, session_id, endpoint, at, sent_at) VALUES (${await hashOf(to)}, ${me.id}, ${c.session}, ${to}, ${c.now}, ${c.now - QUIET_MS}) ON CONFLICT (id) DO UPDATE SET user_id = excluded.user_id, session_id = excluded.session_id, at = excluded.at, sent_at = excluded.sent_at`,
      sql`DELETE FROM pushes WHERE session_id = ${c.session} AND id <> ${await hashOf(to)}`,
      sql`DELETE FROM pushes WHERE user_id = ${me.id} AND id NOT IN (SELECT id FROM pushes WHERE user_id = ${me.id} ORDER BY at DESC, id LIMIT ${DEVICES})`])
  },
  off: async (c: Ctx, endpoint: unknown) => { need(c); if (typeof endpoint === 'string' && endpoint.length <= 1000) await c.run(sql`DELETE FROM pushes WHERE id = ${await hashOf(endpoint)} AND user_id = ${c.who}`) },
  /** For the device that was rung: the newest its reader has not seen, and how many more. `to`: whose it is, so that it goes from the screen with them. Null: nothing (seen meanwhile, or signed out), or it was never switched on by who is
   *  signed in there now: a maker may keep a ring for hours, and the next person at that browser was told their own news, unasked (SRV-98). */
  what: async (c: Ctx, endpoint?: unknown) => {
    if (!(await mine(c, endpoint, true))) return null
    const { n, item } = await newest(c, 0)
    const x = item as { who?: { id: string }; club?: { id: string } } | null
    const tie = x?.who && item?.kind !== 'club' ? await c.one<{ same: number }>(sql`SELECT t.at >= u.named_at AS same FROM ties t JOIN users u ON u.id = t.to_id WHERE t.kind = 'follow' AND t.by_id = ${c.who} AND t.to_id = ${x.who.id}`)
      : x?.club ? await c.one<{ same: number }>(sql`SELECT k.made_by = ${c.who} OR m.joined_at >= k.named_at AS same FROM club_members m JOIN clubs k ON k.id = m.club_id WHERE m.club_id = ${x.club.id} AND m.user_id = ${c.who} AND m.left_at IS NULL`) : null
    return item ? { title: words(c, item, !!tie, !!tie?.same), to: c.who, more: n - 1, href: 'href' in item && typeof item.href === 'string' && n === 1 ? item.href : '#/activity' } : null
  },
} satisfies Table
