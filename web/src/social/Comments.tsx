// What is said of a lap or of its session (WEB-98), and of places on it (WEB-107): one level of answers, one's own words changed,
// a comment deleted at once with a moment to take that back (WEB-117). Its own chunk, at the end of the lap's page.

import { useEffect, useRef, useState, type MutableRef } from 'preact/hooks'
import { metres } from '../app/format'
import { api } from './api'
import './comments.css'
import { COMMENT_MAX, type Comment, type LapPost, type User } from './contracts'
import { placeName } from './CornersLater'
import { patchFeed, requestKey } from './kept'
import type { Corner } from './learn'
import { MentionInput } from './MentionInput'
import { to } from './routes'
import { Avatar, Edited, Failed, More, Words, type Loaded, day, failed, plural } from './ui'

/** How long "Undo" is offered, ms; it waits while it is pointed at or has the keyboard. Well inside the contract's UNDO_S. */
const OFFER_MS = 8000

interface Props {
  post: LapPost
  /** The reader. */
  me: User | null
  /** They muted or blocked someone who wrote here. */
  onHidden: (blocked: boolean) => void
  list: Loaded<Comment[]>
  corners: readonly Corner[]
  /** The place the next comment is about (0..1 of the lap); null: the whole lap. */
  pin: number | null
  setPin: (f: number | null) => void
  say: MutableRef<HTMLInputElement | null>
  /** Without it (a session's page, which has no lap to move on) a place is only named. */
  onGo?: (f: number) => void
}

/** One's own comment, being written anew. */
function Rewrite(props: { c: Comment; done: (now: Comment | null) => void }) {
  const [text, setText] = useState(props.c.text), [error, say] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => { const e = field.current!; e.focus(); e.setSelectionRange(e.value.length, e.value.length) }, [])
  const save = (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    api.editComment(props.c.id, text).then(props.done, (err) => { say(failed(err)); setBusy(false) })
  }
  return (
    <form class="soc-say soc-rewrite" onSubmit={save} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); props.done(null) } }}>
      <MentionInput field={field} up label="Your comment" max={COMMENT_MAX} value={text} onValue={setText} />
      <button type="submit" disabled={busy || !text.trim()}>Save</button><button type="button" onClick={() => props.done(null)}>Cancel</button>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </form>
  )
}

export default function Comments(props: Props) {
  const { post, list, pin, corners, me } = props, len = post.trace.lengthM, all = list.data ?? []
  const [text, setText] = useState('')
  const [error, say] = useState<string | null>(null), [wrong, tell] = useState<{ id: string; line: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [answered, answer] = useState<Comment | null>(null), [rewriting, rewrite] = useState<string | null>(null)
  const [gone, setGone] = useState<{ id: string; line: string } | null>(null)
  const key = useRef(requestKey()).current, head = useRef<HTMLHeadingElement>(null), undo = useRef<HTMLButtonElement>(null), box = useRef<HTMLElement>(null)
  const latest = useRef(all)
  latest.current = all
  const show = (l: Comment[]) => { latest.current = l; list.set(l); patchFeed(post.id, { commentCount: l.length }) }
  // A place is chosen on the lap: then it is no answer.
  useEffect(() => { if (pin !== null) answer(null) }, [pin])

  const send = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    try {
      const top = answered?.replyTo ?? answered?.id, atM = pin === null || top ? undefined : pin * len
      const c = await api.comment(post.id, text, atM, key.of([post.id, text, atM, top]), top)
      key.forget()
      show([...latest.current.filter((x) => x.id !== c.id), c])
      setText('')
      answer(null)
      props.setPin(null)
    } catch (err) {
      say(failed(err))
    }
    setBusy(false)
  }
  const reply = (c: Comment) => {
    props.setPin(null)
    answer(c)
    // Under an answer everyone is in one row: whom it is to is said in it.
    const to = `@${c.author.handle} `
    if (c.replyTo && c.author.id !== me?.id && !text.startsWith(to)) setText(to + text)
    props.say.current?.focus()
  }
  /** Puts the focus on a comment's own button, once it is drawn. */
  const back = (id: string, what: string) => requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-id="${id}"] .soc-does [data-do=${what}]`)?.focus())
  const cheer = (c: Comment) => {
    const on = !c.likedByMe, put = (x: Pick<Comment, 'likedByMe' | 'likeCount'>) => list.set((latest.current = latest.current.map((q) => (q.id === c.id ? { ...q, ...x } : q))))
    tell(null)
    put({ likedByMe: on, likeCount: (c.likeCount ?? 0) + (on ? 1 : -1) })   // shown at the click; put back if it fails
    api.likeComment(c.id, on).then(put, (e) => { put({ likedByMe: c.likedByMe, likeCount: c.likeCount }); tell({ id: c.id, line: failed(e) }) })
  }
  const remove = async (c: Comment) => {
    tell(null)
    try {
      await api.deleteComment(c.id)
      const left = latest.current.filter((x) => x.id !== c.id && x.replyTo !== c.id), more = latest.current.length - left.length - 1
      if (answered && !left.some((x) => x.id === answered.id)) answer(null)
      show(left)
      setGone({ id: c.id, line: more > 0 ? `Comment deleted, with ${plural(more, 'reply', 'replies')}.` : `${c.replyTo ? 'Reply' : 'Comment'} deleted.` })
    } catch (e) {
      tell({ id: c.id, line: failed(e) })
    }
  }
  const restore = async () => {
    const { id } = gone!
    try {
      await api.restoreComment(id)
      show(await api.comments(post.id))
      setGone(null)
      back(id, 'reply')
    } catch (e) {
      setGone({ id: '', line: failed(e) })
    }
  }
  useEffect(() => {
    if (!gone) return
    undo.current?.focus({ preventScroll: true })
    const t = setInterval(() => {
      if (performance.now() < until || undo.current?.matches(':focus-visible') || undo.current?.parentElement?.matches(':hover')) return
      if (document.activeElement === undo.current) head.current?.focus({ preventScroll: true })
      setGone(null)
    }, 250), until = performance.now() + OFFER_MS
    return () => clearInterval(t)
  }, [gone])

  const said = (c: Comment, under?: Comment[]) => {
    const own = c.author.id === me?.id, place = c.atM === undefined ? null : c.atM / len
    return (
      <li key={c.id} data-id={c.id}>
        <Avatar user={c.author} />
        <div>
          <a href={to.user(c.author.handle)}><b>{c.author.name}</b></a> <time class="note" dateTime={new Date(c.createdAt).toISOString()}>{day(c.createdAt)}</time><Edited at={c.editedAt} />{c.sample ? <> <span class="soc-tag">Sample</span></> : null}
          {rewriting === c.id ? <Rewrite c={c} done={(now) => { rewrite(null); if (now) show(latest.current.map((x) => (x.id === c.id ? now : x))); back(c.id, 'edit') }} />
            : place === null ? <p><Words {...c} /></p> : !props.onGo ? <p><span class="soc-pin">{metres(c.atM!)}</span> <Words {...c} /></p> : (
              <p class="at" onClick={() => props.onGo!(place)}><button type="button" class="soc-pin" aria-label={`Go to ${placeName(corners, place, len)}`}>{placeName(corners, place, len)}</button> <Words {...c} /></p>
            )}
          <div class="soc-does">
            <button type="button" aria-pressed={!!c.likedByMe} aria-label={`Like the comment, ${plural(c.likeCount ?? 0, 'like')}`} onClick={() => cheer(c)}>Like{c.likeCount ? <span class="tnum"> {c.likeCount}</span> : null}</button>
            {post.commentsFor ? null : <button type="button" data-do="reply" aria-label={`Reply to ${c.author.name}`} onClick={() => reply(c)}>Reply</button>}
            {own && !post.commentsFor && rewriting !== c.id ? <button type="button" data-do="edit" aria-label="Edit your comment" onClick={() => rewrite(c.id)}>Edit</button> : null}
            {own || post.author.id === me?.id ? <button type="button" aria-label={own ? 'Delete your comment' : `Delete ${c.author.name}'s comment`} onClick={() => void remove(c)}>Delete</button> : null}
          </div>
          {wrong?.id === c.id ? <p class="soc-err" role="alert">{wrong.line}</p> : null}
          {under?.length ? <ul class="soc-comments">{under.map((x) => said(x))}</ul> : null}
        </div>
        {own ? null : <More about={{ user: c.author, comment: c, post }} onHidden={props.onHidden} />}
      </li>
    )
  }
  const free = () => { props.setPin(null); answer(null); props.say.current?.focus() }
  return (
    <section class="soc-panel" aria-labelledby="soc-com" ref={box}>
      <h2 id="soc-com" ref={head} tabIndex={-1}>{list.data ? plural(all.length, 'comment') : 'Comments'}</h2>
      {list.error ? <Failed line={list.error} retry={list.retry} /> : null}
      <ul class="soc-comments">{all.filter((c) => !c.replyTo).map((c) => said(c, all.filter((x) => x.replyTo === c.id)))}</ul>
      {post.commentsFor ? <p class="note soc-closed">{post.commentsFor === 'nobody' ? `${post.author.name} takes no comments.` : `Only ${post.author.name}'s followers can comment.`}</p> : <form class="soc-say" onSubmit={send}>
        {answered ? <button type="button" class="soc-pin" aria-label={`Replying to ${answered.author.name}: make it a comment of its own`} onClick={free}>Replying to {answered.author.name} ×</button>
          : pin === null ? null : <button type="button" class="soc-pin" aria-label={`At ${placeName(corners, pin, len)}: remove the place`} onClick={free}>At {placeName(corners, pin, len)} ×</button>}
        <MentionInput field={props.say} up label="Add a comment" placeholder="Add a comment" max={COMMENT_MAX} value={text} onValue={setText} />
        <button type="submit" disabled={busy || !text.trim()}>Post</button>
      </form>}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <div class="soc-toast" role="status">{gone ? <p><span>{gone.line}</span>{gone.id ? <button type="button" ref={undo} onClick={() => void restore()}>Undo</button> : null}</p> : null}</div>
    </section>
  )
}
