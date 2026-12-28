// A published comparison (WEB-222): the story its author tells over two videos and the map, then the figures, the answers and the talk.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { compareHref } from '../community/attach'
import { openSend } from '../community/send'
import { ANALYSES, analysis, answerWith, answersTo, likeAnalysis, removeAnalysis } from '../community/api/analyses'
import { useLive } from '../community/use'
import type { Analysis } from '../community/types'
import { Avatar } from '../kit/Avatar'
import { Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { Later } from '../social/ui'
import { soundOf } from '../talk/keep'
import { NotHere } from '../social/NotHere'
import { Failed, WHO, day, failed, lineOf, plural } from '../social/ui'
import { and, friendsIn } from '../friends/names'
import { GoesBy } from '../compare/GoesBy'
import { lapLevel } from '../compare/level'
import { nameOf } from '../compare/names'
import { againstOf, composeHref, editHref } from './compose'
import { ago, inOrder } from './model'
import { CornerTable, Drivers } from './parts'
import { Seat } from './seat'
import { SAVES, isSaved, saveAnalysis } from './saved'
import { Story, type StoryHands } from './Story'
import { lookAt, notesAt, placesOf, turned } from './turned'
import { usePair } from './usePair'
import './composer.css'
import './read.css'

export default function Read(props: { id: string }) {
  const got = useLive(() => analysis(props.id), [props.id], ANALYSES), x = got.data
  useEffect(() => { if (x) document.title = `${x.title} — Pacer` }, [x?.title])
  if (got.error) return <NotHere title={got.error} label="All comparisons" href="#/analysis" />
  return x ? <Seat.Provider value={x.seat ?? 1}><Post x={x} set={got.set} /></Seat.Provider> : <Waiting />
}
/** Under everything else: what readers say of it comes after it. */
const said = () => import('./Talk').then((m) => ({ default: m.Talk }))
/** On a phone, for whoever is meant by it. */
const short = () => import('./Short')
const replay = () => import('../talk/Shown'), below = () => import('./Answers')
const phone = (): boolean => matchMedia('(max-width: 767px)').matches
const Waiting = () => <div class="an-page an-read" aria-busy="true"><Skeleton h={32} w="60%" /><Skeleton h={44} w="50%" /><Skeleton ratio="16 / 9" radius={18} /></div>

function Post(props: { x: Analysis; set: (x: Analysis) => void }) {
  const kept = props.x, x = useMemo(() => turned(kept), [kept]), { pair, error, retry } = usePair(x.a.id, x.b.id, undefined, x.id), places = useMemo(() => (pair ? placesOf(kept, pair.cmp) : null), [pair, kept.id]), hands = useRef<StoryHands | null>(null), stage = useRef<HTMLDivElement>(null)
  const notes = useNotes(useMemo(() => (pair ? notesAt(kept, pair.cmp) : x.notes), [pair, x.notes])), saved = useLive(() => isSaved(x.id), [x.id], [SAVES]), answers = useLive(() => answersTo(x.id), [x.id], ANALYSES), from = useLive(async () => (x.answers ? analysis(x.answers).catch(() => null) : null), [x.answers], ANALYSES)
  // Of laps out of files: whoever drove them is who it is for (WEB-287).
  const names = [nameOf(x.b), nameOf(x.a)] as const, all = [x.a, x.b], whom = friendsIn(all).length ? and([...new Set(all.filter((p) => p.author.id !== x.author.id).map((p) => (p.mine ? 'you' : p.author.name)))]) : ''
  const seen = () => { const el = stage.current, top = el?.getBoundingClientRect().top ?? 0; if (top < 0 || top > innerHeight / 3) el!.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }   // from its top: of what is taller than a phone the nearest edge showed half of one film
  // The talk first, where there is one; what is under it leads to the player that anybody may drive.
  const key = JSON.stringify(x.talk ?? null), talk = useMemo(() => x.talk, [key]), [how, show] = useState<'talk' | 'self'>('talk'), talks = !!talk && how === 'talk', next = useRef<[f: number, to?: number] | null>(null)
  useEffect(() => { if (!talks && next.current !== null) { hands.current?.go(...next.current); next.current = null } }, [talks])
  const go = (f: number, to?: number) => { if (talks) { next.current = [f, to]; show('self') } else hands.current?.go(f, to); seen() }
  const like = async () => {
    const on = !x.likedByMe
    props.set({ ...kept, likedByMe: on, likeCount: x.likeCount + (on ? 1 : -1) })
    try { await likeAnalysis(x.id, on) } catch (e) { props.set(kept); toast(failed(e), { bad: true }) }
  }
  const save = async () => { const on = !saved.data; saved.set(on); try { await saveAnalysis(x.id, on); toast(on ? 'Saved' : 'Not saved any more', on ? { action: { label: 'See all', run: () => { location.hash = '#/analysis' } } } : {}) } catch (e) { saved.set(!on); toast(failed(e), { bad: true }) } }
  const answer = async () => {
    try {
      const mine = await answerWith(x.id), start = (a: string) => { location.hash = composeHref({ a, b: againstOf(x).id, answers: x.id }) }
      if (mine.length === 1) return start(mine[0]!.id)
      if (!mine.length) return void toast(`Post a lap at ${x.b.track.name} first.`, { action: { label: 'My laps', run: () => { location.hash = '#/library' } } })
      void openSheet({ title: 'Answer with' }, (close) => <>{mine.slice(0, 12).map((p) => <SheetRow key={p.id} icon={<Icon name="flag-checkered" />} title={lapTime(p.lapTimeS)} line={`${p.vehicleClass}, ${p.conditions.toLowerCase()} · ${day(p.createdAt)}`} onClick={() => { close(); start(p.id) }} />)}</>)
    } catch (e) { toast(failed(e), { bad: true }) }
  }
  const more = () => void openSheet({ title: 'This comparison' }, (close) => (
    <>
      <SheetRow icon={<Icon name="pencil-simple" />} title="Edit" onClick={() => { close(); location.hash = editHref(x.id) }} />
      <SheetRow icon={<Icon name="trash" />} title="Delete" line="Its comments go with it" onClick={() => { close(); void remove() }} />
    </>
  ))
  const remove = async () => { try { await removeAnalysis(x.id); toast('Deleted'); location.replace('#/analysis') } catch (e) { toast(lineOf(e), { bad: true }) } }
  // As its author had it, until the reader has gone somewhere here.
  const on = { a: x.a.id, b: x.b.id, more: x.more, seat: x.seat, look: pair ? lookAt(x.look, kept, pair.cmp) : x.look }, table = compareHref({ ...on, standsM: x.standsM && places ? places.in(x.standsM) : x.standsM }, x.id), openAt = () => { const f = hands.current?.place ?? 0; return f || !x.standsM ? `${compareHref(on, x.id)}&at=${f.toFixed(4)}` : table }
  const Answer = () => <button type="button" class="k-btn primary" onClick={answer}><Icon name="arrows-left-right" size={20} />Answer with my lap</button>
  const Open = () => <a class="k-btn" href={table} onClick={(e) => { e.preventDefault(); location.hash = openAt() }}><Icon name="square-split-horizontal" size={20} />Open in Compare</a>
  // Sent to whoever drove the slower of the two: on a phone the one thing to do otherwise comes first, and the maker's page once it is asked for (SRV-104). Asked for, it is there again on the way back.
  const [whole, openAll] = useState(() => !phone() || x.mine || !kept.a.mine || x.a.lapTimeS - x.b.lapTimeS < lapLevel(x.a, x.b) || !!x.talk || !!(history.state as { whole?: boolean } | null)?.whole)
  if (!whole && !error) return pair ? <Later load={short} with={{ x, pair, none: () => openAll(true), open: () => { history.replaceState({ ...(history.state as object | null), whole: true }, ''); openAll(true); scrollTo({ top: 0 }); requestAnimationFrame(() => document.querySelector<HTMLElement>('.an-title')?.focus({ preventScroll: true })) } }} hold={<Waiting />} /> : <Waiting />
  return (
    <article class="an-page an-read" data-seat={x.seat}>
      <header class="an-head">
        <div class="an-by-row">
          <a class="an-author" href={x.guest ? undefined : to.user(x.author.handle)}><Avatar user={x.author} size={44} /><span><b>{x.author.name}{x.sample ? <i class="an-sample">Sample</i> : null}</b>
            <span class="k-meta"><span title={day(x.createdAt)}>{ago(x.createdAt)}</span>{x.editedAt ? ' · edited' : ''}{whom ? ` · For ${whom}` : ''} · {x.b.track.name}{x.mine ? ` · ${WHO[x.visibility]}` : ''}</span></span></a>
          {x.mine ? <button type="button" class="k-icon-btn" aria-label="Edit or delete" aria-haspopup="dialog" onClick={more}><Icon name="dots-three" /></button>
            : import.meta.env.VITE_ONLINE && !x.guest ? <button type="button" class="k-icon-btn" aria-label="Mute, block or report" aria-haspopup="dialog" onClick={(e) => { const from = e.currentTarget; void import('../social/Moderate').then((m) => m.openModeration(from, { user: x.author, thing: { kind: 'analysis', id: x.id } }, () => {})) }}><Icon name="dots-three" /></button> : null}
        </div>
        <h1 class="an-title" tabIndex={-1}>{x.title}</h1>
        {from.data ? <a class="an-from" href={to.analysis(from.data.id)}><Icon name="arrow-left" size={18} />Answers {from.data.author.name}: {from.data.title}</a> : null}
        {/* At its very end they stood, and nothing here said so: five of five who had been answered went back and forth for it (SRV-104.25). */}
        {answers.data?.length === 1 ? <a class="an-from" href={to.analysis(answers.data[0]!.id)}><Icon name="chat-circle" size={18} />{answers.data[0]!.mine ? 'You' : answers.data[0]!.author.name} answered: {answers.data[0]!.title}</a>
          : answers.data?.length ? <button type="button" class="an-from" onClick={() => document.getElementById('an-answers')?.scrollIntoView({ block: 'center' })}><Icon name="chat-circle" size={18} />{plural(answers.data.length, 'answer')}</button> : null}
        <Drivers a={x.a} b={x.b} />
      </header>
      <div ref={stage} class="an-how">
        {talk ? <Segmented label="Show" options={[{ value: 'talk', label: 'Talk', icon: 'microphone' }, { value: 'self', label: notes.length ? 'Notes' : 'Look yourself', icon: 'square-split-horizontal' }]} value={how} onChange={show} /> : null}
        {error ? <Failed line={error} retry={retry} /> : pair && talks ? <Later key="talk" load={replay} with={{ pair, talk: talk!, sound: () => soundOf(x.id) }} /> : pair ? <Story pair={pair} notes={notes} hands={hands} hotkeys after={<div class="an-after">{x.mine ? null : <Answer />}<Open /></div>} /> : <Skeleton ratio="16 / 9" radius={18} />}
      </div>
      <div class="an-acts">
        <button type="button" class={`k-btn an-act ${x.likedByMe ? 'liked' : ''}`} aria-pressed={x.likedByMe} aria-label="Like" onClick={like}><Icon name="heart" fill={x.likedByMe} />{x.likeCount || null}</button>
        <button type="button" class="k-btn an-act" aria-label="Send" onClick={(e) => void openSend({ kind: 'analysis', id: x.id }, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
        <button type="button" class="k-btn an-act" aria-pressed={!!saved.data} aria-label="Save" onClick={save}><Icon name="bookmark-simple" fill={!!saved.data} /></button>
        <button type="button" class="k-btn an-act" aria-label="Save a clip" title="Save a clip" onClick={(e) => { const from = e.currentTarget; void import('../cards/DuoClip').then((m) => m.duoOfIds(from, x.b.id, x.a.id)).catch((err) => toast(lineOf(err), { bad: true })) }}><Icon name="film-slate" /></button>
        <span class="an-gap" />
        {x.mine ? null : <Answer />}<Open />
      </div>
      {x.text ? <p class="an-text">{x.text}</p> : null}
      <GoesBy laps={pair?.cmp.laps} />
      {pair ? <CornerTable cmp={pair.cmp} names={names} notes={notes} onGo={go} /> : null}
      {answers.data?.length ? <section class="an-list" id="an-answers" aria-label="Answers"><h2 class="k-head">{plural(answers.data.length, 'answer')}</h2><Later load={below} with={{ all: answers.data }} quiet hold={<Skeleton h={88 * answers.data.length} radius={18} />} /></section> : null}
      {pair ? <Later key="said" quiet load={said} with={{ id: x.id, cmp: pair.cmp, at: places!, alone: and(friendsIn([x.a, x.b]).map((u) => u.name)), place: () => hands.current?.place ?? 0, onGo: go }} /> : null}
    </article>
  )
}
/** The same array for as long as the notes say the same: an answer that comes again (a like, a comment) does not start the story anew. */
function useNotes(notes: Analysis['notes']): Analysis['notes'] {
  const key = JSON.stringify(notes), had = useRef({ key: '', notes }).current
  if (had.key !== key) { had.key = key; had.notes = inOrder(notes) }
  return had.notes
}
