// The terms, the privacy text and the least age (SRV-22): the owner's, by address, version and number (ready.ts). Asked of who has just shown who they are, by a code
// or a passkey, before anything is made or opened: a new account always, a known one when the version is another than it accepted. Nothing set: never.
import { need, no, type Ctx } from '../../ctx'
import { textsOf, type Texts } from '../../ready'
import { RECENT, hashOf, secret } from '../../session'
import { sql, type Sql } from '../../sql'

/** Time enough to read them. */
const LASTS = 36e5
/** `ticket`: that it was shown who they are; good for one `accept`, and kept as a hash. `known`: there is an account, which may be left instead. */
export interface Ask { texts: Texts; ticket: string; known: boolean }

/** What `id`, or a new account for `email`, has to accept first. Null: nothing. Whom staff has shut out is not asked: they come to take everything out or to close the account. */
export async function lacking(c: Ctx, id: string | null, email = ''): Promise<Ask | null> {
  const texts = textsOf(c.env)
  // Whoever is signed in and shows once more that it is them is not signing in: nothing new is asked in the middle of that.
  if (!texts || (id && id === c.me?.id) || (id && (await c.one(sql`SELECT 1 FROM users WHERE id = ${id} AND (texts_version = ${texts.version} OR banned_at IS NOT NULL)`)))) return null
  const ticket = secret()
  await c.run(sql`INSERT INTO codes (id, email, hash, made_at, ends_at, purpose, user_id) VALUES (${crypto.randomUUID()}, ${id ? '' : email}, ${await hashOf(ticket)}, ${c.now}, ${c.now + LASTS}, 'texts', ${id})`)
  return { texts, ticket, known: !!id }
}
/** Who is signed in while the texts change is asked as they open Pacer the next time (SRV-102), not in the middle of something: each answer says that there is another wording, and the page looks at the first it gets (web/online/wire.ts).
 *  "Not now" holds until the next opening; signing in anew, which comes after 90 days at the latest, does not go on without. */
export const anotherWording = (c: Ctx): boolean => { const t = c.me && textsOf(c.env); return !!t && c.me!.texts !== t.version }
/** By who is signed in: which wording and which age, as they were shown. */
export async function agree(c: Ctx, version: unknown, age: unknown): Promise<void> {
  const { id } = need(c), texts = textsOf(c.env)
  if (!texts || version !== texts.version || age !== texts.age) throw no('Accept the terms and say your age to go on.')
  await keepAccepted(c, id)
}
interface Whose { id: string | null; email: string; /** When they showed who they are. */ at: number }
/** Uses the ticket up. Whose it was: an account, or an address that has none yet. */
async function use(c: Ctx, ticket: unknown, since: number): Promise<Whose> {
  const r = typeof ticket === 'string' && ticket.length < 100 ? await c.one<{ user_id: string | null; email: string; made_at: number }>(sql`DELETE FROM codes WHERE hash = ${await hashOf(ticket)} AND purpose = 'texts' AND ends_at > ${c.now} AND made_at > ${since} RETURNING user_id, email, made_at`) : null
  if (!r) throw no('That took too long. Sign in again.')
  return { id: r.user_id, email: r.email, at: r.made_at }
}
/** An account whose person does not accept: they may take everything out or close it, while it is not long ago that they showed who they are. */
export async function refused(c: Ctx, ticket: unknown): Promise<{ id: string; at: number }> {
  // Nobody has an account: what is here of their address goes with the ticket, however long they read (SRV-101).
  if (typeof ticket === 'string' && await c.run(sql`DELETE FROM codes WHERE user_id IS NULL AND email = (SELECT email FROM codes WHERE hash = ${await hashOf(ticket)} AND purpose = 'texts' AND user_id IS NULL)`)) throw no('There is no account yet.')
  const { id, at } = await use(c, ticket, c.now - RECENT)
  if (!id) throw no('There is no account yet.')
  return { id, at }
}
export async function accepted(c: Ctx, ticket: unknown, version: unknown, age: unknown): Promise<Whose> {
  const texts = textsOf(c.env)
  // Before the ticket is used up: a tick that is missing can still be set.
  if (!texts || version !== texts.version || age !== texts.age) throw no('Accept the terms and say your age to go on.')
  return use(c, ticket, 0)
}
/** The reader ends the other ways into their account (every other device, a passkey, the old address): a ticket that somebody got by one of them opens nothing after that. */
export const noTickets = (c: Ctx): Sql => sql`DELETE FROM codes WHERE purpose = 'texts' AND (user_id = ${c.who} OR email = (SELECT email FROM users WHERE id = ${c.who}))`
export async function keepAccepted(c: Ctx, id: string): Promise<void> {
  const t = textsOf(c.env)!
  await c.run(sql`UPDATE users SET texts_at = ${c.now}, texts_version = ${t.version}, texts_age = ${t.age} WHERE id = ${id}`)
}
