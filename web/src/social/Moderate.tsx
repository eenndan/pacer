// Mute, block, report (WEB-111): what a reader can do about a driver, their lap or what they said; and hide or report a club or a challenge (WEB-173). A dialog of its own
// chunk, fetched at the click on "⋯" (ui.tsx More). All of it is undone on Me, under Settings, or here again.

import { focusBack } from '../kit/back'
import { type ComponentChild, render } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { leave, turned } from '../kit/left'
import { modal } from '../kit/modal'
import { api } from './api'
import { NOTE_MAX, REPORT_REASONS, type ReportReason, type UserProfile } from './contracts'
import './moderate.css'
import { to } from './routes'
import { type About, aboutWhat, failed } from './ui'

/** What is wrong with it: one of the reasons there are. */
/** What a block does. Online also what it does not: whoever signs out reads what is public (SRV-101). */
const APART = import.meta.env.VITE_ONLINE ? 'they cannot find you, follow you or write to you, and neither of you sees the other\'s laps or comments. What you followed, liked and commented of each other goes for good. Signed out, anybody can still see what is public.' : "neither of you sees the other's laps or comments, and neither follows the other."
const HINT: Record<string, string | undefined> = { 'Not a real lap': 'It cuts the last corner, for example' }
function Telling(props: { about?: 'driver'; /** The page of the lap or the driver, for who says more in words (online). Of a comment none: the page it is on is somebody else's, and staff would have read it as a report of theirs. */ at?: string; busy: boolean; tell: (reason: ReportReason, note?: string) => void; back: () => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null), [note, write] = useState('')
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (reason) props.tell(reason, note.trim() || undefined) }}>
      <fieldset>
        <legend>What is wrong{props.about ? '' : ' with it'}?</legend>
        {REPORT_REASONS.filter((r) => !props.about || r !== 'Not a real lap').map((r) => <label key={r} class="soc-check"><input type="radio" name="reason" checked={r === reason} onChange={() => setReason(r)} /><span>{r}</span></label>)}
      </fieldset>
      {/* "Not a real lap" came without a word why, and who decides had to find it (SRV-98). */}
      <label class="soc-why">Why, in about ten words, if you like<input type="text" name="why" maxLength={NOTE_MAX} dir="auto" autocomplete="off" placeholder={HINT[reason ?? '']} value={note} onInput={(e) => write(e.currentTarget.value)} /></label>
      <p class="note">The report is kept in this browser. Nothing is sent anywhere in this version.</p>
      <div class="soc-acts"><button type="submit" class="primary" disabled={!reason || props.busy}>Report</button><button type="button" onClick={props.back}>Back</button></div>
    </form>
  )
}
/** What was done, and where it is undone. */
function Done(props: { line: string; close: () => void }) {
  const end = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => end.current?.focus(), [])
  return (
    <>
      <p role="status">{props.line}</p>
      <p><a class="soc-link" href="#/me?privacy" onClick={() => { props.close(); void import('./toHidden').then((m) => m.toHidden()) }}>Muted, blocked, hidden and reported</a></p>
      <div class="soc-acts"><button type="button" class="primary" ref={end} onClick={props.close}>Done</button></div>
    </>
  )
}
/** What they advised stands on Home by itself. */
const saidAnew = (): void => { if (import.meta.env.VITE_ONLINE) void import('../reviews/said').then((m) => m.askAnew()).catch(() => {}) }
const REPORTED = 'Kept with your reports. Nothing was sent anywhere: in this version nobody else reads them.'

/** A club or a challenge of somebody else's (WEB-173): out of one's lists, or reported. */
export interface Thing { kind: 'club' | 'challenge'; id: string; name: string; hidden?: boolean }
function GroupSheet(props: { of: Thing; onHidden: () => void; close: () => void }) {
  const { of: { kind, id, name, hidden }, close } = props
  const [error, say] = useState<string | null>(null), [busy, setBusy] = useState(false), [telling, tell] = useState(false), [done, finish] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null), turned = useRef(false)
  useLayoutEffect(() => { if (turned.current) box.current?.querySelector<HTMLElement>(telling ? 'input' : 'li:last-child button')?.focus(); turned.current = true }, [telling])
  const run = (f: () => Promise<string>) => {
    if (busy) return
    setBusy(true)
    say(null)
    f().then(finish, (e) => { const line = failed(e); if (location.hash === '#/me') close(); else say(line) }).then(() => setBusy(false))
  }
  const hide = () => run(async () => {
    await api.hideGroup(kind, id, !hidden)
    props.onHidden()
    return hidden ? `${name} is in your lists again.` : `${name} is hidden: it is off your lists and your Activity.`
  })
  return (
    <div class="soc-sheet soc-mod" ref={box}>
      <h2 tabIndex={-1} autofocus>{name}</h2>
      {done ? <Done line={done} close={close} /> : telling ? <Telling busy={busy} back={() => tell(false)} tell={(reason, note) => run(async () => { await api.report(kind, id, reason, note); return REPORTED })} /> : (
        <>
          <ul>
            <li><button type="button" disabled={busy} onClick={hide}>{hidden ? 'Show' : 'Hide'} the {kind}</button><span class="note">{hidden ? `Puts it${kind === 'club' ? ' and its challenges' : ''} back in your lists.` : `Takes it${kind === 'club' ? ' and its challenges' : ''} off your lists. Its page and its laps stay, and nobody is told.`}</span></li>
            <li><button type="button" disabled={busy} onClick={() => tell(true)}>Report the {kind}…</button><span class="note">Kept on your page, in this browser.</span></li>
          </ul>
          <div class="soc-acts"><button type="button" onClick={close}>Close</button></div>
        </>
      )}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </div>
  )
}

/** What a server takes a report about besides (SRV-98): a message, a story, a comparison. In a browser by itself it is about whoever made it. */
export interface Said { kind: 'message' | 'story' | 'analysis' | 'analysis-comment' | 'duel-word' | 'day-word' | 'review' | 'club-post' | 'club-answer'; id: string }
const CALLED = { message: 'message', story: 'story', analysis: 'comparison', 'analysis-comment': 'comment', 'duel-word': 'comment', 'day-word': 'comment', review: 'review', 'club-post': 'club news', 'club-answer': 'answer' } as const
type Whom = About & { thing?: Said }
const what = (a: Whom): string => (import.meta.env.VITE_ONLINE && a.thing ? `${a.user.name}'s ${CALLED[a.thing.kind]}` : aboutWhat(a))

function Sheet(props: { about: Whom; onHidden: (blocked: boolean) => void; close: () => void }) {
  const { about, close } = props, { user, post, comment } = about, { handle, name } = user, thing = import.meta.env.VITE_ONLINE ? about.thing : undefined
  const [p, set] = useState<UserProfile | null>(null)
  const [error, say] = useState<string | null>(null)
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false)
  const [telling, tell] = useState(false)
  const [done, finish] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null), turned = useRef(false)
  const wrong = (e: unknown) => { const line = failed(e); if (location.hash === '#/me') close(); else say(line) }
  useEffect(() => { api.user(handle).then(set, wrong) }, [])
  // The step that comes takes the focus from the button that goes.
  useLayoutEffect(() => { if (turned.current) box.current?.querySelector<HTMLElement>(telling ? 'input' : 'li:last-child button')?.focus(); turned.current = true }, [telling])
  const run = async (f: () => Promise<string>) => {
    if (busy) return
    setBusy(true)
    say(null)
    try { finish(await f()) } catch (e) { wrong(e) }
    setBusy(false)
  }
  const mute = () => run(async () => {
    const { muted } = await api.mute(handle, !p!.muted)
    saidAnew()
    props.onHidden(false)
    return muted ? `${name} is muted: their laps are off your Home.` : `${name} isn't muted any more.`
  })
  const block = () => {
    if (!p!.blocked && !sure) return setSure(true)
    void run(async () => {
      const { blocked } = await api.block(handle, !p!.blocked)
      saidAnew()
      props.onHidden(!!blocked)
      return blocked ? `${name} is blocked: ${APART}` : `${name} isn't blocked any more.`
    })
  }
  const report = (reason: ReportReason, note?: string) => void run(async () => {
    await api.report(thing ? thing.kind : comment ? 'comment' : post ? 'lap' : 'driver', thing?.id ?? comment?.id ?? post?.id ?? handle, reason, note)
    return REPORTED
  })
  const wait = !p || busy
  return (
    <div class="soc-sheet soc-mod" ref={box}>
      {/* The first two choices wait for an answer: without this the focus began at the third (WEB-149). */}
      <h2 tabIndex={-1} autofocus>{what(about)}</h2>
      {comment ? <blockquote>{comment.text}</blockquote> : null}
      {done ? <Done line={done} close={close} /> : telling ? <Telling at={thing || comment ? undefined : post ? to.lap(post.id) : to.user(handle)} about={thing || comment || post ? undefined : 'driver'} busy={busy} back={() => tell(false)} tell={report} /> : (
        <>
          <ul>
            <li><button type="button" disabled={wait || p.blocked} onClick={mute}>{p?.muted ? 'Unmute' : 'Mute'} {name}</button><span class="note">{import.meta.env.VITE_ONLINE && thing?.kind === 'club-post' ? 'Takes their laps off your Home, and what they tell the club out of your Activity.' : import.meta.env.VITE_ONLINE && thing?.kind === 'club-answer' ? 'Takes their laps off your Home, and their words out of the answers in your clubs.' : 'Takes their laps off your Home. Everything else stays.'}</span></li>
            <li><button type="button" class={sure ? 'sure' : undefined} disabled={wait} onClick={block} tabIndex={0} onBlur={() => setSure(false)}>{p?.blocked ? `Unblock ${name}` : sure ? `Block ${name} for sure?` : `Block ${name}`}</button><span class="note">{APART[0]!.toUpperCase() + APART.slice(1)}</span></li>
            <li><button type="button" disabled={busy} onClick={() => tell(true)}>Report {thing ? `the ${CALLED[thing.kind]}` : comment ? 'the comment' : post ? `the ${post.session ? 'session' : 'lap'}` : name}…</button><span class="note">Kept on your page, in this browser.</span></li>
          </ul>
          <div class="soc-acts"><button type="button" onClick={close}>Close</button></div>
        </>
      )}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </div>
  )
}

function open(from: HTMLElement, label: string, sheet: (close: () => void) => ComponentChild): void {
  if (document.querySelector('.soc-dialog') || !from.getClientRects().length) return   // the page it was pressed on was left meanwhile (WEB-185)
  const box = document.createElement('dialog')
  box.className = 'soc-dialog'
  box.setAttribute('aria-label', label)
  box.addEventListener('keydown', (e) => e.stopPropagation())
  box.addEventListener('click', (e) => { if (e.target === box) box.close() })
  // Back, or a link: what it is about is on another page then, and the focus is that page's.
  let left = false
  const still = turned(() => { left = true; leave(box) })
  box.addEventListener('close', () => {
    still()
    render(null, box)
    box.remove()
    // Told of a moment after it has gone, on a slow phone half a second: not from where the reader is by then.
    if (!left) focusBack(from, null, {})
  })
  document.body.append(box)
  render(sheet(() => box.close()), box)
  modal(box)
}
export const openModeration = (from: HTMLElement, about: Whom, onHidden: (blocked: boolean) => void): void =>
  open(from, `Mute, block or report: ${what(about)}`, (close) => <Sheet about={about} onHidden={onHidden} close={close} />)
export const openGroup = (from: HTMLElement, of: Thing, onHidden: () => void): void =>
  open(from, `Hide or report: ${of.name}`, (close) => <GroupSheet of={of} onHidden={onHidden} close={close} />)
