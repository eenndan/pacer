// What is said of a lap or of its session (WEB-98), and of places on it (WEB-107); and what an author can do with their
// own post: say who sees it (WEB-111), and delete it.

import { useRef, useState, type MutableRef } from 'preact/hooks'
import { metres } from '../app/format'
import { api } from './api'
import { COMMENT_MAX, VISIBILITIES, type Comment, type LapPost, type User, type Visibility } from './contracts'
import { patchFeed, refreshFeed, requestKey } from './kept'
import type { Corner } from './learn'
import { to } from './routes'
import { Avatar, Failed, More, WHO, type Loaded, day, failed, plural } from './ui'

/** On the way into a corner is at it: as far ahead as the analysis looks for its braking. */
const LEAD_M = 30
/** The corner a place on the lap belongs to. */
export const cornerAt = (corners: readonly Corner[], f: number, lengthM: number): Corner | undefined =>
  corners.find((k) => k.enter <= f && f <= k.exit) ?? corners.find((k) => k.enter - LEAD_M / lengthM <= f && f < k.enter)
/** A place on the lap in words: "C4 · 412 m", or the distance alone. */
export function placeName(corners: readonly Corner[], f: number, lengthM: number): string {
  const c = cornerAt(corners, f, lengthM)
  return `${c ? `C${c.n} · ` : ''}${metres(f * lengthM)}`
}

/** `me`: the reader. `onHidden`: they muted or blocked someone who wrote here. `pin`: the place the next comment is about (0..1 of the lap); null: the whole lap. Without `onGo` (a session's
 *  page, which has no lap to move on) a place is only named. */
export function Comments(props: { post: LapPost; me: User | null; onHidden: (blocked: boolean) => void; list: Loaded<Comment[]>; corners: readonly Corner[]; pin: number | null; setPin: (f: number | null) => void; say: MutableRef<HTMLInputElement | null>; onGo?: (f: number) => void }) {
  const { post, list, pin, corners } = props, len = post.trace.lengthM
  const [text, setText] = useState('')
  const [error, say] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const key = useRef(requestKey()).current
  const send = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    try {
      const atM = pin === null ? undefined : pin * len
      const c = await api.comment(post.id, text, atM, key.of([post.id, text, atM]))
      key.forget()
      const all = [...(list.data ?? []).filter((x) => x.id !== c.id), c]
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
            {c.author.id === props.me?.id ? null : <More about={{ user: c.author, comment: c, post }} onHidden={props.onHidden} />}
          </li>
        ))}
      </ul>
      {post.commentsFor ? <p class="note soc-closed">{post.commentsFor === 'nobody' ? `${post.author.name} takes no comments.` : `Only ${post.author.name}'s followers can comment.`}</p> : <form class="soc-say" onSubmit={send}>
        {pin === null ? null : <button type="button" class="soc-pin" aria-label={`At ${placeName(corners, pin, len)}: remove the place`} onClick={() => { props.setPin(null); props.say.current?.focus() }}>At {placeName(corners, pin, len)} ×</button>}
        <input type="text" ref={props.say} aria-label="Add a comment" placeholder="Add a comment" maxLength={COMMENT_MAX} value={text} onInput={(e) => setText(e.currentTarget.value)} />
        <button type="submit" disabled={busy || !text.trim()}>Post</button>
      </form>}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </section>
  )
}

/** Who sees one's own post, changed in place (WEB-111). `onChange`: what is ranked, and what it is compared with, may be others. */
export function Audience(props: { post: LapPost; onChange: () => void }) {
  const { post } = props
  const [v, set] = useState(post.visibility)
  const [error, say] = useState<string | null>(null)
  const pick = async (to: Visibility) => {
    set(to)
    say(null)
    try {
      await api.setVisibility(post.id, to)
      refreshFeed()
      props.onChange()
    } catch (e) {
      set(v)
      say(failed(e))
    }
  }
  return (
    <>
      <select aria-label="Who can see it" value={v} onChange={(e) => void pick(e.currentTarget.value as Visibility)}>{VISIBILITIES.map((x) => <option key={x} value={x}>{WHO[x]}</option>)}</select>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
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
