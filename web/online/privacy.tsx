// Stands in for src/social/Privacy.tsx in the online build: the account, above who sees what.
import { useState } from 'preact/hooks'
import { LEAVES_DAYS } from '../../server/src/leaves'
import { Skeleton } from '../src/kit/controls'
import { Icon } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import { ago, when } from '../src/kit/time'
import { toast } from '../src/kit/toast'
import Own from '../src/social/Privacy'
import { Group, Line } from '../src/social/settingsParts'
import { Failed, lineOf, useAsync } from '../src/social/ui'
import { type Device, KeyLine, addPasskey, canPasskey, endSession, lockOut, passkeys, removePasskey, sessions, state, surely } from './account'
import { openLately } from './lately'
import { Close, Take } from './leave'
import { Rules } from './rules'
import './since.css'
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
  const { s, keys, on } = page.data, was = s.email && s.me ? lockedOut(s.me.id) : null
  /** Does it, says so, and reads the rows again in place. */
  const run = (name: string, f: () => Promise<string | null>) => async () => {
    if (busy) return
    set(name)
    try { const done = await f(); if (done) toast(done) } catch (e) { toast(e instanceof KeyLine ? e.message : lineOf(e), { bad: true }) }
    await load().then(page.set, () => {})
    set('')
  }
  const button = (words: string, label: string, name: string, f: () => Promise<string | null>, danger = false) => <button type="button" class={`k-btn small ${danger ? 'danger' : ''}`} aria-label={label} disabled={!!busy} onClick={run(name, f)}>{words}</button>
  return (
    <Group id="st-acc" title="Account">
      <Line icon="user-circle" title="E-mail" line={s.email ? `${s.email}. A code sent there gets you in on any device` : 'None yet: without your passkey you could not get in'}>{button(s.email ? 'Change' : 'Add', s.email ? 'Change the e-mail' : 'Add an e-mail', 'mail', async () => ((await changeEmail()) ? 'Your e-mail is changed' : null))}</Line>
      {keys.map((k) => <Line key={k.id} icon="lock-simple" title={`Passkey: ${k.name}`} line={k.usedAt ? `Used ${said(k.usedAt)}` : `Added ${said(k.madeAt)}`}>{button('Remove', `Remove the passkey ${k.name}`, 'key', async () => { if (!(await prove())) return null; await removePasskey(k.id); return 'It no longer opens your account, though your device may still list it' })}</Line>)}
      {canPasskey() ? <Line icon="plus" title={keys.length ? 'Another passkey' : 'Passkey'} line={keys.length ? undefined : 'Sign in with your fingerprint, face or device lock'}>{button('Add', 'Add a passkey', 'add', async () => { if (!(await prove())) return null; await addPasskey(); return 'Passkey added' })}</Line> : null}
      {busy === 'add' ? <p class="note" role="status">Your device asks for your fingerprint, face or lock now.</p> : null}
      {s.email && (keys.length || on.length > 1 || s.others) ? <Line icon="lock-simple" title="Lost a phone or computer?" line="Locks out every device but this one, and removes your passkeys">{button('Lock out…', 'Lock out every other device', 'lost', async () => { if (await prove()) await openSheet({ title: 'Lost a device?' }, (shut) => <Lost me={s.me!.id} email={s.email!} keys={keys.map((k) => k.id)} on={on.filter((d) => !d.here)} shut={shut} />); return null })}</Line>
        : was ? <Line icon="lock-simple" title="Lost a phone or computer?" line={`${was.who}: locked out ${when(was.at)}`}>{button('Read…', 'What is still on the lost one', 'lost', async () => { await openSheet({ title: 'Lost a device?' }, (shut) => <Locked email={s.email!} who={was.who} shut={shut} />); return null })}</Line> : null}
      <Line icon="list" title="Done in your name" line="Messages, comments, laps, follows and clubs of the last seven days, from any device">{button('Look', 'Done in your name', 'lately', async () => { await openLately(); return null })}</Line>
      <details class="st-fold"><summary><Icon name="users" size={22} /><span>Signed in on</span><em class="tnum">{on.length === 1 ? 'This device' : `${on.length} devices`}</em><Icon name="caret-right" size={18} class="st-go" /></summary>
        <div class="st-in st-hidden"><ul class="soc-people">{on.map((d) => <li key={d.id}><p><b>{d.device}</b><br /><span class="note" title={when(d.madeAt)}>{d.here ? 'This one' : `Last here ${said(d.usedAt)}`}</span></p>
          {d.here ? null : button('Sign out', `Sign out ${d.device}`, 'out', async () => { await endSession(d.id); return 'Signed out there' })}</li>)}</ul>
          {on.length > 1 || s.others ? <p class="note">Then every other device needs a new code or a passkey to get in, and a mail tells you when one does.</p> : null}
          {on.length > 1 || s.others ? button('Sign out everywhere else', 'Sign out everywhere else', 'out', async () => { await endSession('others'); return 'Signed out everywhere else' }) : null}</div></details>
      {s.staff ? <a class="st-line" href="#/staff"><Icon name="eye" size={22} /><span><b>Reports</b><small>{s.waiting ? `${s.waiting} waiting for a decision` : 'For staff'}</small></span><Icon name="caret-right" size={18} class="st-go" /></a> : null}
      <Line icon="download-simple" title="Take everything out" line="Your laps, films and words in one zip, with a page you can read on any phone">{button('Take…', 'Take everything out', 'take', async () => { if (await prove()) await openSheet({ title: 'Take everything out' }, (shut) => <Take close={shut} />); return null })}</Line>
      <Line icon="upload-simple" title="Bring laps from a file" line="From the zip of another account: laps, words and films. Not what others wrote"><button type="button" class="k-btn small" aria-label="Bring laps from a file" disabled={!!busy} onClick={() => void import('./fromFile').then((m) => m.choose((line) => toast(line, { bad: true })), () => toast("That didn't load. Try again", { bad: true }))}>Choose…</button></Line>
      <a class="st-line" href="#/notice"><Icon name="warning-circle" size={22} /><span><b>Report a problem</b><small>Or say that a decision of ours is wrong</small></span><Icon name="caret-right" size={18} class="st-go" /></a>
      {s.rules ? <Rules of={s.rules} set /> : null}
      <Line icon="trash" title="Close the account" line={`Nobody sees you from then on. You can have it all back for ${LEAVES_DAYS} days, then it is deleted`}>{button('Close…', 'Close the account', 'close', async () => { if (await prove()) await openSheet({ title: 'Close the account' }, (shut) => <Close me={s.me!} email={s.email} shut={shut} />); return null }, true)}</Line>
    </Group>
  )
}
/** What was locked out last, and when: "Done" pressed, both who tried it looked for it again and the whole row was gone (SRV-101). */
const LOST = (id: string): string => `pacer.online.lost:${id}`
const lockedOut = (id: string): { who: string; at: number } | null => { try { return JSON.parse(localStorage.getItem(LOST(id)) ?? 'null') } catch { return null } }
/** Whoever has it is shut out in one go: signed out, and its passkey worth nothing. Which passkey is whose a server cannot know, so all of them go. */
function Lost(props: { me: string; email: string; keys: readonly string[]; on: readonly Device[]; shut: () => void }) {
  const [busy, set] = useState(false), [error, say] = useState<string | null>(null), [out, did] = useState(false), who = [...new Set(props.on.map((d) => d.device))].join(', ') || 'Every other device'
  const go = async () => { set(true); say(null); try { await surely(lockOut); try { localStorage.setItem(LOST(props.me), JSON.stringify({ who, at: Date.now() })) } catch { /* said now, and not again */ } did(true) } catch (e) { say(lineOf(e)) } finally { set(false) } }
  if (out) return <Locked email={props.email} who={who} shut={props.shut} />
  return <div class="si"><p>Every other device is signed out at once, and {props.keys.length > 1 ? `all ${props.keys.length} of your passkeys are` : props.keys.length ? 'your passkey is' : 'no passkey is'} {props.keys.length ? 'removed: signing in with the face or finger of the lost one works no more' : 'there to remove'}.</p>
    <p>Is your mail open on it? Then change the password of {props.email} too: a code sent there gets in.</p>
    <p class="k-meta">You stay signed in here. Elsewhere a code to {props.email} gets you in.{canPasskey() ? ' Then add a passkey on this device, if you like.' : ''}</p>
    {error ? <p class="si-err" role="alert">{error}</p> : null}<button type="button" class="k-btn primary big wide" disabled={busy} onClick={() => void go()}>Lock them out</button></div>
}
/** It stays there to be read: in a line over the page it was gone in a few seconds, and what is still on the lost one was said nowhere (SRV-101). */
function Locked(props: { email: string; who: string; shut: () => void }) {
  return <div class="lost si" role="status"><h3>{`${props.who}: locked out`}</h3>
    <ul>
      <li><Icon name="warning-circle" size={22} /><span><b>Is your mail open on it?</b> Then change the password of {props.email} too. A code sent there gets in.</span></li>
      <li><Icon name="video-camera" size={22} /><span><b>Still on it:</b> recordings that were opened there, with their file names and tracks. They were never sent anywhere. To have them on another device, open them again from the camera’s card or from a backup.</span></li>
      <li><Icon name="lock-simple" size={22} /><span><b>No more on it:</b> your page, your messages and your laps, as soon as Pacer is open on it and has a line. Until then it can show what was open or looked at in the last week.</span></li>
    </ul>
    <button type="button" class="k-btn primary big wide" onClick={() => { props.shut(); setTimeout(() => void openLately(), 250) }}>See what was done in your name</button>
    <button type="button" class="k-btn big wide" onClick={props.shut}>Done</button></div>
}
