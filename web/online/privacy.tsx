// Stands in for src/social/Privacy.tsx in the online build: the account, above who sees what.
import { useEffect, useRef, useState } from 'preact/hooks'
import { Skeleton } from '../src/kit/controls'
import { Icon } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import { ago, when } from '../src/kit/time'
import { toast } from '../src/kit/toast'
import Own from '../src/social/Privacy'
import type { User } from '../src/social/contracts'
import { Group, Line } from '../src/social/settingsParts'
import { Failed, lineOf, useAsync } from '../src/social/ui'
import { KeyLine, addPasskey, canPasskey, close as closeIt, endSession, passkeys, removePasskey, sessions, state, takeOut } from './account'
import { clean } from './api'
import { changeEmail, prove } from './signin'

export default function Privacy(props: { onGone: () => void }) {
  return <div class="soc-privacy"><Account /><Own {...props} /></div>
}

const said = (at: number): string => { const a = ago(at); return a === 'now' ? 'just now' : /^\d+ (min|h|d)$/.test(a) ? `${a} ago` : a }
function Account() {
  const load = async () => { const [s, keys, on] = await Promise.all([state(), passkeys(), sessions()]); return { s, keys, on } }
  const page = useAsync(load, [], 'still'), [busy, set] = useState('')
  if (page.error) return <Group id="st-acc" title="Account"><Failed line={page.error} retry={page.retry} /></Group>
  if (!page.data) return <Group id="st-acc" title="Account">{[0, 1, 2, 3, 4].map((i) => <div key={i} class="st-line" aria-busy="true"><Skeleton w={22} h={22} radius={6} /><span><Skeleton w={`${40 + 7 * (i % 4)}%`} h={14} /></span></div>)}</Group>
  const { s, keys, on } = page.data
  /** Does it, says so, and reads the rows again in place. */
  const run = (name: string, f: () => Promise<string | null>) => async () => {
    if (busy) return
    set(name)
    try { const done = await f(); if (done) toast(done) } catch (e) { toast(e instanceof KeyLine ? e.message : lineOf(e), { bad: true }) }
    await load().then(page.set, () => {})
    set('')
  }
  const save = async () => {
    const all = await takeOut(), a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(all)], { type: 'application/json' }))
    a.href = url
    a.download = `pacer-${s.me!.handle}-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return 'Saved to your downloads'
  }
  const button = (words: string, label: string, name: string, f: () => Promise<string | null>, danger = false) => <button type="button" class={`k-btn small ${danger ? 'danger' : ''}`} aria-label={label} disabled={!!busy} onClick={run(name, f)}>{words}</button>
  return (
    <Group id="st-acc" title="Account">
      <Line icon="user-circle" title="E-mail" line={s.email ?? 'None yet'}>{button(s.email ? 'Change' : 'Add', s.email ? 'Change the e-mail' : 'Add an e-mail', 'mail', async () => ((await changeEmail()) ? 'Your e-mail is changed' : null))}</Line>
      {keys.map((k) => <Line key={k.id} icon="lock-simple" title={`Passkey: ${k.name}`} line={k.usedAt ? `Used ${said(k.usedAt)}` : `Added ${said(k.madeAt)}`}>{button('Remove', `Remove the passkey ${k.name}`, 'key', async () => { await removePasskey(k.id); return 'Removed. Your device may still list it' })}</Line>)}
      {canPasskey() ? <Line icon="plus" title={keys.length ? 'Another passkey' : 'Passkey'} line={keys.length ? undefined : 'Sign in with your fingerprint, face or device lock'}>{button('Add', 'Add a passkey', 'key', async () => { if (!(await prove())) return null; await addPasskey(); return 'Passkey added' })}</Line> : null}
      <details class="st-fold"><summary><Icon name="users" size={22} /><span>Signed in on</span><em class="tnum">{on.length === 1 ? 'This device' : `${on.length} devices`}</em><Icon name="caret-right" size={18} class="st-go" /></summary>
        <div class="st-in st-hidden"><ul class="soc-people">{on.map((d) => <li key={d.id}><p><b>{d.device}</b><br /><span class="note" title={when(d.madeAt)}>{d.here ? 'This one' : `Last here ${said(d.usedAt)}`}</span></p>
          {d.here ? null : button('Sign out', `Sign out ${d.device}`, 'out', async () => { await endSession(d.id); return 'Signed out there' })}</li>)}</ul>
          {on.length > 2 ? button('Sign out everywhere else', 'Sign out everywhere else', 'out', async () => { await endSession('others'); return 'Signed out everywhere else' }) : null}</div></details>
      {s.staff ? <a class="st-line" href="#/staff"><Icon name="eye" size={22} /><span><b>Reports</b><small>For staff</small></span><Icon name="caret-right" size={18} class="st-go" /></a> : null}
      <Line icon="download-simple" title="Take everything out" line="All you did here, with your laps' telemetry, in one JSON file">{button(busy === 'take' ? 'Getting it…' : 'Save', 'Take everything out', 'take', save)}</Line>
      <Line icon="trash" title="Close the account" line="Deletes it and everything you shared, for good">{button('Close…', 'Close the account', 'close', async () => { if (await prove()) await openSheet({ title: 'Close the account' }, (shut) => <Close me={s.me!} shut={shut} />); return null }, true)}</Line>
    </Group>
  )
}

function Close(props: { me: User; shut: () => void }) {
  const [typed, write] = useState(''), [busy, set] = useState(false), [error, say] = useState<string | null>(null), [closed, over] = useState(false), { handle } = props.me
  const gone = useRef(false)
  gone.current = closed
  // However the sheet is left then, the page begins anew.
  useEffect(() => () => { if (gone.current) void clean('#/') }, [])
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
      <label>Type @{handle} to go on<input autofocus autocomplete="off" autocapitalize="none" spellcheck={false} value={typed} onInput={(e) => { write(e.currentTarget.value); say(null) }} /></label>
      {error ? <p class="si-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn big wide danger" disabled={busy || typed.trim().replace(/^@/, '').toLowerCase() !== handle}>Close the account for good</button>
    </form>
  )
}
