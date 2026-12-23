// Mute, block, report (WEB-111): what a reader can do about a driver, their lap or what they said. A dialog of its own
// chunk, fetched at the click on "⋯" (ui.tsx More). All of it is undone on Me, under Privacy, or here again.

import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { api } from './api'
import { REPORT_REASONS, type ReportReason, type UserProfile } from './contracts'
import './moderate.css'
import { type About, aboutWhat, failed } from './ui'

function Sheet(props: { about: About; onHidden: (blocked: boolean) => void; close: () => void }) {
  const { about, close } = props, { user, post, comment } = about, { handle, name } = user
  const [p, set] = useState<UserProfile | null>(null)
  const [error, say] = useState<string | null>(null)
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false)
  const [telling, tell] = useState(false), [reason, setReason] = useState<ReportReason | null>(null)
  const [done, finish] = useState<string | null>(null)
  const end = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null), turned = useRef(false)
  const wrong = (e: unknown) => { const line = failed(e); if (location.hash === '#/me') close(); else say(line) }
  useEffect(() => { api.user(handle).then(set, wrong) }, [])
  useEffect(() => end.current?.focus(), [done])
  // The step that comes takes the focus from the button that goes.
  useEffect(() => { if (turned.current) box.current?.querySelector<HTMLElement>(telling ? 'input' : 'li:last-child button')?.focus(); turned.current = true }, [telling])
  const run = async (f: () => Promise<string>) => {
    if (busy) return
    setBusy(true)
    say(null)
    try { finish(await f()) } catch (e) { wrong(e) }
    setBusy(false)
  }
  const mute = () => run(async () => {
    const { muted } = await api.mute(handle, !p!.muted)
    props.onHidden(false)
    return muted ? `${name} is muted: their laps are off your Home.` : `${name} isn't muted any more.`
  })
  const block = () => {
    if (!p!.blocked && !sure) return setSure(true)
    void run(async () => {
      const { blocked } = await api.block(handle, !p!.blocked)
      props.onHidden(!!blocked)
      return blocked ? `${name} is blocked: neither of you sees the other's laps or comments.` : `${name} isn't blocked any more.`
    })
  }
  const report = (e: Event) => {
    e.preventDefault()
    if (reason) void run(async () => {
      await api.report(comment ? 'comment' : post ? 'lap' : 'driver', comment?.id ?? post?.id ?? handle, reason)
      return 'Kept with your reports. Nothing was sent anywhere: in this version nobody else reads them.'
    })
  }
  const wait = !p || busy
  return (
    <div class="soc-sheet soc-mod" ref={box}>
      {/* The first two choices wait for an answer: without this the focus began at the third (WEB-149). */}
      <h2 tabIndex={-1} autofocus>{aboutWhat(about)}</h2>
      {comment ? <blockquote>{comment.text}</blockquote> : null}
      {done ? (
        <>
          <p role="status">{done}</p>
          <p><a class="soc-link" href="#/me?privacy" onClick={close}>Muted, blocked and reported</a></p>
          <div class="soc-acts"><button type="button" class="primary" ref={end} onClick={close}>Done</button></div>
        </>
      ) : telling ? (
        <form onSubmit={report}>
          <fieldset>
            <legend>What is wrong with it?</legend>
            {REPORT_REASONS.map((r) => <label key={r} class="soc-check"><input type="radio" name="reason" checked={r === reason} onChange={() => setReason(r)} /><span>{r}</span></label>)}
          </fieldset>
          <p class="note">The report is kept in this browser. Nothing is sent anywhere in this version.</p>
          <div class="soc-acts"><button type="submit" class="primary" disabled={!reason || busy}>Report</button><button type="button" onClick={() => tell(false)}>Back</button></div>
        </form>
      ) : (
        <>
          <ul>
            <li><button type="button" disabled={wait || p.blocked} onClick={mute}>{p?.muted ? 'Unmute' : 'Mute'} {name}</button><span class="note">Takes their laps off your Home. Everything else stays.</span></li>
            <li><button type="button" disabled={wait} onClick={block} onBlur={() => setSure(false)}>{p?.blocked ? `Unblock ${name}` : sure ? `Block ${name} for sure?` : `Block ${name}`}</button><span class="note">Neither of you sees the other's laps or comments, and neither follows the other.</span></li>
            <li><button type="button" disabled={busy} onClick={() => tell(true)}>Report {comment ? 'the comment' : post ? `the ${post.session ? 'session' : 'lap'}` : name}…</button><span class="note">Kept on your page, in this browser.</span></li>
          </ul>
          <div class="soc-acts"><button type="button" onClick={close}>Close</button></div>
        </>
      )}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </div>
  )
}

export function openModeration(from: HTMLElement, about: About, onHidden: (blocked: boolean) => void): void {
  if (document.querySelector('.soc-dialog')) return
  const box = document.createElement('dialog')
  box.className = 'soc-dialog'
  box.setAttribute('aria-label', `Mute, block or report: ${aboutWhat(about)}`)
  box.addEventListener('keydown', (e) => e.stopPropagation())
  box.addEventListener('click', (e) => { if (e.target === box) box.close() })
  box.addEventListener('close', () => {
    render(null, box)
    box.remove()
    if (from.isConnected) from.focus()
  })
  document.body.append(box)
  render(<Sheet about={about} onHidden={onHidden} close={() => box.close()} />, box)
  box.showModal()
}
