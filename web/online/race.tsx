// A race day (SRV-98): who runs the club types it in the paddock, in one hand and without a line; everybody in the club reads who came where, what was struck out and why. Nothing of it is a lap of anybody's in the app: it is
// what a timekeeper said, and counts for no board or record.
import { LANG } from '../src/kit/lang'
import type { ComponentChildren } from 'preact'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { besides, cameOn, changed, changedAt, doubles, FIXED, fixOps, heatsOf, movedOn, oddOnes, otherwise, joined, moved, strays, heatOf, heatsIn, dayOf, driverId, otherNames, KART, kartAt, kartOf, linesOf, msOf, opsOf, RACE, sinceFinal, sinceOf, STOOD, step, type DayRow, type Race, type RaceDriver, type RaceOp, type RaceTime, withKart } from '../src/clubs/race'
import { tellClub } from '../src/clubs/tell'
import { daysOf, hereOf } from '../src/clubs/data'
import { isoOf } from '../src/clubs/rules'
import { daysText } from '../src/clubs/words'
import { send, startThread } from '../src/community/api/messages'
import { onKept as onTouched } from '../src/community/store'
import { Chip, Empty, Segmented, Skeleton } from '../src/kit/controls'
import { Avatar } from '../src/kit/Avatar'
import { Icon } from '../src/kit/Icon'
import { Said } from '../src/kit/Said'
import { openSheet } from '../src/kit/Sheet'
import { toast } from '../src/kit/toast'
import type { ClubPosts } from '../src/community/types'
import type { PageProps } from '../src/pages/index'
import { api } from '../src/social/api'
import { CONDITIONS } from '../src/social/contracts'
import { to } from '../src/social/routes'
import { clubPeople } from '../src/social/lists'
import { failed, Failed, Heading, lineOf, plural, useAsync } from '../src/social/ui'
import { dropRace, fetchRace, forget, onKept, put, letType, sayMe, seen, sends, unwritten, type Seen } from './raceKeep'
import { timeText } from './raceText'
import { who } from './seen'
import { Quicker } from './quicker'
import { ask } from './wire'
import '../src/boards/board.css'
import '../src/clubs/clubs.css'
import './race.css'

/** "1 + (3)": in brackets what a heat without a time counts for. A dash there added up to nothing anybody could follow. */
const sumText = (x: DayRow): string => x.places.map((p, i) => p ?? `(${x.counts[i]})`).join(' + ')
const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
const named = (d: RaceDriver): string => d.name || `Kart ${d.kart}`
const oops = (e: unknown): void => { toast(failed(e), { bad: true }) }
const whenText = (ms: number): string => new Intl.DateTimeFormat(LANG, { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms)
/** What was just opened to be written in has the cursor, after what stands there: `autofocus` is heard only as a page loads, and the first words went nowhere. */
const begins = (el: HTMLTextAreaElement | HTMLInputElement | null): void => { if (el && !el.dataset.at) { el.dataset.at = '1'; el.setAttribute('autofocus', ''); /* a sheet that opens with it goes by this (kit/Sheet.tsx) */ el.focus(); el.setSelectionRange(el.value.length, el.value.length) } }
/** By whom something was typed or struck out: `n` as the sheet has it. Said only where it was somebody else than who runs the club, or where it matters. */
const byWhom = (r: Race, n: number | undefined): string => { const h = n === undefined ? undefined : r.hands[n]; return n === undefined ? (r.mine ? 'You' : r.by?.name ?? '') : !h ? 'Somebody else' : h.id === who() ? 'You' : h.name }
const url = (id: string): string => new URL(`#/race/${encodeURIComponent(id)}`, location.href).href

export default function RacePage({ args, q }: PageProps) {
  const id = args[0]!, [s, set] = useState<Seen | null>(() => seen(id)), [error, say] = useState<string | null>(null)
  useEffect(() => {
    const draw = () => set(seen(id)), load = () => void fetchRace(id).then(() => say(null), (e) => say(lineOf(e)))
    draw()
    load()
    const off = [onKept(draw), onTouched((all) => { if (all.includes('races')) load() })]
    return () => { for (const f of off) f() }
  }, [id])
  if (s) return <Sheet_ s={s} tab={new URLSearchParams(q).get('heat') ?? ''} />
  return error ? <Empty icon="flag-checkered" title={error.replace(/\.$/, '')} line="Only drivers in the club read a race day." action={{ label: 'All clubs', href: '#/clubs' }} /> : <div class="bd" aria-busy="true" aria-label="Loading the race day"><Skeleton h={56} /><Skeleton h={420} radius={18} /></div>
}

function Sheet_({ s, tab }: { s: Seen; tab: string }) {
  const r = s.race, mine = !!r.mine, may = !!r.may, heat = Number(tab) >= 1 && Number(tab) <= r.heats.length ? Number(tab) : 0
  const go = (h: number | string) => location.replace(`#/race/${encodeURIComponent(r.id)}${Number(h) ? `?heat=${h}` : ''}`)
  const act = (...ops: RaceOp[]): void => { try { put(r.club, r.id, ops) } catch (e) { oops(e) } }
  const open = (d: RaceDriver) => void openSheet({ title: named(d) }, (close) => <Driver id={r.id} driver={d.id} act={act} close={close} />)
  return (
    <div class="bd rd">
      <header class="k-top">
        <a class="k-icon-btn" href={to.club(r.club)} aria-label="Back to the club"><Icon name="arrow-left" /></a>
        <div><Heading title={r.title || 'Race day'} /><p class="k-meta">{r.on ? daysText(r.on, r.on) : ''} · {plural(r.drivers.length, 'driver')} · {r.final ? r.times.some((t) => t.doubt && !t.struck) ? 'Final but for a protest' : 'Final' : 'Not final yet'}</p></div>
        {mine ? <button type="button" class="k-icon-btn" aria-haspopup="dialog" aria-label="More about this race day" title="More" onClick={() => void openSheet({ title: r.title || 'Race day' }, (close) => <About id={r.id} act={act} close={close} />)}><Icon name="dots-three" /></button> : null}
      </header>
      {may || s.due ? <Going s={s} /> : null}
      {may ? <Hands r={r} /> : null}
      <Segmented look="tabs" label="Parts of the race day" class="cb-tabs" value={String(heat)} options={r.heats.length === 1 ? [{ value: '0', label: 'Result' }, { value: '1', label: may ? 'Times' : 'Heat' }] : [{ value: '0', label: 'Day' }, ...r.heats.map((_, i) => ({ value: String(i + 1), label: `Heat ${i + 1}` }))]} onChange={go} />
      {heat ? <Heat key={heat} r={r} heat={heat} act={act} open={open} /> : <Day r={r} act={act} open={open} go={go} />}
      {may ? null : <p class="k-meta">{r.by ? `Written down by ${r.by.name}, who runs the club. ` : ''}Only drivers in the club read this. Whoever has no account sees nothing of it here, and no name of it is shown to strangers.</p>}
    </div>
  )
}

/** Whether all that was typed has got there: the one thing somebody asks themselves in a paddock before they put the phone away. */
function Going({ s }: { s: Seen }) {
  return <><Stands s={s} /><Late due={s.due} /></>
}
function Stands({ s }: { s: Seen }) {
  const r = s.race
  if (s.wrong) return <div class="rd-line bad" role="alert"><Icon name="warning-circle" size={20} /><span><b>The server did not take the last {plural(s.due, 'entry', 'entries')}</b><span class="k-meta">{s.wrong}</span></span><button type="button" class="k-btn small" onClick={() => void sends(true)}>Try again</button><button type="button" class="k-btn small" onClick={() => forget(r.id)}>Throw them away</button></div>
  if (s.out) return <div class="rd-line bad" role="alert"><Icon name="warning-circle" size={20} /><span><b>You are signed out</b><span class="k-meta">{plural(s.due, 'entry', 'entries')} kept on this phone until you sign in again.</span></span><button type="button" class="k-btn small primary" onClick={() => void import('./signin').then((m) => m.enters(true)).then((there) => { if (there) void sends(true) }, oops)}>Sign in</button></div>
  if (unwritten(r.id)) return <p class="rd-line bad" role="alert"><Icon name="warning-circle" size={20} /><span>This browser keeps nothing: leave this page open until all is sent.</span></p>
  const says = s.due ? `${plural(s.due, 'entry', 'entries')} not sent yet: kept on this phone, and sent when the phone has internet` : 'All of it is sent'
  return <p class="rd-line"><Icon name={s.due ? 'clock' : 'check'} size={18} /><span>{says}</span></p>
}
/** Heard only where it does not go by itself within some seconds, and then that it went: with each time that was typed both were said, over the time. */
function Late({ due }: { due: number }) {
  const [late, is] = useState(false), n = useRef(due)
  n.current = due
  useEffect(() => { if (!due || late) return; const t = setTimeout(() => is(true), 5000); return () => clearTimeout(t) }, [!!due, late])
  useEffect(() => { if (due || !late) return; const t = setTimeout(() => { if (!n.current) is(false) }, 3000); return () => clearTimeout(t) }, [!!due, late])
  return <Said text={late ? (due ? 'Not sent yet: kept on this phone, and sent when the phone has internet' : 'All of it is sent') : ''} />
}

/** Who types: said where it is typed, for one who waits for a helper looks for it there. */
function Hands({ r }: { r: Race }) {
  const on = r.hands.filter((h) => !h.off), me = who(), names = [...(r.mine ? ['You'] : r.by ? [r.by.name] : []), ...on.map((h) => (h.id === me ? 'you' : h.name))]
  return <div class="rd-hands"><span class="k-meta">{names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} type` : r.mine ? 'You alone type' : ''}</span>{r.mine ? <button type="button" class="k-btn small" aria-haspopup="dialog" aria-label={on.length ? 'Change who types' : undefined} onClick={() => void openSheet({ title: 'Who types too?' }, () => <Let id={r.id} />)}><Icon name="users" size={18} />{on.length ? 'Change' : 'Let somebody help'}</button> : null}</div>
}
function Let({ id }: { id: string }) {
  const r = useRace(id), all = useAsync(async () => (r ? clubPeople(r.club) : []), [id]), [q, find] = useState(''), [busy, wait] = useState<string | null>(null), me = who()
  if (!r) return null
  const is = (u: string) => r.hands.some((h) => h.id === u && !h.off), some = [...r.hands.filter((h) => !h.off && all.data && !all.data.some((u) => u.id === h.id)).map((h) => ({ ...h, avatarSeed: 0 })), ...(all.data ?? [])].filter((u) => u.id !== me && u.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => Number(is(b.id)) - Number(is(a.id)))
  const flip = async (u: { id: string; name: string }) => { wait(u.id); try { await letType(id, u.id, !is(u.id)) } catch (e) { oops(e) } wait(null) }
  return (
    <div class="rd-one">
      <p class="k-meta">On this race day alone, each from their own phone: drivers, times, what is struck out. Every time says who typed it. They open it on the club’s page.</p>
      {(all.data?.length ?? 0) > 8 ? <div class="rd-next"><input aria-label="Find somebody in the club" placeholder="Find somebody" value={q} onInput={(e) => find(e.currentTarget.value)} /></div> : null}
      {all.error ? <Failed line={all.error} retry={all.retry} /> : !all.data ? <Skeleton h={120} radius={12} /> : some.length ? <ul class="cb-friends">{some.slice(0, 40).map((u) => <li key={u.id}><Avatar user={u} size={44} /><b>{u.name}</b><button type="button" class={`k-btn small ${is(u.id) ? '' : 'tonal'}`} aria-pressed={is(u.id)} aria-label={`Let ${u.name} type`} disabled={!!busy} onClick={() => void flip(u)}>{is(u.id) ? 'Types' : 'Let type'}</button></li>)}</ul> : <p class="k-meta">{q ? 'Nobody of that name is in the club.' : 'Nobody else is in the club yet. Who helps you joins it first.'}</p>}
    </div>
  )
}

// ---- a heat -------------------------------------------------------------------------------------------------

type Act = (...ops: RaceOp[]) => void
function Heat({ r, heat, act, open }: { r: Race; heat: number; act: Act; open: (d: RaceDriver) => void }) {
  const rows = heatOf(r, heat), me = who(), is = r.heats[heat - 1]!, without = r.drivers.filter((d) => !rows.some((x) => x.d.id === d.id)), struck = (d: RaceDriver) => r.times.filter((t) => t.driver === d.id && t.heat === heat && t.struck), more = rows.filter((x) => besides(r, x.d.id, heat).length)
  const surface = is === 'Dry' ? 'Dry track' : is === 'Damp' ? 'Damp track' : 'Wet track'
  return (
    <>
      {r.may ? <Entry r={r} heat={heat} act={act} /> : null}
      <section aria-labelledby="rd-h">
        <div class="bd-top"><h2 id="rd-h">Heat {heat}</h2><span class="k-meta">{surface}{rows.length ? ` · ${plural(rows.length, 'time')}` : ''}</span></div>
        {r.may ? <Look r={r} heat={heat} act={act} /> : null}
        {r.may && more.length ? <p class="rd-two" role="status"><Icon name="info" size={18} /><span>More than one time: kart {more.map((x) => kartAt(r, x.d, heat)).join(', ')}. The quickest counts. Is it a slip, press the row and strike it out.</span></p> : null}
        {r.may ? <Odd r={r} heat={heat} open={open} /> : null}
        {rows.length ? <ol class="rd-rows">{rows.map((x) => <Row key={x.d.id} d={x.d} kart={kartAt(r, x.d, heat)} me={me} place={x.place} open={open} under={struck(x.d)} says={`${timeText(x.ms)}${x.ms === rows[0]!.ms ? '' : `, ${timeText(x.ms - rows[0]!.ms)} behind`}`} also={[...doubts(r, x.d, heat), ...besides(r, x.d.id, heat).map((t) => `also ${timeText(t.ms)}${t.by === undefined ? '' : `, typed by ${byWhom(r, t.by)}`}`)]}><b class="tnum">{timeText(x.ms)}</b><span class="k-meta tnum">{x.ms === rows[0]!.ms ? '' : `+${timeText(x.ms - rows[0]!.ms)}`}</span></Row>)}</ol>
          : <p class="k-meta">{r.may ? 'No time yet. Type one, or paste the list.' : r.final ? 'No time of this heat.' : 'No time of this heat yet. They stand here once they are typed in.'}</p>}
      </section>
      {rows.length && without.length ? <section aria-labelledby="rd-w"><h2 id="rd-w">No time in this heat</h2><ul class="rd-rows">{without.map((d) => <Row key={d.id} d={d} kart={kartAt(r, d, heat)} me={me} open={open} under={struck(d)} />)}</ul></section> : null}
    </>
  )
}
/** A time that is not settled, in the words of a row. */
const doubts = (r: Race, d: RaceDriver, heat: number): string[] => r.times.filter((t) => t.driver === d.id && t.heat === heat && t.doubt && !t.struck).map((t) => `${timeText(t.ms)} under protest: ${t.doubt}`)
/** Before it is final, and after: one slip of the timekeeper's is the winner of the day. */
function Odd({ r, heat, open }: { r: Race; heat: number; open: (d: RaceDriver) => void }) {
  const odd = oddOnes(r, heat), next = heatOf(r, heat)[odd.length]
  return next ? <>{odd.slice(0, 3).map((x) => <p key={x.d.id} class="rd-two" role="status"><Icon name="warning-circle" size={18} /><span>Is {timeText(x.ms)} right? Kart {kartAt(r, x.d, heat)} is {timeText(next.ms - x.ms)} quicker than {odd.length > 1 ? 'the others' : 'anybody else'} in heat {heat}. <button type="button" class="k-btn small" onClick={() => open(x.d)}>Look at it</button></span></p>)}</> : null
}
function Row(props: { d: RaceDriver; /** Where it is another than at the start. */ kart?: string; also?: readonly string[]; /** Its figures in words: "3" and "1 + 2" side by side said nothing to who hears them. */ says?: string; me: string; place?: number; open: (d: RaceDriver) => void; under?: readonly RaceTime[]; children?: ComponentChildren }) {
  const { d } = props, own = !!d.user && d.user === props.me
  return (
    <li class={own ? 'me' : undefined}>
      <button type="button" data-spot={d.id} aria-label={[props.place ? nth(props.place) : '', `Kart ${props.kart ?? d.kart}`, `${named(d)}${own ? ' (you)' : ''}`, props.says, ...(props.also ?? []), ...(props.under ?? []).map((t) => `${timeText(t.ms)} struck out: ${t.struck!.why}`)].filter(Boolean).join(', ')} onClick={() => props.open(d)}>
        <span class="rd-pos">{props.place ?? ''}</span><span class="rd-kart" aria-label={`Kart ${props.kart ?? d.kart}`}>{props.kart ?? d.kart}</span>
        <span class="rd-who"><b>{named(d)}{own ? ' (you)' : ''}</b>{props.also?.map((x) => <span key={x} class="k-meta">{x}</span>)}{props.under?.map((t) => <span key={t.ms} class="k-meta"><s class="tnum">{timeText(t.ms)}</s> struck out: {t.struck!.why}</span>)}</span>
        <span class="rd-fig">{props.children}</span>
      </button>
    </li>
  )
}

/** What only a person can settle: a time typed for a kart that is another's by now, and two drivers with one kart. */
function Look({ r, heat, act }: { r: Race; heat: number; act: Act }) {
  const all = strays(r, heat), two = doubles(r, heat)
  if (!all.length && !two.length) return null
  return (
    <div class="rd-look" role="alert">
      {all.map(({ t, is, other }) => <div key={`${t.driver} ${t.ms}`}><p><b class="tnum">{timeText(t.ms)}</b> was typed for kart {t.kart}{t.by === undefined ? '' : ` by ${byWhom(r, t.by)}`}, and stands with {named(is)}. In this heat kart {t.kart} is {named(other)}. Who drove it?</p><div class="bd-acts"><button type="button" class="k-btn small" onClick={() => act(...moved(t, other))}>{named(other)}</button><button type="button" class="k-btn small" onClick={() => act({ k: 'time', driver: t.driver, heat, ms: t.ms, kart: kartAt(r, is, heat) })}>{named(is)}</button></div></div>)}
      {two.map(({ kart, all: both }) => { const bare = both.find((d) => !d.name), to_ = both[0]!; return <div key={kart}><p>Kart {kart} has two drivers in this heat: {both.map(named).join(' and ')}. {bare && to_.name ? '' : 'Press one of them in the list and give them another kart.'}</p>{bare && to_.name ? <div class="bd-acts"><button type="button" class="k-btn small" onClick={() => act(...joined(r, bare, to_))}>All of it is {to_.name}</button></div> : null}</div> })}
    </div>
  )
}

/** One time after another: kart, Next, time, Done, and the cursor is at the kart again. */
function Entry({ r, heat, act }: { r: Race; heat: number; act: Act }) {
  const [kart, setKart] = useState(''), [time, setTime] = useState(''), [wrong, tell] = useState(''), [again, more] = useState(0), /** What was done is said once, and not again as something else was begun and left. */ [past, passed] = useState(false), [last, did] = useState<{ d: string; ms: number } | null>(null), [list, paste] = useState<string | null>(null), told = useRef<HTMLParagraphElement>(null), a = useRef<HTMLInputElement>(null), b = useRef<HTMLInputElement>(null)
  // Come to a heat that has nothing in it yet one is there to type: the first number went nowhere.
  // Not whoever goes from part to part by the arrows: they were thrown out of the row at the first empty heat.
  useLayoutEffect(() => { if (!heatOf(r, heat).length && !document.activeElement?.matches('[role=radio]:focus-visible, [role=tab]:focus-visible')) a.current?.focus() }, [])
  const k = kartOf(kart), d = k ? withKart(r, k, heat) : undefined, had = k && !d ? r.drivers.find((x) => x.kart === k) : undefined, rows = heatOf(r, heat), l = last && rows.find((x) => x.d.id === last.d), there = last && r.drivers.find((x) => x.id === last.d), out = last && r.times.find((t) => t.driver === last.d && t.heat === heat && t.ms === last.ms)?.struck
  const say = (x: string) => { tell(x); if (x) more((n) => n + 1) }
  /** What was refused is typed over by the next, and not gone on with: "abc45.001" was refused as well, and six times were lost that way. */
  const over = () => { b.current?.focus(); b.current?.select() }
  const add = (e: Event) => {
    e.preventDefault()
    if (!k) { say('Which kart?'); return a.current?.focus() }
    if (!time.trim()) return b.current?.focus()
    const ms = msOf(time)
    if (ms === null) { say('Not added: a time looks like 43.512 or 1:03.250'); return over() }
    const old = d && r.times.find((t) => t.driver === d.id && t.heat === heat && t.ms === ms)
    if (old) { say(old.struck ? `Kart ${k}: that time is struck out` : `Kart ${k} has that time already`); return over() }
    const id = d?.id ?? driverId(r, k)
    act(...(d ? [] : [{ k: 'driver' as const, id, kart: k, name: '' }]), { k: 'time', driver: id, heat, ms, kart: k })
    did({ d: id, ms }); passed(false); setKart(''); setTime(''); say(''); a.current?.focus()
  }
  // In a window enlarged to 400 % it stood below the edge: nothing in sight said that a time was taken.
  useLayoutEffect(() => { if (last || wrong) told.current?.scrollIntoView({ block: 'nearest' }) }, [last, again])
  const says = k ? (d ? `Kart ${k}: ${named(d)}` : had ? `${named(had)} has kart ${kartAt(r, had, heat)} in this heat. ${k} is added as somebody else` : `No kart ${k} yet: it is added without a name`) : !last || !there ? '' : out ? `Kart ${kartAt(r, there, heat)}, ${named(there)}, ${timeText(last.ms)} is struck out: ${out.why}` : l ? `Kart ${kartAt(r, there, heat)}, ${named(there)}, ${timeText(last.ms)}: ${nth(l.place)} so far${besides(r, last.d, heat).length ? `. It has ${timeText(l.ms === last.ms ? besides(r, last.d, heat)[0]!.ms : l.ms)} too` : ''}` : ''
  // A whole list put into the small field is the list.
  const pasted = (e: ClipboardEvent) => { const t = e.clipboardData?.getData('text') ?? ''; if (t.trim().includes('\n')) { e.preventDefault(); paste(t); passed(true) } }
  return (
    <section class="rd-entry" aria-label={`Times of heat ${heat}`}>
      {r.final ? <p class="k-meta">These results are final. What is typed now stands under “Changed since it was final”.</p> : null}<Said text={r.final ? 'These results are final' : ''} />
      <div class="rd-few" role="group" aria-label="The track in this heat"><span>Track</span><div>{CONDITIONS.map((c) => <Chip key={c} on={r.heats[heat - 1] === c} onClick={() => act({ k: 'heat', heat, is: c })}>{c}</Chip>)}</div></div>
      {list !== null ? <List r={r} heat={heat} act={act} start={list} close={() => paste(null)} /> : <>
        <form onSubmit={add} autocomplete="off">
          <label>Kart<input ref={a} value={kart} inputMode="numeric" enterkeyhint="next" maxLength={6} onPaste={pasted} onInput={(e) => { setKart(e.currentTarget.value); say(''); passed(true) }} /></label>
          <label>Time<input ref={b} value={time} inputMode="decimal" enterkeyhint="done" maxLength={10} placeholder="43.512" onPaste={pasted} onInput={(e) => { setTime(e.currentTarget.value); say('') }} /></label>
          <button type="submit" class="k-btn primary">Add</button>
        </form>
        <p class="rd-said" ref={told}>{wrong ? <span class="bd-err"><Icon name="warning-circle" size={18} />{wrong}</span> : k ? (d ? <>Kart {k}: <b>{named(d)}</b></> : says) : last && there && (l || out) ? <><span>{says}</span>{out ? null : <button type="button" class="k-btn small" onClick={() => { act({ k: 'strike', driver: last.d, heat, ms: last.ms, why: 'Typed wrong' }); passed(false); a.current?.focus() }}>Typed wrong</button>}</> : 'The quickest time counts; a second one of a kart is kept beside it.'}</p>
        <Said text={wrong || (k || !past ? says : '')} n={again} wait={k && !wrong ? 700 : 0} />
        <div class="bd-acts"><button type="button" class="k-btn small" onClick={() => { paste(''); passed(true) }}><Icon name="list" size={18} />Paste a list</button><button type="button" class="k-btn small" aria-haspopup="dialog" onClick={() => void openSheet({ title: `A kart was changed for heat ${heat}` }, (close) => <Changed id={r.id} heat={heat} act={act} close={close} />)}><Icon name="swap" size={18} />A kart was changed</button></div>
      </>}
    </section>
  )
}
const SAYS = ['More than one time in a line.', 'More than one list.'] as const
/** A list out of a mail or a table, and what was read in it before it goes in. `heat` null: the drivers alone. */
function List({ r, heat, act, start = '', close }: { r: Race; heat: number | null; act: Act; start?: string; close?: () => void }) {
  const [text, write] = useState(start), [col, pick] = useState<number>(), /** Whether what the list has otherwise is put right by it. */ [right, say] = useState<boolean>(), hint = useId(), all = col === ALL
  const first = useMemo(() => linesOf(text, !heat ? 0 : all ? undefined : col), [text, col, heat]), table = heat ? first.table : undefined, each = table && !table.lists ? heatsOf(table, r.heats.length) : null, asks = !!table && col === undefined
  /** What is read, a heat after the other where it is all of them. */
  const parts = useMemo(() => (all && each ? each.map((h, i) => ({ h, ...linesOf(text, i + 1) })).sort((a, b) => a.h - b.h) : [{ h: heat, rows: first.rows, bad: first.bad }]), [first, all])
  const over = useMemo(() => parts.flatMap((p) => (p.h ? otherwise(r, p.rows, p.h, p.bad.length) : [])), [r, parts])
  const { ops, after } = useMemo(() => { let now = r; const ops: RaceOp[] = []; for (const p of parts) for (const o of p.h && right ? fixOps(now, p.rows, p.h, p.bad.length) : opsOf(now, p.rows, p.h)) { ops.push(o); now = step(now, o, 0) } return { ops, after: now } }, [r, parts, right])
  const other = useMemo(() => parts.flatMap((p) => otherNames(r, p.rows, p.h)).filter((x, i, all) => all.findIndex((y) => y.kart === x.kart && y.list === x.list) === i), [r, parts]), bad = [...new Set(parts.flatMap((p) => p.bad))]
  const times = ops.filter((o) => o.k === 'time').length, news = ops.filter((o) => o.k === 'driver').length, fixes = right ? ops.filter((o) => o.k === 'strike').length : 0, /** Whose times are others by it, and in which heats. */ hit = ops.flatMap((o) => (o.k === 'time' || o.k === 'strike' ? [o] : [])), whom = new Set(hit.map((o) => o.driver)).size, inHeats = [...new Set(hit.map((o) => o.heat))].sort((a, b) => a - b).join(' and '), /** New beside what is put right: where a time went to. */ fresh = over.length && !asks ? hit.filter((o) => o.k === 'time' && !over.some((x) => x.heat === o.heat && x.d.id === o.driver)) : [], n = heat ? times || news || fixes : news, waits = over.length > 0 && right === undefined
  const none = heat && times && !all ? after.drivers.filter((d) => !after.times.some((t) => t.driver === d.id && t.heat === heat && !t.struck)).map((d) => kartAt(after, d, heat)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)) : [], where = all ? r.heats.length === 2 ? 'both heats' : `all ${r.heats.length} heats` : `heat ${heat}`
  const go = (e: Event) => { e.preventDefault(); for (let i = 0; i < ops.length; i += RACE.ops) act(...ops.slice(i, i + RACE.ops)); toast(heat && (times || fixes) ? (right && over.length ? `${plural(whom, 'driver')} put right in heat ${inHeats}` : `${plural(times, 'time')} in ${where}`) : `${plural(news, 'driver')} added`); write(''); close?.() }
  return (
    <form class="cb-form rd-list" onSubmit={go}>
      <textarea ref={begins} rows={6} aria-label={heat ? `The list of heat ${heat}` : 'The drivers'} aria-describedby={hint} placeholder={heat ? '12 Hana Ito 43.512\n8 44.105' : '12 Hana Ito\n8 Milo Hart'} value={text} onInput={(e) => { write(e.currentTarget.value); pick(undefined); say(undefined) }} />
      <p class="k-meta" id={hint}>{asks ? '' : !text.trim() ? `One a line: the kart, ${heat ? 'the time, with or without the name between' : 'then the name'}. ${heat ? 'A list that was put right is pasted the same way.' : ''}` : `Read: ${heat ? `${plural(times, 'new time')}${news ? `, ${plural(news, 'new driver')}` : ''}` : plural(news, 'new driver')}${!ops.length && !over.length && parts.some((p) => p.rows.length) ? '. All of it is there already' : ''}.${none.length ? ` No time yet for kart ${none.slice(0, 12).join(', ')}${none.length > 12 ? ` and ${none.length - 12} more` : ''}.` : ''}${all && times ? parts.map((p) => { const no = after.drivers.filter((d) => !after.times.some((t) => t.driver === d.id && t.heat === p.h && !t.struck)); return no.length && no.length <= 12 ? ` No time in heat ${p.h}: kart ${no.map((d) => kartAt(after, d, p.h!)).join(', ')}.` : '' }).join('') : ''}`}</p>
      <Said wait={1500} text={asks ? `${SAYS[table!.lists ? 1 : 0]} Which is heat ${heat}?` : text.trim() ? `Read: ${heat ? plural(times, 'new time') : plural(news, 'new driver')}.${over.length ? ` ${plural(over.length, 'time')} in the list ${over.length === 1 ? 'is' : 'are'} not what stands here. Is the list right?` : ''}${other.length ? ` ${plural(other.length, 'kart')} with another name than here.` : ''}${bad.length ? ` ${plural(bad.length, 'line')} could not be read: ${bad.slice(0, 2).join('; ')}.` : ''}` : ''} />
      {table ? <div class="rd-which-one" role="group" aria-label={`Which is heat ${heat}?`}><p><b>{SAYS[table.lists ? 1 : 0]}</b> Which is heat {heat}?</p><div>{table.cols.map((c, i) => <Chip key={i} on={col === i + 1} onClick={() => { pick(i + 1); say(undefined) }}>{[c.name ?? nth(i + 1), c.eg].filter(Boolean).join(': ')}</Chip>)}{each ? <Chip on={all} onClick={() => { pick(ALL); say(undefined) }}>{r.heats.length === 2 ? 'Both: put in heat 1 and heat 2' : `All: put in heat 1 to ${r.heats.length}`}</Chip> : null}</div></div> : null}
      {over.length && !asks ? <div class="rd-over" role="group" aria-label="Is the list right?"><p><b>{over.length === 1 ? 'One time in the list is' : `${over.length} times in the list are`} not what stands here:</b></p><ul>{over.slice(0, 40).map((x) => <li key={`${x.heat} ${x.d.id}`}>{all ? `Heat ${x.heat}, ` : ''}{kartAt(r, x.d, x.heat)} {named(x.d) === `Kart ${x.d.kart}` ? '' : named(x.d)}: here <span class="tnum">{x.had.map(timeText).join(' and ') || 'no time'}</span>, in the list <b class="tnum">{x.ms === null ? 'no time' : timeText(x.ms)}</b></li>)}</ul>{over.length > 40 ? <p class="k-meta">and {over.length - 40} more</p> : null}{fresh.length && fresh.length <= 6 ? <p class="k-meta">New in the list: {fresh.map((o) => { const d = after.drivers.find((y) => y.id === o.driver)!; return `${all ? `heat ${o.heat}, ` : ''}${kartAt(after, d, o.heat)} ${d.name} ${timeText(o.ms)}` }).join('; ')}.</p> : null}
        <div><Chip on={right === true} onClick={() => say(true)}>The list is right: put these right</Chip><Chip on={right === false} onClick={() => say(false)}>Keep both: it was another run</Chip></div>{right === false ? <p class="k-meta">Of two times the quicker one counts.</p> : right ? <p class="k-meta">The old times are struck out, “{FIXED}”, and can be let count again.</p> : null}</div> : null}
      {other.length ? <div class="rd-bad"><b>{plural(other.length, 'kart')} {other.length === 1 ? 'has' : 'have'} another name in the list than here:</b>{other.slice(0, 5).map((x) => <span key={x.kart}>{x.kart} {x.list}: {heat ? 'the time goes to' : 'here it is'} {x.to}{x.toKart === x.kart ? '' : `, who has kart ${x.toKart}`}</span>)}{other.length > 5 ? <span>and {other.length - 5} more</span> : null}</div> : null}
      {bad.length && !asks ? <div class="rd-bad"><b>{plural(bad.length, 'line')} could not be read for certain, and {bad.length === 1 ? 'is' : 'are'} left out:</b>{bad.slice(0, 5).map((l, i) => <span key={i}>{l}</span>)}{bad.length > 5 ? <span>and {bad.length - 5} more</span> : null}</div> : null}
      <div class="bd-acts"><button type="submit" class="k-btn primary" disabled={!n || asks || waits}>{asks ? 'Put in' : heat ? (right && over.length ? `Put ${plural(over.length, 'time')} right` : times ? `Put in ${plural(times, 'time')}` : `Put in ${plural(news, 'driver')}`) : `Put in ${plural(news, 'driver')}`}</button>{close ? <button type="button" class="k-btn" onClick={close}>Cancel</button> : null}</div>
    </form>
  )
}
/** Every column, each its heat. */
const ALL = -1

// ---- the day ------------------------------------------------------------------------------------------------

const RULE = 'The places of all heats added up, the fewest first. Level: the better single place, then the better last heat. No time in a heat counts one place after its last, and stands in brackets.'
/** "12", or "12, from heat 3 on 41". */
const kartsOf = (r: Race, d: RaceDriver): string => [d.kart, ...r.karts.filter((x) => x.driver === d.id).sort((a, b) => a.heat - b.heat).filter((x) => x.kart !== kartAt(r, d, x.heat - 1)).map((x) => `from heat ${x.heat} on ${x.kart}`)].join(', ')
/** Everybody and every heat, for those who have no account: it leaves the app by the hand of who sends it. */
export function wholeText(r: Race): string {
  const heats = heatsIn(r), day = dayOf(r), open = r.times.filter((t) => t.doubt && !t.struck)
  return [`${r.title}, ${daysText(r.on, r.on)}${r.final ? '' : ' (not final yet)'}`, ...(putRight(r).length ? ['', 'Changed since the results were first given out:', ...putRight(r)] : []), ...(open.length ? ['', 'Not settled yet, and may still change:', ...open.map((t) => doubtText(r, t))] : []), ...(heats.length > 1 ? ['', `The day (places in heat ${heats.join(', ')} added up)`, ...day.map((x) => `${x.place}. ${named(x.d)}, kart ${kartsOf(r, x.d)}: ${sumText(x)} = ${x.sum}`)] : []),
    ...heats.flatMap((h) => ['', `Heat ${h}${r.heats[h - 1] === 'Dry' ? '' : `, ${r.heats[h - 1]!.toLowerCase()}`}`, ...heatOf(r, h).map((x) => `${x.place}. ${named(x.d)}, kart ${kartAt(r, x.d, h)}: ${timeText(x.ms)}`), ...r.times.filter((t) => t.heat === h && t.struck && t.struck.why !== 'Typed wrong' && t.struck.why !== FIXED).map((t) => { const d = r.drivers.find((y) => y.id === t.driver)!; return `Struck out: ${named(d)}, kart ${kartAt(r, d, h)}, ${timeText(t.ms)}: ${t.struck!.why}` })]), '', `Drove too, and want your own places in the app? Make an account, join the club and say which one is you: ${new URL(to.club(r.club), location.href).href}`].join('\n')
}
/** "Heat 2, Milo Hart, kart 8: 43.238, not 34.238 (Corrected)". */
const changeText = (r: Race, x: { d: RaceDriver; heat: number; was: number | null; is: number | null; why: string }): string => `Heat ${x.heat}, ${named(x.d)}${x.d.name ? `, kart ${kartAt(r, x.d, x.heat)}` : ''}: ${x.is === null ? 'no time' : timeText(x.is)}${x.was === null ? ', none before' : `, not ${timeText(x.was)}`}${x.why && x.why !== FIXED && x.why !== 'Typed wrong' ? ` (${x.why})` : ''}`
const doubtText = (r: Race, t: RaceTime): string => { const d = r.drivers.find((x) => x.id === t.driver)!; return `Heat ${t.heat}, ${named(d)}${d.name ? `, kart ${kartAt(r, d, t.heat)}` : ''}: ${timeText(t.ms)} is under protest: ${t.doubt}` }
/** What is another since then, a line each; where it cannot be said what counted then, that it was touched. */
const putRight = (r: Race, from?: number): string[] => { const all = changed(r, from), at = from ?? sinceOf(r) ?? Infinity; return [...all.map((x) => changeText(r, x)), ...sinceFinal(r, from).filter((t) => !t.struck && t.back && t.back > at).map((t) => { const d = r.drivers.find((x) => x.id === t.driver)!; return `Heat ${t.heat}, ${named(d)}: ${timeText(t.ms)} counts again` }), ...(r.out && r.out.at > at ? [`${plural(r.out.n, 'driver')} taken out`] : [])] }
/** For who read the results already: what is another now, and who stands on top after it. */
export function newsText(r: Race, /** When they were told last. */ from?: number): string {
  const all = putRight(r, from), top = dayOf(r).slice(0, 3), open = r.times.filter((t) => t.doubt && !t.struck), was = movedOn(r, from)
  return [`${r.title}, ${daysText(r.on, r.on)}${all.length ? ': the results were changed' : ''}`, ...all.slice(0, 5), ...(all.length > 5 ? [`and ${all.length - 5} more`] : []), ...(open.length ? ['Not settled yet:', ...open.slice(0, 3).map((t) => doubtText(r, t))] : []), all.length ? 'Now:' : '', ...top.map((x) => { const m = was.find((y) => y.d.id === x.d.id); return `${x.place}. ${named(x.d)}${m?.was ? ` (${nth(m.was)} before)` : ''}` })].filter(Boolean).join('\n')
}
/** Told before, the club is told what is another since then, and not once more what it knows: the winner had changed twice, and the words had only the first (SRV-98). */
async function tellIt(r: Race): Promise<void> {
  const told = await ask<ClubPosts>('more/clubs/posts', [r.club]).then((p) => p.items.filter((x) => x.mine && x.text.includes(r.id) && /^\d+\. /m.test(x.text)).map((x) => x.changed ?? x.at).sort((a, b) => b - a)[0], () => undefined)
  await tellClub(r.club, told || sinceFinal(r).length || r.times.some((t) => t.doubt && !t.struck) ? newsText(r, told) : shortText(r), url(r.id))
}
/** For the club's page: who won, and the way to all of it. */
export function shortText(r: Race): string {
  const top = dayOf(r).slice(0, 3)
  return [`${r.title}, ${daysText(r.on, r.on)}`, ...top.map((x) => `${x.place}. ${named(x.d)}`), ...heatsIn(r).map((h) => { const w = heatOf(r, h).filter((x) => x.place === 1); return `Heat ${h}: ${w.map((x) => named(x.d)).join(' and ')} ${timeText(w[0]!.ms)}` })].join('\n')
}
const shares = 'share' in navigator
/** What goes out is seen before it does. */
function Out({ r, close }: { r: Race; close: () => void }) {
  const text = wholeText(r), copy = () => navigator.clipboard.writeText(text).then(() => { close(); toast('Copied: put it into a mail or a chat') }, oops)
  return (
    <div class="rd-text">
      <p class="k-meta">Whoever has it can read every name in it and pass it on. What you change later is not in it: send it again then.</p>
      {r.final ? null : <p><b>It says that this is not final yet.</b> {r.may ? 'Make the results final first, if they are.' : ''}</p>}
      <div class="bd-acts">{shares ? <button type="button" class="k-btn primary" onClick={() => void navigator.share({ text }).then(close, (e: Error) => { if (e.name !== 'AbortError') oops(e) })}>Send it</button> : null}<button type="button" class={shares ? 'k-btn' : 'k-btn primary'} onClick={() => void copy()}>Copy it</button></div>
      <pre aria-label="What goes out">{text}</pre>
    </div>
  )
}

/** One heat: what somebody took and how far behind, and no place added up of one. */
const Took = ({ all, id }: { all: readonly { d: RaceDriver; ms: number }[]; id: string }) => { const x = all.find((y) => y.d.id === id); return x ? <><b class="tnum">{timeText(x.ms)}</b><span class="k-meta tnum">{x.ms > all[0]!.ms ? `+${timeText(x.ms - all[0]!.ms)}` : ''}</span></> : null }
const tookText = (all: readonly { d: RaceDriver; ms: number }[], id: string): string => { const x = all.find((y) => y.d.id === id); return x ? `${timeText(x.ms)}${x.ms > all[0]!.ms ? `, ${timeText(x.ms - all[0]!.ms)} behind` : ''}` : '' }
/** What was posted from cameras that day: the other measure of it, which counts for no place here. */
function Beside({ r }: { r: Race }) {
  const days = useAsync(async () => (await daysOf(await hereOf(r.club))).filter((d) => d.laps.some((l) => l.on === r.on)), [r.club, r.on]).data
  return days?.length ? <ul class="rd-old">{days.map((d) => <li key={d.key}><a class="rd-posted" href={to.clubDay(r.club, d.key)}><Icon name="video-camera" size={18} /><span><b>Laps posted that day</b><span class="k-meta">{d.trackName} · {plural(d.laps.length, 'driver')} · they do not count here</span></span><Icon name="caret-right" size={18} /></a></li>)}</ul> : null
}
function Day({ r, act, open, go }: { r: Race; act: Act; open: (d: RaceDriver) => void; go: (h: number) => void }) {
  const rows = dayOf(r), me = who(), heats = heatsIn(r), alone = heats.length === 1 ? heatOf(r, heats[0]!) : null, ahead = r.on >= isoOf(Date.now()), since = sinceFinal(r), diffs = changed(r), /** Where what counted then cannot be known, or did not change by it: each step by itself. */ single = since.filter((t) => !diffs.some((x) => x.d.id === t.driver && x.heat === t.heat)), open_ = r.times.filter((t) => t.doubt && !t.struck), own = r.drivers.find((d) => d.user === me), [said, say] = useState(''), mine = own && rows.find((x) => x.d.id === own.id), went = movedOn(r), moves = went.filter((x) => x.place <= 3 || (x.was ?? 9) <= 3 || x.d.id === own?.id), before = own && moves.find((x) => x.d.id === own.id)
  /** By whom and when: once under those that were changed together. */
  const said_ = (x: { by?: number; at: number }): string => `${byWhom(r, x.by) ? `${byWhom(r, x.by)}, ` : ''}${whenText(x.at)}`
  if (!r.drivers.length) return r.may ? <section aria-labelledby="rd-d"><h2 id="rd-d">Who drives?</h2><List r={r} heat={null} act={act} /><p class="k-meta">You can begin without it: a kart that is typed with a time is added by itself.</p>{r.mine && ahead ? <div class="rd-tell"><p class="k-meta">Nobody is told of it by itself: it stands on the club’s page.</p><button type="button" class="k-btn" onClick={() => void tellClub(r.club, `${r.title}: ${daysText(r.on, r.on)}`, url(r.id), { on: r.on }).catch(oops)}><Icon name="paper-plane-tilt" size={18} />Tell the club when it is</button></div> : null}<button type="button" class="k-btn" onClick={() => go(1)}>Go to heat 1</button></section> : <p class="k-meta">{ahead ? `It is on ${daysText(r.on, r.on)}. Who drives and in which kart is written down then; its places stand here afterwards.` : 'Nobody is in it yet.'}</p>
  return (
    <>
      {r.may ? heats.map((h) => <Odd key={h} r={r} heat={h} open={open} />) : null}
      {r.may && rows.length ? <section class="rd-out" aria-label="Give out the results">
        {r.final ? <p><b>Final since {whenText(r.final)}</b></p> : <button type="button" class="k-btn primary big wide" onClick={() => { act({ k: 'final', on: true }); toast('Final. It can be taken back under “More”, at the top') }}><Icon name="flag-checkered" size={20} />Make these results final</button>}
        <div class="bd-acts">{r.mine ? <button type="button" class="k-btn" onClick={() => void tellIt(r).catch(oops)}><Icon name="paper-plane-tilt" size={18} />Tell the club</button> : null}<button type="button" class="k-btn" aria-haspopup="dialog" onClick={() => void openSheet({ title: 'For those without an account' }, (close) => <Out r={r} close={close} />)}><Icon name="share-network" size={18} />For those without an account</button></div>
        <p class="k-meta">The club reads it here. To anybody else it goes as text, with every name, place and time: you choose whom you send it to.{r.drivers.filter((d) => !d.user).length > r.drivers.length / 2 ? ` ${r.drivers.filter((d) => !d.user).length} of these ${r.drivers.length} are not known by an account: the club’s news does not reach them.` : ''}</p>
      </section> : null}
      {mine ? <div class="rd-own"><button type="button" onClick={() => open(own)}><b>You: {nth(mine.place)} of {rows.length}{before?.was ? `, ${nth(before.was)} before it was changed` : ''}</b><span>{alone ? (() => { const x = alone.find((y) => y.d.id === mine.d.id); return x ? `${timeText(x.ms)}${x.ms > alone[0]!.ms ? `, ${timeText(x.ms - alone[0]!.ms)} behind ${named(alone[0]!.d)}` : ''}` : 'No time' })() : heats.map((h, i) => { const t = heatOf(r, h).find((y) => y.d.id === mine.d.id); return `Heat ${h}: ${t ? `${nth(mine.places[i]!)}, ${timeText(t.ms)}` : 'no time'}` }).join(' · ')}</span>{(() => { const came = cameOn(heats.flatMap((h) => { const t = heatOf(r, h).find((y) => y.d.id === mine.d.id); return t ? [{ heat: h, ms: t.ms, is: r.heats[h - 1]! }] : [] })); return came ? <span>{came}</span> : null })()}</button>
        {own?.guess ? <Guess r={r} d={own} /> : null}
        {said ? <p class="k-meta" role="status">Everybody in the club sees that this is you. On the next race day it says so by itself, if you are written down as “{said}”. Pressed by mistake? Press your places, then “It is not me”.</p> : null}</div> : null}
      {open_.length ? <section class="rd-since" aria-labelledby="rd-n"><h2 id="rd-n">Not settled yet</h2><ul>{open_.map((t) => { const d = r.drivers.find((x) => x.id === t.driver)!; return <li key={`${t.driver} ${t.heat} ${t.ms}`}>Heat {t.heat}, kart {kartAt(r, d, t.heat)}{d.name ? `, ${d.name}` : ''}: <b class="tnum">{timeText(t.ms)}</b> is under protest: {t.doubt}</li> })}</ul><p class="k-meta">{open_.length === 1 ? 'It counts' : 'They count'} until that is decided.{r.may ? ' Press the driver to decide it.' : ''}</p></section> : null}
      {since.length || r.out ? <section class="rd-since" aria-labelledby="rd-s"><h2 id="rd-s">Changed since it was final</h2>
        {moves.length ? <p>{moves.slice(0, 4).map((x, i) => <span key={x.d.id}>{i ? ', ' : ''}<b>{x.d.id === own?.id ? 'You' : named(x.d)}</b> {nth(x.place)}{x.was ? ` (${nth(x.was)} before)` : ''}</span>)}{went.length > Math.min(4, moves.length) ? <> and {plural(went.length - Math.min(4, moves.length), 'other')} on another place than before</> : null}.</p> : null}
        <ul>{diffs.map((x, i) => <li key={`${x.d.id} ${x.heat}`}>Heat {x.heat}, kart {kartAt(r, x.d, x.heat)}{x.d.name ? `, ${x.d.name}` : ''}: {x.was === null ? null : <><s class="tnum">{timeText(x.was)}</s> </>}{x.is === null ? 'no time' : <b class="tnum">{timeText(x.is)}</b>}{x.why ? `. ${x.why}` : ''}{said_(x) === (diffs[i + 1] && said_(diffs[i + 1]!)) ? null : <span class="k-meta">{said_(x)}</span>}</li>)}
          {single.map((t) => { const d = r.drivers.find((x) => x.id === t.driver)!; const cut = !!t.struck && t.struck.at > sinceOf(r)!; return <li key={`${t.driver} ${t.heat} ${t.ms}`}>Heat {t.heat}, kart {kartAt(r, d, t.heat)}{d.name ? `, ${d.name}` : ''}: {cut ? <><s class="tnum">{timeText(t.ms)}</s> struck out, {t.struck!.why}</> : <><b class="tnum">{timeText(t.ms)}</b> {t.back ? 'counts again' : 'put in'}</>} <span class="k-meta">{byWhom(r, cut || t.back ? t.cut : t.by) ? `${byWhom(r, cut || t.back ? t.cut : t.by)}, ` : ''}{whenText(changedAt(t))}</span></li> })}{r.out ? <li>{plural(r.out.n, 'driver')} taken out: whoever stood behind moved up. Who stood where before is not known any more <span class="k-meta">{whenText(r.out.at)}</span></li> : null}</ul>
        {r.mine ? <><button type="button" class="k-btn" onClick={() => void tellIt(r).catch(oops)}><Icon name="paper-plane-tilt" size={18} />Tell the club what changed</button><p class="k-meta">Nobody is told by itself. What went out as text before is still as it was: send it again.</p></> : null}</section> : null}
      {!own && !r.may ? <Which r={r} done={say} /> : null}
      {/* Asked by four of four between two heats, and answered nowhere (SRV-101). */}
      {!r.may ? <Quicker club={r.club} /> : null}
      {rows.length ? <section aria-labelledby="rd-r">
        <div class="bd-top"><h2 id="rd-r">{alone ? (r.final ? 'Result' : 'Result so far') : r.final ? 'The day' : 'The day so far'}</h2><span class="k-meta">{alone ? (r.heats.length > 1 ? `Heat ${heats[0]} alone` : 'By the quickest lap') : `Places in heat ${heats.join(' + ')}, added up`}</span></div>
        <ol class="rd-rows">{rows.map((x) => <Row key={x.d.id} d={x.d} me={me} place={x.place} open={open} says={alone ? tookText(alone, x.d.id) : `${x.sum} in all: ${x.places.map((p, i) => (p ? `${nth(p)} in heat ${heats[i]}` : `no time in heat ${heats[i]}, counts ${x.counts[i]}`)).join(', ')}`} also={kartsOf(r, x.d) === x.d.kart ? [] : [`kart ${kartsOf(r, x.d)}`]}>{alone ? <Took all={alone} id={x.d.id} /> : <><b class="tnum">{x.sum}</b><span class="k-meta tnum">{sumText(x)}</span></>}</Row>)}</ol>
        {alone ? null : <details class="rd-rule"><summary>How the day is counted</summary><p class="k-meta">{RULE}</p></details>}
        <Beside r={r} />
      </section> : <section aria-labelledby="rd-n"><div class="bd-top"><h2 id="rd-n">Who drives</h2></div>{r.may ? <button type="button" class="k-btn primary" onClick={() => go(1)}>Type the times of heat 1</button> : null}<ul class="rd-rows">{[...r.drivers].sort((a, b) => parseInt(a.kart, 10) - parseInt(b.kart, 10)).map((d) => <Row key={d.id} d={d} me={me} open={open} />)}</ul></section>}
    </>
  )
}

/** Said to be somebody else just now: they are not asked at once whether it is them. */
const notMe = new Set<string>()
/** Known by a name that was typed, and it may be somebody else of that name: it stood there as "You: 1st" (SRV-98). */
function Guess({ r, d }: { r: Race; d: RaceDriver }) {
  const [busy, wait] = useState(false), say = (on: boolean): void => { wait(true); if (!on) notMe.add(`${r.id} ${d.id}`); void sayMe(r.id, d.id, on).catch(oops).finally(() => wait(false)) }
  return <div class="rd-guess" role="group" aria-label="Is it you?"><span class="k-meta">You are known here by your name alone. Is it you?</span><button type="button" class="k-btn small" disabled={busy} onClick={() => say(true)}>That is me</button><button type="button" class="k-btn small" disabled={busy} onClick={() => say(false)}>It is not me</button></div>
}
/** Somebody who drove, had no account then, and has one now. It is they who say it: who has the same name is not always the same person. */
function Which({ r, done }: { r: Race; done: (name: string) => void }) {
  const me = useAsync(() => api.me(), []).data, [busy, wait] = useState(false), d = me && r.drivers.filter((x) => !x.user && x.name.toLowerCase() === me.name.toLowerCase()), one = d?.length === 1 && !notMe.has(`${r.id} ${d[0]!.id}`) ? d[0]! : null
  if (!me) return null
  return <section class="rd-own" aria-label="Which one is you?">{one ? <><b>Are you {one.name}, kart {one.kart}?</b><button type="button" class="k-btn primary" disabled={busy} onClick={() => { wait(true); void sayMe(r.id, one.id, true).then(() => done(me.name), oops).finally(() => wait(false)) }}>That is me</button></> : <><b>Did you drive?</b><span>Press your name in the list, then “That is me”: your places stand on top then.</span></>}</section>
}

// ---- one driver ---------------------------------------------------------------------------------------------

/** The sheet over the page goes by what is there now, not by what was there as it was opened. */
function useRace(id: string): Race | null {
  const [r, set] = useState(() => seen(id)?.race ?? null)
  useEffect(() => onKept(() => set(seen(id)?.race ?? null)), [id])
  return r
}
const sameName = (a: string, b: string): boolean => a.toLowerCase().replace(/\s+/g, ' ').trim() === b.toLowerCase().replace(/\s+/g, ' ').trim()
const WHY = ['Cut the track', 'Typed wrong', 'Not a whole lap'] as const
function Driver({ id, driver, act, close }: { id: string; driver: string; act: Act; close: () => void }) {
  const r = useRace(id), d = r?.drivers.find((x) => x.id === driver), me = who(), [name, setName] = useState(d?.name ?? ''), [kart, setKart] = useState(d?.kart ?? ''), [asks, ask] = useState<string | null>(null), [other, write] = useState(''), [next, setNext] = useState<Record<number, string>>({}), [sure, setSure] = useState(false), [out, outs] = useState(false), [busy, wait] = useState(false), [did, say] = useState<{ h: number; what: string } | null>(null), own = useAsync(async () => (d?.user === me ? api.me() : null), [d?.user]).data
  if (!r || !d) return <p class="k-meta">This driver is not in it any more.</p>
  const k = kartOf(kart), taken = !!k && k !== d.kart && r.heats.some((_, i) => kartAt(r, d, i + 1) === d.kart && !r.karts.some((x) => x.driver === d.id && x.heat <= i + 1) && r.drivers.some((x) => x.id !== d.id && kartAt(r, x, i + 1) === k)), times = r.times.filter((t) => t.driver === d.id), heats = r.heats.map((_, i) => i + 1)
  const save = (e: Event) => { e.preventDefault(); if (!k || !KART.test(k) || taken) return; const is = name.replace(/\s+/g, ' ').trim().slice(0, RACE.name); act({ k: 'driver', id: d.id, kart: k, name: is, ...(d.bare ? { bare: !is } : {}) }); toast('Saved'); if (is !== d.name) close() /* its name stands over the sheet, and the old one stayed there */ }
  const nameOut = () => { act({ k: 'driver', id: d.id, kart: d.kart, name: '', bare: true }); close(); toast(`Their name is out: they stand there as kart ${d.kart}`) }
  const strike = (t: RaceTime, why: string) => { act({ k: 'strike', driver: d.id, heat: t.heat, ms: t.ms, why }); ask(null); write(''); say({ h: t.heat, what: `${timeText(t.ms)} struck out` }) }
  const doubt = (t: RaceTime, why: string) => { act({ k: 'doubt', driver: d.id, heat: t.heat, ms: t.ms, why }); ask(null); write(''); say({ h: t.heat, what: `${timeText(t.ms)} is under protest` }) }
  const more = (e: Event, heat: number) => { e.preventDefault(); const ms = msOf(next[heat] ?? ''); if (ms === null) return toast('A time looks like 43.512 or 1:03.250', { bad: true }); const old = times.find((t) => t.heat === heat && t.ms === ms); if (old) return toast(old.struck ? `${timeText(ms)} is struck out here: let it count again` : `${timeText(ms)} is there already`, { bad: true }); act({ k: 'time', driver: d.id, heat, ms }); setNext({ ...next, [heat]: '' }); say({ h: heat, what: `${timeText(ms)} added` }) }
  const now = did && heatOf(r, did.h).find((y) => y.d.id === d.id)
  const mine = (on: boolean | 'bare') => { if (on === false) notMe.add(`${id} ${d.id}`); wait(true); void sayMe(id, d.id, on).then(() => { if (on === 'bare') { close(); toast('Your name is out. Your times stand under the kart') } }, oops).finally(() => wait(false)) }
  return (
    <div class="rd-one">
      <Said n={asks ?? ''} text={asks ? asks[0] === '?' ? 'Why does somebody protest? Choose a reason' : 'It still counts. Why does it not? Choose a reason' : did ? `${did.what}. Heat ${did.h}: ${now ? `${timeText(now.ms)} counts, ${nth(now.place)}` : 'no time'}` : ''} />
      {r.may ? <form class="cb-form" onSubmit={save}>
        <div class="rd-names"><label>Kart<input value={kart} inputMode="numeric" maxLength={6} onInput={(e) => setKart(e.currentTarget.value)} /></label><label>Name<input value={name} maxLength={RACE.name} autocomplete="off" onInput={(e) => setName(e.currentTarget.value)} /></label></div>
        {taken ? <p class="bd-err" role="alert">Another driver has kart {k}.</p> : null}
        {name.trim() !== d.name || k !== d.kart ? <button type="submit" class="k-btn primary" disabled={!k || taken || (!name.trim() && !d.bare)}>Save the change</button> : null}
        {d.bare ? <p class="k-meta">{d.user === me ? 'Your name is out of it.' : 'They wanted their name out of it. No list that is pasted brings it back; typed here, everybody in the club reads it again.'}</p> : null}
      </form> : <p class="k-meta">Kart {kartsOf(r, d)}</p>}
      {heats.map((h) => {
        const all = times.filter((t) => t.heat === h).sort((a, b) => a.ms - b.ms), x = heatOf(r, h).find((y) => y.d.id === d.id)
        if (!all.length && !r.may) return <section key={h}><h3>Heat {h}</h3><p class="k-meta">{r.times.some((t) => t.heat === h) || r.final ? 'No time' : 'No times yet'}</p></section>
        const mineIs = x && d.user !== me ? heatOf(r, h).find((y) => y.d.user === me) : undefined
        return (
          <section key={h}>
            <h3>Heat {h}{x ? <span class="k-meta"> · {nth(x.place)}</span> : null}{r.karts.some((y) => y.driver === d.id) ? <span class="k-meta"> · kart {kartAt(r, d, h)}</span> : null}</h3>
            {mineIs && x ? <p>{mineIs.ms === x.ms ? 'The same time as you' : `${timeText(Math.abs(mineIs.ms - x.ms))} s ${x.ms < mineIs.ms ? 'quicker' : 'slower'} than you`}</p> : null}
            {all.length ? <ul>{all.map((t) => { const key = `${t.heat} ${t.ms}`; return (
              <li key={key}>
                <div>{t.struck ? <span><s class="tnum">{timeText(t.ms)}</s><span class="k-meta">Struck out: {t.struck.why}. {byWhom(r, t.cut) ? `${byWhom(r, t.cut)}, ` : ''}{whenText(t.struck.at)}</span></span> : <span><b class="tnum">{timeText(t.ms)}</b>{t.doubt ? <span class="k-meta">Under protest: {t.doubt}. It counts until that is decided</span> : null}{(t.ms === x?.ms && all.length > 1) || t.by !== undefined ? <span class="k-meta">{[t.ms === x?.ms && all.length > 1 ? 'Counts' : '', t.by === undefined ? '' : `typed by ${byWhom(r, t.by)}`].filter(Boolean).join(', ')}</span> : null}</span>}
                  {!r.may ? null : t.struck ? <button type="button" class="k-btn small" aria-label={`Let it count: ${timeText(t.ms)}`} onClick={() => { act({ k: 'strike', driver: d.id, heat: h, ms: t.ms, why: null }); say({ h, what: `${timeText(t.ms)} counts again` }) }}>Let it count</button> : asks === key || asks === `?${key}` ? <button type="button" class="k-btn small" onClick={() => ask(null)}>Cancel</button> : <span class="rd-two-b">{t.doubt ? null : <button type="button" class="k-btn small" aria-label={`Protest against ${timeText(t.ms)}`} onClick={() => { ask(`?${key}`); write(''); say(null) }}>Protest</button>}<button type="button" class="k-btn small" aria-label={t.doubt ? `Decide about ${timeText(t.ms)}` : `Strike out ${timeText(t.ms)}`} onClick={() => { ask(key); write(''); say(null) }}>{t.doubt ? 'Decide' : 'Strike out'}</button></span>}</div>
                {asks === key ? <div class="rd-why"><p><b>It still counts. Why does it not?</b><br /><span class="k-meta">Struck out once you say so. Everybody in the club reads it beside the time.</span></p><div>{[...(t.doubt && !WHY.some((w) => w === t.doubt) ? [t.doubt] : []), ...WHY].map((w) => <Chip key={w} onClick={() => strike(t, w)}>{w}</Chip>)}</div><form onSubmit={(e) => { e.preventDefault(); const w = other.replace(/\s+/g, ' ').trim(); if (w) strike(t, w) }}><input aria-label="Another reason" placeholder="Another reason" maxLength={RACE.why} value={other} onInput={(e) => write(e.currentTarget.value)} />{other.trim() ? <button type="submit" class="k-btn small">Strike out</button> : null}</form>
                  {t.doubt ? <button type="button" class="k-btn wide" onClick={() => { act({ k: 'doubt', driver: d.id, heat: h, ms: t.ms, why: null }); ask(null); say({ h, what: `${timeText(t.ms)} is settled` }) }}>It counts: the protest is settled</button> : null}</div> : null}
                {asks === `?${key}` ? <div class="rd-why"><p><b>Why does somebody protest?</b><br /><span class="k-meta">The time counts until you decide, and everybody in the club reads that it is not settled.</span></p><div>{[WHY[0], WHY[2]].map((w) => <Chip key={w} onClick={() => doubt(t, w)}>{w}</Chip>)}</div><form onSubmit={(e) => { e.preventDefault(); const w = other.replace(/\s+/g, ' ').trim(); if (w) doubt(t, w) }}><input aria-label="Another reason" placeholder="Another reason" maxLength={RACE.why} value={other} onInput={(e) => write(e.currentTarget.value)} />{other.trim() ? <button type="submit" class="k-btn small">Under protest</button> : null}</form></div> : null}
              </li>) })}</ul> : null}
            {r.may ? <form class="rd-next" onSubmit={(e) => more(e, h)}><input aria-label={`${all.length ? 'Another' : 'A'} time in heat ${h}`} inputMode="decimal" maxLength={10} placeholder={all.length && !x ? 'The next best time' : all.length ? 'Another time' : 'A time'} value={next[h] ?? ''} onInput={(e) => setNext({ ...next, [h]: e.currentTarget.value })} />{next[h] ? <button type="submit" class="k-btn small">Add</button> : null}</form> : null}
          </section>
        )
      })}
      {r.may ? <Karts r={r} d={d} act={act} /> : null}
      {!d.user && !r.drivers.some((x) => x.user === me) ? <button type="button" class="k-btn wide" disabled={busy} onClick={() => mine(true)}><Icon name="user-circle" size={18} />That is me</button> : null}
      {d.user && (d.user === me || r.may) ? <p class="rd-is"><span class="k-meta">{d.bare ? d.user === me ? `This is you, and your name is out of it. ${r.mine ? 'Nobody' : `Nobody but ${r.by?.name ?? 'who runs the club'}`} is told that it is you.` : 'Somebody in the club said that this is them, or is known as it, and the name is out.' : d.user === me ? `This is you, and everybody in the club sees it.${own ? ` On the next race day you are found by yourself, if you stand there as “${own.name}” and are in the club.` : ''} “It is not me” leaves the name where it is.` : 'Known as the driver of that name in the club.'}</span><button type="button" class="k-btn small" disabled={busy} onClick={() => mine(false)}>{d.user === me ? 'It is not me' : 'It is not them'}</button></p> : null}
      {d.user === me && !d.bare && !r.mine && own && sameName(d.name, own.name) ? <div class="rd-end">{out ? <><p class="k-meta">Everybody reads “Kart {d.kart}” instead; {r.by ? r.by.name : 'who runs the club'} still sees whose account it is. Your times and places stay, and nobody else moves. What was sent on as text before keeps your name. Only who runs the club can put it back.</p><div class="bd-acts"><button type="button" class="k-btn" disabled={busy} onClick={() => mine('bare')}>Take my name out</button><button type="button" class="k-btn" onClick={() => outs(false)}>Cancel</button></div></> : <button type="button" class="k-btn small" onClick={() => outs(true)}>Take my name out of these results</button>}</div> : null}
      {!r.may && r.by ? <Wrong r={r} d={d} close={close} /> : null}
      {/* Who helps takes out nobody who has a name, or times (server/src/domains/groups/races.ts). */}
      {r.may && d.name && (r.mine || !r.final) ? <div class="rd-end">{out ? <><p class="k-meta">Everybody reads “Kart {d.kart}” instead. Their times and places stay, and nobody else moves; no list that is pasted later brings the name back. It still stands in what you sent as text before, and in club news, if you wrote it there.</p><div class="bd-acts"><button type="button" class="k-btn" onClick={nameOut}>Take the name out</button><button type="button" class="k-btn" onClick={() => outs(false)}>Cancel</button></div></> : <button type="button" class="k-btn small" onClick={() => outs(true)}>They want their name out of it</button>}</div> : null}
      {r.mine || (r.may && !d.name && !times.length) ? <div class="rd-end">{sure ? <><p class="k-meta">{d.name ? 'Their name' : 'The kart'} and {plural(times.length, 'time')} go for good, and everybody after them moves up. For who was entered by mistake.</p><div class="bd-acts"><button type="button" class="k-btn" onClick={() => { act({ k: 'out', id: d.id }); close(); toast(`${named(d)} is not in it any more`) }}>Take them out</button><button type="button" class="k-btn" onClick={() => setSure(false)}>Cancel</button></div></> : <button type="button" class="k-btn small" onClick={() => setSure(true)}>Take them out of the race</button>}</div> : null}
    </div>
  )
}
/** Another kart from a heat on: it broke down, or two were swapped. The driver stays the same, and so do the heats before. */
function Karts({ r, d, act, at, done }: { r: Race; d: RaceDriver; act: Act; /** Open, from this heat on. */ at?: number; done?: () => void }) {
  const [on, open] = useState(!!at), [heat, from] = useState(at ?? Math.min(r.heats.length, 1 + Math.max(0, ...heatsIn(r)))), [kart, write] = useState(''), k = kartOf(kart), now = kartAt(r, d, heat), other = k && k !== now ? withKart(r, k, heat) : undefined, later = k && k !== now ? r.heats.map((_, i) => i + 1).filter((h) => h > heat).map((h) => withKart(r, k, h)).find((x) => x && x.id !== d.id) : undefined
  if (!on) return r.heats.length > 1 ? <button type="button" class="k-btn wide" onClick={() => open(true)}><Icon name="swap" size={18} />Another kart from a heat on</button> : null
  const give = (e: Event, swap: boolean) => {
    e.preventDefault()
    if (!k || k === now || (other && !swap)) return
    act({ k: 'kart', driver: d.id, heat, kart: k }, ...(other ? [{ k: 'kart' as const, driver: other.id, heat, kart: now }] : []))
    toast(other ? `From heat ${heat} on: ${named(d)} ${k}, ${named(other)} ${now}` : `${named(d)} has kart ${k} from heat ${heat} on`)
    open(false); write(''); done?.()
  }
  return (
    <form class="cb-form rd-karts" onSubmit={(e) => give(e, true)}>
      <div class="rd-few" role="group" aria-label="From which heat on"><span>From heat</span><div>{r.heats.map((_, i) => <Chip key={i} on={heat === i + 1} onClick={(e) => { e.preventDefault(); from(i + 1) }}>{i + 1}</Chip>)}</div></div>
      <label>Kart, instead of {now}<input ref={begins} value={kart} inputMode="numeric" maxLength={6} onInput={(e) => write(e.currentTarget.value)} /></label>
      {!other && later ? <p class="k-meta" role="status">{named(later)} has kart {k} in a later heat: give them another there too.</p> : null}
      {other && r.times.some((t) => t.heat >= heat && !t.struck && (t.driver === d.id || t.driver === other.id)) ? <p class="k-meta">There are times in it already. Which of them were driven in the other kart is asked after this.</p> : null}
      {other ? <p class="k-meta" role="status">{named(other)} has kart {k} in heat {heat}. Swap the two, and {named(other)} drives {now} from then on.</p> : null}
      <div class="bd-acts"><button type="submit" class="k-btn primary" disabled={!k || k === now}>{other ? `Swap with ${named(other)}` : 'Save'}</button><button type="button" class="k-btn" onClick={() => { open(false); done?.() }}>Cancel</button></div>
    </form>
  )
}
/** From where the times are typed: whose kart it was is known by its number alone. */
function Changed({ id, heat, act, close }: { id: string; heat: number; act: Act; close: () => void }) {
  const r = useRace(id), [kart, write] = useState(''), [k, find] = useState<string | null>(null), d = r && k ? withKart(r, k, heat) : undefined
  if (!r) return null
  return (
    <div class="rd-one">
      {/* Only once the number is whole: at the 1 of 12 it had kart 1, took the 2 for the new one, and offered to swap two who had nothing to do with it. */}
      {d ? null : <form class="cb-form" onSubmit={(e) => { e.preventDefault(); find(kartOf(kart)) }}><label>The kart they had<input ref={begins} value={kart} inputMode="numeric" enterkeyhint="next" maxLength={6} onInput={(e) => { write(e.currentTarget.value); find(null) }} /></label><button type="submit" class="k-btn primary" disabled={!kartOf(kart)}>Next</button></form>}
      {d ? <><p class="rd-name"><b>{named(d)}</b></p><Karts key={d.id} r={r} d={d} act={act} at={heat} done={close} /></> : k ? <p class="k-meta" role="status">Nobody has kart {k} in heat {heat}.</p> : <p class="k-meta">It broke down, or two were swapped. The heats before keep the karts that were driven in them.</p>}
    </div>
  )
}
/** Only who keeps the race corrects it; whoever finds something wrong writes to them, with what it is about already said. */
function Wrong({ r, d, close }: { r: Race; d: RaceDriver; close: () => void }) {
  const [text, write] = useState<string | null>(null), [busy, wait] = useState(false), by = r.by!, key = useRef(crypto.randomUUID()).current
  if (text === null) return <div class="rd-end"><p class="k-meta">A time or a place that is wrong only {by.name}, who runs the club, {r.hands.some((h) => !h.off) ? 'and who types for them ' : ''}can change.</p><button type="button" class="k-btn wide" onClick={() => write(`${r.title}, kart ${d.kart}: `)}><Icon name="chat-circle" size={18} />Something is wrong: tell {by.name}</button></div>
  const go = async (e: Event) => { e.preventDefault(); wait(true); try { const t = await startThread([by.handle]); await send(t.id, { key, text: text.trim() }); close(); toast(`Sent to ${by.name}`, { action: { label: 'Open', run: () => { location.hash = to.messages(t.id) } } }) } catch (x) { oops(x); wait(false) } }
  return <form class="cb-form rd-end" onSubmit={(e) => void go(e)}><label>What is wrong?<textarea ref={begins} rows={3} maxLength={500} value={text} onInput={(e) => write(e.currentTarget.value)} /></label><button type="submit" class="k-btn primary" disabled={busy || !text.trim()}>{busy ? 'Sending' : `Send to ${by.name}`}</button><p class="k-meta">A message to {by.name} alone: nobody else learns that you wrote. {by.name} decides, and can answer you there.</p></form>
}

// ---- the day itself -----------------------------------------------------------------------------------------

function About({ id, act, close }: { id: string; act: Act; close: () => void }) {
  const r = useRace(id), [title, name] = useState(r?.title ?? ''), [on, day] = useState(r?.on ?? ''), [sure, setSure] = useState(false), [list, paste] = useState(false)
  if (!r) return null
  const same = title.trim() === r.title && on === r.on
  return (
    <div class="rd-one">
      <form class="cb-form" onSubmit={(e) => { e.preventDefault(); act({ k: 'day', title: title.trim(), on, heats: r.heats.length }); close() }}>
        <label>Name<input value={title} maxLength={RACE.title} autocomplete="off" onInput={(e) => name(e.currentTarget.value)} /></label><label>Day<input type="date" required value={on} onInput={(e) => day(e.currentTarget.value)} /></label>
        {same ? null : <button type="submit" class="k-btn primary" disabled={!title.trim() || !on}>Save the change</button>}
      </form>
      {list ? <List r={r} heat={null} act={act} close={() => paste(false)} /> : <button type="button" class="k-btn wide" onClick={() => paste(true)}><Icon name="list" size={18} />Add drivers</button>}
      {r.heats.length < RACE.heats ? <button type="button" class="k-btn wide" onClick={() => { act({ k: 'day', title: r.title, on: r.on, heats: r.heats.length + 1 }); close(); location.replace(`#/race/${encodeURIComponent(r.id)}?heat=${r.heats.length + 1}`) }}><Icon name="plus" size={18} />One more heat</button> : null}
      {r.final ? <><button type="button" class="k-btn wide" onClick={() => { act({ k: 'final', on: false }); close() }}>It is not final yet</button><p class="k-meta">{r.first || Date.now() - r.final > STOOD ? 'What was changed since it was final first stays on the page. ' : ''}Is one time alone not settled? Press its driver, then “Protest”: the rest stays final.</p></> : null}
      <div class="rd-end">{sure ? <><p class="k-meta">Every name, time and place of it goes for good, for everybody.</p><div class="bd-acts"><button type="button" class="k-btn" onClick={() => void dropRace(id).then(() => { close(); location.hash = to.club(r.club); toast('Race day deleted') }, oops)}>Delete it</button><button type="button" class="k-btn" onClick={() => setSure(false)}>Cancel</button></div></> : <button type="button" class="k-btn small" onClick={() => setSure(true)}>Delete this race day</button>}</div>
    </div>
  )
}
