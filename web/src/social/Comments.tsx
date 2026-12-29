// What is said of a lap and of places on it (WEB-98, WEB-219): one component for every page. In a page: <Comments post … />. Over it:
// <CommentsSheet open … />, from the bottom of a phone, a panel at the right of a wide window. From a list: openComments(post).
// A place is a chip, "C5 · 0:21.4 · 78 km/h", and a press on it moves the page there (`onPlace`). Its own chunk.

import { focusBack } from '../kit/back'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Drawing } from '../compare/drawing'
import { commentAt, markAnswered, reactToComment, saidOne, type CommentPlace } from '../community/api/places'
import { REACTIONS, REACTION_WORD, type Order, type Reaction } from '../community/types'
import { Avatar } from '../kit/Avatar'
import { Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { keyboard } from '../kit/modal'
import { Sheet, SheetRow, openSheet } from '../kit/Sheet'
import { ago, when } from '../kit/time'
import { toast } from '../kit/toast'
import { type Beside, deltaWords, useBeside, useCorners } from '../place/use'
import { within } from '../place/within'
import { GLYPH, isQuestion, momentOf } from '../place/words'
import { api } from './api'
import './comments.css'
import { COMMENT_MAX, type Comment, type LapPost, type User } from './contracts'
import { cornerAt } from './CornersLater'
import { patchFeed, requestKey } from './kept'
import { More } from './grow'
import type { Corner } from './learn'
import { MentionInput } from './MentionInput'
import { draftOf, useDraft } from './draft'
import { isChanging, Rewrite } from './Rewrite'
import { to } from './routes'
import { useTalk } from './talk'
import { Edited, Failed, Later, Words, failed, plural } from './ui'

export interface CommentsProps {
  post: LapPost
  /** The lap's corners, where the page has them; else they are asked for. */
  corners?: readonly Corner[]
  /** Where the lap stands now, 0..1; without it a comment is about the whole lap. */
  place?: () => number | null
  /** They have moved along the lap themselves since the last word: that place is meant. */
  went?: { current: boolean }
  /** The corner that goes round: what is said meanwhile is about it (SRV-101). */
  round?: Corner | null
  /** Moves the video, the map and the chart there; `to`: the end of a stretch. Without it a chip opens the lap's page. */
  onPlace?: (f: number, to?: number) => void
  /** The id of the lap it is compared with: a comment then carries it, and says Δ there. */
  vs?: string | null
  /** A place the page asks to comment on ("Comment here", a stretch of the chart), 0..1. Each new object takes the composer there. */
  ask?: { from: number; to?: number } | null
  /** Which comment to show first: a pin was pressed. Each new object scrolls to it. */
  show?: { id: string; /** The keys go on there, once: it is what one came for from Activity, and the top of the lap is 21 stops before its "Reply" (SRV-105). */ keys?: boolean; done?: true } | null
  /** Drawn, and to be sent with the next comment. */
  drawing?: Drawing | null
  /** Takes the page to draw on the picture at that place (WEB-238); null: the drawing is taken away. Without it nothing can be drawn. */
  onDraw?: (f: number | null) => void
  /** A comment's drawing was pressed: the picture goes there with it on. Without it the lap's page opens there. */
  onDrawn?: (d: Drawing) => void
  onSent?: () => void
  onCount?: (n: number) => void
  /** They muted or blocked someone who wrote here. */
  onHidden?: (blocked: boolean) => void
  /** Without the heading: what it is in has one. */
  bare?: boolean
  class?: string
}

const ORDERS: [Order, string][] = [['top', 'Top'], ['new', 'Newest'], ['lap', 'Along the lap']]
const QUICK = ['🔥', '👏', '😮', '😂', '🏁', '💜']
/** A corner is named in it. */
const NAMES = /\b[CT]\d|\b(?:turn|corner) ?\d/i, advice = () => import('../reviews/Advice')
const FIRST = 2   // of the answers, before "View more"
const PENDING = '…'
const picture = () => import('../place/DrawnPicture')

export default function Comments(props: CommentsProps) {
  const { post } = props, L = post.trace.lengthM
  const [order, sort] = useState<Order>('top'), thread = useTalk(post.id, order, props.show?.id), { ranks } = thread, drawn = props.drawing ?? null, corners = useCorners(post, props.corners?.length ? props.corners : undefined)
  const [me, setMe] = useState<User | null>(null)
  useEffect(() => { api.me().then(setMe, () => {}) }, [])
  const [text, setText, sent] = useDraft(post.id)
  const [waiting, wait] = useState<Comment | null>(null), [error, say] = useState<string | null>(null)
  const [answered, answer] = useState<Comment | null>(null), [{ id: rewriting }, change] = useState<{ id: string | null }>({ id: null }), rewrite = (id: string | null) => change({ id })   // drawn also where it was none already: one that stood there from before is done
  const [open, unfold] = useState<ReadonlySet<string>>(new Set()), [feeling, feel] = useState<string | null>(null)
  const [felt, setFelt] = useState<Record<string, Partial<Comment>>>({})   // shown at the press, before it is kept
  const [key] = useState(() => requestKey(`comment ${post.id}`)), box = useRef<HTMLElement>(null), field = useRef<HTMLInputElement>(null)

  // ---- the place the next one is about ----
  const [chosen, setAbout] = useState<'here' | 'corner' | 'lap' | null>(null), [here, setHere] = useState<{ f: number; to?: number; /** They went there, or it goes round: that place is spoken of. Settled with the place when one begins to write. */ meant?: boolean } | null>(null), held = useRef(false), stood = useRef<number | null>(null)
  const [withVs, setWithVs] = useState(true), beside = useBeside(post, props.vs)
  // Follows the playhead until one begins to write.
  useEffect(() => {
    if (!props.place) return
    // A second remark on the corner one just spoke of is about it too, until the lap goes on (SRV-103); never under words that are half written.
    const look = () => { if (stood.current !== null && !field.current?.value.trim() && Math.abs((props.place!() ?? 0) - stood.current) > MOVED) { stood.current = null; hold(false); setAbout(null) } if (held.current || document.hidden) return; const f = props.place!(), r = f !== null && within(props.round, f) ? props.round! : null, meant = !!r || !!props.went?.current; setHere((was) => (r ? (was?.f === r.enter && was.to === r.exit ? was : { f: r.enter, to: r.exit, meant }) : f === null ? null : was && was.to === undefined && was.meant === meant && Math.abs(was.f - f) < 5e-4 ? was : { f, meant })) }
    look()
    const t = setInterval(look, 250)
    return () => clearInterval(t)
  }, [props.place, post.id, props.round])
  const hold = (on: boolean) => { held.current = on }
  useLayoutEffect(() => {
    if (!props.ask) return
    hold(true)
    stood.current = props.place?.() ?? null
    answer(null)
    setAbout(props.ask.to !== undefined || props.ask.from > 0.002 ? 'here' : null)
    setHere({ f: props.ask.from, ...(props.ask.to === undefined ? {} : { to: props.ask.to }) })
    field.current?.focus({ preventScroll: true })
  }, [props.ask])
  // It is the lap that is spoken of, until one says a place (SRV-101): the film runs by itself, and where it was when one began to write is nowhere one went.
  const about = chosen ?? (here?.meant ? 'here' : 'lap')
  const inCorner = here && here.to === undefined ? cornerAt(corners, here.f, L) : undefined
  const at: { from: number; to?: number } | null = answered ? null : drawn ? { from: drawn.at } : !here || about === 'lap' ? null : about === 'corner' && inCorner ? { from: inCorner.enter, to: inCorner.exit } : { from: here.f, to: here.to }

  // ---- the list ----
  const all = useMemo(() => {
    const kept = (thread.data?.items ?? []).map((c) => (felt[c.id] ? { ...c, ...felt[c.id] } : c))
    return waiting && !kept.some((c) => c.id === waiting.id) ? [...kept, waiting] : kept
  }, [thread.data, waiting, felt])
  const n = thread.data ? thread.data.total + all.length - thread.data.items.length : 0, count = thread.data ? n : post.commentCount
  const told = useRef(-1)
  useEffect(() => {
    if (!thread.data || told.current === n) return
    told.current = n
    patchFeed(post.id, { commentCount: n })
    props.onCount?.(n)
  }, [thread.data, n])
  const under = useMemo(() => { const m = new Map<string, Comment[]>(); for (const c of all) if (c.replyTo) m.set(c.replyTo, [...m.get(c.replyTo) ?? [], c]); return m }, [all])
  const tops = useMemo(() => {
    const worth = (c: Comment) => (c.likeCount ?? 0) + 2 * (under.get(c.id)?.length ?? 0) + Object.values(c.reacted?.counts ?? {}).reduce((a, b) => a + (b ?? 0), 0)
    const list = all.filter((c) => !c.replyTo), late = (a: Comment, b: Comment) => b.createdAt - a.createdAt
    // In an order once made nothing jumps by a like: what is new since, one's own first of all, goes on top.
    const was = ranks.current.by === order ? ranks.current.at : new Map<string, number>()
    list.sort((a, b) => Number(was.has(a.id)) - Number(was.has(b.id)) || (was.has(a.id) ? was.get(a.id)! - was.get(b.id)! : 0) ||
      (order === 'lap' ? (a.atM ?? Infinity) - (b.atM ?? Infinity) || late(a, b) : order === 'top' ? worth(b) - worth(a) || late(a, b) : late(a, b)))
    if (list.length) ranks.current = { by: order, at: new Map(list.map((c, i) => [c.id, i])) }
    return list
  }, [all, under, order])
  const later = useRef(0)   // of two sent one upon the other the first's second look took the page back from the last (SRV-94)
  const reach = (id: string, by_keys?: boolean) => requestAnimationFrame(() => {
    const li = box.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
    if (!li) return
    if (by_keys) { li.tabIndex = -1; li.focus({ preventScroll: true }) }
    // Clear of the field at the foot, which lies over what is scrolled: an answer went under it (SRV-101). The field changes its height as the words leave it, so once more when it is at rest.
    const go = (behavior: ScrollBehavior) => { li.style.scrollMarginBlock = `60px ${(box.current?.querySelector<HTMLElement>('.cm-form')?.offsetHeight ?? 0) + 24}px`; li.scrollIntoView({ block: 'nearest', behavior }) }, calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    go(calm ? 'auto' : 'smooth')
    clearTimeout(later.current)
    later.current = window.setTimeout(() => { if (li.isConnected) go('auto') }, 600)
    li.classList.remove('lit')
    void li.offsetWidth
    li.classList.add('lit')
  })
  const here_ = !!props.show && all.some((c) => c.id === props.show!.id)
  useEffect(() => {
    const { show } = props
    if (!show || !thread.data || show.done) return
    const top = all.find((c) => c.id === show.id)?.replyTo
    if (top) unfold((was) => new Set(was).add(top))   // an answer may be one of those not shown
    reach(show.id, here_ && show.keys && !!document.activeElement?.matches('body, h1, h2'))   // whoever writes by then, or has gone on, is not fetched back
    if (here_ && 'keys' in show) show.done = true
  }, [props.show, !!thread.data, here_])

  // ---- what is done ----
  /** The words Enter was pressed on, and whom they answer, while the one before was still on its way. */
  const due = useRef<{ text: string; to?: string } | null>(null)
  /** What was just said here, and who hears of such: the lap's driver, whoever began the thread, or whom it names. */
  const [fresh, setFresh] = useState<{ id: string; name: string } | null>(null)
  const send = async (e: Event) => {
    e.preventDefault()
    const words = text.trim() || (drawn && !answered ? 'Look at this.' : '')
    if (!words) return
    // The one before is still on its way: this goes as soon as that is through. It was passed over without a word, on a slow machine (SRV-94).
    if (waiting?.id === PENDING) return void (due.current = { text, to: answered?.id })
    say(null)
    const top = answered?.replyTo ?? answered?.id, place: CommentPlace = at ? { atM: at.from * L, ...(at.to === undefined ? {} : { toM: at.to * L }) } : {}
    if (at && props.vs && withVs) place.vs = props.vs
    if (drawn && !top) place.drawing = drawn
    if (me) wait({ id: PENDING, postId: post.id, author: me, text: words, createdAt: Date.now(), ...place, ...(top ? { replyTo: top } : {}) })
    if (top) unfold((was) => new Set(was).add(top))
    const was = { answered, text }, stays = at && !drawn ? props.place?.() ?? null : null
    sent(text)
    answer(null)
    field.current?.focus({ preventScroll: true })   // the button pressed goes away with the words
    if (me) reach(PENDING)
    try {
      const c = await commentAt(post.id, words, place, key.of([post.id, words, place.atM, place.toM, top, place.drawing]), top)
      key.forget()
      wait(c)
      const asked = top ? all.find((x) => x.id === top) : undefined
      const to_ = was.answered && words.includes(`@${was.answered.author.handle}`) ? was.answered.author : asked && asked.author.id !== me?.id ? asked.author : post.author
      setFresh(import.meta.env.VITE_ONLINE && !post.source && to_.id !== me?.id ? { id: c.id, name: to_.name } : null)
      // The driver's own answer is one: "Mark answered" under it was asked about by everybody (SRV-101).
      if (asked && was.answered?.id === asked.id && !asked.answered && isQuestion(asked) && !words.includes('?') && post.author.id === me?.id && asked.author.id !== me.id) tick(asked)
      thread.put((was) => { const left = was.items.filter((x) => x.id !== c.id); return { ...was, items: [...left, c], total: was.total + left.length + 1 - was.items.length } })
      reach(c.id)   // stored before the next frame, the one that waited is not there any more
      if (stays !== null) { stood.current = stays; setAbout(about) } else hold(false)
      if (props.went) props.went.current = false
      props.onSent?.()
    } catch (err) {
      // Nothing written is lost, and nothing goes by itself after one that did not.
      due.current = null
      wait(null)
      const since = (field.current?.value ?? draftOf(post.id)).trim()
      setText(since ? `${was.text} ${since}` : was.text)
      answer(was.answered)
      say(failed(err))
    }
  }
  // Those words and no others: who wrote on, or turned to somebody else, has not said that it is done.
  useEffect(() => {
    const d = due.current
    if (!d || waiting?.id === PENDING) return
    due.current = null
    if (d.text === text && d.to === answered?.id) field.current?.form?.requestSubmit()
  }, [waiting])
  const reply = (c: Comment) => {
    answer(c)
    const name = `@${c.author.handle} `
    if (c.replyTo && c.author.id !== me?.id && !text.startsWith(name)) setText(name + text)
    field.current?.focus()
  }
  const put = (id: string, x: Partial<Comment>) => setFelt((was) => ({ ...was, [id]: { ...was[id], ...x } }))
  const undo = (id: string, e: unknown) => { setFelt(({ [id]: _, ...rest }) => rest); toast(failed(e), { bad: true }) }
  const cheer = (c: Comment) => {
    const on = !c.likedByMe
    put(c.id, { likedByMe: on, likeCount: (c.likeCount ?? 0) + (on ? 1 : -1) })
    api.likeComment(c.id, on).then((now) => { put(c.id, now); saidOne() }, (e) => undo(c.id, e))
  }
  const react = (c: Comment, what: Reaction) => {
    const { counts = {}, mine } = c.reacted ?? {}, next = mine === what ? null : what, now = { ...counts }
    if (mine) now[mine] = (now[mine] ?? 1) - 1
    if (next) now[next] = (now[next] ?? 0) + 1
    feel(null)
    put(c.id, { reacted: { counts: now, ...(next ? { mine: next } : {}) } })
    reactToComment(c.id, next).then((reacted) => put(c.id, { reacted }), (e) => undo(c.id, e))
  }
  const tick = (c: Comment) => {
    put(c.id, { answered: c.answered ? undefined : true })
    markAnswered(post.id, c.id, !c.answered).catch((e) => undo(c.id, e))
  }
  const remove = async (c: Comment, from: Element) => {
    try {
      await api.deleteComment(c.id)
      const was = thread.data?.items ?? [], left = was.filter((x) => x.id !== c.id && x.replyTo !== c.id), more = (under.get(c.id) ?? []).length
      if (waiting?.id === c.id) wait(null)
      if (answered && !left.some((x) => x.id === answered.id)) answer(null)
      thread.put((t) => ({ ...t, items: left, total: t.total + left.length - was.length }))
      saidOne()
      toast(more ? `Comment deleted, with ${plural(more, 'reply', 'replies')}` : `${c.replyTo ? 'Reply' : 'Comment'} deleted`, { ms: 8000, action: { label: 'Undo', run: () => { api.restoreComment(c.id).then(saidOne, (e) => toast(failed(e), { bad: true })) } } })
      focusBack(box.current?.querySelector('.cm-list'), from)
    } catch (e) { toast(failed(e), { bad: true }) }
  }
  const menu = (c: Comment, own: boolean, mine: boolean, from: HTMLElement) => void openSheet({ title: own ? 'Your comment' : `${c.author.name}'s comment` }, (close) => {
    const hidden = (blocked: boolean) => { thread.retry(); props.onHidden?.(blocked) }
    const report = () => { import('./Moderate').then((m) => m.openModeration(from, { user: c.author, comment: c, post }, hidden), () => toast("That didn't load. Try again.", { bad: true })) }
    const then = (f: () => void) => () => { close(); setTimeout(f, 220) }
    return (
      <>
        {mine && isQuestion(c) ? <SheetRow icon={<Icon name="check" />} title={c.answered ? 'Not answered yet' : 'Mark as answered'} onClick={then(() => tick(c))} /> : null}
        {own && !post.commentsFor ? <SheetRow icon={<Icon name="pencil-simple" />} title="Edit" onClick={then(() => rewrite(c.id))} /> : null}
        {own || mine ? <SheetRow icon={<Icon name="trash" />} title="Delete" onClick={then(() => { void remove(c, from) })} /> : null}
        {own ? null : <SheetRow icon={<Icon name="eye-slash" />} title="Mute, block or report" onClick={then(report)} />}
      </>
    )
  })

  const said = (c: Comment) => {
    const own = c.author.id === me?.id, mine = post.author.id === me?.id, below = under.get(c.id) ?? [], shown = open.has(c.id) || below.length <= FIRST + 1 ? below : below.slice(0, FIRST)
    const pills = REACTIONS.filter((r) => (c.reacted?.counts[r] ?? 0) > 0), pending = c.id === PENDING
    return (
      <li key={c.id} data-id={c.id} class={pending ? 'pending' : undefined}>
        <a class="cm-face" href={to.user(c.author.handle)} tabIndex={-1} aria-hidden="true"><Avatar user={c.author} size={c.replyTo ? 28 : 32} /></a>
        <div class="cm-what">
          <p class="cm-by"><a href={to.user(c.author.handle)}><b>{c.author.name}</b></a>{c.author.id === post.author.id ? <span class="cm-driver">Driver</span> : null}
            <time dateTime={new Date(c.createdAt).toISOString()} title={when(c.createdAt)}>{pending ? 'Posting' : ago(c.createdAt)}</time><Edited at={c.editedAt} />
            {c.answered && isQuestion(c) ? <span class="cm-ok"><Icon name="check" size={12} />Answered</span> : null}</p>
          {c.atM === undefined ? null : <Chip post={post} c={c} corners={corners} onPlace={c.drawing && props.onDrawn ? () => props.onDrawn!(c.drawing!) : props.onPlace} shared={c.vs === props.vs ? beside : null} />}
          {rewriting === c.id || (own && isChanging(c)) ? <Rewrite c={c} done={(now) => { rewrite(null); if (now) { put(c.id, { text: now.text, mentions: now.mentions, editedAt: now.editedAt }); saidOne() } }} />
            : <p class="cm-text"><Words {...c} /></p>}
          {c.drawing && c.atM !== undefined ? (() => {
            const pic = <Later quiet load={picture} with={{ post, drawing: c.drawing }} />, where = momentOf(post, corners, c.atM).text
            return props.onDrawn ? <button type="button" class="cm-drawn" aria-label={`Show ${own ? 'your' : `${c.author.name}'s`} drawing on the video, ${where}`} onClick={() => props.onDrawn!(c.drawing!)}>{pic}</button>
              : <a class="cm-drawn" aria-label={`Open ${own ? 'your' : `${c.author.name}'s`} drawing on the lap, ${where}`} href={`${to.lap(post.id)}?at=${c.atM.toFixed(1)}`}>{pic}</a>
          })() : null}
          {pills.length || feeling === c.id ? (
            <div class="cm-felt" role="group" aria-label="Reactions">
              {(feeling === c.id ? REACTIONS : pills).map((r) => [r, c.reacted?.counts[r] ?? 0] as const).map(([r, n]) => <button key={r} type="button" aria-pressed={c.reacted?.mine === r} aria-label={`${REACTION_WORD[r]}${n ? `, ${n}` : ''}`} title={REACTION_WORD[r]} onClick={() => react(c, r)}><span aria-hidden="true">{GLYPH[r]}</span>{n || ''}</button>)}
            </div>
          ) : null}
          {import.meta.env.VITE_ONLINE && me && !pending && own !== mine && !post.demo && !post.source && (c.atM !== undefined || NAMES.test(c.text)) ? <Later quiet load={advice} with={{ post, c, corners, me }} /> : null}
          {fresh?.id === c.id ? <p class="cm-told"><Icon name="check" size={12} />Posted. {fresh.name} sees new comments in Activity.</p> : null}
          {pending ? null : (
            <div class="cm-does">
              {post.commentsFor ? null : <button type="button" data-do="reply" aria-label={`Reply to ${c.author.name}`} onClick={() => reply(c)}>Reply</button>}
              <button type="button" aria-expanded={feeling === c.id} aria-label={`React to ${c.author.name}'s comment`} onClick={() => feel(feeling === c.id ? null : c.id)}>React</button>
              {mine && isQuestion(c) && !c.answered && below.length ? <button type="button" class="yes" onClick={() => tick(c)}>Mark answered</button> : null}
              <button type="button" class="cm-more" aria-haspopup="dialog" aria-label={`More about ${own ? 'your' : `${c.author.name}'s`} comment`} onClick={(e) => menu(c, own, mine, e.currentTarget)}><Icon name="dots-three" size={18} /></button>
            </div>
          )}
          {below.length ? <ul>{shown.map(said)}</ul> : null}
          {below.length > shown.length ? <button type="button" class="cm-unfold" onClick={() => unfold(new Set(open).add(c.id))}>View {below.length - shown.length} more replies</button> : null}
        </div>
        <button type="button" class="cm-like" aria-pressed={!!c.likedByMe} disabled={pending} aria-label={`Like ${own ? 'your' : `${c.author.name}'s`} comment, ${plural(c.likeCount ?? 0, 'like')}`} onClick={() => cheer(c)}><Icon name="heart" size={16} fill={!!c.likedByMe} /><span>{c.likeCount || ''}</span></button>
      </li>
    )
  }

  useEffect(() => (props.bare ? undefined : keyboard(box.current!)), [])   // what it is in stands on the keyboard itself, but for a page
  const chip = at ? momentOf(post, corners, at.from * L, at.to === undefined ? undefined : at.to * L) : null
  const insert = (s: string) => { const e = field.current, i = e?.selectionStart ?? text.length; if (text.length + s.length <= COMMENT_MAX) setText(text.slice(0, i) + s + text.slice(i)); e?.focus() }
  const choice = (v: typeof about, label: string, icon?: 'push-pin') => <button type="button" role="radio" aria-checked={about === v} onClick={(e) => { if (v !== 'lap') hold(true); setAbout(v); if (e.detail) field.current?.focus({ preventScroll: true }) /* a whole message was typed into nothing (SRV-103) */ }}>{icon ? <Icon name={icon} size={16} fill={about === v} /> : null}{label}</button>
  return (
    <section class={`cm ${props.bare ? 'bare' : ''} ${props.class ?? ''}`} aria-label="Comments" ref={box}>
      <p class="soc-sr" role="status">{fresh ? 'Posted.' : null}</p>
      {props.bare ? null : <h2 class="k-head">{count ? plural(count, 'comment') : 'Comments'}</h2>}
      {tops.length > 2 ? <div class="cm-order" role="radiogroup" aria-label="Order">{ORDERS.map(([v, label]) => <button key={v} type="button" role="radio" class="k-chip" aria-checked={order === v} aria-pressed={order === v} onClick={() => sort(v)}>{label}</button>)}{all.some((c) => c.sample) ? <span class="cm-tag" title="Sample drivers wrote these">Sample</span> : null}</div> : null}
      <ul class="cm-list" tabIndex={-1}>
        {thread.error ? <li class="cm-note"><Failed line={thread.error} retry={thread.retry} /></li> : null}
        {!thread.data && !thread.error ? [0, 1, 2].map((i) => <li key={i} aria-hidden="true"><Skeleton w={32} h={32} radius={16} /><div class="cm-what"><Skeleton w="40%" h={12} /><Skeleton w="85%" h={14} /></div></li>) : null}
        {thread.data && !all.length ? <li class="cm-none"><Icon name="chat-circle-dots" size={40} /><b>No comments yet</b>{post.commentsFor ? null : <span>Ask how a corner was driven.</span>}</li> : null}
        {tops.map(said)}
        {thread.stuck ? <li class="cm-note"><Failed line={thread.stuck} retry={thread.more} /></li> : thread.data?.next ? <li key={thread.data.next}><More more={thread.more} /></li> : null}
      </ul>
      {post.commentsFor ? <p class="cm-closed"><Icon name="lock-simple" size={16} />{post.commentsFor === 'nobody' ? `${post.author.name} takes no comments` : `Only ${post.author.name}'s followers can comment`}</p> : (
        <form class="cm-form" onSubmit={send}>
          {error ? <p class="cm-err" role="alert">{error}</p> : null}
          {answered ? <p class="cm-to"><span>Replying to <b>{answered.author.name}</b></span><button type="button" aria-label="Not a reply" onClick={() => answer(null)}><Icon name="x" size={16} /></button></p>
            : (here && !(about === 'lap' && here.f * L < 1 && here.to === undefined)) || drawn ? (
              <div class="cm-where">
                {drawn || !here ? null : <div class="cm-pick" role="radiogroup" aria-label="What it is about">
                  {choice('here', momentOf(post, corners, here.f * L, here.to === undefined ? undefined : here.to * L).text, 'push-pin')}{inCorner ? choice('corner', `All of C${inCorner.n}`) : null}{choice('lap', 'Whole lap')}
                </div>}
                {chip && (about !== 'here' || drawn || (beside && withVs) || props.onDraw) ? <p class="cm-at">{about === 'here' && !drawn ? null : <><i aria-hidden="true" />{chip.text}</>}{beside && withVs ? <button type="button" aria-label={`Without the comparison with ${beside.name}`} onClick={() => setWithVs(false)}>{deltaWords(beside, chip.from, chip.to)} to {beside.name}<Icon name="x" size={12} /></button> : null}{props.onDraw && !drawn ? <button type="button" class="cm-pen" onClick={() => props.onDraw!(at!.from)}><Icon name="pencil-simple" size={14} />Draw</button> : null}</p> : null}
                {drawn ? <div class="cm-mine"><span class="cm-drawn"><Later quiet load={picture} with={{ post, drawing: drawn }} /></span>{props.onDraw ? <button type="button" class="k-icon-btn" aria-label="Remove the drawing" onClick={() => props.onDraw!(null)}><Icon name="x" size={18} /></button> : null}</div> : null}
              </div>
            ) : null}
          {post.source ? <p class="k-meta cm-kept">Kept here. {post.author.name} won't see it: send them a file.</p> : null}
          <div class="cm-quick" role="group" aria-label="Add to your comment">{QUICK.map((s) => <button key={s} type="button" aria-label={`Add ${s}`} onClick={() => insert(s)}>{s}</button>)}</div>
          <div class="cm-line" onFocusIn={() => hold(true)} onFocusOut={() => { if (!text && stood.current === null) hold(false) }}>
            {me ? <Avatar user={me} size={28} /> : null}
            <MentionInput field={field} up long label={answered ? `Reply to ${answered.author.name}` : 'Add a comment'} placeholder={answered ? `Reply to ${answered.author.name}` : 'Add a comment'} max={COMMENT_MAX} value={text} onValue={setText} />
            {text.trim() || (drawn && !answered) ? <button type="submit" class="cm-send" disabled={!!waiting && waiting.id === PENDING}>{post.source ? 'Keep' : 'Send'}</button> : null}
          </div>
        </form>
      )}
    </section>
  )
}

/** Where a comment is about; pressed, the page goes there. */
function Chip(props: { post: LapPost; c: Comment; corners: readonly Corner[]; onPlace?: (f: number, to?: number) => void; shared: Beside | null }) {
  const { post, c } = props, m = momentOf(post, props.corners, c.atM!, c.toM), other = useBeside(post, props.shared ? null : c.vs), b = props.shared ?? other
  const in_ = <><i aria-hidden="true" /><span>{m.text}</span>{c.vs && b ? <em>{deltaWords(b, m.from, m.to)} to {b.name}</em> : null}{c.drawing ? <Icon name="pencil-simple" size={14} label="With a drawing" /> : null}</>
  return props.onPlace ? <button type="button" class="cm-chip" aria-label={`Go to ${m.text}`} onClick={() => props.onPlace!(m.from, m.to)}>{in_}</button> : <a class="cm-chip" href={`${to.lap(post.id)}?at=${Math.round(c.atM!)}`}>{in_}</a>
}

/** So much of the lap, and one has gone on to another place: a film that is stopped comes to rest some frames later. */
const MOVED = 0.01
const wide = matchMedia('(min-width: 768px)')
/** The same over a page. With `onPlace`, a wide window keeps the page beside it in use: the video plays on, and can be paused. */
export function CommentsSheet(props: CommentsProps & { open: boolean; onClose: () => void }) {
  const { open, onClose, ...rest } = props, [n, setN] = useState(props.post.commentCount), [big, set] = useState(wide.matches), side = useRef<HTMLElement>(null), [pressed] = useState(() => document.activeElement as HTMLElement | null)
  useEffect(() => { const f = () => set(wide.matches); wide.addEventListener('change', f); return () => wide.removeEventListener('change', f) }, [])
  const beside = open && big && !!props.onPlace
  useLayoutEffect(() => {
    if (!beside) return
    const now = document.activeElement as HTMLElement | null, from = side.current!.contains(now) ? pressed : now /* its field has the focus already where a corner was spoken of */, key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) { e.preventDefault(); onClose() } }
    const flat = keyboard(side.current!)
    if (!props.ask) side.current!.focus({ preventScroll: true })
    addEventListener('keydown', key)
    const its = side.current
    return () => { flat(); removeEventListener('keydown', key); focusBack(from, its) }
  }, [beside])
  if (!open) return null
  const title = plural(n, 'comment'), in_ = <Comments {...rest} bare onCount={(k) => { setN(k); props.onCount?.(k) }} />
  return beside ? (
    <aside class="cm-side" aria-label="Comments" ref={side} tabIndex={-1}>
      <header><h2 class="k-head">{title}</h2><button type="button" class="k-icon-btn" aria-label="Close the comments" onClick={onClose}><Icon name="x" size={20} /></button></header>
      {in_}
    </aside>
  ) : <Sheet title={title} kind="panel" tall={0.7} class="cm-sheet" onClose={onClose}>{in_}</Sheet>
}
/** From a card in a list, where nothing plays along. */
export const openComments = (post: LapPost, more: Partial<CommentsProps> = {}): Promise<void> => {
  let end = () => {}
  return openSheet({ title: 'Comments', kind: 'panel', tall: 0.7, class: 'cm-sheet' }, (close) => { end = close; return <Comments {...more} post={post} bare onHidden={(b) => { more.onHidden?.(b); if (b) end() }} /> })
}
