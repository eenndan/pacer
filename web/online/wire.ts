// The page's way to the server (SRV-1): its own origin and no other; there is no address here to set. Only `node online/build.mjs` puts this into an app.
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
/** `path`: `social/feed`, `community/messages/send`, `more/account/state`. Arguments by their place: JSON has no `undefined`. */
export async function ask<T>(path: string, args: readonly unknown[] = []): Promise<T> {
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
