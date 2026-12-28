// Taking everything out and closing the account: in Settings, and for somebody staff has shut out or who did not accept a new version of the texts, who may do these two and nothing else.
import { useEffect, useRef, useState } from 'preact/hooks'
import { SocialError, type User } from '../src/social/contracts'
import { lineOf } from '../src/social/ui'
import { close as closeIt, object, takeOut } from './account'
import { begin } from './api'
import { forget } from './home'
import { left } from './seen'
import './signin.css'

/** The button that was pressed has gone with all of its form: the focus goes to what there is now, at once (SRV-94). */
const land = (e: HTMLButtonElement | null): void => e?.focus()
export async function save(handle: string): Promise<string> {
  const all = await takeOut(), a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(all)], { type: 'application/json' }))
  a.href = url
  a.download = `pacer-${handle}-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'Saved to your downloads'
}

export function Close(props: { me: User; shut: () => void; /** Staff had shut it. */ banned?: boolean }) {
  const [typed, write] = useState(''), [busy, set] = useState(false), [error, say] = useState<string | null>(null), [closed, over] = useState(false), { handle } = props.me
  /** What was kept of them here goes; the page begins anew then, however the sheet is left, and whenever. */
  const went = useRef<Promise<void> | null>(null), there = useRef(true)
  useEffect(() => () => { there.current = false; if (went.current) void begin('#/', () => went.current!) }, [])
  const go = async (e: Event) => {
    e.preventDefault()
    set(true)
    try {
      await closeIt(typed)
      // At once, not as the sheet is shut: the tab may be closed over it, and the others are open all the while (SRV-102). First what was still to be sent: it goes by who is signed in.
      await import('./send').then((m) => m.gone(null)).catch((err: unknown) => console.warn('[close]', err))
      left()
      went.current = forget(props.me.id).catch((err: unknown) => console.warn('[close]', err))
      if (!there.current) return void begin('#/', () => went.current!)
      await went.current
      over(true)
    } catch (err) { say(lineOf(err)); set(false) }
  }
  if (closed) return <div class="si"><h3>Your account is closed</h3><p class="k-meta">Everything you shared is gone.</p><button ref={land} type="button" class="k-btn primary big wide" onClick={props.shut}>Done</button></div>
  return (
    <form class="si si-end" onSubmit={(e) => void go(e)}>
      <p>Your laps, videos, comments, messages and stories go at once, for everybody. Nobody can bring them back.</p>
      {props.banned ? <p class="k-meta">Your e-mail address opens no new account for 180 days. To know it again we keep a code made from it, not the address, and nothing else of you.</p> : null}
      <p>Your list of recordings in this browser, with your marks and notes, goes too. To keep it, first make a backup in Settings. The video files stay where they are.</p>
      <label>Type @{handle} to go on<input autofocus autocomplete="off" autocapitalize="none" spellcheck={false} value={typed} onInput={(e) => { write(e.currentTarget.value); say(null) }} /></label>
      {error ? <p class="si-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn big wide danger" disabled={busy || typed.trim().replace(/^@/, '').toLowerCase() !== handle}>Close the account for good</button>
    </form>
  )
}

/** Who has just shown that a shut account is theirs. `again`: it is shut only for not accepting the texts, and this leads back to them. */
export function Shut(props: { user: User; objected?: true; again?: (() => Promise<void>) | false }) {
  const { user, again } = props, [closing, go] = useState(false), [busy, set] = useState(false), [said, say] = useState<string | null>(null), [error, wrong] = useState<string | null>(null)
  const [writing, write] = useState(false), [text, put] = useState(''), [objected, did] = useState(!!props.objected)
  const send = async (e: Event) => { e.preventDefault(); set(true); wrong(null); try { await object(text); did(true); write(false) } catch (x) { wrong(x instanceof SocialError && x.code === 'signed-out' ? 'That took more than ten minutes. Copy your words, then sign in again with a new code.' : lineOf(x)) } finally { set(false) } }
  if (closing) return <Close me={user} banned={!again} shut={() => void begin('#/')} />
  const take = async () => { set(true); wrong(null); try { say(await save(user.handle)) } catch (e) { wrong(lineOf(e)) } finally { set(false) } }
  return (
    <div class="si">
      <h3>{again ? 'Not accepted' : 'This account is shut'}</h3>
      <p class="k-meta">{again ? `Without the new terms @${user.handle} can't be used. It stays as it is. You can save what is yours, or delete the account.` : `Our staff closed @${user.handle}. You can still save what is yours, or delete the account.`}</p>
      {again ? null : objected ? <p role="status">You objected. A person looks at it again, and we write to your e-mail.</p> : writing ? (
        <form class="si-why" onSubmit={(e) => void send(e)}><label>Why is that wrong?<textarea autofocus rows={5} maxLength={3000} value={text} onInput={(e) => { put(e.currentTarget.value); wrong(null) }} /></label>
          <button type="submit" class="k-btn primary big wide" disabled={busy || !text.trim()}>Send</button></form>
      ) : <button type="button" class="k-btn big wide" onClick={() => write(true)}>Object to it</button>}
      {error ? <p class="si-err" role="alert">{error}</p> : null}
      {said ? <p class="k-meta" role="status">{said}</p> : null}
      <button type="button" class={`k-btn big wide ${writing ? '' : 'primary'}`} disabled={busy} onClick={() => void take()}>{busy ? 'Getting it…' : 'Take everything out'}</button>
      <button type="button" class="k-btn big wide danger" disabled={busy} onClick={() => go(true)}>Close the account…</button>
      {again ? <button type="button" class="k-btn big wide" disabled={busy} onClick={() => { set(true); wrong(null); again().catch((e: unknown) => { wrong(lineOf(e)); set(false) }) }}>Sign in again</button> : null}
    </div>
  )
}
