// Taking everything out and closing the account: in Settings, and for somebody staff has shut out or who did not accept a new version of the texts, who may do these two and nothing else.
import { useEffect, useRef, useState } from 'preact/hooks'
import type { User } from '../src/social/contracts'
import { lineOf } from '../src/social/ui'
import { close as closeIt, takeOut } from './account'
import { clean } from './api'
import { forget } from './home'
import { owner } from './seen'
import './signin.css'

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
  const gone = useRef(false), [whose] = useState(owner)
  gone.current = closed
  // However the sheet is left then, the page begins anew.
  useEffect(() => { const id = props.me.id; return () => { if (gone.current) void clean('#/', async () => { if (id === whose) await forget(id) }) } }, [])
  const go = async (e: Event) => {
    e.preventDefault()
    set(true)
    try {
      await closeIt(typed)
      void import('./send').then((m) => m.gone(null))   // what was still to be sent
      over(true)
    } catch (err) { say(lineOf(err)); set(false) }
  }
  if (closed) return <div class="si"><h3>Your account is closed</h3><p class="k-meta">Everything you shared is gone.</p><button type="button" class="k-btn primary big wide" onClick={props.shut}>Done</button></div>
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
export function Shut(props: { user: User; again?: (() => Promise<void>) | false }) {
  const { user, again } = props, [closing, go] = useState(false), [busy, set] = useState(false), [said, say] = useState<string | null>(null), [error, wrong] = useState<string | null>(null)
  if (closing) return <Close me={user} banned={!again} shut={() => void clean('#/')} />
  const take = async () => { set(true); wrong(null); try { say(await save(user.handle)) } catch (e) { wrong(lineOf(e)) } finally { set(false) } }
  return (
    <div class="si">
      <h3>{again ? 'Not accepted' : 'This account is shut'}</h3>
      <p class="k-meta">{again ? `Without the new terms @${user.handle} can't be used. It stays as it is. You can save what is yours, or delete the account.` : `Our staff closed @${user.handle}. You can still save what is yours, or delete the account.`}</p>
      {error ? <p class="si-err" role="alert">{error}</p> : null}
      {said ? <p class="k-meta" role="status">{said}</p> : null}
      <button type="button" class="k-btn primary big wide" disabled={busy} onClick={() => void take()}>{busy ? 'Getting it…' : 'Take everything out'}</button>
      <button type="button" class="k-btn big wide danger" disabled={busy} onClick={() => go(true)}>Close the account…</button>
      {again ? <button type="button" class="k-btn big wide" disabled={busy} onClick={() => { set(true); wrong(null); again().catch((e: unknown) => { wrong(lineOf(e)); set(false) }) }}>Sign in again</button> : null}
    </div>
  )
}
