// Passkeys: made for the address the page is at, found by the browser without anything typed. A challenge is kept here as a hash, for one use.
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from '@simplewebauthn/server'
import { SocialError } from '../../../../web/src/social/contracts'
import { plainText } from '../../../../web/src/social/outside'
import { lost, need, no, type Ctx } from '../../ctx'
import { limit } from '../../limit'
import { hashOf } from '../../session'
import { sql } from '../../sql'
import { deviceOf } from './device'

const MOST = 20, LASTS = 3e5, ALGORITHMS = [-8, -7, -257]   // Ed25519, ES256, RS256
const bytes = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0))
const text = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const B64 = /^[\w-]+$/

/** The browser binds a key to a name; an address in figures has none. */
function here(c: Ctx): { rpID: string; origin: string } {
  const u = new URL(c.req.url)
  if (/^[\d.]+$|^\[/.test(u.hostname)) throw no('Passkeys need an address with a name. On this machine, open localhost.')
  return { rpID: u.hostname, origin: u.origin }
}
async function keep(c: Ctx, challenge: string, what: string, by: string | null): Promise<void> {
  await c.run(sql`INSERT INTO codes (id, email, hash, made_at, ends_at, purpose, user_id) VALUES (${crypto.randomUUID()}, '', ${await hashOf(challenge)}, ${c.now}, ${c.now + LASTS}, ${what}, ${by})`)
}
/** The shape alone; what is in it is the library's to check. */
function shaped(v: unknown, fields: readonly string[]): { id: string; response: Record<string, string> } {
  const o = v as { id?: unknown; rawId?: unknown; type?: unknown; response?: Record<string, unknown> } | null
  if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !B64.test(o.id) || o.id.length > 1400 || o.rawId !== o.id || o.type !== 'public-key' || !o.response || typeof o.response !== 'object'
    || !fields.every((f) => { const x = o.response![f]; return typeof x === 'string' && x.length < 2e4 && B64.test(x) })) throw no("That passkey couldn't be read.")
  return o as { id: string; response: Record<string, string> }
}
/** The challenge this answers, if it is one of ours, not used and not too old; it is used up by asking. */
async function challengeOf(c: Ctx, clientData: string, what: string, by: string | null): Promise<string> {
  let ch: unknown
  try { ch = (JSON.parse(new TextDecoder().decode(bytes(clientData))) as { challenge?: unknown }).challenge } catch { /* below */ }
  if (typeof ch !== 'string' || ch.length > 200 || !(await c.run(sql`DELETE FROM codes WHERE hash = ${await hashOf(ch)} AND purpose = ${what} AND user_id IS ${by} AND ends_at > ${c.now}`))) throw no('That took too long. Try again.')
  return ch
}
const refused = (): SocialError => no("That passkey didn't work. Try again, or use your e-mail.")

export async function options(c: Ctx): Promise<unknown> {
  const me = need(c), { rpID } = here(c)
  await limit(c, 'passkey', 30, 36e5)
  const has = await c.all<{ id: string; transports: string | null }>(sql`SELECT id, transports FROM passkeys WHERE user_id = ${me.id}`)
  if (has.length >= MOST) throw no(`${MOST} passkeys are the most there can be. Remove one first.`)
  const o = await generateRegistrationOptions({
    rpName: 'Pacer', rpID, userName: `@${me.user.handle}`, userDisplayName: me.user.name, userID: new TextEncoder().encode(me.id), attestationType: 'none', timeout: LASTS, supportedAlgorithmIDs: ALGORITHMS,
    excludeCredentials: has.map((k) => ({ id: k.id, ...(k.transports ? { transports: JSON.parse(k.transports) as string[] } : {}) })), authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
  })
  await keep(c, o.challenge, 'passkey-add', me.id)
  return o
}
export async function add(c: Ctx, v: unknown, name: unknown): Promise<void> {
  const me = need(c), { rpID, origin } = here(c), r = shaped(v, ['clientDataJSON', 'attestationObject'])
  if (name !== undefined && name !== null && typeof name !== 'string') throw no('That could not be read.')
  const expectedChallenge = await challengeOf(c, r.response.clientDataJSON!, 'passkey-add', me.id)
  const done = await verifyRegistrationResponse({ response: v as RegistrationResponseJSON, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false, supportedAlgorithmIDs: ALGORITHMS }).catch(() => null)
  if (!done?.verified) throw refused()
  const k = done.registrationInfo.credential, t = (v as { response: { transports?: unknown } }).response.transports
  const transports = Array.isArray(t) ? t.filter((x): x is string => typeof x === 'string' && /^[a-z-]{2,20}$/.test(x)).slice(0, 8) : []
  if (!(await c.run(sql`INSERT INTO passkeys (id, user_id, public_key, counter, transports, name, made_at) SELECT ${k.id}, ${me.id}, ${text(k.publicKey)}, ${k.counter}, ${JSON.stringify(transports)}, ${plainText(name?.slice(0, 40) ?? '') || deviceOf(c)}, ${c.now}
    WHERE (SELECT COUNT(*) FROM passkeys WHERE user_id = ${me.id}) < ${MOST} ON CONFLICT DO NOTHING`))) throw new SocialError('taken', 'That passkey is here already.')
}
export async function challenge(c: Ctx): Promise<unknown> {
  const { rpID } = here(c)
  await limit(c, 'passkey-ask', 120, 36e5, c.req.headers.get('cf-connecting-ip') ?? 'nobody')
  const o = await generateAuthenticationOptions({ rpID, userVerification: 'preferred', timeout: LASTS })
  await keep(c, o.challenge, 'passkey-enter', null)
  return o
}
/** Whose passkey this is, proven. */
export async function enter(c: Ctx, v: unknown): Promise<string> {
  const { rpID, origin } = here(c), r = shaped(v, ['clientDataJSON', 'authenticatorData', 'signature'])
  const expectedChallenge = await challengeOf(c, r.response.clientDataJSON!, 'passkey-enter', null)
  const k = await c.one<{ user_id: string; public_key: string; counter: number; banned_at: number | null }>(sql`SELECT p.user_id, p.public_key, p.counter, u.banned_at FROM passkeys p JOIN users u ON u.id = p.user_id WHERE p.id = ${r.id}`)
  if (!k || (r.response.userHandle && r.response.userHandle !== text(new TextEncoder().encode(k.user_id)))) throw refused()
  const done = await verifyAuthenticationResponse({ response: v as AuthenticationResponseJSON, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, credential: { id: r.id, publicKey: bytes(k.public_key), counter: k.counter }, requireUserVerification: false }).catch(() => null)
  // The counter goes on from the one that was looked at: a copy of a key used at the same moment does not get in as well.
  if (!done?.verified || !(await c.run(sql`UPDATE passkeys SET counter = ${done.authenticationInfo.newCounter}, used_at = ${c.now} WHERE id = ${r.id} AND counter = ${k.counter}`))) throw refused()
  if (k.banned_at) throw new SocialError('forbidden', 'This account is shut: the staff closed it.')
  return k.user_id
}
export const mine = async (c: Ctx): Promise<unknown> => (await c.all<{ id: string; name: string; made_at: number; used_at: number | null }>(sql`SELECT id, name, made_at, used_at FROM passkeys WHERE user_id = ${need(c).id} ORDER BY made_at`)).map((k) => ({ id: k.id, name: k.name, madeAt: k.made_at, usedAt: k.used_at }))
export async function drop(c: Ctx, id: unknown): Promise<void> {
  const me = need(c)
  if (typeof id !== 'string' || !(await c.one(sql`SELECT 1 FROM passkeys WHERE id = ${id} AND user_id = ${me.id}`))) throw lost('That passkey')
  // Not the last way in.
  if (!(await c.run(sql`DELETE FROM passkeys WHERE id = ${id} AND user_id = ${me.id} AND ((SELECT email FROM users WHERE id = ${me.id}) IS NOT NULL OR (SELECT COUNT(*) FROM passkeys WHERE user_id = ${me.id}) > 1)`))) throw no('Without it you could not sign in again. Add an e-mail address first.')
}
