// The account as the pages ask for it (server/src/domains/account.ts), and what happens in the page when another person reads.
import { CHECK_CHANNEL, type CheckFirst } from '../../server/src/checked'
import { SocialError, type User } from '../src/social/contracts'
import { tellGone } from '../src/social/gone'
import { refreshFeed } from '../src/social/kept'
import { touch } from '../src/community/store'
import { again } from './live'
import { ask } from './wire'

/** `fresh`: a new account that has no name of its own yet. `proven`: they showed who they are not ten minutes ago. */
export interface State { me: User | null; staff: boolean; local: boolean; /** The owner's texts and the least age, where they are set. */ rules?: Omit<Texts, 'version'>; email?: string | null; fresh?: boolean; passkeys?: number; proven?: boolean; /** Signed out from elsewhere. */ ended?: true; /** Other browsers it was signed in with, also those signed out of. */ others?: number; /** They closed it themselves, and can have it back until then. */ leaves?: number; /** Staff has shut the account of whoever just signed in, or they `refused` a new version of the texts: they may take everything out or close it. */ shut?: User; refused?: true; /** What staff wrote as they shut it. */ why?: string; /** They said that it is wrong, and wait for an answer. */ objected?: true; /** To staff: so many reports and objections nobody has decided on. */ waiting?: number }
export interface Passkey { id: string; name: string; madeAt: number; usedAt: number | null }
export interface Device { id: string; device: string; madeAt: number; usedAt: number; here?: true }
export type What = 'sign-in' | 'email'
const q = <A extends unknown[], R>(name: string) => (...args: A): Promise<R> => ask<R>(`more/account/${name}`, args)
export const state = q<[], State>('state'), passkeys = q<[], Passkey[]>('passkeys'), removePasskey = q<[id: string], Passkey[]>('removePasskey')
/** What was done in one's name in the last week (server/src/domains/account.ts). */
export interface Done { what: 'message' | 'comment' | 'lap' | 'follow' | 'club' | 'analysis'; at: number; text: string; id: string; whom: string | null }
export const lately = q<[], Done[]>('lately')
export const sessions = q<[], Device[]>('sessions'), endSession = q<[id: string], null>('endSession'), takeOut = q<[], unknown>('takeOut'), close = q<[handle: string, now?: true], number | null>('close'), object = q<[text: string], null>('object')
const send = q<[email: string, what: What, token?: string], string | CheckFirst>('sendCode')
/** What the code is entered with. Where the server wants to see first that a person asks, `person` has them show it (signin.tsx). */
export async function sendCode(email: string, what: What, person: () => Promise<string | null>): Promise<string> {
  const a = await send(email, what)
  if (typeof a === 'string') return a
  const token = await person(), b = token && await send(email, what, token)
  if (typeof b === 'string' && b) return b
  throw new KeyLine('No code was sent.')
}
/** The small window that asks it (server/src/check.ts), at a host of its own. `open`: at a press, or the browser keeps it shut; again, it is the same question. Its answer comes over a channel: the two windows are cut off from each other. */
export function askPerson(then: (token: string) => void): { open: () => void; close: () => void } {
  const of = crypto.randomUUID(), line = new BroadcastChannel(CHECK_CHANNEL)
  line.onmessage = (e: MessageEvent<{ of?: string; token?: string }>) => { if (e.data?.of === of && typeof e.data.token === 'string') { line.close(); then(e.data.token) } }
  return { open: () => void window.open(`${location.protocol}//check.${location.host}/#${of}`, '_blank', 'popup,noopener,width=420,height=420'), close: () => line.close() }
}
/** The owner's texts, to be accepted before a new account is made, or once more when they have changed; `ticket` goes back with the answer. */
export interface Texts { terms: string; privacy: string; version: string; age: number }
export interface Asked { texts: Texts; ticket: string; /** There is an account already. */ known: boolean }
export type Entered = { fresh: boolean } | Asked
/** Signs in for nothing but taking everything out and closing the account. */
export const refuse = q<[ticket: string], { fresh: boolean }>('refuse')
/** Who closed it has it all again, and is signed in; or is asked to accept other texts first. */
export const comeBack = q<[], Entered>('comeBack')
/** Every other device, and all passkeys. */
export const lockOut = q<[], null>('lockOut')
/** What only who has just shown that it is them may do: ten minutes are over while somebody reads what closing an account means, and then a red line stood there with no way on (SRV-101). Asked once more, and done. */
export const surely = async <T>(f: () => Promise<T>): Promise<T> => { try { return await f() } catch (e) { if (!(e instanceof SocialError) || e.code !== 'forbidden') throw e; const s = await state(); if (!s.me || s.proven || !(await import('./signin').then((m) => m.prove()))) throw e; return f() } }
export const accept = q<[ticket: string, version: string, age: number], { fresh: boolean }>('accept')
/** `of`: what `sendCode` answered. It is in no mail. One of twelve digits says so: strangers had many sent there today. */
export const lengthOf = (of: string): number => (of.startsWith('long-') ? 12 : 6)
export const enterCode = q<[email: string, code: string, what: What, of: string], Entered>('enterCode')
const outbox = q<[email: string], { subject: string }[]>('outbox')
/** On a developer's own server, which sends no mail: the code that would have been in it. */
export const codeOnScreen = async (email: string): Promise<string | null> => /^[\d ]+(?= )/.exec((await outbox(email).catch(() => [])).find((m) => m.subject.endsWith(' code'))?.subject ?? '')?.[0].replace(/ /g, '') ?? null

/** The browser can keep a passkey, and the address has a name to keep it for. */
export const canPasskey = (): boolean => 'PublicKeyCredential' in window && !/^[\d.]+$|^\[/.test(location.hostname)
const KEY = 'pacer.passkey'
/** One was used in this browser: it is offered first. */
export const hasPasskey = (): boolean => { try { return canPasskey() && localStorage.getItem(KEY) === '1' } catch { return false } }
const remember = (): void => { try { localStorage.setItem(KEY, '1') } catch { /* offered second, then */ } }
export class KeyLine extends Error {}
/** What the browser itself refused, or the person did, in a line. */
const inWords = (e: unknown): never => {
  const { name } = e as { name?: string }
  if (name === 'NotAllowedError' || name === 'AbortError') throw new KeyLine('No passkey was used.')
  if (name === 'InvalidStateError') throw new KeyLine('This device has a passkey for you already.')
  throw e
}
export async function addPasskey(): Promise<Passkey[]> {
  const [{ startRegistration }, optionsJSON] = await Promise.all([import('@simplewebauthn/browser'), ask<never>('more/account/passkeyOptions')])
  const all = await ask<Passkey[]>('more/account/addPasskey', [await startRegistration({ optionsJSON }).catch(inWords)])
  remember()
  return all
}
export async function enterPasskey(): Promise<Entered> {
  const [{ startAuthentication }, optionsJSON] = await Promise.all([import('@simplewebauthn/browser'), ask<never>('more/account/passkeyChallenge')])
  const r = await ask<Entered>('more/account/enterPasskey', [await startAuthentication({ optionsJSON }).catch(inWords)])
  remember()
  return r
}
/** What the pages keep is asked for again. */
export function reread(): void {
  tellGone((_lap, from) => !!from, true)
  refreshFeed()
  touch('~scenes')
}
/** Somebody else reads from now on: the line to the server is theirs too. */
export const anew = (): void => { again(); reread() }
