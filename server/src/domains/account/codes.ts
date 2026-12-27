// Codes by mail: to sign in (or to prove once more that it is you), and to change the address. Whether an address is known is never told before its code is right.
import { SocialError } from '../../../../web/src/social/contracts'
import { need, no, wordIn, type Ctx } from '../../ctx'
import { checks, passed } from '../../check'
import type { CheckFirst } from '../../checked'
import { addressOf, limit, mayJoin, mayMail, networkOf } from '../../limit'
import { mailer } from '../../mail'
import { browserOf, keyed } from '../../session'
import { sql, type Sql } from '../../sql'

export const LASTS = 6e5
const TRIES = 5, ALIVE = 3, DAY = 864e5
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
/** So many digits, each as likely as any other: a draw past the last whole million is drawn again. */
export function digits(n = 6): string {
  const a = new Uint32Array(1), end = Math.floor(2 ** 32 / 1e6) * 1e6
  let out = ''
  while (out.length < n) { do crypto.getRandomValues(a); while (a[0]! >= end); out += String(a[0]! % 1e6).padStart(6, '0') }
  return out
}
const same = (a: string, b: string): boolean => { const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b); return x.length === y.length && (crypto.subtle as unknown as { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean }).timingSafeEqual(x, y) }
const hash = (c: Ctx, id: string, email: string, code: string): Promise<string> => keyed(c, `${id}|${email}|${code}`)

/** How whoever asks was in this account before. `now`: signed in to it at this moment. `share`: whose share of the codes is theirs, by the browser, which is named so that it stays the same whoever signs in there, or by the
 *  session; null, a stranger's. It changes the answer only where a share is used up: whoever sits
 *  at a computer somebody signed in at can find out so that this address was in there, for three mails to it (docs/SAFETY.md, 2). To close that, the page could no longer say that three codes are on their way. */
async function wasThere(c: Ctx, email: string, browser: string | null): Promise<{ now: boolean; share: string | null }> {
  const r = await c.one<{ id: string; known: string | null }>(sql`SELECT u.id, (SELECT k.id FROM known k WHERE k.hash = ${browser} AND k.user_id = u.id) AS known FROM users u WHERE u.email = ${email}`), now = !!r && r.id === (c.shut ?? c).who
  return { now, share: r?.known ?? (now ? 'session' : null) }
}
/** Of all strangers together in a day, and apart from them of all who were in the account: codes of six digits. Then of twelve, for both. */
const SHORT = 20, LONG = 40
/** The answer is what this code is entered with, besides itself: whoever did not ask for it can neither try it nor use up its tries. It is in no mail. One that begins with `long-` has twelve digits.
 *  Whoever asks has a share of their own (SRV-98), so that a stranger cannot use up what the owner needs: 8 mails a day from one network, and what a browser has that was in the account before is counted apart
 *  from all of them. How many guesses are open to strangers in a day hangs on the codes of six digits, and there are 20 of those, as before. After them a code is too long to be guessed, and not refused.
 *  Where Turnstile is set up whoever is not signed in shows first that a person asks (`token`), and what is not shown takes nothing of anybody's share. */
export async function sendCode(c: Ctx, email: string, what: What, token?: unknown): Promise<string | CheckFirst> {
  const by = what === 'email' ? need(c).id : null, to = await keyed(c, email), { now, share: own } = what === 'sign-in' ? await wasThere(c, email, await browserOf(c)) : { now: false, share: null }
  // Only a browser that was given its secret here has a share by it: with one made up for each time there would be no end.
  const asker = await keyed(c, `asks|${own ?? networkOf(c)}|${email}`), enough = 'No more codes go to that address from here today. A passkey still works, or a browser you signed in with before.'
  const alive = sql`(SELECT COUNT(*) FROM codes WHERE email = ${email} AND asker = ${asker} AND purpose <> 'texts' AND ends_at > ${c.now} AND tries < ${TRIES}) < ${ALIVE}`, wait = new SocialError('unavailable', 'Three codes are on their way there. Use the last one, or try again in 10 minutes.')
  // Not of who is signed in to it. A browser that only was so once is asked as well: to be spared would tell whoever sits there now which addresses have an account.
  if (!now && checks(c.env) && !(token !== undefined && await passed(c, token))) return { check: true }
  // Before it is counted: what sends no mail takes nothing of the share.
  if (!(await c.one(sql`SELECT 1 WHERE ${alive}`))) throw wait
  // A whole paddock joins behind one address, and some of them ask twice (SRV-102). What a line may have sent in a day is `mayMail`.
  if (!own) await limit(c, 'code-ip', 200, 36e5, addressOf(c))
  await limit(c, 'code-from', 6, 9e5, asker)
  await limit(c, 'code-from-day', 8, DAY, asker, { line: enough })
  // Only what somebody's own share lets through takes of what all on their line have.
  if (!own) await mayMail(c)
  let long = false
  try { await limit(c, own ? 'code-own-day' : 'code-day', SHORT, DAY, to) } catch (e) {
    if (!(e instanceof SocialError)) throw e
    long = true
    await limit(c, own ? 'code-own-long' : 'code-long-day', LONG, DAY, to, { line: enough })
  }
  const id = `${long ? 'long-' : ''}${crypto.randomUUID()}`, code = digits(long ? 12 : 6), post = mailer(c), shown = long ? code.replace(/(\d{4})(?=\d)/g, '$1 ') : code
  // The ones there are stay good: a stranger's asking takes nobody's away, nor the room for another.
  if (!(await c.run(sql`INSERT INTO codes (id, email, hash, made_at, ends_at, purpose, user_id, asker) SELECT ${id}, ${email}, ${await hash(c, id, email, code)}, ${c.now}, ${c.now + LASTS}, ${what}, ${by}, ${asker} WHERE ${alive}`))) throw wait
  await post.send({ to: email, subject: `${shown} is your Pacer code`, text: `${shown}\n\n${what === 'email' ? 'Type it in Pacer to use this address for your account.' : 'Type it in Pacer to sign in.'} It holds for 10 minutes. If you didn't ask for it, do nothing: nobody gets in without it.` })
  return id
}

/** Uses the code up; every refusal is the same one. */
export async function useCode(c: Ctx, email: string, code: unknown, what: What, of: unknown): Promise<void> {
  const by = what === 'email' ? need(c).id : null
  const wrong = no("That code isn't right, or it is too old."), typed = typeof code === 'string' && code.length < 40 ? code.replace(/[\s-]/g, '') : ''
  if (!/^(\d{6}|\d{12})$/.test(typed)) throw wrong
  // The try is counted before it is looked at, so that many at once get no more than five.
  const r = await c.one<{ id: string; hash: string }>(sql`UPDATE codes SET tries = tries + 1 WHERE id = ${wordIn(of)} AND email = ${email} AND purpose = ${what} AND user_id IS ${by} AND ends_at > ${c.now} AND tries < ${TRIES} RETURNING id, hash`)
  // A code has five tries and no more. What meets none is counted by its address, afterwards: junk from somebody on the same line keeps nobody from entering theirs.
  if (!r) { await limit(c, 'try-ip', 120, 36e5, addressOf(c)); throw wrong }
  if (!same(await hash(c, r.id, email, typed), r.hash)) throw wrong
  if (!(await c.run(sql`DELETE FROM codes WHERE id = ${r.id}`))) throw wrong
}

/** How an address is written down that may have no new account: with the host's key, and not as anywhere else. */
export const outOf = (c: Ctx, email: string): Promise<string> => keyed(c, `shut|${email}`)
/** Whether this address is one of those. */
export const isOut = (c: Ctx, hash: string): Sql => sql`EXISTS (SELECT 1 FROM shut_out WHERE hash = ${hash} AND ends_at > ${c.now})`
/** Told only to who has proven that the address is theirs. */
export const shutOut = (): SocialError => new SocialError('forbidden', 'The account with this address was shut by our staff. It cannot be used for another one.')
/** The account an address has, if any. */
export const knownAt = async (c: Ctx, email: string): Promise<string | null> => (await c.one<{ id: string }>(sql`SELECT id FROM users WHERE email = ${email}`))?.id ?? null
/** The account of a proven address, or a new one with a made-up name. */
export async function accountOf(c: Ctx, email: string): Promise<{ id: string; fresh: boolean }> {
  const at = () => c.one<{ id: string; fresh: number }>(sql`SELECT id, fresh FROM users WHERE email = ${email}`)
  let u = await at()
  const hash = u ? '' : await outOf(c, email)
  if (!u) await mayJoin(c)
  for (let n = 0; !u && n < 3; n++) {
    const handle = `driver_${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789_'[b % 32]!).join('')}`
    await c.run(sql`INSERT INTO users (id, handle, name, avatar_seed, email, created_at, fresh) SELECT ${`u-${crypto.randomUUID()}`}, ${handle}, 'New driver', ${crypto.getRandomValues(new Uint32Array(1))[0]!}, ${email}, ${c.now}, 1 WHERE NOT ${isOut(c, hash)} ON CONFLICT DO NOTHING`)
    u = await at()
  }
  if (!u && (await c.one(sql`SELECT 1 WHERE ${isOut(c, hash)}`))) throw shutOut()
  if (!u) throw new SocialError('unavailable', "That didn't work. Try again in a moment.")
  return { id: u.id, fresh: !!u.fresh }
}
