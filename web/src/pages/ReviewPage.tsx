// One request for a review (WEB-220): the two laps, and beside them what is written: by whoever reviews, or for the driver who asked.
import { lapLevel, ownLevel } from '../compare/level'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { soon } from '../kit/soon'
import { toast } from '../kit/toast'
import { openSend } from '../community/send'
import { REVIEWS, closeReview, reviewRequest } from '../community/api/reviews'
import { whoReads } from '../community/reader'
import type { Review, ReviewRequest } from '../community/types'
import { api } from '../social/api'
import { useLive } from '../community/use'
import { useMatch } from '../watch/use'
import type { Span } from '../compare/types'
import type { Pin } from '../compare/ComparePlayer'
import type { LapPost } from '../social/contracts'
import { NotHere } from '../social/NotHere'
import { whoSaid } from '../social/quicker'
import { to } from '../social/routes'
import { Heading, Later, lineOf } from '../social/ui'
import { ago, full } from '../messages/when'
import { Choose, First, More } from '../reviews/Answer'
import type { Draft } from '../reviews/drafts'
import { ADVICE, named } from '../reviews/facts'
import { Stage, type StageHandle } from '../reviews/Stage'
import { reducedMotion } from '../kit/theme'
import { readAsked } from '../reviews/mine'
import { bareOf, cornerAt, myBest, useLaps } from '../reviews/useLaps'
import '../reviews/reviews.css'
import type { PageProps } from './index'

/** For whoever writes one, and for a lap that came after: most who open a review do neither. */
const sheet = soon(() => import('../kit/Sheet')), write = () => import('../reviews/Workspace'), next = () => import('../reviews/After'), way = () => import('../reviews/Before'), dueNext = () => import('../drivers/DueLine')

/** `#/review/lap:<id>`: a review of a lap whose driver did not ask (SRV-97.21). Nothing is kept of it before it is sent. */
const OF = 'lap:'
async function unasked(id: string): Promise<ReviewRequest> {
  const lap = await api.post(id.slice(OF.length))
  if (lap.mine) throw new Error('That is your own lap.')
  // Asked for after all, or written already: that one is meant, and no second beside it.
  const had = (await readAsked()).filter((q) => q.lap.id === lap.id && !(q.offered && q.reviews.some((v) => v.id.includes(ADVICE)))) /* a comment that was kept is no whole one */, one = had.find((q) => q.offered) ?? had.find((q) => q.state !== 'closed')
  if (one) return one
  if (lap.commentsFor) throw new Error("This driver doesn't take reviews from everyone.")
  return { id, lap, ask: '', corners: [], to: {}, at: lap.createdAt, state: 'open', reviews: [], offered: true }
}
/** The column hangs over the foot of the window, so what gets the focus by Tab takes a scroll of it and one of the page; Chrome now and then left it 40 px too low, out of sight (three of 48), also when asked again (`scrollIntoView`, one of 90). So the
 *  page goes on by what is missing, once it has scrolled and once more. */
const inSight = ({ target: e }: { target: EventTarget | null }): void => { const look = (more: number): number => requestAnimationFrame(() => { const x = e as HTMLElement, r = x.getBoundingClientRect(), by = r.bottom > innerHeight ? r.bottom - innerHeight + 8 : r.top < 0 ? r.top - 8 : 0; if (x !== document.activeElement || !x.matches(':focus-visible') || r.height > innerHeight / 2) return; if (by) scrollBy({ top: by, behavior: 'instant' }); if (more) look(more - 1) }); look(2) }
export default function ReviewPage({ args, q: after }: PageProps) {
  const id = args[0]!, live = useLive(async () => { const [q, r] = await Promise.all([id.startsWith(OF) ? unasked(id) : reviewRequest(id).catch((e) => { if ((e as { code?: string }).code === 'not-found') return null; throw e }), whoReads()]); return { q, me: r.id } }, [id], [...REVIEWS, 'reactions'])
  if (live.error) return <NotHere title={live.error} label="All reviews" href={to.reviews()} />
  // What was there and is not any more goes from the page: a review nobody asked for goes with its request, and its words stood on.
  if (live.data && !live.data.q) return <NotHere title="That request isn't here any more." label="All reviews" href={to.reviews()} />
  return live.data?.q ? <One key={id} q={live.data.q} me={live.data.me} note={new URLSearchParams(after).get('n')} /> : <div class="k-page rv" aria-busy="true"><Skeleton w="40%" h={28} /><div class="rv-grid"><Skeleton ratio="16 / 9" radius={18} /><Skeleton h={420} radius={18} /></div></div>
}

const called = (p: LapPost): string => (p.mine ? 'you' : p.author.name)
function One(props: { q: ReviewRequest; me: string; /** One came for that note (SRV-104.32): pressed in Compare on C5, the page opened at "C6. Work on this first". */ note: string | null }) {
  // Asked without a lap to hold it against, nothing said where the time goes, and an answer was a guess (SRV-101): it stands beside one's own then.
  const { q, me } = props, own = q.reviews.some((v) => v.by.id === me), may = !q.mine && q.state !== 'closed' && !own, [right, put_] = useState<Review | null>(null)
  const [beside, put] = useState<string | null | undefined>(q.vs?.id ?? (may || own ? undefined : null))   // and once it is answered: with that lap gone, what had been sent looked like another thing
  useEffect(() => { if (beside === undefined) void myBest(q.lap).then((p) => put(p?.id ?? null), () => put(null)) }, [])
  const { laps, error } = useLaps(q.lap.id, beside), vs = q.vs ?? laps?.vs
  const [mode, go] = useState<'write' | 'read'>(may && !q.reviews.length ? 'write' : 'read'), [lit, light] = useState<number | null>(null), [auto, itself] = useState(true) /* the lit corner is only where the page began: nobody chose it (SRV-97.10) */, [window_, zoom] = useState<Span>([0, 1]), [draft, setDraft] = useState<Draft | null>(null), stage = useRef<StageHandle>(null)
  // The newest is what one comes for, or one's own; the others are a press away.
  const answers = [...q.reviews].reverse(), asked = answers.flatMap((v) => v.notes).find((n) => n.id === props.note), [picked, pick] = useState<string | null>(() => answers.find((v) => v.notes.some((n) => n === asked))?.id ?? null), open = answers.find((v) => v.id === picked) ?? answers.find((v) => v.by.id === me) ?? answers[0]
  // It stays the one that is read, whatever comes meanwhile; the films go along when it is another.
  useEffect(() => { if (open && picked !== open.id) pick(open.id); if (laps && open && !writing && lit !== null) show(open.first) }, [open?.id])
  // The only answer taken back: there is one to write again.
  const had = useRef(q.reviews.length)
  useEffect(() => { if (had.current && !q.reviews.length && may) { go('write'); itself(true) } had.current = q.reviews.length }, [q.reviews.length])
  const [off, setOff] = useState('')   // the note between corners that was pressed
  const phone = useMatch('(max-width: 1100px)'), films = useRef<HTMLDivElement>(null), opens = useRef(false)
  // With the laps, not after them.
  useEffect(() => { if (may) void write().catch(() => {}) }, [may])
  const show = (n: number | null) => { light(n); itself(false); const p = laps?.answer.parts.find((x) => x.corner === n); zoom(p ? [Math.max(0, p.from - 0.03), Math.min(1, p.to + 0.03)] : [0, 1]) }
  // It begins at the corner that was asked about, else where most of the time is.
  useEffect(() => { if (laps && asked && !writing) { const f = asked.atM / laps.lengthM, c = cornerAt(laps, f); if (c) show(c.n); play(c ? { corner: c.n } : { f, id: asked.id }, true) } else if (laps && lit === null) (writing || !open ? light : show)((writing ? null : open?.first) ?? q.corners[0] ?? named(q.ask, laps.rows) ?? [...laps.rows].sort((a, b) => b.dMs - a.dMs)[0]?.n ?? null) }, [laps])
  // Sent: the focus was on the driver's picture, and that it went stood above it.
  const went = useRef<HTMLParagraphElement>(null), sent_ = useRef(false)
  useLayoutEffect(() => { if (sent_.current && went.current) { sent_.current = false; went.current.focus() } })
  const writing = (may && mode === 'write') || !!right, pins: Pin[] = !laps ? [] : (writing ? (draft?.notes ?? []).map((n) => ({ id: n.key, atM: n.atM, text: n.text })) : open?.notes ?? []).map((n) => ({ id: 'id' in n ? n.id : '', at: n.atM / laps.lengthM, label: n.text, kind: 'comment' as const }))
  /** A note is played where it can be seen: on a phone it ran far above, and what one read stood still. */
  const play = (at: { corner: number } | { f: number; id: string }, came = false) => { if ('corner' in at) stage.current?.play(at.corner); else { light(null); zoom([0, 1]); setOff(at.id); requestAnimationFrame(() => stage.current?.seek(at.f)) } if (phone && came) requestAnimationFrame(() => requestAnimationFrame(() => films.current?.querySelector('.rv-says')?.scrollIntoView({ block: 'end' }))) /* who came for the words sees them, and the film over them */; else if (phone) films.current?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }) }
  const with_ = open ? { q, v: open, laps: laps ?? bareOf(q.lap), late: !laps && !error, lit, onPlay: play, own: open.by.id === me, onChange: error ? undefined : () => { put_(open); show(open.first) } } : null, near = with_ && laps && !writing ? open!.notes.filter((n) => (lit === null ? n.id === off : cornerAt(laps!, n.atM / laps!.lengthM)?.n === lit)) : [], here = near.find((n) => n.id === props.note) ?? near.find((n) => n.kind === 'try') ?? near[0]
  const whom = [...(q.to.users ?? []).map((u) => u.name), ...(q.to.club ? [q.to.club.name] : []), ...(q.to.anyone ? ['anyone'] : [])].join(', ')
  const head = <>
    {own && import.meta.env.VITE_ONLINE ? <p class="k-meta rv-went" ref={went} tabIndex={-1}><Icon name="check" size={16} />Sent to {q.lap.author.name}. {q.offered ? 'Nobody else reads it.' : q.to.users?.some((u) => u.id === me) ? 'It stands in your messages with them.' : 'New reviews show in their Activity.'}</p> : null}
    {own && import.meta.env.VITE_ONLINE && Date.now() - (q.reviews.find((v) => v.by.id === me)?.at ?? 0) < 36e5 ? <Later load={dueNext} with={{ after: q.lap.author.id }} quiet /> : null}
    {!q.mine && may ? <Later load={way} with={{ q, me }} hold={<Skeleton h="4.5rem" radius={18} />} /> : null}
    {q.reviews.length ? <div class="rv-since" data-held={(!!q.after && !error) || undefined}><Later load={next} with={{ q }} quiet /></div> : null}
    {answers.length > 1 ? <Choose all={answers} on={open!.id} pick={pick} /> : null}
    {with_ ? <First key={open!.id} {...with_} /> : null}
  </>, tabs = may && q.reviews.length ? <Segmented label="What is beside the laps" value={mode} onChange={(m) => { go(m); itself(true) /* the corner that is lit is another's, who answered */ }} options={[{ value: 'read', label: q.reviews.length > 1 ? `${q.reviews.length} reviews` : '1 review' }, { value: 'write', label: 'Write yours' }]} /> : null
  return (
    <div class="k-page rv">
      <header class="k-top rv-top">
        <a class="k-icon-btn" href={to.reviews()} aria-label="All reviews"><Icon name="arrow-left" /></a>
        <a href={to.user(q.lap.author.handle)} class="rv-face" aria-label={q.lap.author.name}><Avatar user={q.lap.author} size={48} /></a>
        <div class="rv-ask"><Heading title={q.ask || (q.mine ? `${open?.by.name ?? 'Somebody'} reviewed your lap` : `Your review of ${q.lap.author.name}’s lap`)} class="k-title" /><p class="k-meta">{q.offered ? (q.mine ? 'For you alone' : `Only ${q.lap.author.name} reads it`) /* "Not asked for" stood over every review of one who had asked each time, in the words of the post (SRV-97.24) */ : q.mine ? (q.to.anyone ? 'Any driver can answer' /* "You asked anyone · Junior": only those? */ : `You asked ${whom || 'nobody'}`) : q.lap.author.name}{q.corners.length ? ` · ${q.corners.map((n) => `C${n}`).join(', ')}` : '' /* which it is about: only the first of them was lit on the map, and who had asked could not make sure (SRV-104.35) */}{q.sample ? ' · Sample' : ''} · <a href={to.track(q.lap.track.id)}>{q.lap.track.name}</a> · {q.lap.vehicleClass} · {q.lap.conditions} · <time title={full(q.at)}>{ago(q.at).replace(' ', '\u00a0')}</time></p></div>
        <div class="rv-times"><span class="a"><i /> <LapTime s={q.lap.lapTimeS} size="m" /></span>{vs ? <><span class="b"><i />{q.vs ? null : <span class="k-meta">You</span>}<LapTime s={vs.lapTimeS} size="m" /></span><p class="rv-who">{whoSaid(...(q.lap.author.id === vs.author.id ? [q.mine ? 'your lap' : 'this lap', 'the other one'] as const : [called(q.lap), called(vs)] as const), q.lap.lapTimeS - vs.lapTimeS, q.lap.author.id === vs.author.id ? ownLevel(q.lap, vs) : lapLevel(q.lap, vs))}.</p></> : null}</div>
        {/* One button sends here, and that is the review: a plane at the top was taken for it (SRV-97.7). */}
        <button type="button" class="k-icon-btn" aria-label="More" {...sheet.near} onClick={(e) => {
          const b = e.currentTarget
          if (opens.current) return   // pressed again while it is on its way: one opens, and none over another page
          opens.current = true
          sheet().then((m) => { if (b.isConnected) void menu(m, q, b) }, () => toast("That didn't load. Try again.", { bad: true })).finally(() => { opens.current = false })
        }}><Icon name="dots-three" /></button>
      </header>
      <div class="rv-grid">
        {/* Who reads wants the words, then the corner, then the film of it: five of five pupils looked for them under map and curves (SRV-97.8). */}
        {phone && (tabs || with_ || q.after) ? <div key="head" class="rv-head">{tabs}{writing ? null : head}</div> : null}
        <div key="films" class="rv-stage" ref={films}>{error ? <Empty title={error} icon="warning-circle" /> : laps ? <Stage laps={laps} window={window_} lit={lit} pins={pins} fold={phone && !writing && !!open} says={phone && here ? <p class="rv-says"><b>{lit === null ? `${Math.round(here.atM)} m` : `C${lit}`}</b> {here.text}</p> : null} onCorner={show} onAt={() => {}} onWindow={(w) => { zoom(w); const r = laps.rows.find((x) => Math.abs(x.enter - w[0]) < 1e-4 && Math.abs(x.exit - w[1]) < 1e-4); if (r) { light(r.n); itself(false) } }} handle={stage} /> : <Skeleton ratio="16 / 9" radius={18} />}</div>
        <aside key="side" class="rv-side" onFocusIn={inSight}>
          {/* One tree before the laps and after them: as two, the words were drawn anew in another place as these came, and what was under a finger or had the focus was gone (SRV-104). */}
          {phone ? null : tabs}
          {/* Under the films on a phone: over them it pushed them out of sight, and away from under a finger as it came. */}
          {writing && laps ? <Later load={way} with={{ q, me }} hold={<Skeleton h="4.5rem" radius={18} />} /> : null}
          {phone || writing ? null : head}
          {writing || !with_ ? null : <More {...with_} /> /* where the laps cannot be read at all the words are what there is */}
          {!laps ? (error ? null : <Skeleton h={420} radius={18} />) : writing ? <Later key={right?.id ?? 'new'} load={write} with={{ q, laps, lit, stage, ...(right ? { was: right, onLeave: () => { put_(null); show(open?.first ?? null) } } : {}), chosen: !auto, onLit: (n: number | null, by = false) => { light(n); itself(by) }, onDraft: setDraft, onSent: (sent?: ReviewRequest) => { if (sent && q.id.startsWith(OF)) return location.replace(to.review(sent.id)); sent_.current = !right; for (const k of ['keydown', 'pointerdown']) addEventListener(k, () => { sent_.current = false }, { once: true, capture: true }) /* gone on to something else meanwhile */; put_(null); go('read'); pick(null); show(null) } }} hold={<Skeleton h={420} radius={18} />} /> : with_ ? null : <div class="rv-wait"><span class="rv-pulse" aria-hidden="true"><Icon name="eye" size={28} /></span><p class="k-head">{q.state === 'closed' ? 'Closed without an answer' : 'Waiting for a review'}</p><p class="k-meta">{q.state === 'closed' ? null : 'It shows here and in Activity.'}</p></div>}
        </aside>
      </div>
    </div>
  )
}
function menu({ SheetRow, openSheet }: typeof import('../kit/Sheet'), q: ReviewRequest, from: HTMLElement): Promise<void> {
  return openSheet({ title: q.offered ? 'This review' : q.mine ? 'Your request' : `${q.lap.author.name}’s request` }, (close) => <>
    {q.offered ? null : <SheetRow icon={<Icon name="paper-plane-tilt" />} title="Send this request to somebody" line="The question and the laps" onClick={() => { close(); void openSend({ kind: 'review', id: q.id }, from) }} />}
    <SheetRow icon={<Icon name="path" />} title="Open the lap" href={to.lap(q.lap.id)} />
    {q.vs ? <SheetRow icon={<Icon name="square-split-horizontal" />} title="Open in Compare" href={to.compare(q.vs.id, q.lap.id)} /> : null}
    {q.mine && !q.offered && q.state !== 'closed' ? <SheetRow icon={<Icon name="x" />} title="Close the request" line="No more reviews; those written stay" onClick={() => { close(); void closeReview(q.id).then(() => toast('Closed'), (e) => toast(lineOf(e), { bad: true })) }} /> : null}
  </>)
}
