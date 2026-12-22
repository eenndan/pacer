// What is said of a lap or of its session (WEB-98), and of places on it (WEB-107); and the delete of one's own post.

import { useState, type MutableRef } from 'preact/hooks'
import { metres } from '../app/format'
import { api } from './api'
import { COMMENT_MAX, type Comment, type LapPost } from './contracts'
import { patchFeed, refreshFeed } from './kept'
import type { Corner } from './learn'
import { to } from './routes'
import { Avatar, Failed, type Loaded, day, failed, plural } from './ui'

/** A place on the lap in words: "C4 · 412 m", or the distance alone. */
export function placeName(corners: readonly Corner[], f: number, lengthM: number): string {
  const c = corners.find((k) => k.enter <= f && f <= k.exit) ?? corners.find((k) => k.enter - LEAD_M / lengthM <= f && f < k.enter)
  return `${c ? `C${c.n} · ` : ''}${metres(f * lengthM)}`
}
/** On the way into a corner is at it: as far ahead as the analysis looks for its braking. */
const LEAD_M = 30

/** `pin`: the place the next comment is about (0..1 of the lap); null: the whole lap. Without `onGo` (a session's
 *  page, which has no lap to move on) a place is only named. */
export function Comments(props: { post: LapPost; list: Loaded<Comment[]>; corners: readonly Corner[]; pin: number | null; setPin: (f: number | null) => void; say: MutableRef<HTMLInputElement | null>; onGo?: (f: number) => void }) {
  const { post, list, pin, corners } = props, len = post.trace.lengthM
  const [text, setText] = useState('')
  const [error, say] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    try {
      const c = await api.comment(post.id, text, pin === null ? undefined : pin * len)
      const all = [...(list.data ?? []), c]
      list.set(all)
      patchFeed(post.id, { commentCount: all.length })
      setText('')
      props.setPin(null)
    } catch (err) {
      say(failed(err))
    }
    setBusy(false)
  }
  return (
    <section class="soc-panel" aria-labelledby="soc-com">
      <h2 id="soc-com">{list.data ? plural(list.data.length, 'comment') : 'Comments'}</h2>
      {list.error ? <Failed line={list.error} retry={list.retry} /> : null}
      <ul class="soc-comments">
        {list.data?.map((c) => (
          <li key={c.id}>
            <Avatar user={c.author} />
            <div>
              <a href={to.user(c.author.handle)}><b>{c.author.name}</b></a> <time class="note" dateTime={new Date(c.createdAt).toISOString()}>{day(c.createdAt)}</time>{c.sample ? <> <span class="soc-tag">Sample</span></> : null}
              {c.atM === undefined ? <p>{c.text}</p> : !props.onGo ? <p><span class="soc-pin">{metres(c.atM)}</span> {c.text}</p> : (
                <p class="at" onClick={() => props.onGo!(c.atM! / len)}><button type="button" class="soc-pin" aria-label={`Go to ${placeName(corners, c.atM / len, len)}`}>{placeName(corners, c.atM / len, len)}</button> {c.text}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <form class="soc-say" onSubmit={send}>
        {pin === null ? null : <button type="button" class="soc-pin" aria-label={`At ${placeName(corners, pin, len)}: remove the place`} onClick={() => { props.setPin(null); props.say.current?.focus() }}>At {placeName(corners, pin, len)} ×</button>}
        <input type="text" ref={props.say} aria-label="Add a comment" placeholder="Add a comment" maxLength={COMMENT_MAX} value={text} onInput={(e) => setText(e.currentTarget.value)} />
        <button type="submit" disabled={busy || !text.trim()}>Post</button>
      </form>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </section>
  )
}

/** The user's own lap or session, as a file to send (WEB-115): the dialog is a chunk of its own. */
export function ToFile(props: { post: LapPost }) {
  const [error, say] = useState(false)
  const open = (e: MouseEvent) => {
    const from = e.currentTarget as HTMLElement
    say(false)
    import('./SaveFile').then((m) => m.openSave(from, props.post), (err) => { console.error(err); say(true) })
  }
  return (
    <>
      <button type="button" class="soc-act" onClick={open}>Save as file…</button>
      {error ? <span class="soc-err" role="alert">This didn't load — check the connection and try again.</span> : null}
    </>
  )
}
/** Beside the tags of a lap that came in one. */
export const FromFile = (props: { post: LapPost }) => (props.post.source ? <span class="soc-tag own" title="Its driver is who the file says">From a file</span> : null)

/** Delete, asked twice in place. A session and its best lap are one post. */
export function Remove(props: { post: LapPost }) {
  const [sure, setSure] = useState(false)
  const [error, say] = useState<string | null>(null)
  const go = async () => {
    if (!sure) return setSure(true)
    try {
      await api.remove(props.post.id)
      refreshFeed()
      location.hash = props.post.source ? '#/' : '#/me'
    } catch (e) {
      say(failed(e))
    }
  }
  return (
    <>
      <button type="button" class="soc-act" onClick={go} onBlur={() => setSure(false)}>{!sure ? 'Delete' : props.post.session ? 'Delete the session for good?' : 'Delete for good?'}</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}
