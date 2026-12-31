// What everybody in a club is told, on its page (SRV-99): who made it says it, once, with a day to come to if there is one; whoever is in it reads it here and in their Activity, answers in a tap or a line,
// or wants none of it in Activity. Nobody else reads any of it (server/src/domains/groups/posts.ts).
import { learned } from '../src/social/meanwhile'
import { dates } from '../src/kit/lang'
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { trackNames } from '../src/boards/names'
import { onward } from '../src/boards/onward'
import { Pick } from '../src/boards/Pick'
import { resolve } from '../src/community/attach'
import { CompareCard } from '../src/community/CompareCard'
import { touch } from '../src/community/store'
import { CLUB_ANSWER_MAX, CLUB_POST_MAX, type Attach, type ClubAnswer, type ClubPost, type ClubPostDraft, type ClubPosts, type ClubWas } from '../src/community/types'
import { useLive } from '../src/community/use'
import { isoOf, over as isOver } from '../src/days/when'
import { Avatar } from '../src/kit/Avatar'
import { Chip, Skeleton } from '../src/kit/controls'
import { Icon } from '../src/kit/Icon'
import { openSheet, SheetRow } from '../src/kit/Sheet'
import { ago } from '../src/kit/time'
import { toast } from '../src/kit/toast'
import { went } from '../src/social/went'
import type { ClubTop, User } from '../src/social/contracts'
import type { Said } from '../src/social/Moderate'
import { linked, named } from '../src/social/linked'
import { requestKey } from '../src/social/kept'
import { clubPeople } from '../src/social/lists'
import { to } from '../src/social/routes'
import { Failed, failed, plural, useAsync } from '../src/social/ui'
import { shortDay, When } from './day'
import type { Its } from './raceList'
import { ask } from './wire'
import './told.css'

const LIST = 'club-posts', FEW = 2, LINES = 3, DAY = 864e5, AWAY = 20e3   // of the words of others: the server sends no more
const say = async <T,>(name: string, ...args: unknown[]): Promise<T> => { const r = await ask<T>(`more/clubs/${name}`, args); touch(LIST); return r }
/** With its weekday, always: that is what somebody knows a day to come by. */
const long = dates({ weekday: 'long', day: 'numeric', month: 'long' }), full = (iso: string): string => long.format(new Date(`${iso}T12:00:00`)), dayOf = (iso: string): string => (iso === isoOf(Date.now()) ? 'Today' : long.format(new Date(`${iso}T12:00:00`)))
const oops = (e: unknown): void => { toast(failed(e), { bad: true }) }

// ---- to say it --------------------------------------------------------------------------------------------

type Draft = { text: string; asks: boolean; on: string; at: string; trackId: string; ref?: Attach; /** An address that goes under the words. */ link?: string }
/** What was written and not sent is there again, whatever became of the page. */
const draftOf = (club: string) => {
  const name = `pacer.told.${club}`
  return { read: (): Partial<Draft> => { try { return JSON.parse(localStorage.getItem(name) ?? '{}') as Partial<Draft> } catch { return {} } }, keep: (d: Draft | null) => { try { if (d && begun(d)) localStorage.setItem(name, JSON.stringify(d)); else localStorage.removeItem(name) } catch { /* no storage: it is kept while the page is open */ } } }
}
const begun = (d: Partial<Draft>): boolean => !!(d.text || d.asks || d.ref || d.link)
/** What is another now about a day, in words to send. */
const movedText = (was: string, d: Draft, track: string | undefined, other: object): string => ('on' in other ? `Not on ${full(was)} any more: now on ${full(d.on)}${d.at ? `, at ${d.at}` : ''}${track ? `, at ${track}` : ''}.`
  : `${full(was)}: ${['at' in other ? (d.at ? `now at ${d.at}` : 'the time is open again') : '', 'trackId' in other ? (track ? `now at ${track}` : 'the track is open again') : ''].filter(Boolean).join(', ')}.`)
/** The Saturday to come, or the weekday the club says it drives on ("Every Thursday at Quillmere"). */
const dayFor = (c: ClubTop): string => { const d = new Date(), says = /\b(sun|mon|tues|wednes|thurs|fri|satur)day/i.exec(`${c.name} ${c.about ?? ''}`)?.[1]!.toLowerCase(), k = says ? ['sun', 'mon', 'tues', 'wednes', 'thurs', 'fri', 'satur'].indexOf(says) : 6; return isoOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + ((k - d.getDay() + 7) % 7 || 7)).getTime()) }

/** What of the day that was the words still name, where it is another now: "Saturday" in the lines over a Sunday. */
const left_ = (text: string, was: NonNullable<ClubPost['day']>, d: Draft): string[] => { const day = (iso: string) => new Intl.DateTimeFormat('en', { weekday: 'long' }).format(new Date(`${iso}T12:00:00`)); return [was.on !== d.on && day(was.on) !== day(d.on) ? day(was.on) : '', was.at && was.at !== d.at ? was.at : ''].filter((x) => x && text.toLowerCase().includes(x.toLowerCase())) }
function Say({ club, close, words, link: brought, about, asked, of: p }: { asked?: { on: string; trackId?: string };  /** What was said, to change it where it stands. */ of?: ClubPost;  club: ClubTop; close: () => void; /** To begin with, brought from elsewhere: what was begun here before stays kept. */ words?: string; /** Goes under them: as four lines of letters in the field it was taken for something to be deleted. */ link?: string; about?: Attach }) {
  const kept = useRef(draftOf(club.id)).current, key = useRef(requestKey(`told-${club.id}${words ? '-brought' : ''}`)).current, today = isoOf(Date.now()), others = club.members - 1
  const [d, put] = useState<Draft>(() => { if (p) return { ...apart(p.text), asks: !!p.day, on: p.day?.on ?? '', at: p.day?.at ?? '', trackId: p.day?.track?.id ?? '', ref: p.attach?.ref }; const was = words ? { text: words, ref: about, link: brought, ...(asked ? { asks: true, on: asked.on, ...(asked.trackId ? { trackId: asked.trackId } : {}) } : {}) } as Partial<Draft> : kept.read(); return { text: '', asks: false, at: '', trackId: club.homeTrack?.id ?? '', ...was, on: was.on && was.on >= today ? was.on : dayFor(club) } })
  const { link } = d, [busy, wait] = useState(false), [error, wrong] = useState<string | null>(null), [choosing, choose] = useState(false), tracks = useAsync(async () => (d.asks ? trackNames() : null), [d.asks]), at = tracks.data?.find((t) => t.id === d.trackId)
  // As it will be seen. What is gone meanwhile is said, by the server too once it is sent; with no line everything looks so, and then it can be sent all the same.
  const shown = useAsync(async () => (d.ref ? resolve(d.ref) : null), [JSON.stringify(d.ref)]), closed = shown.data && !shown.data.gone && [...shown.data.laps, ...(shown.data.more ?? [])].some((l) => l.visibility !== 'public' || l.source)
  const add = () => void import('../src/messages/AttachPicker').then((m) => m.pickAttach([])).then((ref) => { if (ref) set({ ref }) }, oops)
  const last = useRef(d), set = (more: Partial<Draft>) => { const now = last.current = { ...last.current, ...more }; put(now); if (!words && !p) kept.keep(now); wrong(null) }   // the sheet to pick from is open for a while
  const joined = (x: Draft) => (x.link ? `${x.text.trim()}\n${x.link}` : x.text), start = useRef(joined(d)).current, whole = joined(d), day = p?.day, past = !!day && isOver(day.on, day.at)
  // As it stood when this was opened: what another device changed since is not written over unsaid (src/social/meanwhile.ts).
  const began = useRef<{ text?: string; on?: string | null; at?: string | null; trackId?: string | null; attach?: Attach | null }>(p ? { text: p.text, on: day?.on ?? null, at: day?.at ?? null, trackId: day?.track?.id ?? null, attach: p.attach?.ref ?? null } : {})
  // Only what is another: a track that is gone, or a lap that was closed since, is not asked for again.
  const other = p ? { ...(whole !== (began.current.text === p.text ? start : began.current.text) ? { text: whole } : {}), ...(day && !past ? { ...(d.on !== began.current.on ? { on: d.on } : {}), ...(d.at !== (began.current.at ?? '') ? { at: d.at || null } : {}), ...(d.trackId !== (began.current.trackId ?? '') ? { trackId: d.trackId || null } : {}) } : {}), ...(idsOf(d.ref) !== idsOf(p.attach?.ref) ? { attach: d.ref ?? null } : {}) } : {}
  // Of the others: who comes, and who had said yes before it moved and nothing since.
  const come = day ? day.yes - (p!.me?.yes ? 1 : 0) : 0, had = day ? (day.before ?? 0) - (p!.me?.yes === undefined && p!.me?.was?.yes ? 1 : 0) : 0, same = !!p && !Object.keys(other).length, stale = day ? left_(whole, day, d) : [], /** Nobody but who said it has said anything to it. */ quiet = !!day && !past && !!others && p!.of <= (p!.me ? 1 : 0)
  const change = async (e: SubmitEvent) => {
    e.preventDefault()
    if (busy || same) return
    wait(true)
    wrong(null)
    try { const { told } = await say<{ told: boolean }>('change', p!.id, { ...other, was: began.current }, past); close(); if (!told && others && !past && ('on' in other || 'at' in other || 'trackId' in other)) return void toast('Changed. Nobody is told of it', { ms: 10_000, action: { label: 'Tell the club', run: () => openSay(club, [], movedText(day!.on, d, at?.name, other)) } }); toast(!told ? 'Changed on the club\'s page' : 'on' in other ? 'Changed. Who said yes or no is told what is new to them, unless they muted club news' : 'Changed. Who said yes is told what is new to them, unless they muted club news') }
    catch (x) { began.current = learned(began.current, x); wrong(failed(x)); wait(false) }
  }
  const send = async (e: SubmitEvent) => {
    e.preventDefault()
    if (busy) return
    wait(true)
    wrong(null)
    const what: ClubPostDraft = { text: whole, ...(d.asks ? { on: d.on, ...(d.at ? { at: d.at } : {}), ...(d.trackId ? { trackId: d.trackId } : {}) } : {}), ...(d.ref ? { attach: d.ref } : {}) }
    try {
      const { id } = await say<ClubPost>('tell', club.id, what, key.of(what))
      key.forget()
      if (!words) kept.keep(null)
      close()
      if (others) went(['everybody in the club'], to.club(club.id, `told=${encodeURIComponent(id)}`)); else toast('It is on the club\'s page')
    } catch (x) { wrong(failed(x)); wait(false) }
  }
  return (
    <form class="cb-form bd" onSubmit={(e) => void (p ? change(e) : send(e))}>
      <label>What should everybody know?<textarea autofocus={!p} rows={words ? 7 : 4} maxLength={CLUB_POST_MAX - (link ? link.length + 1 : 0)} value={d.text} placeholder={d.asks ? 'What to bring, who can share a trailer' : 'New dates, a change of plan, a thank you'} onInput={(e) => set({ text: e.currentTarget.value })} /></label>
      {link ? <p class="to-link"><Icon name="link-simple" size={18} />With it goes: {named(link)}<button type="button" class="k-btn small" onClick={(e) => { const box = e.currentTarget.closest('form')!.querySelector('textarea'); set({ link: undefined }); box?.focus() }}>Leave it out</button></p> : null}
      {stale.length ? <p class="k-meta" role="status">Your words still say {stale.join(' and ')}.</p> : null}
      <div class="to-asks">{p ? null : <Chip icon={d.asks ? 'check' : 'calendar-blank'} on={d.asks} onClick={() => set({ asks: !d.asks })}>Ask who comes on a day</Chip>}{d.ref ? null : <Chip icon="square-split-horizontal" onClick={add}>Add laps to compare</Chip>}</div>
      {d.ref ? <div class="to-with">{shown.data ? <span inert><CompareCard of={shown.data} look="row" /></span> : shown.error ? <p class="k-meta">{shown.error}</p> : <Skeleton h={d.ref.kind === 'compare' ? 156 : 104 /* as tall as most cards: the button under it jumped by 52 px as that came (SRV-94) */} radius={12} />}<button type="button" class="k-btn small" onClick={() => set({ ref: undefined })}>Leave it out</button></div> : null}
      {closed ? <p class="k-meta">Not everybody may see a lap in it: to them it says that it isn't available.</p> : null}
      {past ? <p class="k-meta">The day is over: its date stays as it was.</p> : d.asks ? <>
        <When on={d.on} at={d.at} was={day?.on} set={set} />
        {!tracks.data?.length ? null : !choosing ? <div class="to-when" role="group" aria-label="Track"><span>Track</span><div class="to-asks"><Chip icon="map-pin" on={!!at} onClick={() => choose(true)}>{at?.name ?? 'Add the track'}</Chip></div></div> : <Pick label="Track" value={d.trackId} onChange={(trackId) => { set({ trackId }); choose(false) }} options={[['', 'None'], ...tracks.data.map((t) => [t.id, t.name] as const)]} />}
        <p class="to-is"><b>{dayOf(d.on)}{d.at ? `, ${d.at}` : ''}</b>{at ? <span>{at.name}</span> : null}</p>
      </> : null}
      {error ? <p class="bd-err" role="alert">{error}</p> : null}
      {p ? <><button type="submit" class="k-btn primary big wide" disabled={busy || same || !(d.text.trim() || d.asks)}>{busy ? 'Changing' : 'Change it for everybody'}</button>
        <p class="k-meta" role="status">{same ? 'Nothing is different yet.' : past || p.of <= (p.me ? 1 : 0) || (!come && !had && !('on' in other)) ? `It changes where it stands, on the club’s page.${quiet ? ' Nobody has answered yet: as it is, nobody is told.' : ''}` : 'on' in other ? had ? 'Whoever answered is told. An answer counts for the date it was given to alone.' : `${come ? `${plural(come, 'driver')} said yes to ${shortDay(day!.on)}. ` : ''}Whoever said yes or no is told, and asked again for ${shortDay(d.on)}.` : had && come ? 'Whoever said yes, to this date or before it moved, is told what changed, once. No answer changes.' : had ? `${had === 1 ? 'The driver' : `The ${had}`} who said yes before it moved ${had === 1 ? 'is' : 'are'} told what changed, once, and still asked for ${shortDay(day!.on)}.` : `${come === 1 ? 'The driver who comes is' : `The ${come} who come are`} told what changed, once, and still counted as coming.`} No phone rings.</p></> : <>
      <button type="submit" class="k-btn primary big wide" disabled={busy || !(d.text.trim() || d.asks) || (d.asks && !d.on)}>{busy ? 'Sending' : others ? `Send to ${plural(others, 'driver')}` : 'Put it on the page'}</button>
      <p class="k-meta">{others ? 'They see it on the club’s page, and in their Activity unless they mute it. No phone rings. Only drivers in the club read it, and anybody can join.' : 'You are the only one in the club so far. Whoever joins reads it on the club’s page.'}</p></>}
    </form>
  )
}
/** What it is about, however the table stood. */
const idsOf = (r?: Attach): string => (!r ? '' : r.kind === 'compare' ? `${r.a} ${r.b}` : r.kind === 'lap' ? r.postId : r.id)
/** `said`: what is there already. A draft that a closed page sent on its way and the next one finished (due.ts) is none any more. */
export const openSay = (club: ClubTop, said: readonly ClubPost[] = [], words?: string, /** An address, or what goes along as itself. */ goes?: string | Attach, /** A day to come, to ask who comes. */ day?: { on: string; trackId?: string }): void => {
  const kept = draftOf(club.id), d = kept.read()
  if (said.some((p) => p.mine && p.text === d.text?.trim() && (p.day?.on ?? '') === (d.asks ? d.on : '') && idsOf(p.attach?.ref) === idsOf(d.ref))) kept.keep(null)
  void openSheet({ title: 'Tell everybody' }, (close) => <Say club={club} close={close} words={words} link={typeof goes === 'string' ? goes : undefined} about={typeof goes === 'string' ? undefined : goes} asked={day} />)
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
  const { answers, people } = d.data, those = (yes?: boolean) => answers.filter((a) => a.yes === yes), said = new Set(answers.filter((a) => !p.day || a.yes !== undefined).map((a) => a.user.id)), before = answers.filter((a) => a.before?.yes && a.user.id !== p.by.id), none = people.filter((u) => !said.has(u.id) && u.id !== p.by.id), from = p.at + DAY, chase = p.mine && p.day && Math.max(from, Date.now()) < new Date(`${p.day.on}T${p.day.at ?? '23:59'}`).getTime() && none.length > 0
  return (
    <div class="to-who">
      {p.day ? <><People title={gone ? 'Said they come' : 'Coming'} me={p.mine && p.by.id} all={those(true)} /><People title="Can't come" all={those(false)} /></> : <People title="Answered" all={answers} />}
      <People title={gone ? 'No answer' : 'No answer yet'} me={p.mine && p.by.id} all={[...before.map((a) => a.user), ...none.filter((u) => !before.some((a) => a.user.id === u.id))].map((user) => { const a = answers.find((x) => x.user.id === user.id); return { user, text: [a?.before ? `Said ${a.before.yes ? 'yes' : 'no'} to ${shortDay(a.before.on)}` : '', a?.text].filter(Boolean).join(' · ') } })} />
      {!chase ? null : Date.now() < from ? <p class="k-meta">From tomorrow you can remind them here.</p>
        : <div><button type="button" class="k-btn wide" disabled={asked} onClick={remind}><Icon name="bell" size={18} />{asked ? 'Reminded' : 'Remind them'}</button>{error ? <p class="bd-err" role="alert">{error}</p> : <p class="k-meta" role="status">{asked ? 'It is new in their Activity again.' : 'Once a day. Whoever muted club news is not reminded: write to them yourself.'}</p>}</div>}
    </div>
  )
}

// ---- one of them -----------------------------------------------------------------------------------------

const Dots = ({ user, thing }: { user: User; thing: Said }) => <button type="button" class="k-icon-btn" aria-haspopup="dialog" aria-label={`Mute, block or report: ${user.name}`} title="Mute, block or report" onClick={(e) => { const from = e.currentTarget; void import('../src/social/Moderate').then((m) => m.openModeration(from, { user, thing }, () => touch(LIST)), oops) }}><Icon name="dots-three" size={20} /></button>
function Line({ a, own, old, change }: { a: ClubAnswer; own: boolean; /** Said of the date it was: "My sister marries that day" stood under another one. */ old: boolean; change: () => void }) {
  return (
    <li><a href={to.user(a.user.handle)} tabIndex={-1} aria-hidden="true"><Avatar user={a.user} size={32} /></a><div><p class="k-meta"><b>{own ? 'You' : <a href={to.user(a.user.handle)}>{a.user.name}</a>}</b> {ago(a.at)}{old ? ', before it moved' : ''}</p><p>{linked(a.text)}</p></div>
      {own ? <button type="button" class="k-icon-btn" aria-label="Change your answer" title="Change your answer" onClick={change}><Icon name="pencil-simple" size={18} /></button> : <Dots user={a.user} thing={{ kind: 'club-answer', id: a.id }} />}</li>
  )
}
/** What an address in it leads to is shown, where it is a lap or two: a line of text under a race's result was gone past. */
const shownIn = (text: string): Attach | null => { for (const [x] of text.matchAll(/https?:\/\/[^\s<>"]+/g)) try { const u = new URL(x), m = u.origin === location.origin ? /^#\/(lap|compare)\/([\w-]+)(?:\/([\w-]+))?$/.exec(u.hash.replace(/\?.*$/, '').replace(/[.,;:!?)]+$/, '')) : null; if (m?.[1] === 'lap' && !m[3]) return { kind: 'lap', postId: m[2]! }; if (m?.[1] === 'compare' && m[3]) return { kind: 'compare', a: m[3], b: m[2]! } } catch { /* no address */ } return null }
/** `bare`: something goes with it as itself, and one picture is enough. */
function Words({ text, bare }: { text: string; bare: boolean }) {
  const what = bare ? null : shownIn(text), of = useAsync(async () => (what ? resolve(what) : null), [text], 'still').data
  return <><p class="to-text">{linked(text)}</p>{of && !of.gone ? <CompareCard of={of} look="row" class="to-card" /> : null}</>
}
/** What was sent as words and an address under them, as it was written: the address came back as a hundred letters nobody had typed. */
const apart = (text: string): Pick<Draft, 'text' | 'link'> => { const m = /^([^]*)\n(https?:\/\/\S+)$/.exec(text), u = m && URL.canParse(m[2]!) ? new URL(m[2]!) : null; return m && u?.origin === location.origin && u.hash ? { text: m[1]!, link: m[2]! } : { text } }
/** What it was when the reader said whether they come, for as long as they have not said so again. */
function Was({ was, d, yes }: { was: ClubWas; d: NonNullable<ClubPost['day']>; yes?: boolean }) {
  const then = was.on !== d.on ? `on ${long.format(new Date(`${was.on}T12:00:00`))}${was.at ? `, ${was.at}` : ''}` : was.at !== d.at ? was.at ? `at ${was.at}` : 'at no time yet' : was.track ? `at ${was.track}` : was.track === null ? 'without a track' : 'elsewhere', said = was.yes ? 'you\'d come' : 'you can\'t'
  return <p class="to-was"><b>Changed.</b> It was {then} when you said {said}. {yes === undefined ? was.yes ? 'Do you still come?' : 'Can you now?' : 'Does that still hold?'}</p>
}
const RESULT = /#\/race\/(rc-[0-9a-z-]{10,40})/
/** `put`: shows it as it was answered, before all are asked for again. */
function Post({ p, club, me, put, its }: { p: ClubPost; club: ClubTop; me: string; put: (p: ClubPost) => void; /** The day or race it is about, where there is one. */ its?: Its }) {
  const [yes, press] = useState<boolean | null | undefined>(undefined), [text, type] = useState<string | null>(null), [busy, wait] = useState(false), [sure, ask_] = useState(false), opened = useRef(false)
  const result = RESULT.exec(p.text)?.[1], d = p.day, over = !!d && isOver(d.on, d.at), now = yes === undefined ? p.me?.yes : yes ?? undefined, lines = p.answers.filter((a) => a.text), left = d ? club.members - d.yes - d.no - (p.mine && p.me?.yes === undefined ? 1 : 0) : 0, had = (d?.before ?? 0) - (p.mine && p.me?.yes === undefined && p.me?.was?.yes ? 1 : 0)   // who asks waits for nobody's answer but the others'
  // Shown at once, and read again after: of two answers on their way the first may come last, and what it says is old by then.
  const answer = async (what: { yes?: boolean | null; text?: string; on?: string; at?: string | null }) => { const r = await ask<ClubPost>('more/clubs/answer', [p.id, what]); touch(LIST); return r }
  const come = (v: boolean) => { if (yes !== undefined) return; const next = now === v && !p.me?.was ? null : v; press(next); answer({ yes: next, ...(next === null ? {} : { on: d!.on, at: d!.at ?? null }) }).then(put, (e) => { oops(e); touch(LIST) }).finally(() => press(undefined)) }
  const send = async (e: SubmitEvent) => { e.preventDefault(); if (busy || text === null) return; wait(true); try { put(await answer({ text })); type(null) } catch (x) { oops(x) } wait(false) }
  const off = !!d && !over && d.yes > 0, mine = draftOf(club.id)
  // Not over what was begun meanwhile.
  const drop = () => { if (!sure) return ask_(true); say<{ told: boolean }>('dropPost', p.id, over).then(({ told }) => toast(told ? 'Called off. Who said they come is told, unless they muted club news' : 'Taken back: nobody has it any more. Nobody is told', begun(mine.read()) ? {} : { ms: 8000, action: { label: 'Write it again', run: () => { mine.keep({ ...apart(p.text), asks: !!d, on: d?.on ?? '', at: d?.at ?? '', trackId: d?.track?.id ?? '', ...(p.attach && !p.attach.gone ? { ref: p.attach.ref } : {}) }); openSay(club) } } }), oops) }
  const count = d ? [d.yes ? `${d.yes} ${over ? 'said they come' : 'coming'}` : '', d.no ? `${d.no} can't` : '', p.mine && left > 0 && !over ? `${left} no answer yet` : '', had > 0 && !over ? `${had}${p.mine ? ' of them' : ''} said yes before it moved` : ''].filter(Boolean).join(' · ') || (p.of ? plural(p.of, 'answer') : '') : p.of ? plural(p.of, 'answer') : ''
  return (
    <li class="to-one" id={`told-${p.id}`} tabIndex={-1}>
      <header><a href={to.user(p.by.handle)} tabIndex={-1} aria-hidden="true"><Avatar user={p.by} size={40} /></a><p><b>{p.mine ? 'You' : <a href={to.user(p.by.handle)}>{p.by.name}</a>}</b><span class="k-meta">{ago(p.at).replace(' ', '\u00a0')}</span></p>
        {p.mine && !sure ? <button type="button" class="k-btn small" onClick={() => void openSheet({ title: 'Change it' }, (close) => <Say club={club} close={close} of={p} />)}><Icon name="pencil-simple" size={16} />Change</button> : null}
        {p.mine ? <button type="button" class={sure ? 'k-btn small danger' : 'k-icon-btn'} aria-label={sure ? undefined : 'Take it back'} title="Take it back" onClick={drop} onBlur={() => ask_(false)}>{sure ? off ? 'Call it off?' : 'Take it back for everybody?' : <Icon name="trash" size={18} />}</button> : <Dots user={p.by} thing={{ kind: 'club-post', id: p.id }} />}</header>
      {p.text ? <Words text={p.text} bare={!!p.attach} /> : null}
      {p.old && result ? <p class="to-later"><Icon name="info" size={18} /><span>These results were changed after this was written. <a href={`#/race/${encodeURIComponent(result)}`}>As they are now</a></span></p> : null}
      {p.attach ? <CompareCard of={p.attach} look="row" class="to-card" /> : null}
      {d ? (
        <div class="to-day">
          <p><b>{dayOf(d.on)}{d.at ? `, ${d.at}` : ''}</b>{its ? <a href={its.href}>{its.name}</a> : null}{d.track ? <a href={to.track(d.track.id)}>{d.track.name}</a> : null}</p>
          {over ? null : p.me?.was ? <Was was={p.me.was} d={d} yes={p.me.yes} /> : p.changed ? <p class="k-meta">Changed {ago(p.changed)}</p> : null}
          {over ? null : <div class="to-come" role="group" aria-label="Do you come?"><button type="button" class="k-btn" aria-pressed={now === true} onClick={() => come(true)}>{now === true ? <Icon name="check" size={18} /> : null}I'm coming</button><button type="button" class="k-btn" aria-pressed={now === false} onClick={() => come(false)}>{now === false ? <Icon name="check" size={18} /> : null}I can't</button></div>}
        </div>
      ) : null}
      {count ? <button type="button" class="to-count" onClick={() => void openSheet({ title: d ? over ? 'Who said they come' : 'Who comes' : 'Answers' }, () => <Who p={p} club={club.id} />)}><span class="bd-faces">{p.answers.filter((a) => !d || a.yes).slice(0, 5).map((a) => <Avatar key={a.id} user={a.user} size={28} />)}</span><span>{count}</span><Icon name="caret-right" size={16} /></button> : null}
      {lines.length ? <ul class="to-lines">{lines.filter((a, i) => i < LINES || a.user.id === me).map((a) => <Line key={a.id} a={a} own={a.user.id === me} old={!!a.old} change={() => type(a.text)} />)}</ul> : null}
      {p.mine || (p.me?.text && text === null) ? null : !d && text === null ? <button type="button" class="k-btn small to-reply" onClick={() => { opened.current = true; type('') }}>Answer</button> : <form onSubmit={(e) => void send(e)}><input ref={(el) => { if (el && opened.current) { opened.current = false; el.focus() } }} aria-label="Answer" placeholder="Answer, for all in the club" maxLength={CLUB_ANSWER_MAX} value={text ?? ''} onInput={(e) => type(e.currentTarget.value)} />{text?.trim() || (text !== null && p.me?.text) ? <button type="submit" class="k-icon-btn" aria-label="Send" disabled={busy}><Icon name="paper-plane-tilt" fill /></button> : null}</form>}
    </li>
  )
}

/** So many pages of it as were opened, in one: what is taken back, answered or blocked meanwhile is so in all of them. */
async function read(club: string, pages: number, asked?: string | null): Promise<ClubPosts> {
  const all = await ask<ClubPosts>('more/clubs/posts', asked ? [club, null, asked] : [club])
  for (; pages > 1 && all.next; pages--) { const more = await ask<ClubPosts>('more/clubs/posts', [club, all.next]); all.items.push(...more.items); all.next = more.next }
  return all
}
const ahead_ = (p: ClubPost): boolean => !!p.day && !isOver(p.day.on, p.day.at)
/** The days to come first, the next before the rest, for as long as they are to come: a thank-you written after put them out of sight (SRV-101). Then what else was said, the newest first; `asked`: one that is further down than what is here, and was asked for by itself. */
function order(items: readonly ClubPost[], ahead: readonly ClubPost[] = [], asked?: string | null): ClubPost[] {
  const all = [...new Map([...items, ...ahead].map((p) => [p.id, p])).values()], here = new Set(items.map((p) => p.id)), at = (p: ClubPost) => `${p.day!.on} ${p.day!.at ?? '99'}`
  return [...all.filter(ahead_).sort((a, b) => at(a).localeCompare(at(b)) || a.at - b.at), ...all.filter((p) => !ahead_(p) && (here.has(p.id) || p.id === asked))]
}
/** How many stand there at first: the days to come, and under them the last two that were said. */
const fewOf = (all: readonly ClubPost[]): number => FEW + all.filter(ahead_).length
/** `q`: what the page's address says; from Activity it is opened here. */
/** `children`: what stands between the days that are asked about and what else was said. `up`: it is all shown. `there`: its own answer is here. */
export function Told({ club, me, q, up, drawn, there, children }: { club: ClubTop; me: User | null; q?: string; up: boolean; /** So are the days it is about. */ drawn: boolean; there: () => void; children: (next: (of: (on: string) => Its | undefined) => ComponentChildren, asked: ReadonlySet<string>) => ComponentChildren }) {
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
  useLayoutEffect(() => {
    if (!here || !up || asked === null || led.current === asked) return
    const { items, ahead } = shown.current!, those = order(items, ahead, asked), i = asked ? those.findIndex((p) => p.id === asked) : -1
    if (asked && i < 0 && wanted.current !== asked) return first.retry()
    if (i >= fewOf(those) && !open) return all(true)
    const it = i < 0 ? null : document.getElementById(`told-${asked}`)
    if (i >= 0 && !it && !drawn) return   // it stands among the days, and they are not there yet
    led.current = asked
    const target = it ?? box.current
    target?.scrollIntoView({ block: it && i ? 'center' : 'start' }); it?.focus({ preventScroll: true })
    // Led there once: whoever looks further and comes back is where they were (SRV-101).
    if (asked) history.replaceState(history.state, '', to.club(club.id))
  }, [here, up, drawn, asked, open, first.data])
  const settled = here || !!first.error
  useLayoutEffect(() => { if (settled) there() }, [settled])
  const none = new Set<string>()
  if (first.error) return <>{children(() => null, none)}<Failed line={first.error} retry={first.retry} /></>
  if (!first.data) return <>{children(() => null, none)}</>
  const { next } = first.data, items = order(first.data.items, first.data.ahead, asked), put = (p: ClubPost) => { const now = shown.current, one = (x: ClubPost) => (x.id === p.id ? p : x); if (now) first.set(shown.current = { ...now, items: now.items.map(one), ...(now.ahead ? { ahead: now.ahead.map(one) } : {}) }) }   // among what is there by then: another may have been answered meanwhile
  const more = () => { if (!open) return all(true); pages.current++; first.retry() }
  const asks = items.filter(ahead_), said = items.slice(0, open ? undefined : fewOf(items)).filter((p) => !ahead_(p)), list = (some: ClubPost[], of?: (on: string) => Its | undefined) => (some.length ? <ul class="to-list">{some.map((p) => <Post key={p.id} p={p} club={club} me={me?.id ?? ''} put={put} its={p.day && of?.(p.day.on)} />)}</ul> : null)
  return <>
    {children((of) => list(asks, of), new Set(asks.map((p) => p.day!.on)))}
    {said.length || club.mine || next ? <section class="to" aria-labelledby="cl-told" ref={box}>
      <div class="bd-top"><h2 id="cl-told">Club news</h2>{club.mine ? <button type="button" class="k-btn small" onClick={() => openSay(club, items)}><Icon name="paper-plane-tilt" size={18} />Tell everybody</button> : null}</div>
      {said.length ? list(said) : items.length ? null : <p class="k-meta">Or ask who comes on Saturday. Only those in the club read it.</p>}
      {(!open && items.length > fewOf(items)) || next ? <button type="button" class="k-btn small bd-more" onClick={(e) => onward(e, more)}>Show earlier news</button> : null}
    </section> : null}
  </>
}
/** In the menu of the club: what is on or off there once stood as a button over the news. */
export function Quiet({ club, close }: { club: string; close: () => void }) {
  const get = async () => !!(await ask<ClubPosts>('more/clubs/posts', [club])).quiet, is = useAsync(get, [club], 'still').data
  // Pressed before it is known, or where that failed, it is asked once more: what it did is said.
  const turn = async () => { close(); const was = is ?? await get(); await say('setQuiet', club, !was); toast(was ? 'Club news is in your Activity again' : 'Club news stays out of your Activity. It is on this page.') }
  return <SheetRow icon={<Icon name={is ? 'bell' : 'speaker-slash'} />} title={is === null ? 'Its news in my Activity, or not' : is ? 'Hear its news in Activity again' : 'Keep its news out of my Activity'} line="It stays on the club’s page" onClick={() => void turn().catch(oops)} />
}
