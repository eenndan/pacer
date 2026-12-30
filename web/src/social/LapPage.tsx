// One shared lap (WEB-98), redesigned by WEB-215: its picture first, with the time, the driver and its standing on it; one filled action, to
// the comparison; then its thirds, its telemetry on one cursor, its corners one tap away from playing in a loop, and what is around it. The
// lap's own analysis (WEB-102, #/lap/…/analysis) is this page with every channel open. A lap beside it is a second line in the same
// drawings; two laps in full are the comparison's (compare/). A chunk of its own.

import type { ComponentChildren } from 'preact'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { openSend } from '../community/send'
import { askCompare } from '../compare/ask'
import { CompareButton } from '../compare/href'
import { WHOLE } from '../compare/axis'
import { sawLap } from '../compare/lastSeen'
import type { Span } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Chip, Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { Sheet, SheetRow } from '../kit/Sheet'
import { drivenOr } from './dayOf'
import { TEXT } from '../kit/textSize'
import { soon } from '../kit/soon'
import { toast } from '../kit/toast'
import { savedSays } from './savedSays'
import type { Drawing } from '../compare/drawing'
import { useThread } from '../place/use'
import { drawingsOf } from '../place/player'
import { PlaceStrip } from '../place/PlaceStrip'
import { ReactionBar } from '../place/ReactionBar'
import { composeHref } from '../analyses/compose'
import { boardNear } from '../boards/places'
import type { BareNear } from '../boards/rows'
import { gistAt } from '../community/api/places'
import { api } from './api'
import { within } from '../place/within'
import type { Clip } from './clipSync'
import type { Comment, LapPost } from './contracts'
import { judgedSaid, shortSaid } from './cornerSays'
import { draftOf } from './draft'
import { Driven } from './Driven'
import { heldTo, whomOf } from './heldTo'
import { Follow } from './Follow'
import { GoalButton, GoalRows } from './GoalButton'
import { standing } from './gone'
import { patchFeed, refreshFeed } from './kept'
import { cursorOf } from './lapCursor'
import LapMore, { Section } from './LapMore'
import './lapPage.css'
import './lapDesk.css'
import { LapPeek } from './LapPeek'
import { LapStage } from './LapStage'
import { GCircle, LapMap, LapTraces } from './LapTraces'
import type { Corner } from './learn'
import { stretchOf } from './lesson'
import { arrived, cameBackDown } from './openLap'
import { FromFile, OfLogger, Remove, mayShow } from './OwnPost'
import { type Ref, type Refs, chosen, loadRefs, telemetryOf, useOther } from './refs'
import { to } from './routes'
import { SetupLine } from './SetupLine'
import { atFraction, fractionAt } from './maths'
import { Counts, Edited, Failed, Handle, Later, More, Words, day, failed, nth, plural, useAsync } from './ui'

// The comments' files once the page has settled: on a slow line the app is not put by for later any more (later.ts), and a press on them waited two seconds (SRV-99).
const thread = soon(() => import('./Comments')), talk_ = () => thread().then((m) => ({ default: m.CommentsSheet })), menu = () => import('./OwnMenu'), analyses = () => import('../analyses/List'), choices = () => import('../friends/Choices'), aDay = () => import('../days/Line')
/** The comments beside the lap for good; and only while they are open, as on a tablet and a phone held across: a sheet lay over the film they are about. */
const WIDE = matchMedia('(min-width: 1000px)'), ROOM = matchMedia('(min-width: 768px)')
/** A computer's window (SRV-103): the film, the line, the curve and the corners in one, without a scroll, as a recording has them. Larger letters need a page that is as long as they are. */
const DESK = matchMedia(TEXT < 1.2 ? '(min-width: 1200px) and (min-height: 600px) and (pointer: fine)' : 'not all'), TALL = matchMedia('(min-height: 800px)')
function useWidth(of: MediaQueryList): boolean {
  const [on, set] = useState(of.matches)
  // A film that has the whole screen is no taller window: a computer's is looked at again once it has left it.
  useEffect(() => { const f = () => { if (of !== DESK || !document.fullscreenElement) set(of.matches) }; of.addEventListener('change', f); document.addEventListener('fullscreenchange', f); return () => { of.removeEventListener('change', f); document.removeEventListener('fullscreenchange', f) } }, [])
  return on
}

/** Like and save, shown at the press and put back if they fail. */
function useMarks(post: LapPost | undefined) {
  const [, draw] = useState(0)
  const put = (x: Partial<LapPost>) => { Object.assign(post!, x); patchFeed(post!.id, x); draw((n) => n + 1) }
  const like = (on: boolean) => {
    const was = { likedByMe: post!.likedByMe, likeCount: post!.likeCount }
    if (on === was.likedByMe) return
    put({ likedByMe: on, likeCount: was.likeCount + (on ? 1 : -1) })
    api.like(post!.id, on).then(put, (e) => { put(was); toast(failed(e), { bad: true }) })
  }
  const save = () => {
    const was = !!post!.savedByMe
    put({ savedByMe: !was })
    api.save(post!.id, !was).then((r) => { put(r); savedSays(post!.id, !was) }, (e) => { put({ savedByMe: was }); toast(failed(e), { bad: true }) })
  }
  return { like, save }
}

/** From what somebody said of it (Activity), or to words of one's own that are not sent yet: that is what is come for. */
const cameToTalk = (id: string): boolean => /\?(.*&)?talk\b/.test(location.hash) || !!draftOf(id)

export default function LapPage(props: { id: string; vs: string | null; deep?: boolean }) {
  // The lap itself comes before what it is held to: its picture is drawn, and its film begins, with that alone (SRV-92).
  const [lone, come] = useState<LapPost | null>(null), [most, mostly] = useState<Refs | null>(null)
  const page = useAsync(() => { come((was) => (was?.id === props.id ? was : null)); mostly((was) => (was?.post.id === props.id ? was : null)); return loadRefs(props.id, come, mostly) }, [props.id]), whole = page.data
  // All of it but the lap that holds the record, a round of questions sooner, is the page (SRV-99): what is pressed under the picture came more than a second after the lap on an old phone, behind the film. What is held to the record waits for `whole`, and so does an address with a lap to lay over it.
  const d = whole ?? (most?.post.id === props.id && !props.vs ? most : null), post = d?.post ?? (lone?.id === props.id ? lone : undefined)
  const { other, wait } = useOther(whole, props.vs), pick = chosen(whole, props.vs, other)
  // Alone, unless the address names a lap to lay over it.
  const vs: Ref | null = props.vs && !wait ? pick.picked ?? other ?? (d?.record?.id === props.vs && d.record.id !== d.post.id ? d.record : null) : null
  const tele = useAsync(async () => (d ? askCompare({ laps: await Promise.all([api.telemetry(props.id), ...(vs ? [telemetryOf(vs)] : [])]), ref: 0, outline: d.outline }).then((answer) => ({ answer, of: vs?.id })) : null), [d?.post.id, vs?.id], 'still')
  const board = useAsync(async (): Promise<BareNear> => (post ? boardNear(post.track.id, { vehicleClass: post.vehicleClass }, { first: 1, timeS: post.lapTimeS, userId: post.author.id, bare: true }) : { rows: [], total: 0 }), [post?.id, post?.vehicleClass, post?.visibility /* chosen anew on this page: others' best here may be another lap now (SRV-102) */])
  const said = useAsync(() => gistAt(props.id), [props.id])
  const wide = useWidth(WIDE), room = useWidth(ROOM) && !wide, desk = useWidth(DESK) && !props.deep, tall = useWidth(TALL), [talks, talkOf] = useState(() => cameToTalk(props.id)), [alone, only] = useState(false), marks = useMarks(post)
  const cursor = useMemo(cursorOf, [props.id]), clip = useRef<Clip | null>(null), root = useRef<HTMLElement>(null)
  const [loop, setLoop] = useState<Corner | null>(null), [at, setAt] = useState<number | null>(null), [window_, setWindow] = useState<Span>(WHOLE)
  const [ask, setAsk] = useState<{ from: number; to?: number } | null>(null), [pressed, setShow] = useState<import('./Comments').CommentsProps['show']>(null), place = useCallback(() => cursor.at, [cursor])
  // Drawn on the paused picture (WEB-238): the glass is out; what is to go with the next comment; what was pressed; whether there is a picture.
  const [pen, takePen] = useState(false), [drawing, setDrawing] = useState<Drawing | null>(null), [drawn, showDrawn] = useState<Drawing | null>(null), [film, setFilm] = useState(false)
  const talk = useThread(props.id), drawings = useMemo(() => drawingsOf(talk.data), [talk.data])
  const [sheet, open] = useState<'comments' | 'own' | 'laps' | 'more' | null>(null), dots = useRef<HTMLButtonElement>(null)
  // On a phone the emoji and the telemetry are folded (WEB-332): one press from open, and open where the address asks for them.
  const [reacting, setReacting] = useState(false), [unfolded, unfold] = useState(false), full = wide || !!props.deep || !!props.vs || unfolded, fold = useRef<HTMLDivElement>(null)
  // How many the thread says there are: it counts one that is still being kept.
  const [told, tell] = useState<number | null>(null), reread = () => { gistAt(props.id).then(said.set, () => {}) }
  useEffect(() => { setLoop(null); setWindow(WHOLE); setAsk(null); tell(null); takePen(false); setDrawing(null); showDrawn(null); unfold(false); talkOf(cameToTalk(props.id)); const said = /[?&]talk=([^&]+)/.exec(location.hash)?.[1]; setShow(said ? { id: said, keys: desk || wide } : null) }, [props.id])

  // What is under the picture is drawn once that has arrived: with it, it was one frame of 100 ms, 250 on a slower phone (WEB-242).
  const [rest, setRest] = useState(() => !!props.deep || cameBackDown())
  useEffect(() => { let on = true; void arrived().then(() => { if (on) setRest(true) }); return () => { on = false } }, [])

  // How good each corner was, against the quickest lap there or the one laid over it.
  const heldName = !vs ? null : pick.picked ? (d!.isMine ? 'your other lap' : 'you') : vs.post && vs.post.author.id === d!.me?.id ? 'you' : vs.post?.author.name ?? vs.label
  const held = useAsync(async () => (whole && rest && !wait ? heldTo(whole, vs, heldName) : null), [whole?.post.id, whole?.post.vehicleClass, whole?.post.conditions, vs?.id, heldName, rest, wait], 'still')
  const against = held.data?.by ? held.data : null, judged = against && loop ? judgedSaid(against.answer, loop.n, against.by!.name, against.second?.name) : '', rival = useMemo(() => against && { a: against.answer.laps[0]!.lap, b: against.answer.laps[1]!.lap }, [against])
  // The corners beside it are told against the quickest here: so is the curve, or it showed one's own lap where the talk was of what the other does (two of two at a desk).
  const both_ = useMemo(() => against && { by: against.by!.name, record: against.by!.id === whole?.record?.id, answer: { ...against.answer, laps: against.answer.laps.slice(0, 2), spans: against.answer.spans.slice(0, 2) } }, [against])
  const fell = useRef(false)   // the lap did not load: its place stays while it is asked for again
  if (tele.error) fell.current = true; else if (tele.data) fell.current = false
  const answer = tele.data?.answer ?? null, both = !!answer && !!vs && tele.data!.of === vs.id && answer.laps.length > 1
  const corners = answer?.corners ?? [], len = post?.trace.lengthM ?? 1
  const all = useRef(corners)
  all.current = corners
  useEffect(() => cursor.on((f) => setAt(all.current.find((c) => c.enter <= f && f <= c.exit)?.n ?? null)), [cursor])
  const pins = useMemo(() => [...(said.data?.items ?? []).flatMap((c) => (c.atM === undefined ? [] : [c.atM / len]))], [said.data, len])

  const went = useRef(false)
  // Moved by hand, not by the film that runs: that place is what a word is about then (SRV-101).
  useEffect(() => { const f = (e: Event) => { if ((e.target as HTMLInputElement).type === 'range' && root.current?.contains(e.target as Node)) went.current = true }; addEventListener('input', f, true); return () => removeEventListener('input', f, true) }, [])
  useEffect(() => { went.current = false; sawLap(props.id) }, [props.id])
  const scrub = useCallback((f: number) => { went.current = true; cursor.set(f); clip.current?.seek(f) }, [cursor])
  const playing = useCallback(() => clip.current?.playing ?? false, [])
  const toggle = useCallback(() => clip.current?.toggle(), [])
  const show = () => root.current?.querySelector('.ls')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  const loopOn = (c: Corner | null) => {
    if (c && !answer) return
    const s = clip.current, on = c && c.n !== loop?.n ? c : null
    setLoop(on)
    if (!s) return
    if (!on) { s.stretch = null; setWindow(WHOLE); if (s.playing) s.toggle(); return }
    const row = { ...on, dMs: 0, levelMs: 0, a: answer!.corners.find((k) => k.n === on.n)!.laps[0]!, b: answer!.corners.find((k) => k.n === on.n)!.laps[both ? 1 : 0]! }, part = stretchOf(row, len)
    s.stretch = part
    cursor.set(part[0])
    setWindow(part)
    if (!s.playing) s.toggle()
    show()
  }
  // The keys of Compare, on the lap somebody was sent: Space scrolled the page away, and the arrows did nothing (SRV-101). Only while the picture is in sight: further down Space is the page's own.
  const byKey = useRef<(e: KeyboardEvent) => void>(() => {}), byHand = useRef(false)
  byKey.current = (e) => {
    const el = e.target as HTMLElement, box = root.current?.querySelector('.ls')?.getBoundingClientRect(), s = clip.current, digit = /^Digit(\d)$/.exec(e.code)?.[1]
    if (pen || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || !s || !box || box.bottom < 120 || el.closest?.('dialog, input:not(.ls-scrub input), textarea, select, [contenteditable]') || (el.closest?.('[role=slider], [role=radiogroup], [role=tablist]') && !digit /* what has the arrows for itself has no figures: after Tab they were dead (SRV-103) */ && !(e.shiftKey && /^Arrow(Up|Down)$/.test(e.key))) || document.querySelector('dialog[open]')) return
    const step = (by: number) => { const t = post?.trace.t; if (t) scrub(Math.min(1, Math.max(0, fractionAt(t, Math.min(t.at(-1)!, Math.max(0, atFraction(t, cursor.at) + by)))))) }, i = loop ? corners.findIndex((c) => c.n === loop.n) : -1
    const near = (d: 1 | -1) => (i >= 0 ? corners[i + d] : d > 0 ? corners.find((c) => c.enter > cursor.at) : [...corners].reverse().find((c) => c.exit < cursor.at)), to_ = (c?: Corner) => { if (c && c.n !== loop?.n) loopOn(c) }
    const act = e.key === ' ' ? (!byHand.current && el.closest?.('button, a, [role=button]') ? undefined : toggle) : e.key === 'ArrowRight' && !e.shiftKey ? () => step(1) : e.key === 'ArrowLeft' && !e.shiftKey ? () => step(-1)
      : e.shiftKey && e.key === 'ArrowDown' ? () => to_(near(1)) : e.shiftKey && e.key === 'ArrowUp' ? () => to_(near(-1)) : digit && !e.shiftKey && corners.length ? () => (digit === '0' ? loop && loopOn(null) : to_(corners.find((c) => c.n === Number(digit)))) : undefined
    if (!act) return
    e.preventDefault()
    if (!e.repeat || e.key.startsWith('Arrow')) act()
  }
  useEffect(() => {
    const off = new AbortController(), on = { signal: off.signal, capture: true }
    document.getElementById('social')! /* no key leaves it (nav.ts) */.addEventListener('keydown', (e) => byKey.current(e), { signal: off.signal })
    // What was pressed with the mouse keeps the focus, and Space pressed it once more: then it is the film's, and the button's again after Tab, as in Compare.
    addEventListener('pointerdown', () => { byHand.current = true }, on)
    addEventListener('keydown', (e) => { if (e.key === 'Tab') byHand.current = false }, on)
    return () => off.abort()
  }, [])
  // It stands still where something is read or said.
  const stand = () => { if (clip.current?.playing) clip.current.toggle() }
  // Who was writing as the window grew goes on writing.
  const wrote = useRef(false), was = useRef(desk)
  if (desk !== was.current) wrote.current = !!root.current?.querySelector('.cm')?.contains(document.activeElement)
  useLayoutEffect(() => { if (was.current === desk) return; was.current = desk; if (desk && wrote.current) { talkOf(true); setAsk({ from: 0 }) } }, [desk])
  /** To what is said of the lap, wherever this window has it. */
  const toTalk = () => { if (desk) talkOf(true); else if (!wide) open('comments') }
  const openAt = (c: Comment) => { stand(); setShow({ id: c.id }); toTalk() }
  const toCorners = () => { const to = document.getElementById('corners'); to?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); to?.querySelector('h2')?.focus({ preventScroll: true }) }
  const goTo = (f: number) => { stand(); if (!room) open(null); scrub(f); show() }
  const draw = (f: number | null) => { if (f === null) return setDrawing(null); goTo(f); takePen(true) }
  const drew = (made: Drawing | null) => { takePen(false); if (made) { setDrawing(made); setAsk({ from: made.at }) } toTalk() }
  // The corner that was gone to by keys is in the list beside it, which goes on under the window's edge.
  useEffect(() => { if (desk && loop) root.current?.querySelector('.lp-tab .dr li.loop')?.scrollIntoView({ block: 'nearest' }) }, [desk, loop])
  // Come by a link to a place: there, and standing.
  const linked = useMemo(() => { const m = Number(new URLSearchParams(location.hash.split('?')[1]).get('at') ?? NaN); return m >= 0 ? m : null }, [props.id])
  useEffect(() => { if (post && linked !== null) scrub(Math.min(1, linked / len)) }, [post?.id, linked])
  // While a corner goes round, "here" is that corner.
  const commentAt = (from: number, to?: number) => { const c = to === undefined && within(loop, from) ? loop : null, f = c?.enter ?? from, end = c?.exit ?? to; stand(); setAsk({ from: f, ...(end === undefined ? {} : { to: end }) }); toTalk() }
  // Once the lap has made room for them: with the page still moving the film was left out of sight.
  const beside_ = room && sheet === 'comments'
  useLayoutEffect(() => { if (beside_) root.current?.querySelector('.ls')?.scrollIntoView({ block: 'nearest', behavior: 'instant' }) }, [beside_, ask])
  // Read again in place: who sees the lap changed, or whom the reader sees.
  const again = () => { standing(() => loadRefs(props.id)).then(page.set, () => (location.hash = '#/')); gistAt(props.id).then(said.set, () => {}) }
  const onHidden = () => { refreshFeed(); again() }
  useEffect(() => { if (post) document.title = `${lapTime(post.lapTimeS)} at ${post.track.name} — Pacer` }, [post?.id])
  useEffect(() => { if (props.deep && answer) document.getElementById('telemetry')?.scrollIntoView() }, [!!answer])

  if (page.error) return <Failed line={page.error} retry={page.code === 'not-found' ? undefined : page.retry} />
  const side = <aside class="lp-side"><Skeleton h={56} /><Skeleton h={64} /><Skeleton h={200} /></aside>
  if (!post) return <div class={`lp ${desk ? 'desk mapped' : ''}`} aria-busy="true" aria-label="Loading the lap"><div class="lp-main"><Skeleton class="lp-wait" /></div>{side}</div>
  const name = post.author.name, title = <h1 class="soc-sr" tabIndex={-1}>{lapTime(post.lapTimeS)} at {post.track.name}, {name}</h1>
  const stage = (isMine: boolean, ranks: string | null) => <LapStage key={post.id} post={post} isMine={isMine} cursor={cursor} sync={clip} corners={corners} place={ranks} looping={loop} judged={judged} rival={rival} onLoop={loopOn} onLike={() => marks.like(true)} onPlaying={() => {}} onSaid={(c) => openAt(c)}
    still={linked !== null} drawings={drawings} drawn={drawn} drawing={pen} onDrew={drew} onFilm={setFilm} />
  // Where the whole page has them, or the film would begin anew with it.
  if (!d) return <article ref={root} class={`lp ${desk ? `desk ${post.media ? 'mapped' : ''}` : ''}`} aria-busy="true">{title}<div class="lp-main">{stage(false, null)}</div>{side}</article>
  const { mine, open: rec, isMine, record } = d, own = [...mine, ...rec.laps], vsName = !vs ? null : pick.picked ? (isMine ? 'My other lap' : 'My lap') : vs.post?.author.name ?? vs.label
  // Of a lap that is not its driver's best: how good they are stood three scrolls further down, and whether this one is good was not to be told (SRV-101).
  const entry = board.data?.rows.find((e) => e.post.id === post.id), best = board.data?.rows.find((e) => e.post.author.id === post.author.id), ranks = entry && !post.demo && post.visibility === 'public' ? board.data!.total === 1 ? `the only ${post.vehicleClass} driver on the leaderboard so far` : `${nth(entry.rank)} of ${plural(board.data!.total, 'driver')}` : best && !post.demo && post.visibility === 'public' && best.post.lapTimeS < post.lapTimeS ? `best public lap here ${lapTime(best.post.lapTimeS)}${board.data!.total > 1 ? `, ${nth(best.rank)} of ${plural(board.data!.total, 'driver')}` : ''}` : null
  const beat = post.goal || (!isMine && !mine.some((r) => r.post!.vehicleClass === post.vehicleClass && r.lapTimeS < post.lapTimeS))
  // Two laps are Compare's, a page of its own: gone to, and not put in this one's place, or Back from it left the app where the lap was the first page (SRV-101). Where the analysis has one laid
  // over it that is a step too; from one to another it is the same step.
  const address = (id: string | null) => {
    const href = props.deep ? to.study(post.id, id) : to.lap(post.id, id), laid = !!(history.state as { laid?: boolean } | null)?.laid
    if (!props.deep) return void (location.hash = href)
    if (!id && laid) return history.back()
    if (id && !props.vs) history.pushState({ laid: true }, '', href)
    else history.replaceState(history.state, '', href)
    dispatchEvent(new HashChangeEvent('hashchange'))
  }
  const said_ = { post, onHidden, corners, place, went, round: loop, ask, show: pressed, bare: !wide || desk, vs: vs?.post?.id, onPlace: (f: number) => { if (!room) open(null); scrub(f); show() }, onCount: (n: number) => { tell(n); reread() }, onSent: () => { setDrawing(null); reread() }, drawing, ...(film ? { onDraw: draw, onDrawn: (x: Drawing) => { showDrawn(x); goTo(x.at) } } : {}) }, comments = <Later load={thread} with={said_} />, shut = () => { open(null); setAsk(null) }
  const count = told ?? said.data?.total ?? post.commentCount

  // What it was driven with is held to the lap laid over it, else to my best of its class here.
  const near = isMine ? undefined : mine.find((r) => r.post!.vehicleClass === post.vehicleClass) ?? mine[0], beside = vs?.post ?? near?.post

  const sample = !import.meta.env.VITE_ONLINE && !isMine && !post.source && !post.demo, driver = (
    <div class="lp-driver">
      <a href={to.user(post.author.handle)}><Avatar user={post.author} size={44} /><span><b>{name}</b>{/* On a phone the name is enough, and leads to the rest (SRV-101). */}{wide ? <span class="note"><Handle of={post} />{sample ? ' · Sample' : ''}</span> : null}{/* "2 min" was taken for when it was driven (SRV-101) */}<time class="note" dateTime={new Date(post.createdAt).toISOString()} title={day(post.createdAt)}>{wide ? '' : post.author.byFile ? 'From a file · ' : sample ? 'Sample · ' : ''}{drivenOr(post)}<Edited at={post.editedAt} /></time></span></a>
      {whole?.who ? <Follow lap profile={whole.who} set={(w) => page.set((was) => ({ ...was, who: w }))} /> : null}
    </div>
  )
  const first = said.data?.items.find((c) => !c.replyTo)
  const learn = isMine ? 'Notes by corner' : 'Learn this lap'
  /** What a wide page has in its row of chips. */
  const rows = wide ? null : (
    <>
      <SheetRow icon={<Icon name="steering-wheel" size={22} />} title={learn} href={to.learn(post.id, pick.picked?.id)} />
      {/* Beside the heart it was the second thing to say one likes it: seen by ten of ten, pressed by none (SRV-101). */}
      <SheetRow icon={<Icon name="smiley" size={22} />} title={reacting ? 'Put the reactions away' : 'React at a place on the lap'} onClick={() => { open(null); setReacting(!reacting); if (!reacting) queueMicrotask(() => document.querySelector<HTMLElement>('#lp-react button')?.focus()) }} />
      {beat ? <GoalRows key={post.id + post.vehicleClass} post={post} /> : null}
      {post.session ? <SheetRow icon={<Icon name="images" size={22} />} title={`${plural(post.session.laps.length, 'lap')} that day`} href={to.session(post.id)} /> : null}
    </>
  )
  const about = <About post={post} beside={beside} counts={d.counts} first={d.first} />
  /** The line stands beside the film; of a lap without one the picture is the line already. */
  const mapped = desk && (!!post.media || !!vs)
  const moderate = () => { open(null); void import('./Moderate').then((m) => m.openModeration(dots.current!, { user: post.author, post }, onHidden), (e) => toast(failed(e), { bad: true })) }
  const laps_ = desk && !vs && both_ && !alone ? both_.answer : answer
  const traces = laps_ && { answer: laps_, names: [isMine ? 'This lap' : name, laps_ === answer ? vsName ?? undefined : both_!.by] as const, cursor, onAt: scrub, playing, onToggle: toggle, window: window_, onWindow: setWindow, pins }
  /** What may be laid over it. In a computer's window that lap is there already, and any other is behind "Compare". */
  const laid = desk ? <>{both_ && !vs ? <Chip on={!alone} onClick={() => only(!alone)}>{both_.by === 'you' ? 'Your lap' : `${both_.record ? 'Record, ' : ''}${both_.by}`}</Chip> : null}<span class="lp-keys"><kbd>⇧↓</kbd><kbd>⇧↑</kbd> next corner, back<i> <kbd>Space</kbd> play</i></span></> : (
    <>
      <Chip on={!vs} onClick={() => address(null)}>This lap</Chip>
      {record && record.id !== post.id ? <Chip on={vs?.id === record.id} onClick={() => address(record.id)}>Record {lapTime(record.lapTimeS)}</Chip> : null}
      {own[0] && !(isMine && own[0].id === record?.id) ? <Chip on={vs?.id === own[0].id} onClick={() => address(own[0]!.id)}>My {isMine ? 'next ' : ''}best {lapTime(own[0].lapTimeS)}</Chip> : null}
      {vs && vs.id !== record?.id && vs.id !== own[0]?.id ? <Chip on>{vsName} {lapTime(vs.lapTimeS)}</Chip> : null}
      {own.length > 1 ? <Chip icon="caret-down" onClick={() => open('laps')}>My laps</Chip> : null}
      {vs?.post && !post.demo ? <Chip icon="chart-line" href={composeHref(post.lapTimeS < vs.lapTimeS ? { a: vs.id, b: post.id } : { a: post.id, b: vs.id })}>Post comparison</Chip> : null}
    </>
  )
  /** Once the lap to hold it against is there or is not to come: one line became two under who had begun to read it. */
  const ready = !!traces && rest && !(desk && !vs && !held.data && !held.error && !wait)
  const unsure = vs?.open && !rec.sure ? <p class="k-meta">Whether the open recording is from this track hasn't been checked.</p> : null
  const cornered = answer && rest && !wait ? <Driven post={post} got={held} narrow={desk} looping={loop?.n ?? null} now={at} onLoop={loopOn} onComment={(c) => commentAt(c.enter, c.exit)} /> : null
  // The focus goes with the fold: the button that was pressed is no longer there.
  const turn = (on: boolean) => { unfold(on); queueMicrotask(() => fold.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus({ preventScroll: on })) }
  /** What stands under the window of a computer; elsewhere it goes on under the picture. */
  const more = (
    <>
        {/* Folded it still hears the key C. */}
        <div class="lp-more" id="lp-react" hidden={!wide && !reacting}><ReactionBar post={post} place={place} corners={corners} onComment={commentAt} />
        {wide ? <div class="k-chips lp-chips">
          <Chip icon="steering-wheel" href={to.learn(post.id, pick.picked?.id)}>{learn}</Chip>
          {beat ? <GoalButton key={post.id + post.vehicleClass} post={post} /> : null}
          {post.session ? <Chip icon="images" href={to.session(post.id)}>{plural(post.session.laps.length, 'lap')} that day</Chip> : null}
          {import.meta.env.VITE_ONLINE && d.me && !isMine && !post.source && !post.demo && !post.commentsFor ? <Chip icon="eye" href={to.review(`lap:${post.id}`)}>Review this lap</Chip> : null}
          {!isMine && post.source ? <Remove post={post} /> : null}
        </div> : null}</div>
        {wide ? null : <div class="lp-phone"><About post={post} beside={beside} counts={d.counts} first={d.first}>
            {held.error || (held.data && !held.data.by) || (answer && !corners.length) ? null : held.data ? <button type="button" class="lp-sum" onClick={toCorners}><span>{shortSaid(held.data.answer, (held.data.by!.id === record?.id ? held.data.by!.name : whomOf(held.data.by!)), post.lapTimeS, held.data.by!.lapTimeS, held.data.by!.id !== record?.id)} <em>Each corner</em></span></button> : <div class="lp-sum" aria-hidden="true"><Skeleton h={38} /></div>}
          </About>
          <button type="button" class="lp-said" onClick={() => open('comments')}>{first ? <><Avatar user={first.author} size={24} /><span><b>{first.author.name}</b> {first.text}</span></> : 'Add a comment'}</button></div>}

        {d.me && rest && !post.demo && !post.source ? <Later quiet load={aDay} with={{ lap: post.id }} /> : null}
        {/* Its curve is folded on a phone, and with it was all that said that the lap did not load: the corners were left out without a word (SRV-94). */}
        {!desk && (cornered || (fell.current && !full)) ? <Section id="corners" title="Corner by corner">{cornered ?? (tele.error ? <Failed line={tele.error} retry={() => { tele.retry(); if (held.error) held.retry() }} /> : <Skeleton h={360} radius="var(--r-m)" />)}</Section> : null}
        {desk ? answer?.laps[0]!.lap.g ? <Section title="The g circle"><GCircle answer={answer} cursor={cursor} /></Section> : null : <div ref={fold} class="lp-fold"><Section id="telemetry" title="Telemetry" end={unfolded && !wide && !props.deep && !props.vs ? <button type="button" class="k-btn small" aria-expanded onClick={() => turn(false)}>Show less</button> : undefined}>
          {full ? <>
          <div class="k-chips lp-beside" role="group" aria-label="Laid over it">
            {laid}
          </div>
          {unsure}
          {tele.error ? <Failed line={tele.error} retry={tele.retry} /> : traces && rest ? <LapTraces {...traces} deep={props.deep} /> : <Skeleton h={360} radius="var(--r-m)" />}
          </> : <LapPeek trace={post.trace} cursor={cursor} onOpen={() => turn(true)} />}
        </Section></div>}
        {isMine && board.data && !board.data.rows.some((e) => e.post.author.id !== post.author.id) ? <Section title="Compare it with"><Later quiet load={choices} with={{ of: post.id }} /></Section> : null}
        {post.demo || !rest ? null : <Later quiet load={analyses} with={{ lapId: post.id, title: 'Comparisons with this lap' }} />}
        {board.data && rest ? <LapMore post={post} board={board.data.rows} total={board.data.total} me={d.me} isMine={isMine} /> : null}
    </>
  )
  return (
    <article ref={root} class={`lp ${beside_ ? 'talked' : ''} ${desk ? 'desk' : ''} ${mapped ? 'mapped' : ''}`}>
      {title}
      <div class="lp-main">
        {stage(isMine, ranks)}
        {mapped ? <div class="lp-map">{ready ? <LapMap {...traces!} desk /> : null}</div> : null}
        <div class="lp-places"><PlaceStrip post={post} corners={corners} onPick={(f, c) => { openAt(c); scrub(f) }} /></div>
        {wide ? null : driver}
        <div class="lp-acts">
          <CompareButton post={{ ...post, mine: isMine }} label={isMine || mine[0] ? undefined : 'Compare'} own={isMine ? null : mine[0]?.id} look="primary" class="lp-go" />
          <div>
            <button type="button" class="lp-act like" aria-pressed={post.likedByMe} aria-label={`Like, ${plural(post.likeCount, 'like')}`} onClick={() => marks.like(!post.likedByMe)}><Icon name="heart" fill={post.likedByMe} /><span>{post.likeCount}</span></button>
            <button type="button" class="lp-act" aria-label={plural(count, 'comment')} onClick={() => (wide ? commentAt(cursor.at) : open('comments'))}><Icon name="chat-circle" /><span>{count}</span></button>
            <button type="button" class="lp-act" aria-label="Send" onClick={(e) => void openSend({ kind: 'lap', postId: post.id }, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
            <button type="button" class="lp-act" aria-label="Save" aria-pressed={!!post.savedByMe} onClick={marks.save}><Icon name="bookmark-simple" fill={!!post.savedByMe} /></button>
            {wide && !isMine ? <More about={{ user: post.author, post }} onHidden={onHidden} /> : <button ref={dots} type="button" class="lp-act" aria-label="More" aria-haspopup="dialog" onClick={() => open(isMine ? 'own' : 'more')}><Icon name="dots-three" /></button>}
          </div>
        </div>
        {desk ? <div class="lp-curve" id="telemetry"><h2 class="soc-sr">Telemetry</h2>{unsure}{tele.error ? <Failed line={tele.error} retry={tele.retry} /> : ready ? <LapTraces {...traces!} desk={laid} /> : <Skeleton class="lt-plot" radius="var(--r-m)" />}</div> : null}
        {desk ? null : more}
      </div>
      {desk ? <aside class="lp-side">{driver}{tall ? about : null}
        <Segmented label="Of this lap" look="tabs" options={[{ value: 'corners', label: 'Corners' }, { value: 'talk', label: count ? plural(count, 'comment') : 'Comments' }]} value={talks ? 'talk' : 'corners'} onChange={(v) => talkOf(v === 'talk')} />
        <section class="lp-tab" id="corners" aria-label="Corner by corner" hidden={talks}><h2 class="soc-sr">Corner by corner</h2>{tele.error ? <Failed line={tele.error} retry={tele.retry} /> : cornered ?? <Skeleton h={360} radius="var(--r-m)" />}</section>
        <section class="lp-tab" aria-label="Comments" hidden={!talks}>{tall ? null : about}{comments}</section>
      </aside> : wide ? <aside class="lp-side">{driver}{about}{comments}</aside> : null}
      {desk ? <div class="lp-main lp-rest">{more}</div> : null}

      {beside_ ? <Later quiet key="talk" load={talk_} with={{ ...said_, open: true, onClose: shut }} /> : null}
      <Sheet open={sheet === 'comments' && !wide && !room} title={plural(count, 'comment')} tall={0.72} onClose={shut} class="lp-sheet">{comments}</Sheet>
      <Sheet open={sheet === 'own'} title="Your lap" onClose={() => open(null)} class="lp-own soc">{rows}<Later load={menu} with={{ post, onChange: again, vs: vs?.post && mayShow(vs.post, post.author.id) ? vs.post : undefined }} /></Sheet>
      <Sheet open={sheet === 'more' && !wide} title="More" onClose={() => open(null)} class="lp-own soc">
        {rows}{post.source ? <Remove row post={post} /> : null}
        {import.meta.env.VITE_ONLINE && d.me && !post.source && !post.demo && !post.commentsFor ? <SheetRow icon={<Icon name="eye" size={22} />} title="Review this lap" line={`Only ${post.author.name} reads it`} href={to.review(`lap:${post.id}`)} /> : null}
        <SheetRow icon={<Icon name="eye-slash" size={22} />} title="Mute, block or report" onClick={moderate} />
      </Sheet>
      <Sheet open={sheet === 'laps'} title="My laps here" onClose={() => open(null)}>
        {own.map((l) => <SheetRow key={l.id} icon={<Icon name={l.open ? 'folder-open' : 'clock'} size={20} />} title={lapTime(l.lapTimeS)} line={l.open ? `${l.label}, open recording` : l.label} on={vs?.id === l.id} onClick={() => { open(null); address(l.id) }} />)}
      </Sheet>
    </article>
  )
}

function About(props: { post: LapPost; beside?: LapPost; counts: Parameters<typeof Counts>[0]['in']; first: boolean; /** Right under the driver's own words. */ children?: ComponentChildren }) {
  const { post } = props
  return (
    <div class="lp-about">
      {post.caption ? <p><Words text={post.caption} mentions={post.mentions} /></p> : null}
      {props.children}
      {props.first || post.demo || post.source || post.trace.logger || post.visibility !== 'public' ? <div class="lp-tags">
        {props.first && !post.alone ? <span class="k-chip tag">Quickest of any class here</span> : null}{post.demo ? <span class="k-chip tag" title="Made up, driven by nobody">Demo</span> : null}<FromFile post={post} /><OfLogger post={post} />
        {post.visibility === 'public' || post.source ? null : <span class="k-chip tag"><Icon name="lock-simple" size={14} />{post.visibility === 'private' ? 'Only me' : 'Followers'}</span>}</div> : null}
      <SetupLine post={post} beside={props.beside} />
      <Counts in={props.counts} />
    </div>
  )
}
