// What everybody in a club is told, on its page (SRV-99): who made it says it, once, with a day to come to if there is one; whoever is in it reads it here and in their Activity, answers in a tap or a line,
// or wants none of it in Activity. Nobody else reads any of it (server/src/domains/groups/posts.ts).
import { useEffect, useRef, useState } from 'preact/hooks'
import { trackNames } from '../src/boards/names'
import { onward } from '../src/boards/onward'
import { Pick } from '../src/boards/Pick'
import { touch } from '../src/community/store'
import { CLUB_ANSWER_MAX, CLUB_POST_MAX, type Attach, type ClubAnswer, type ClubPost, type ClubPostDraft, type ClubPosts } from '../src/community/types'
import { useLive } from '../src/community/use'
import { resolve } from '../src/community/attach'
import { CompareCard } from '../src/community/CompareCard'
import { isoOf, over as isOver } from '../src/days/when'
import { Avatar } from '../src/kit/Avatar'
import { Chip, Skeleton } from '../src/kit/controls'
import { Icon } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import { ago } from '../src/kit/time'
import { toast } from '../src/kit/toast'
import type { ClubTop, User } from '../src/social/contracts'
import type { Said } from '../src/social/Moderate'
import { linked } from '../src/social/linked'
import { requestKey } from '../src/social/kept'
import { clubPeople } from '../src/social/lists'
import { to } from '../src/social/routes'
import { Failed, failed, plural, useAsync } from '../src/social/ui'
import { ask } from './wire'
import './told.css'

const LIST = 'club-posts', FEW = 2, LINES = 3, DAY = 864e5, AWAY = 20e3   // of the words of others: the server sends no more
const say = async <T,>(name: string, ...args: unknown[]): Promise<T> => { const r = await ask<T>(`more/clubs/${name}`, args); touch(LIST); return r }
/** With its weekday, always: that is what somebody knows a day to come by. */
const long = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), dayOf = (iso: string): string => (iso === isoOf(Date.now()) ? 'Today' : long.format(new Date(`${iso}T12:00:00`)))
const oops = (e: unknown): void => { toast(failed(e), { bad: true }) }

// ---- to say it --------------------------------------------------------------------------------------------

type Draft = { text: string; asks: boolean; on: string; at: string; trackId: string; ref?: Attach }
/** What was written and not sent is there again, whatever became of the page. */
const draftOf = (club: string) => {
  const name = `pacer.told.${club}`
  return { read: (): Partial<Draft> => { try { return JSON.parse(localStorage.getItem(name) ?? '{}') as Partial<Draft> } catch { return {} } }, keep: (d: Draft | null) => { try { if (d && begun(d)) localStorage.setItem(name, JSON.stringify(d)); else localStorage.removeItem(name) } catch { /* no storage: it is kept while the page is open */ } } }
}
const begun = (d: Partial<Draft>): boolean => !!(d.text || d.asks || d.ref)
/** The Saturday to come: most of them ask about that. */
const saturday = (): string => { const d = new Date(); return isoOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)).getTime()) }

function Say({ club, close }: { club: ClubTop; close: () => void }) {
  const kept = useRef(draftOf(club.id)).current, key = useRef(requestKey(`told-${club.id}`)).current, today = isoOf(Date.now()), others = club.members - 1
  const [d, put] = useState<Draft>(() => { const was = kept.read(); return { text: '', asks: false, at: '', trackId: club.homeTrack?.id ?? '', ...was, on: was.on && was.on >= today ? was.on : saturday() } })
  const [busy, wait] = useState(false), [error, wrong] = useState<string | null>(null), [choosing, choose] = useState(false), tracks = useAsync(async () => (d.asks ? trackNames() : null), [d.asks]), at = tracks.data?.find((t) => t.id === d.trackId)
  // As it will be seen. What is gone meanwhile is said, by the server too once it is sent; with no line everything looks so, and then it can be sent all the same.
  const shown = useAsync(async () => (d.ref ? resolve(d.ref) : null), [JSON.stringify(d.ref)]), closed = shown.data && !shown.data.gone && shown.data.laps.some((l) => l.visibility !== 'public' || l.source)
  const add = () => void import('../src/messages/AttachPicker').then((m) => m.pickAttach([])).then((ref) => { if (ref) set({ ref }) }, oops)
  const last = useRef(d), set = (more: Partial<Draft>) => { const now = last.current = { ...last.current, ...more }; put(now); kept.keep(now); wrong(null) }   // the sheet to pick from is open for a while
  const send = async (e: SubmitEvent) => {
    e.preventDefault()
    if (busy) return
    wait(true)
    wrong(null)
    const what: ClubPostDraft = { text: d.text, ...(d.asks ? { on: d.on, ...(d.at ? { at: d.at } : {}), ...(d.trackId ? { trackId: d.trackId } : {}) } : {}), ...(d.ref ? { attach: d.ref } : {}) }
    try {
      await say<ClubPost>('tell', club.id, what, key.of(what))
      key.forget()
      kept.keep(null)
      close()
      toast(others ? 'Sent to everybody in the club' : 'It is on the club\'s page')
    } catch (x) { wrong(failed(x)); wait(false) }
  }
  return (
    <form class="cb-form bd" onSubmit={(e) => void send(e)}>
      <label>What should everybody know?<textarea autofocus rows={4} maxLength={CLUB_POST_MAX} value={d.text} placeholder={d.asks ? 'What to bring, who can share a trailer' : 'New dates, a change of plan, a thank you'} onInput={(e) => set({ text: e.currentTarget.value })} /></label>
      <div class="to-asks"><Chip icon={d.asks ? 'check' : 'calendar-blank'} on={d.asks} onClick={() => set({ asks: !d.asks })}>Ask who comes on a day</Chip>{d.ref ? null : <Chip icon="square-split-horizontal" onClick={add}>Add laps to compare</Chip>}</div>
      {d.ref ? <div class="to-with">{shown.data ? <span inert><CompareCard of={shown.data} look="row" /></span> : shown.error ? <p class="k-meta">{shown.error}</p> : <Skeleton h={104} radius={12} />}<button type="button" class="k-btn small" onClick={() => set({ ref: undefined })}>Leave it out</button></div> : null}
      {closed ? <p class="k-meta">Not everybody may see a lap in it: to them it says that it isn't available.</p> : null}
      {d.asks ? <>
        <div class="cb-dates"><label>Day<input type="date" required min={today} value={d.on} onInput={(e) => set({ on: e.currentTarget.value })} /></label><label>Time, if you know it<input type="time" value={d.at} onInput={(e) => set({ at: e.currentTarget.value })} /></label></div>
        {!tracks.data?.length ? null : !choosing ? <div class="to-asks"><Chip icon="map-pin" onClick={() => choose(true)}>{at?.name ?? 'Add the track'}</Chip></div> : <Pick label="Track" value={d.trackId} onChange={(trackId) => { set({ trackId }); choose(false) }} options={[['', 'None'], ...tracks.data.map((t) => [t.id, t.name] as const)]} />}
      </> : null}
      {error ? <p class="bd-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn primary big wide" disabled={busy || !(d.text.trim() || d.asks) || (d.asks && !d.on)}>{busy ? 'Sending' : others ? `Send to ${plural(others, 'driver')}` : 'Put it on the page'}</button>
      <p class="k-meta">{others ? 'They see it on this page, and in their Activity unless they mute it. Only drivers in the club read it, and anybody can join.' : 'You are the only one in the club so far. Whoever joins reads it on this page.'}</p>
    </form>
  )
}
/** What it is about, however the table stood. */
const idsOf = (r?: Attach): string => (!r ? '' : r.kind === 'compare' ? `${r.a} ${r.b}` : r.kind === 'lap' ? r.postId : r.id)
/** `said`: what is there already. A draft that a closed page sent on its way and the next one finished (due.ts) is none any more. */
const openSay = (club: ClubTop, said: readonly ClubPost[] = []): void => {
  const kept = draftOf(club.id), d = kept.read()
  if (said.some((p) => p.mine && p.text === d.text?.trim() && (p.day?.on ?? '') === (d.asks ? d.on : '') && idsOf(p.attach?.ref) === idsOf(d.ref))) kept.keep(null)
  void openSheet({ title: 'Tell everybody' }, (close) => <Say club={club} close={close} />)
}

// ---- who comes --------------------------------------------------------------------------------------------

const People = ({ title, all, me }: { title: string; me?: string; all: readonly { user: User; text?: string }[] }) => (all.length ? (
  <section><h3>{title} <span class="k-meta">{all.length}</span></h3><ul class="to-people">{all.map(({ user, text }) => <li key={user.id}><a href={to.user(user.handle)}><Avatar user={user} size={36} /><span><b>{user.id === me ? 'You' : user.name}</b>{text ? <span class="k-meta">{text}</span> : null}</span></a></li>)}</ul></section>
) : null)
function Who({ p, club }: { p: ClubPost; club: string }) {
  const gone = !!p.day && isOver(p.day.on, p.day.at)
  const [asked, again] = useState(false), [error, wrong] = useState('')
  const d = useAsync(async () => { const [answers, people] = await Promise.all([ask<ClubAnswer[]>('more/clubs/who', [p.id]), clubPeople(club)]); return { answers, people } }, [])
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  const remind = () => { again(true); wrong(''); say('remind', p.id).catch((e) => { wrong(failed(e)); again(false) }) }
  if (!d.data) return <Skeleton h={160} radius={12} />
  const { answers, people } = d.data, those = (yes?: boolean) => answers.filter((a) => a.yes === yes), said = new Set(answers.filter((a) => !p.day || a.yes !== undefined).map((a) => a.user.id)), none = people.filter((u) => !said.has(u.id) && (p.day || u.id !== p.by.id)), from = p.at + DAY, chase = p.mine && p.day && Math.max(from, Date.now()) < new Date(`${p.day.on}T${p.day.at ?? '23:59'}`).getTime() && none.some((u) => u.id !== p.by.id)
  return (
    <div class="to-who">
      {p.day ? <><People title={gone ? 'Said they come' : 'Coming'} me={p.mine && p.by.id} all={those(true)} /><People title="Can't come" all={those(false)} /></> : <People title="Answered" all={answers} />}
      <People title={gone ? 'No answer' : 'No answer yet'} me={p.mine && p.by.id} all={none.map((user) => ({ user, text: answers.find((a) => a.user.id === user.id)?.text }))} />
      {!chase ? null : Date.now() < from ? <p class="k-meta">From tomorrow you can remind them here.</p>
        : <div><button type="button" class="k-btn wide" disabled={asked} onClick={remind}><Icon name="bell" size={18} />{asked ? 'Reminded' : 'Remind them'}</button>{error ? <p class="bd-err" role="alert">{error}</p> : <p class="k-meta" role="status">{asked ? 'It is new in their Activity again.' : 'Once a day. Whoever muted club news is not reminded: write to them yourself.'}</p>}</div>}
    </div>
  )
}

// ---- one of them -----------------------------------------------------------------------------------------

const Dots = ({ user, thing }: { user: User; thing: Said }) => <button type="button" class="k-icon-btn" aria-haspopup="dialog" aria-label={`Mute, block or report: ${user.name}`} title="Mute, block or report" onClick={(e) => { const from = e.currentTarget; void import('../src/social/Moderate').then((m) => m.openModeration(from, { user, thing }, () => touch(LIST)), oops) }}><Icon name="dots-three" size={20} /></button>
function Line({ a, own, change }: { a: ClubAnswer; own: boolean; change: () => void }) {
  return (
    <li><Avatar user={a.user} size={32} /><div><p class="k-meta"><b>{own ? 'You' : a.user.name}</b> {ago(a.at)}</p><p>{linked(a.text)}</p></div>
      {own ? <button type="button" class="k-icon-btn" aria-label="Change your answer" title="Change your answer" onClick={change}><Icon name="pencil-simple" size={18} /></button> : <Dots user={a.user} thing={{ kind: 'club-answer', id: a.id }} />}</li>
  )
}
/** `put`: shows it as it was answered, before all are asked for again. */
function Post({ p, club, me, put }: { p: ClubPost; club: ClubTop; me: string; put: (p: ClubPost) => void }) {
  const [yes, press] = useState<boolean | null | undefined>(undefined), [text, type] = useState<string | null>(null), [busy, wait] = useState(false), [sure, ask_] = useState(false)
  const d = p.day, over = !!d && isOver(d.on, d.at), now = yes === undefined ? p.me?.yes : yes ?? undefined, lines = p.answers.filter((a) => a.text), left = d ? club.members - d.yes - d.no : 0   // who asks is one of them
  // Shown at once, and read again after: of two answers on their way the first may come last, and what it says is old by then.
  const answer = async (what: { yes?: boolean | null; text?: string }) => { const r = await ask<ClubPost>('more/clubs/answer', [p.id, what]); touch(LIST); return r }
  const come = (v: boolean) => { if (yes !== undefined) return; const next = now === v ? null : v; press(next); answer({ yes: next }).then(put, oops).finally(() => press(undefined)) }
  const send = async (e: SubmitEvent) => { e.preventDefault(); if (busy || text === null) return; wait(true); try { put(await answer({ text })); type(null) } catch (x) { oops(x) } wait(false) }
  const off = !!d && !over && d.yes > 0, mine = draftOf(club.id)
  // Not over what was begun meanwhile.
  const drop = () => { if (!sure) return ask_(true); say('dropPost', p.id).then(() => toast(off ? 'Called off' : 'Taken back', begun(mine.read()) ? {} : { ms: 8000, action: { label: 'Write it again', run: () => { mine.keep({ text: p.text, asks: !!d, on: d?.on ?? '', at: d?.at ?? '', trackId: d?.track?.id ?? '', ...(p.attach && !p.attach.gone ? { ref: p.attach.ref } : {}) }); openSay(club) } } }), oops) }
  const count = d ? [d.yes ? `${d.yes} ${over ? 'said they come' : 'coming'}` : '', d.no ? `${d.no} can't` : '', p.mine && left > 0 && !over ? `${left} no answer yet` : ''].filter(Boolean).join(' · ') || (p.of ? plural(p.of, 'answer') : '') : p.of ? plural(p.of, 'answer') : ''
  return (
    <li class="to-one" id={`told-${p.id}`} tabIndex={-1}>
      <header><Avatar user={p.by} size={40} /><p><b>{p.mine ? 'You' : p.by.name}</b><span class="k-meta">{ago(p.at)}</span></p>
        {p.mine ? <button type="button" class={sure ? 'k-btn small danger' : 'k-icon-btn'} aria-label={sure ? undefined : 'Take it back'} title="Take it back" onClick={drop} onBlur={() => ask_(false)}>{sure ? off ? 'Call it off? Who comes is told' : 'Take it back for everybody?' : <Icon name="trash" size={18} />}</button> : <Dots user={p.by} thing={{ kind: 'club-post', id: p.id }} />}</header>
      {p.text ? <p class="to-text">{linked(p.text)}</p> : null}
      {p.attach ? <CompareCard of={p.attach} look="row" class="to-card" /> : null}
      {d ? (
        <div class="to-day">
          <p><b>{dayOf(d.on)}{d.at ? `, ${d.at}` : ''}</b>{d.track ? <a href={to.track(d.track.id)}>{d.track.name}</a> : null}</p>
          {over ? null : <div class="to-come" role="group" aria-label="Do you come?"><button type="button" class="k-btn" aria-pressed={now === true} onClick={() => come(true)}>{now === true ? <Icon name="check" size={18} /> : null}I'm coming</button><button type="button" class="k-btn" aria-pressed={now === false} onClick={() => come(false)}>{now === false ? <Icon name="check" size={18} /> : null}I can't</button></div>}
        </div>
      ) : null}
      {count ? <button type="button" class="to-count" onClick={() => void openSheet({ title: d ? over ? 'Who said they come' : 'Who comes' : 'Answers' }, () => <Who p={p} club={club.id} />)}><span class="bd-faces">{p.answers.filter((a) => !d || a.yes).slice(0, 5).map((a) => <Avatar key={a.id} user={a.user} size={28} />)}</span><span>{count}</span><Icon name="caret-right" size={16} /></button> : null}
      {lines.length ? <ul class="to-lines">{lines.filter((a, i) => i < LINES || a.user.id === me).map((a) => <Line key={a.id} a={a} own={a.user.id === me} change={() => type(a.text)} />)}</ul> : null}
      {p.mine || (p.me?.text && text === null) ? null : <form onSubmit={(e) => void send(e)}><input aria-label="Answer" placeholder="Answer, for all in the club" maxLength={CLUB_ANSWER_MAX} value={text ?? ''} onInput={(e) => type(e.currentTarget.value)} />{text?.trim() || (text !== null && p.me?.text) ? <button type="submit" class="k-icon-btn" aria-label="Send" disabled={busy}><Icon name="paper-plane-tilt" fill /></button> : null}</form>}
    </li>
  )
}

/** So many pages of it as were opened, in one: what is taken back, answered or blocked meanwhile is so in all of them. */
async function read(club: string, pages: number, asked?: string | null): Promise<ClubPosts> {
  const all = await ask<ClubPosts>('more/clubs/posts', asked ? [club, null, asked] : [club])
  for (; pages > 1 && all.next; pages--) { const more = await ask<ClubPosts>('more/clubs/posts', [club, all.next]); all.items.push(...more.items); all.next = more.next }
  return all
}
/** The next day to come first, for as long as it is to come: a thank-you written after it put it out of sight (SRV-101). Then the rest, the newest first; `asked`: one that is further down than what is here, and was asked for by itself. */
function order(items: readonly ClubPost[], ahead: readonly ClubPost[] = [], asked?: string | null): ClubPost[] {
  const all = [...new Map([...items, ...ahead].map((p) => [p.id, p])).values()], here = new Set(items.map((p) => p.id))
  const first = all.filter((p) => p.day && !isOver(p.day.on, p.day.at)).sort((a, b) => `${a.day!.on} ${a.day!.at ?? '99'}`.localeCompare(`${b.day!.on} ${b.day!.at ?? '99'}`) || a.at - b.at)[0]
  return [...(first ? [first] : []), ...all.filter((p) => p !== first && (here.has(p.id) || p.id === asked))]
}
/** How many stand there at first: the last two, and over them the day to come. With it among the two, a thank-you put the evening's result out of sight. */
const fewOf = ([first]: readonly ClubPost[]): number => FEW + (first?.day && !isOver(first.day.on, first.day.at) ? 1 : 0)
/** `q`: what the page's address says; from Activity it is opened here. */
export function Told({ club, me, q }: { club: ClubTop; me: User | null; q?: string }) {
  const asked = q === undefined ? null : new URLSearchParams(q).get('told'), led = useRef<string | null>(null), wanted = useRef<string | null>(null)
  const pages = useRef(1), got = useRef(1), first = useLive(async () => {
    const n = pages.current
    wanted.current = asked
    try { const all = await read(club.id, n, asked); got.current = n; return all } catch (e) { if (shown.current) led.current = asked; if (n > got.current) { pages.current = got.current; oops(e) } throw e }
  }, [club.id], [LIST]), box = useRef<HTMLElement>(null), [open, all] = useState(false), here = !!first.data, shown = useRef(first.data)
  shown.current = first.data
  // Of what others answer nobody tells this page: it looks when somebody comes back to it.
  useEffect(() => { let at = Date.now(); const turned = () => { if (!document.hidden && Date.now() - at > AWAY) { at = Date.now(); first.retry() } }; document.addEventListener('visibilitychange', turned); return () => document.removeEventListener('visibilitychange', turned) }, [])
  // The one they were told of is what they came for, further down as it may be. It is gone, or is not to be had: the news itself.
  useEffect(() => {
    if (!here || asked === null || led.current === asked) return
    const { items, ahead } = shown.current!, those = order(items, ahead, asked), i = asked ? those.findIndex((p) => p.id === asked) : -1
    if (asked && i < 0 && wanted.current !== asked) return first.retry()
    if (i >= fewOf(those) && !open) return all(true)
    led.current = asked
    const it = i < 0 ? null : document.getElementById(`told-${asked}`), target = it ?? box.current
    target?.scrollIntoView({ block: it && i ? 'center' : 'start' }); it?.focus({ preventScroll: true })
  }, [here, asked, open, first.data])
  if (first.error) return <Failed line={first.error} retry={first.retry} />
  if (!first.data || (!first.data.items.length && !club.mine)) return null
  const { next, quiet } = first.data, items = order(first.data.items, first.data.ahead, asked), put = (p: ClubPost) => { const now = shown.current, one = (x: ClubPost) => (x.id === p.id ? p : x); if (now) first.set(shown.current = { ...now, items: now.items.map(one), ...(now.ahead ? { ahead: now.ahead.map(one) } : {}) }) }   // among what is there by then: another may have been answered meanwhile
  const more = () => { if (!open) return all(true); pages.current++; first.retry() }
  const mute = () => say('setQuiet', club.id, !quiet).then(() => toast(quiet ? 'Club news is in your Activity again' : 'Club news stays out of your Activity. It is on this page.'), oops)
  return (
    <section class="to" aria-labelledby="cl-told" ref={box}>
      <div class="bd-top"><h2 id="cl-told">Club news</h2><div class="bd-acts">{items.length && !club.mine ? <button type="button" class="k-btn small" aria-pressed={!!quiet} onClick={() => void mute()}><Icon name={quiet ? 'speaker-slash' : 'bell'} size={18} />{quiet ? 'Muted' : 'Mute'}</button> : null}
        {club.mine ? <button type="button" class="k-btn" onClick={() => openSay(club, items)}><Icon name="paper-plane-tilt" size={18} />Tell everybody</button> : null}</div></div>
      {items.length ? <ul class="to-list">{items.slice(0, open ? undefined : fewOf(items)).map((p) => <Post key={p.id} p={p} club={club} me={me?.id ?? ''} put={put} />)}</ul> : <p class="k-meta">Tell everybody in the club something, or ask who comes on Saturday. Only those in the club read it.</p>}
      {(!open && items.length > fewOf(items)) || next ? <button type="button" class="k-btn small bd-more" onClick={(e) => onward(e, more)}>Show earlier news</button> : null}
    </section>
  )
}
