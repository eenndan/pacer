// Codes by mail: to sign in (or to prove once more that it is you), and to change the address. Whether an address is known is never told before its code is right.
import { SocialError } from '../../../../web/src/social/contracts'
import { need, no, wordIn, type Ctx } from '../../ctx'
import { addressOf, limit } from '../../limit'
import { mailer } from '../../mail'
import { hashOf } from '../../session'
import { sql, type Sql } from '../../sql'

export const LASTS = 6e5
const TRIES = 5, ALIVE = 3
export type What = 'sign-in' | 'email'

export function emailOf(v: unknown): string {
  const s = typeof v === 'string' && v.length <= 300 ? v.trim().toLowerCase() : ''
  // Plain characters only: nothing that could end a header line or name a second receiver.
  if (s.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(s)) throw no("That doesn't look like an e-mail address.")
  return s
}
export function whatOf(v: unknown): What {
  if (v === undefined || v === null || v === 'sign-in') return 'sign-in'
  if (v === 'email') return v
  throw no('That could not be read.')
}
/** Six digits, each as likely as any other: a draw past the last whole million is drawn again. */
export function digits(): string {
  const a = new Uint32Array(1), end = Math.floor(2 ** 32 / 1e6) * 1e6
  do crypto.getRandomValues(a); while (a[0]! >= end)
  return String(a[0]! % 1e6).padStart(6, '0')
}
const same = (a: string, b: string): boolean => { const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b); return x.length === y.length && (crypto.subtle as unknown as { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean }).timingSafeEqual(x, y) }
const hash = (id: string, email: string, code: string): Promise<string> => hashOf(`${id}|${email}|${code}`)

/** The answer is what this code is entered with, besides itself: whoever did not ask for it can neither try it nor use up its tries. It is in no mail. */
export async function sendCode(c: Ctx, email: string, what: What): Promise<string> {
  const by = what === 'email' ? need(c).id : null, to = await hashOf(email)
  await limit(c, 'code-ip', 60, 36e5, addressOf(c))
  await limit(c, 'code-to', 6, 9e5, to)
  await limit(c, 'code-day', 20, 864e5, to)
  const id = crypto.randomUUID(), code = digits(), post = mailer(c)
  // The ones there are stay good: a stranger's asking takes nobody's away.
  if (!(await c.run(sql`INSERT INTO codes (id, email, hash, made_at, ends_at, purpose, user_id) SELECT ${id}, ${email}, ${await hash(id, email, code)}, ${c.now}, ${c.now + LASTS}, ${what}, ${by}
    WHERE (SELECT COUNT(*) FROM codes WHERE email = ${email} AND ends_at > ${c.now} AND tries < ${TRIES}) < ${ALIVE}`))) throw new SocialError('unavailable', 'Three codes are on their way there. Use the last one, or try again in 10 minutes.')
  await post.send({ to: email, subject: `${code} is your Pacer code`, text: `${code}\n\n${what === 'email' ? 'Type it in Pacer to use this address for your account.' : 'Type it in Pacer to sign in.'} It holds for 10 minutes. If you didn't ask for it, do nothing: nobody gets in without it.` })
  return id
}

/** Uses the code up; every refusal is the same one. */
export async function useCode(c: Ctx, email: string, code: unknown, what: What, of: unknown): Promise<void> {
  const by = what === 'email' ? need(c).id : null
  const wrong = no("That code isn't right, or it is too old."), typed = typeof code === 'string' && code.length < 40 ? code.replace(/[\s-]/g, '') : ''
  await limit(c, 'try-ip', 120, 36e5, addressOf(c))
  if (!/^\d{6}$/.test(typed)) throw wrong
  // The try is counted before it is looked at, so that many at once get no more than five.
  const r = await c.one<{ id: string; hash: string }>(sql`UPDATE codes SET tries = tries + 1 WHERE id = ${wordIn(of)} AND email = ${email} AND purpose = ${what} AND user_id IS ${by} AND ends_at > ${c.now} AND tries < ${TRIES} RETURNING id, hash`)
  if (!r || !same(await hash(r.id, email, typed), r.hash)) throw wrong
  if (!(await c.run(sql`DELETE FROM codes WHERE id = ${r.id}`))) throw wrong
}

/** How an address is written down that may have no new account. Without the secret anybody who has the table could try addresses against it, so without one nothing is answered. */
export async function keyed(c: Ctx, email: string): Promise<string> {
  const key = c.env.ADDRESS_KEY ?? '', utf8 = new TextEncoder()
  if (key.length < 32) { console.error(JSON.stringify({ at: 'account', error: 'ADDRESS_KEY is not set, or too short' })); throw new SocialError('unavailable', "That didn't work. Try again in a moment.") }
  const k = await crypto.subtle.importKey('raw', utf8.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, utf8.encode(`shut|${email}`)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}
/** Whether this address is one of those. */
export const isOut = (c: Ctx, hash: string): Sql => sql`EXISTS (SELECT 1 FROM shut_out WHERE hash = ${hash} AND ends_at > ${c.now})`
/** Told only to who has proven that the address is theirs. */
export const shutOut = (): SocialError => new SocialError('forbidden', 'The account with this address was shut by our staff. It cannot be used for another one.')

/** The account of a proven address, or a new one with a made-up name. */
export async function accountOf(c: Ctx, email: string): Promise<{ id: string; fresh: boolean }> {
  const at = () => c.one<{ id: string; fresh: number }>(sql`SELECT id, fresh FROM users WHERE email = ${email}`)
  let u = await at()
  const hash = u ? '' : await keyed(c, email)
  for (let n = 0; !u && n < 3; n++) {
    const handle = `driver_${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789_'[b % 32]!).join('')}`
    await c.run(sql`INSERT INTO users (id, handle, name, avatar_seed, email, created_at, fresh) SELECT ${`u-${crypto.randomUUID()}`}, ${handle}, 'New driver', ${crypto.getRandomValues(new Uint32Array(1))[0]!}, ${email}, ${c.now}, 1 WHERE NOT ${isOut(c, hash)} ON CONFLICT DO NOTHING`)
    u = await at()
  }
  if (!u && (await c.one(sql`SELECT 1 WHERE ${isOut(c, hash)}`))) throw shutOut()
  if (!u) throw new SocialError('unavailable', "That didn't work. Try again in a moment.")
  return { id: u.id, fresh: !!u.fresh }
}
