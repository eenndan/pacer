// The page's way to the server (SRV-1): its own origin and no other; there is no address here to set. Only `node online/build.mjs` puts this into an app.
import { COMMUNITY, MORE, SOCIAL } from '../../server/src/methods'
import { SocialError, type SocialErrorCode } from '../src/social/contracts'
import { setWho } from './who'

/** Bytes go up first, by themselves, and are then named in the question. */
async function ahead(b: Blob): Promise<{ $blob: string }> {
  const r = await fetch('/api/blob', { method: 'PUT', body: b, headers: { 'Content-Type': 'application/octet-stream' } }).then((x) => x.json() as Promise<Answer>, () => null)
  return { $blob: (told(r) as { key: string }).key }
}
interface Answer { value?: unknown; error?: { code: SocialErrorCode; message: string } }
function told(a: Answer | null): unknown {
  if (!a) throw new SocialError('unavailable', navigator.onLine ? "The server doesn't answer. Try again in a moment." : "You're offline. Try again when you're back.")
  if (a.error) throw new SocialError(a.error.code, a.error.message)
  return a.value
}
async function packed(v: unknown): Promise<unknown> {
  if (v instanceof Blob) return ahead(v)
  if (Array.isArray(v)) return Promise.all(v.map(packed))
  if (v && typeof v === 'object') return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await packed(x)])))
  return v
}
const asked = new Set<(path: string) => void>()
/** `f` hears each question that was answered, by its path: what is kept here may be old then (reader.ts). */
export const onAsked = (f: (path: string) => void): void => void asked.add(f)
/** What a page does by itself, or what is about signing in: nobody is asked to sign in for it. */
const QUIET = /^(social\/(seen|signIn|signOut|updateMe)|community\/(messages\/readThread|stories\/seenStory)|more\/(account|kept)\/.*)$/
const ALL: Record<string, Record<string, Record<string, string>>> = { social: { '': SOCIAL }, community: COMMUNITY, more: MORE }
function acts(path: string): boolean {
  const [kind = '', a = '', b] = path.split('/')
  return !QUIET.test(path) && navigator.userActivation?.hasBeenActive !== false && (b === undefined ? ALL[kind]?.['']?.[a] : ALL[kind]?.[a]?.[b]) === 'writes'
}
/** `path`: `social/feed`, `community/messages/send`, `more/account/state`. Arguments by their place: JSON has no `undefined`. Somebody signed out who
 *  does something signs in first (signin.tsx), and it is done then. */
export async function ask<T>(path: string, args: readonly unknown[] = []): Promise<T> {
  try { return await once<T>(path, args) } catch (e) {
    if (!(e instanceof SocialError) || e.code !== 'signed-out' || !acts(path)) throw e
    // Not 'signed-out' again: the pages would leave for one's own page, and the person has just said no.
    if (!(await (await import('./signin')).signInFirst())) throw new SocialError('forbidden', 'Sign in to do that.')
    const done = await once<T>(path, args)
    // The pages were read for this person before the act was finished.
    void import('./account').then((m) => m.reread())
    return done
  }
}
async function once<T>(path: string, args: readonly unknown[]): Promise<T> {
  const body = JSON.stringify(Object.fromEntries((await Promise.all(args.map(packed))).flatMap((v, i) => (v === undefined ? [] : [[i, v]]))))
  const a = await fetch(`/api/${path}`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } }).then((r) => r.json() as Promise<Answer>, () => null)
  const v = told(a) as T
  if (path === 'social/me') setWho((v as { id: string } | null)?.id ?? '')
  else if (path === 'more/account/state') setWho((v as { me: { id: string } | null }).me?.id ?? '')
  else if (path === 'more/circle/reader') setWho((v as { me: { id: string } | null }).me?.id ?? '')
  else if (path === 'social/signOut') setWho('')
  for (const f of asked) f(path)
  return v
}
