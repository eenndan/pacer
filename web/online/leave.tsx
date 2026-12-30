// Taking everything out, closing the account and coming back: in Settings, and for somebody who has closed it, whom staff has shut out or who did not accept a new version of the texts, who may do these and nothing else.
import { useEffect, useRef, useState } from 'preact/hooks'
import { COPIES_DAYS, LEAVES_DAYS } from '../../server/src/leaves'
import { SocialError, type User } from '../src/social/contracts'
import { lineOf } from '../src/social/ui'
import { type Entered, close as closeIt, comeBack, object, surely } from './account'
import { begin } from './api'
import { forget } from './home'
import { left } from './seen'
import './signin.css'

/** The last day it can be had back: it ends with one, by the world's clock. */
/** The last day they have it: it goes once that is over everywhere (SRV-99.39), twelve hours after the world's midnight; or at that midnight, where it was closed before that was so. */
const lastDay = (ends: number): string => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(ends - 13 * 36e5)
/** The button that was pressed has gone with all of its form: the focus goes to what there is now, at once (SRV-94). */
const land = (e: HTMLButtonElement | null): void => e?.focus()

/** One zip, with the films or without. */
export function Take(props: { close?: () => void }) {
  const [films, want] = useState(true), [says, say] = useState<string | null>(null), [error, wrong] = useState<string | null>(null), [had, got] = useState<string | null>(null)
  const go = async () => {
    wrong(null)
    say('Getting your laps…')
    try { const { along, give } = await import('./along'), all = await surely(() => along(films, say)); for (const t of all) give(t); got(all.map((t) => t.name).join(', ')) } catch (e) { wrong(e instanceof SocialError || !(e instanceof Error) ? lineOf(e) : e.message) } finally { say(null) }
  }
  return (
    <div class="si">
      {had ? <><p role="status">Saved to your downloads: <b>{had}</b></p><p class="k-meta">Open it, and in it "Open me". Where the films do not play, unpack it first.</p>{props.close ? <button ref={land} type="button" class="k-btn primary big wide" onClick={props.close}>Done</button> : null}</> : <>
        <p>One zip file with a page you can read on any phone: your laps and times, your words, what was said under your laps, and your films. The data is beside it, with every lap's telemetry.</p>
        <p class="k-meta">It also brings your laps into another account: Settings, "Bring laps from a file". What others wrote to you in messages is not in it.</p>
        <label class="si-tick"><input type="checkbox" checked={films} disabled={!!says} onChange={(e) => want(e.currentTarget.checked)} /><span>With my films</span></label>
        {error ? <p class="si-err" role="alert">{error}</p> : null}
        <button type="button" class="k-btn primary big wide" disabled={!!says} onClick={() => void go()}>{says ? 'Saving…' : 'Save the file'}</button>
        <p class="k-meta" role="status">{says}</p>
      </>}
    </div>
  )
}

export function Close(props: { me: User; email?: string | null; shut: () => void; /** Staff had shut it. */ banned?: boolean; /** There are no days, or no more: it is deleted at once. */ now?: boolean }) {
  const [typed, write] = useState(''), [busy, set] = useState(false), [error, say] = useState<string | null>(null), [closed, over] = useState<{ until: number | null } | null>(null), [now, atOnce] = useState(!!props.now), { handle } = props.me
  /** What was kept of them here goes; the page begins anew then, however the sheet is left, and whenever. */
  const went = useRef<Promise<void> | null>(null), there = useRef(true)
  useEffect(() => () => { there.current = false; if (went.current) void begin('#/', () => went.current!) }, [])
  const go = async (e: Event) => {
    e.preventDefault()
    set(true)
    try {
      const until = await surely(() => (now ? closeIt(typed, true) : closeIt(typed)))
      // At once, not as the sheet is shut: the tab may be closed over it, and the others are open all the while (SRV-102). First what was still to be sent: it goes by who is signed in.
      await import('./send').then((m) => m.gone(null)).catch((err: unknown) => console.warn('[close]', err))
      left()
      went.current = import('../src/store/ownFilm').then((m) => m.takeOutFilms(props.me.id)).catch(() => {}).then(() => forget(props.me.id)).catch((err: unknown) => console.warn('[close]', err))
      if (!there.current) return void begin('#/', () => went.current!)
      await went.current
      over({ until })
    } catch (err) { say(lineOf(err)); set(false) }
  }
  if (closed) return <div class="si"><h3>{closed.until === null ? 'Your account is deleted' : 'Your account is closed'}</h3><p class="k-meta" id="si-what">{closed.until === null ? 'Everything you shared is deleted.' : `Nobody sees you or anything you shared any more. You can have it all back until ${lastDay(closed.until)}: sign in.`}</p><button ref={land} type="button" class="k-btn primary big wide" aria-describedby="si-what" onClick={props.shut}>Done</button></div>
  const until = lastDay(Math.ceil(Date.now() / 864e5 + LEAVES_DAYS) * 864e5 + 12 * 36e5)
  return (
    <form class="si si-end" onSubmit={(e) => void go(e)}>
      {now ? <p id="si-w1">Take everything out first if you want to keep any of it. Your laps, films, comments, messages and stories are deleted at once, with what others wrote under them. A club or challenge you made goes on for the others, without your name. Nobody can bring anything back.</p> : <>
        <p id="si-w1">From this moment nobody sees you or anything you shared: page, laps, films, comments, messages. You are gone from your clubs, duels and leaderboards too. A club or challenge you made goes on for the others, without your name.</p>
        <p id="si-w2"><b>Until {until} you can have it all back.</b> Sign in {props.email ? `with ${props.email}` : 'with your passkey'} and press "Bring my account back". After that it is deleted for good.</p>
      </>}
      <p class="k-meta">Safety copies of the server keep what is deleted up to {COPIES_DAYS} days longer.</p>
      {props.banned ? <p class="k-meta">Your e-mail address opens no new account for 180 days. To know it again we keep a code made from it, not the address, and nothing else of you.</p> : null}
      {props.now && !props.banned ? null : <p class="k-meta" id="si-w3">Not part of the account: recordings you opened in this browser, with your marks and notes. That list goes now and does not come back; to keep it, first make a backup in Settings. The video files stay where they are.</p>}
      <label>Type @{handle} to go on<input autofocus aria-describedby="si-w1 si-w2 si-w3" autocomplete="off" autocapitalize="none" spellcheck={false} value={typed} onInput={(e) => { write(e.currentTarget.value); say(null) }} /></label>
      {error ? <p class="si-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn big wide danger" disabled={busy || typed.trim().replace(/^@/, '').toLowerCase() !== handle}>{now ? 'Delete it for good' : 'Close the account'}</button>
      {props.now ? null : <button type="button" class="k-btn wide" disabled={busy} onClick={() => atOnce(!now)}>{now ? `Keep ${LEAVES_DAYS} days to change my mind` : 'I need no days: delete it at once…'}</button>}
    </form>
  )
}

/** Who has closed their account and is here again within its days. `back`: signed in as before, or first asked for the texts. */
export function Closed(props: { user: User; until: number; back: (r: Entered) => Promise<void> }) {
  const { user } = props, [busy, set] = useState(false), [error, wrong] = useState<string | null>(null), [on, go] = useState<'take' | 'end' | null>(null)
  if (on === 'end') return <Close me={user} now shut={() => void begin('#/')} />
  if (on === 'take') return <Take close={() => go(null)} />
  return (
    <div class="si">
      <h3>Your account is closed</h3>
      <p class="k-meta">Nobody sees @{user.handle}. Until {lastDay(props.until)} you can have it all back: your laps and films, your words, who you follow and who follows you, your clubs and duels. After that it is deleted for good.</p>
      {error ? <p class="si-err" role="alert">{error}</p> : null}
      <button type="button" class="k-btn primary big wide" disabled={busy} onClick={() => { set(true); wrong(null); comeBack().then(props.back).catch((e: unknown) => { wrong(lineOf(e)); set(false) }) }}>{busy ? 'Bringing it back…' : 'Bring my account back'}</button>
      <button type="button" class="k-btn big wide" disabled={busy} onClick={() => go('take')}>Take everything out</button>
      <button type="button" class="k-btn big wide danger" disabled={busy} onClick={() => go('end')}>Delete it now, for good…</button>
    </div>
  )
}

/** Who has just shown that a shut account is theirs. `again`: it is shut only for not accepting the texts, and this leads back to them. */
export function Shut(props: { user: User; /** What staff wrote. */ why?: string; objected?: true; again?: (() => Promise<void>) | false }) {
  const { user, again } = props, [closing, go] = useState(false), [busy, set] = useState(false), [taking, take] = useState(false), [error, wrong] = useState<string | null>(null)
  const [writing, write] = useState(false), [text, put] = useState(''), [objected, did] = useState(!!props.objected)
  const send = async (e: Event) => { e.preventDefault(); set(true); wrong(null); try { await object(text); did(true); write(false) } catch (x) { wrong(x instanceof SocialError && x.code === 'signed-out' ? 'That took more than ten minutes. Copy your words, then sign in again with a new code.' : lineOf(x)) } finally { set(false) } }
  if (closing) return <Close me={user} banned={!again} now shut={() => void begin('#/')} />
  if (taking) return <Take close={() => take(false)} />
  return (
    <div class="si">
      <h3>{again ? 'Not accepted' : 'This account is shut'}</h3>
      <p class="k-meta">{again ? `Without the new terms @${user.handle} can't be used. It stays as it is. You can save what is yours, or delete the account.` : `Our staff closed @${user.handle}. You can still save what is yours, or delete the account.`}</p>
      {props.why && !again ? <p>They wrote: “{props.why}”</p> : null}
      {again ? null : objected ? <p role="status">You objected. A person looks at it again, and we write to your e-mail.</p> : writing ? (
        <form class="si-why" onSubmit={(e) => void send(e)}><label>Why is that wrong?<textarea autofocus rows={5} maxLength={3000} value={text} onInput={(e) => { put(e.currentTarget.value); wrong(null) }} /></label>
          <button type="submit" class="k-btn primary big wide" disabled={busy || !text.trim()}>Send</button></form>
      ) : <button type="button" class="k-btn big wide" onClick={() => write(true)}>Object to it</button>}
      {error ? <p class="si-err" role="alert">{error}</p> : null}
      <button type="button" class={`k-btn big wide ${writing ? '' : 'primary'}`} disabled={busy} onClick={() => take(true)}>Take everything out</button>
      <button type="button" class="k-btn big wide danger" disabled={busy} onClick={() => go(true)}>Close the account…</button>
      {again ? <button type="button" class="k-btn big wide" disabled={busy} onClick={() => { set(true); wrong(null); again().catch((e: unknown) => { wrong(lineOf(e)); set(false) }) }}>Sign in again</button> : null}
    </div>
  )
}
