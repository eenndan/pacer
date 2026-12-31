// Signing in (SRV-2): a passkey or a code by mail; a new account then says its name. A passkey is offered to who comes back to their own page by a code: nobody wants a key to a house they have not seen (SRV-79). Its own chunk, opened by whatever needs somebody.
import { COPIES_DAYS } from '../../server/src/leaves'
import { focusBack } from '../src/kit/back'
import { handleOf } from '../src/social/handle'
import { digits } from '../src/kit/digits'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Avatar } from '../src/kit/Avatar'
import { Skeleton } from '../src/kit/controls'
import { Icon } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import { toast } from '../src/kit/toast'
import { api } from '../src/social/api'
import { calm } from '../src/social/installed'
import { clean } from './api'
import { radioKeys, radioTab } from '../src/social/radioKeys'
import { DRIVER_NAME_MAX, type User } from '../src/social/contracts'
import { lineOf } from '../src/social/ui'
import { KeyLine, accept, addPasskey, anew, askPerson, canPasskey, codeOnScreen, lengthOf, enterCode, enterPasskey, hasPasskey, refuse, sendCode as send, state, type Asked, type Entered, type State, type Texts, type What } from './account'
import { AS, ONLY } from './look'
import { owner, turnOver, who } from './seen'
import { Closed, Shut } from './leave'
import { Before } from './nameless'
import './first.css'
import './signin.css'
import { ask } from './wire'

const line = (e: unknown): string => (e instanceof KeyLine ? e.message : lineOf(e))
const Wrong = (props: { line: string | null }) => (props.line ? <p class="si-err" role="alert">{props.line}</p> : null)
/** One thing at a time: whether it is being done, and what went wrong. */
function useDoing(): [busy: boolean, error: string | null, run: (f: () => Promise<unknown>) => Promise<void>, say: (s: string | null) => void] {
  const [busy, set] = useState(false), [error, say] = useState<string | null>(null), on = useRef(false)
  const run = async (f: () => Promise<unknown>) => {
    if (on.current) return
    on.current = true
    set(true)
    say(null)
    try { await f() } catch (e) { say(line(e)) } finally { on.current = false; set(false) }
  }
  return [busy, error, run, say]
}
/** The first field of a step, with the step; and once more behind a sheet that opens with it, for that takes the focus to itself as it opens. */
const useFirst = <T extends HTMLElement>() => { const r = useRef<T>(null), go = () => { const a = document.activeElement, own = r.current?.closest('dialog'); if (a?.matches('body, dialog') || (own && !own.contains(a)) /* in the sheet before, on its way out */) r.current?.focus({ preventScroll: true }) }; useLayoutEffect(go, []); useEffect(go, []); return r }

/** Where the server asks for it: that a person wants the code, shown in a window of its own. */
export async function person(line = 'A small window asks once, then the code is sent.'): Promise<string | null> {
  let got: string | null = null
  await openSheet({ title: 'Are you a person?' }, (close) => <Person line={line} done={(t) => { got = t; close() }} />)
  return got
}
function Person(props: { line: string; done: (token: string) => void }) {
  const [open, set] = useState(false), asks = useRef<ReturnType<typeof askPerson> | null>(null)
  useEffect(() => () => asks.current?.close(), [])
  return (
    <div class="si">
      <p class="k-meta">{props.line}</p>
      <button type="button" autofocus class="k-btn primary big wide" onClick={() => { set(true); (asks.current ??= askPerson(props.done)).open() }}>{open ? 'Open it again' : 'Continue'}</button>
      {open ? <p class="k-meta" role="status">Waiting for the small window…</p> : null}
    </div>
  )
}
const sendCode = (email: string, what: What): Promise<string> => send(email, what, () => person())

const AGAIN = 30
/** The code that came by mail. */
function Code(props: { email: string; of: string; what: What; local: boolean; back?: () => void; done: (r: Entered) => unknown }) {
  const { email, what, local } = props, box = useFirst<HTMLInputElement>()
  const [code, write] = useState(''), of = useRef(props.of), [left, count] = useState(AGAIN), [shown, show] = useState<string | null>(null), [busy, error, run, say] = useDoing()
  const look = () => { if (local) void codeOnScreen(email).then(show) }
  useEffect(look, [])
  useEffect(() => { if (!left) return; const t = setTimeout(() => count(left - 1), 1000); return () => clearTimeout(t) }, [left])
  const n = lengthOf(of.current)
  const go = (v: string) => run(async () => {
    const from = document.activeElement
    try { await props.done(await enterCode(email, v, what, of.current)) } catch (e) { write(''); setTimeout(() => focusBack(box.current, from, {})); throw e }
  })
  const typed = (v: string) => { const c = digits(v).replace(/\D/g, '').slice(0, n); write(c); if (error) say(null); if (c.length === n && c !== code) void go(c) }
  const resend = () => run(async () => { of.current = await sendCode(email, what); count(AGAIN); write(''); look(); toast('A new code is on its way') })
  return (
    <form class="si" onSubmit={(e) => { e.preventDefault(); if (code.length === n) void go(code) }}>
      <h3>Type the code</h3>
      <p class="k-meta">Sent to <b>{email}</b>. It holds for 10 minutes.</p>
      <input ref={box} class={`si-code tnum ${n > 6 ? 'long' : ''}`} inputMode="numeric" autocomplete="one-time-code" aria-label={n > 6 ? 'The twelve digits' : 'The six digits'} aria-invalid={!!error} placeholder={'0'.repeat(n)} value={code} readOnly={busy}
        onInput={(e) => { const v = e.currentTarget.value; e.currentTarget.value = digits(v).replace(/\D/g, '').slice(0, n); typed(v) }} />
      <Wrong line={error} />
      {shown ? <p class="si-local"><span><b>Test server</b>No mail is sent from here. The code is {shown}</span><button type="button" class="k-btn small" onClick={() => typed(shown)}>Fill in</button></p> : null}
      <div class="si-foot">
        {props.back ? <button type="button" class="k-btn small" onClick={props.back}>Another address</button> : null}
        <button type="button" class="k-btn small tnum" disabled={left > 0 || busy} onClick={() => void resend()}>{left ? `Send again in ${left} s` : 'Send again'}</button>
      </div>
    </form>
  )
}

const other = (): number => Math.floor(Math.random() * 0xffffffff)
/** Name, handle and helmet of a new account. */
function Name(props: { user: User; email?: string | null; waits?: boolean; done: () => void }) {
  const [name, setName] = useState(''), [handle, setHandle] = useState(''), [typed, type] = useState(false), [busy, error, run, say] = useDoing(), first = useFirst<HTMLInputElement>()
  const own = props.user.avatarSeed, [faces, deal] = useState(() => [other(), other(), other(), other()]), [seed, wear] = useState(own)
  const named = (v: string) => { setName(v); say(null); if (!typed) setHandle(handleOf(v, seed)) }
  return (
    <form class="si" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api.signIn({ name, handle, ...(seed === own ? {} : { avatarSeed: seed }) }); props.done() }) }}>
      <Avatar user={{ name: name.trim() || '?', avatarSeed: seed }} size={88} />
      <div class="si-faces" role="radiogroup" aria-label="Helmet" onKeyDown={radioKeys}>
        {[own, ...faces].map((x, i) => <button key={x} type="button" role="radio" tabIndex={radioTab([own, ...faces], x, seed)} aria-checked={x === seed} aria-label={`Helmet ${i + 1}`} onClick={() => wear(x)}><Avatar user={{ name: ' ', avatarSeed: x }} size={36} /></button>)}
        <button type="button" aria-label="Other helmets" onClick={() => deal(faces.map(other))}><Icon name="arrow-counter-clockwise" size={20} /></button>
      </div>
      <h3>Your name and picture</h3>
      <label>Name<input ref={first} name="name" autocomplete="name" maxLength={DRIVER_NAME_MAX} required value={name} onInput={(e) => named(e.currentTarget.value)} /></label>
      <label>Username<span class="si-at"><i aria-hidden="true">@</i><input name="handle" autocomplete="off" autocapitalize="none" spellcheck={false} maxLength={21} required value={handle} onInput={(e) => { type(true); say(null); setHandle(e.currentTarget.value) }} /></span></label>
      <Wrong line={error} />
      <button type="submit" class="k-btn primary big wide" disabled={busy || !name.trim() || !handle.trim()}>Continue</button>
      <Before email={props.email} waits={props.waits} />
    </form>
  )
}

function Offer(props: { done: () => void }) {
  const [busy, error, run] = useDoing(), first = useFirst<HTMLButtonElement>()
  return (
    <div class="si">
      <span class="si-pic"><Icon name="lock-simple" size={36} /></span>
      <h3>Next time without a code</h3>
      <p class="k-meta">A passkey signs you in with your fingerprint, your face or this device's lock.</p>
      <Wrong line={error} />
      <button ref={first} type="button" class="k-btn primary big wide" disabled={busy} onClick={() => void run(async () => { await addPasskey(); props.done() })}>Add a passkey</button>
      <button type="button" class="k-btn big wide" onClick={props.done}>Not now</button>
    </div>
  )
}

const out = (href: string, name: string) => <a href={href} target="_blank" rel="noopener noreferrer">{name}</a>
const accepts = (t: Texts) => <>I'm at least {t.age}, I accept the {out(t.terms, 'terms')} and I have read the {out(t.privacy, 'privacy text')}.</>
/** The owner's terms and privacy text, and the least age: one tick for all. */
function Accept(props: Asked & { done: (r: Entered) => unknown; back: () => void }) {
  const { texts: t, ticket, known } = props
  const [yes, tick] = useState(false), [busy, error, run, say] = useDoing(), box = useFirst<HTMLInputElement>()
  return (
    <form class="si" onSubmit={(e) => { e.preventDefault(); if (yes) void run(async () => { await props.done(await accept(ticket, t.version, t.age)) }) }}>
      <h3>Before you drive on</h3>
      <label class="si-tick"><input ref={box} type="checkbox" checked={yes} onChange={(e) => { tick(e.currentTarget.checked); say(null) }} /><span>{accepts(t)}</span></label>
      <Wrong line={error} />
      <button type="submit" class="k-btn primary big wide" disabled={busy || !yes}>Continue</button>
      <button type="button" class="k-btn big wide" disabled={busy} onClick={() => { if (known) void run(async () => { await props.done(await refuse(ticket)) }); else void run(async () => { await refuse(ticket).catch(() => {}); toast(`No account was made. Your address is deleted within a day; safety copies keep it ${COPIES_DAYS} days longer`); props.back() }) }}>Not now</button>
    </form>
  )
}

/** The same for who is signed in, as Pacer is opened: their page stays where it is, and what is half written in it. Never on a page where one works, nor while a field is held: a time for
 *  each kart is typed there from one field into the next. Where half a minute brings no quiet moment it is asked as Pacer is opened the next time. */
let asking = false, no = -Infinity
export async function newWording(): Promise<void> {
  // Who said "Not now" is not asked every time they come back to an app that stayed open, but the next day.
  if (asking || Date.now() - no < NO_MS) return
  asking = true
  try {
    const t = await ask<Texts | null>('more/account/texts'), end = performance.now() + 30_000
    do { await new Promise((go) => setTimeout(go, 2000)); if (performance.now() > end) return } while (!quiet())
    if (t) await openSheet({ title: 'New wording' }, (close) => <Anew t={t} close={close} />).then(() => { no = Date.now() })
  } finally { asking = false }
}
const NO_MS = 12 * 36e5, quiet = (): boolean => !document.hidden && calm() && !document.activeElement?.matches('input:not([type=checkbox], [type=radio], [type=range]), textarea, select, [contenteditable]')
function Anew({ t, close }: { t: Texts; close: () => void }) {
  const [yes, tick] = useState(false), [busy, error, run, say] = useDoing()
  return (
    <form class="si" onSubmit={(e) => { e.preventDefault(); if (yes) void run(async () => { await ask('more/account/agree', [t.version, t.age]); close(); toast('Thank you') }) }}>
      <p>Our terms and the privacy text have changed since you accepted them.</p>
      <label class="si-tick"><input type="checkbox" checked={yes} onChange={(e) => { tick(e.currentTarget.checked); say(null) }} /><span>{accepts(t)}</span></label>
      <Wrong line={error} />
      <button type="submit" class="k-btn primary big wide" disabled={busy || !yes}>Continue</button>
      <button type="button" class="k-btn big wide" disabled={busy} onClick={close}>Not now</button>
      <p class="k-meta">Then you are asked again the next time you open Pacer. If you do not want to accept them, you can take everything out and close your account in Settings.</p>
    </form>
  )
}

/** The whole way in. `prove`: to the account that is signed in, once more. */
export function SignIn(props: { done: () => void; prove?: State; /** Was signed in until now, as far as they know. */ out?: boolean; /** Something was pressed and waits for it: nothing more is asked. */ act?: boolean; /** What that is for. */ why?: string }) {
  const { prove } = props
  const [st, know] = useState<State | null>(prove ?? null), [step, go] = useState<'start' | 'code' | 'texts' | 'name' | 'offer'>('start'), [asked, put] = useState<Asked | null>(null), [of, sent] = useState(''), [email, write] = useState(prove?.email ?? ''), [busy, error, run, say] = useDoing()
  // Signed in by now, in another tab or since the answer this was opened by: nobody is asked for what they have done.
  const look = () => void run(async () => { const s = await state(); if (props.act && s.me && !s.fresh) return props.done(); if (s.fresh) go('name'); know(s) })
  useEffect(() => { if (!prove) look() }, [])
  const entered = async (r: Entered, offers = true) => {
    if ('texts' in r) { put(r); go('texts'); return }
    const { fresh } = r
    const s = await state()
    // The question about the texts is over: where the page around it stays the one it was, it stood there on (SRV-102).
    if (s.shut) { anew(); go('start'); know(s); return }
    if (prove && s.me?.id !== prove.me?.id) { anew(); location.hash = '#/me'; toast(`You are signed in as ${s.me!.name} now`); return }
    if (prove) return props.done()
    know(s)
    anew()
    if (fresh) return go('name')
    toast(`Welcome back, ${s.me!.name}`)
    if (offers && step === 'code' && !props.act && canPasskey() && !s.passkeys) go('offer'); else props.done()
  }
  const welcome = () => { toast('Welcome. Your account is made'); props.done() }
  // Something was pressed and waits for it: who types goes on typing (SRV-105). Not under a finger, whose keyboard would lie over what is said here.
  const field = useRef<HTMLInputElement>(null), asks = !!st && step === 'start'
  useLayoutEffect(() => { if (asks && props.act && matchMedia('(pointer: fine)').matches && !field.current?.closest('dialog')?.querySelector('input:focus')) field.current?.focus({ preventScroll: true }) }, [asks])
  const mail = (e: Event) => { e.preventDefault(); void run(async () => { sent(await sendCode(email.trim(), 'sign-in')); go('code') }) }
  if (!st) return <div class="si">{error ? <><Wrong line={error} /><button type="button" class="k-btn" onClick={look}>Try again</button></> : <><Skeleton h={52} radius={12} /><Skeleton h={52} radius={12} /></>}</div>
  if (st.shut && st.leaves && step !== 'texts') return <Closed user={st.shut} until={st.leaves} back={(r) => entered(r, false)} />
  if (st.shut && step !== 'texts') return <Shut user={st.shut} why={st.why} objected={st.objected} again={st.refused && (async () => { await ask('social/signOut', []); await clean('#/me') })} />
  if (step === 'texts') return <Accept {...asked!} done={entered} back={() => { say(null); write(''); go('start') }} />
  if (step === 'name') return <Name user={st.me!} email={st.email} waits={props.why === SENT} done={() => { anew(); welcome() }} />
  if (step === 'offer') return <Offer done={props.done} />
  if (step === 'code') return <Code email={email.trim()} of={of} what="sign-in" local={st.local} back={prove ? undefined : () => { say(null); go('start') }} done={entered} />
  const keyed = canPasskey() && (!prove || !!prove.passkeys), first = keyed && (!!prove || hasPasskey())
  const byKey = keyed ? <button type="button" class={`k-btn big wide ${first ? 'primary' : ''}`} disabled={busy} onClick={() => void run(async () => entered(await enterPasskey()))}><Icon name="lock-simple" size={20} />Use a passkey</button> : null
  const send = <button type="submit" class={`k-btn big wide ${first ? '' : 'primary'}`} disabled={busy || !email.trim()}>{prove ? `Send a code to ${prove.email}` : 'Send me a code'}</button>
  const byMail = !prove ? <><input ref={field} type="email" name="email" class="si-mail" inputMode="email" autocomplete="email" autocapitalize="none" spellcheck={false} maxLength={254} placeholder="E-mail" aria-label="E-mail" value={email} onInput={(e) => { write(e.currentTarget.value); say(null) }} />{send}</> : prove.email ? send : null
  return (
    <form class="si" onSubmit={mail} noValidate>
      {props.why ? <p class="si-why">{props.why}</p> : null}
      <p class="k-meta">{prove ? 'You signed in a while ago, and this is about your account.' : props.out ? 'You were signed out. Sign in, and it goes on from here.' : 'No password: a code comes by mail. New here? This makes your account.'}</p>
      {st.rules && !prove && !props.out ? <p>You have to be at least {st.rules.age} for that. Younger? What is public you can look at without an account.</p> : null}
      {first ? byKey : byMail}
      <Wrong line={error} />
      {byKey && byMail ? <p class="si-or k-meta">or</p> : null}
      {first ? byMail : byKey}
      {!byKey && !byMail ? <p>Sign out, then in again.</p> : null}
      {prove ? null : <p class="si-more k-meta">{st.rules ? <>{out(st.rules.terms, 'Rules')}{out(st.rules.privacy, 'Privacy')}</> : null}<a href="#/notice">Report a problem</a></p>}
    </form>
  )
}

/** After "Use another address" (nameless.tsx). */
export const signInBefore = (): Promise<unknown> => (open ??= openSheet({ title: 'Sign in' }, (close) => <SignIn why="With the address you used then. Search your mail for “Pacer”: the code came there." done={close} />).then(() => !!who()).finally(() => { open = null }))
let open: Promise<boolean | null> | null = null
/** Opens the way in, unless somebody is signed in and has a name. Whether there is somebody at the end; one sheet, however many ask. */
export const signInFirst = (): Promise<boolean> => enters().then((there) => there ?? new Promise(() => {}))
/** The same; null: it is another person than this page was of, and it begins anew. */
export const enters = async (out = false, path = ''): Promise<boolean | null> => (AS ? (toast(ONLY), false) : open ??= way(out, path).finally(() => { open = null }))
/** What it is for, by what was pressed: "Sign in" and a field for an address stood there after "Join the club", and two of three would have gone (SRV-101). */
const SENT = 'What you wrote is kept: sign in, and it is sent.'
const FOR: Record<string, string> = {
  'social/joinClub': 'To join the club: then its next dates, its news and any races are on its page, with your place where you drove.',
  'social/follow': 'To follow a driver: then their new laps are on your Home.',
  'social/like': 'A like is from somebody: sign in, and yours is given.', 'social/comment': SENT, 'community/places/commentAt': SENT, 'social/save': 'To save it: then you find it under Me, on any device.',
}
async function way(out: boolean, path: string): Promise<boolean | null> {
  const was = owner(), other = (): boolean => { const is = !!was && !!who() && who() !== was; if (is) turnOver(); return is }, s = await state()
  if (s.me && !s.fresh) return other() ? null : true
  let there = false
  await openSheet({ title: s.fresh ? 'Your profile' : 'Sign in' }, (close) => <SignIn out={out} why={out ? undefined : FOR[path]} act done={() => { there = true; close() }} />)
  // Also where the sheet was shut before the last step: they are signed in by then.
  return other() ? null : there
}
/** Before what a stranger at an open computer must not do. */
export async function prove(): Promise<boolean> {
  const s = await state()
  if (!s.me || s.proven) return !!s.me
  let there = false
  await openSheet({ title: 'Is it you?' }, (close) => <SignIn prove={s} done={() => { there = true; close() }} />)
  return there
}
/** A new address for the account: whether it was changed. */
export async function changeEmail(): Promise<boolean> {
  if (!(await prove())) return false
  const { local, email } = await state()
  let there = false
  await openSheet({ title: email ? 'Change your e-mail' : 'Add an e-mail' }, (close) => <NewEmail local={local} done={() => { there = true; close() }} />)
  return there
}
function NewEmail(props: { local: boolean; done: () => void }) {
  const [email, write] = useState(''), [of, set] = useState(''), [busy, error, run, say] = useDoing(), first = useFirst<HTMLInputElement>()
  if (of) return <Code email={email.trim()} of={of} what="email" local={props.local} back={() => set('')} done={props.done} />
  return (
    <form class="si" noValidate onSubmit={(e) => { e.preventDefault(); void run(async () => { set(await sendCode(email.trim(), 'email')) }) }}>
      <input ref={first} type="email" class="si-mail" inputMode="email" autocomplete="email" autocapitalize="none" spellcheck={false} maxLength={254} placeholder="New e-mail" aria-label="New e-mail" value={email} onInput={(e) => { write(e.currentTarget.value); say(null) }} />
      <Wrong line={error} />
      <button type="submit" class="k-btn primary big wide" disabled={busy || !email.trim()}>Send a code there</button>
    </form>
  )
}
