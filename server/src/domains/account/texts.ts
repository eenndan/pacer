// The terms, the privacy text and the least age (SRV-22): the owner's, by address, version and number (ready.ts). Asked of who has just shown who they are, by a code
// or a passkey, before anything is made or opened: a new account always, a known one when the version is another than it accepted. Nothing set: never.
import { no, type Ctx } from '../../ctx'
import { textsOf, type Texts } from '../../ready'
import { hashOf, secret } from '../../session'
import { sql } from '../../sql'

/** Time enough to read them. */
const LASTS = 36e5
/** `ticket`: that it was shown who they are; good for one `accept`, and kept as a hash. */
export interface Ask { texts: Texts; ticket: string }

/** What `id`, or a new account for `email`, has to accept first. Null: nothing. Whom staff has shut out is not asked: they come to take everything out or to close the account. */
export async function lacking(c: Ctx, id: string | null, email = ''): Promise<Ask | null> {
  const texts = textsOf(c.env)
  if (!texts || (id && (await c.one(sql`SELECT 1 FROM users WHERE id = ${id} AND (texts_version = ${texts.version} OR banned_at IS NOT NULL)`)))) return null
  const ticket = secret()
  await c.run(sql`INSERT INTO codes (id, email, hash, made_at, ends_at, purpose, user_id) VALUES (${crypto.randomUUID()}, ${id ? '' : email}, ${await hashOf(ticket)}, ${c.now}, ${c.now + LASTS}, 'texts', ${id})`)
  return { texts, ticket }
}
/** Uses the ticket up. Whose it was: an account, or an address that has none yet. */
export async function accepted(c: Ctx, ticket: unknown, version: unknown, age: unknown): Promise<{ id: string | null; email: string }> {
  const texts = textsOf(c.env)
  // Before the ticket is used up: a tick that is missing can still be set.
  if (!texts || version !== texts.version || age !== texts.age) throw no('Accept the terms and say your age to go on.')
  const r = typeof ticket === 'string' && ticket.length < 100 ? await c.one<{ user_id: string | null; email: string }>(sql`DELETE FROM codes WHERE hash = ${await hashOf(ticket)} AND purpose = 'texts' AND ends_at > ${c.now} RETURNING user_id, email`) : null
  if (!r) throw no('That took too long. Sign in again.')
  return { id: r.user_id, email: r.email }
}
export async function keepAccepted(c: Ctx, id: string): Promise<void> {
  const t = textsOf(c.env)!
  await c.run(sql`UPDATE users SET texts_at = ${c.now}, texts_version = ${t.version}, texts_age = ${t.age} WHERE id = ${id}`)
}
