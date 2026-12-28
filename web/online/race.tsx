// A race day (SRV-98): who runs the club types it in the paddock, in one hand and without a line; everybody in the club reads who came where, what was struck out and why. Nothing of it is a lap of anybody's in the app: it is
// what a timekeeper said, and counts for no board or record.
import { LANG } from '../src/kit/lang'
import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { changedAt, heatOf, heatsIn, dayOf, driverId, otherNames, KART, kartOf, linesOf, msOf, opsOf, RACE, sinceFinal, step, type Race, type RaceDriver, type RaceOp, type RaceTime } from '../src/clubs/race'
import { tellClub } from '../src/clubs/tell'
import { daysText } from '../src/clubs/words'
import { send, startThread } from '../src/community/api/messages'
import { onKept as onTouched } from '../src/community/store'
import { Chip, Empty, Segmented, Skeleton } from '../src/kit/controls'
import { Icon } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import { toast } from '../src/kit/toast'
import type { PageProps } from '../src/pages/index'
import { CONDITIONS } from '../src/social/contracts'
import { to } from '../src/social/routes'
import { failed, Heading, lineOf, plural } from '../src/social/ui'
import { dropRace, fetchRace, forget, onKept, put, sayMe, seen, sends, unwritten, type Seen } from './raceKeep'
import { who } from './seen'
import '../src/boards/board.css'
import '../src/clubs/clubs.css'
import './race.css'

/** "43.512", "1:03.250": as it was read aloud, with all three places. */
export const timeText = (ms: number): string => { const m = Math.floor(ms / 6e4), s = ((ms % 6e4) / 1000).toFixed(3); return m ? `${m}:${s.padStart(6, '0')}` : s }
const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
const named = (d: RaceDriver): string => d.name || `Kart ${d.kart}`
const oops = (e: unknown): void => { toast(failed(e), { bad: true }) }
const whenText = (ms: number): string => new Intl.DateTimeFormat(LANG, { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms)
/** What was just opened to be written in has the cursor, after what stands there: `autofocus` is heard only as a page loads, and the first words went nowhere. */
const begins = (el: HTMLTextAreaElement | null): void => { if (el && !el.dataset.at) { el.dataset.at = '1'; el.focus(); el.setSelectionRange(el.value.length, el.value.length) } }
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
  const r = s.race, mine = !!r.mine, heat = Number(tab) >= 1 && Number(tab) <= r.heats.length ? Number(tab) : 0
  const go = (h: number | string) => location.replace(`#/race/${encodeURIComponent(r.id)}${Number(h) ? `?heat=${h}` : ''}`)
  const act = (...ops: RaceOp[]): void => { try { put(r.club, r.id, ops) } catch (e) { oops(e) } }
  const open = (d: RaceDriver) => void openSheet({ title: `Kart ${d.kart}` }, (close) => <Driver id={r.id} driver={d.id} act={act} close={close} />)
  return (
    <div class="bd rd">
      <header class="k-top">
        <a class="k-icon-btn" href={to.club(r.club)} aria-label="Back to the club"><Icon name="arrow-left" /></a>
        <div><Heading title={r.title || 'Race day'} /><p class="k-meta">{r.on ? daysText(r.on, r.on) : ''} · {plural(r.drivers.length, 'driver')} · {r.final ? 'Final' : 'Not final yet'}</p></div>
        {mine ? <button type="button" class="k-icon-btn" aria-haspopup="dialog" aria-label="More about this race day" title="More" onClick={() => void openSheet({ title: r.title || 'Race day' }, (close) => <About id={r.id} act={act} close={close} />)}><Icon name="dots-three" /></button> : null}
      </header>
      {mine ? <Going s={s} /> : null}
      <Segmented look="tabs" label="Parts of the race day" class="cb-tabs" value={String(heat)} options={[{ value: '0', label: 'Day' }, ...r.heats.map((_, i) => ({ value: String(i + 1), label: `Heat ${i + 1}` }))]} onChange={go} />
      {heat ? <Heat key={heat} r={r} heat={heat} act={act} open={open} /> : <Day r={r} act={act} open={open} go={go} />}
      {mine ? null : <p class="k-meta">{r.by ? `Written down by ${r.by.name}, who runs the club. ` : ''}Only drivers in the club read this. Whoever has no account sees nothing of it here, and no name of it is shown to strangers.</p>}
    </div>
  )
}

/** Whether all that was typed has got there: the one thing somebody asks themselves in a paddock before they put the phone away. */
function Going({ s }: { s: Seen }) {
  const r = s.race
  if (s.wrong) return <div class="rd-line bad" role="alert"><Icon name="warning-circle" size={20} /><span><b>The server did not take the last {plural(s.due, 'entry', 'entries')}</b><span class="k-meta">{s.wrong}</span></span><button type="button" class="k-btn small" onClick={() => void sends(true)}>Try again</button><button type="button" class="k-btn small" onClick={() => forget(r.id)}>Throw them away</button></div>
  if (s.out) return <div class="rd-line bad" role="alert"><Icon name="warning-circle" size={20} /><span><b>You are signed out</b><span class="k-meta">{plural(s.due, 'entry', 'entries')} kept on this phone until you sign in again.</span></span><button type="button" class="k-btn small primary" onClick={() => void import('./signin').then((m) => m.enters(true)).then((there) => { if (there) void sends(true) }, oops)}>Sign in</button></div>
  if (unwritten(r.id)) return <p class="rd-line bad" role="alert"><Icon name="warning-circle" size={20} /><span>This browser keeps nothing: leave this page open until all is sent.</span></p>
  return <p class="rd-line" role="status"><Icon name={s.due ? 'clock' : 'check'} size={18} /><span>{s.due ? `${plural(s.due, 'entry', 'entries')} not sent yet: kept on this phone, and sent when there is a line` : 'All of it is sent'}</span></p>
}

// ---- a heat -------------------------------------------------------------------------------------------------

type Act = (...ops: RaceOp[]) => void
function Heat({ r, heat, act, open }: { r: Race; heat: number; act: Act; open: (d: RaceDriver) => void }) {
  const rows = heatOf(r, heat), me = who(), is = r.heats[heat - 1]!, without = r.drivers.filter((d) => !rows.some((x) => x.d.id === d.id)), struck = (d: RaceDriver) => r.times.filter((t) => t.driver === d.id && t.heat === heat && t.struck)
  const surface = is === 'Dry' ? 'Dry track' : is === 'Damp' ? 'Damp track' : 'Wet track'
  return (
    <>
      {r.mine ? <Entry r={r} heat={heat} act={act} /> : null}
      <section aria-labelledby="rd-h">
        <div class="bd-top"><h2 id="rd-h">Heat {heat}</h2><span class="k-meta">{surface}{rows.length ? ` · ${plural(rows.length, 'time')}` : ''}</span></div>
        {rows.length ? <ol class="rd-rows">{rows.map((x) => <Row key={x.d.id} d={x.d} me={me} place={x.place} open={open} under={struck(x.d)}><b class="tnum">{timeText(x.ms)}</b><span class="k-meta tnum">{x.ms === rows[0]!.ms ? '' : `+${timeText(x.ms - rows[0]!.ms)}`}</span></Row>)}</ol>
          : <p class="k-meta">{r.mine ? 'No time yet. Type one, or paste the list.' : 'No time of this heat yet.'}</p>}
      </section>
      {rows.length && without.length ? <section aria-labelledby="rd-w"><h2 id="rd-w">No time in this heat</h2><ul class="rd-rows">{without.map((d) => <Row key={d.id} d={d} me={me} open={open} under={struck(d)} />)}</ul></section> : null}
    </>
  )
}
function Row(props: { d: RaceDriver; me: string; place?: number; open: (d: RaceDriver) => void; under?: readonly RaceTime[]; children?: ComponentChildren }) {
  const { d } = props, own = !!d.user && d.user === props.me
  return (
    <li class={own ? 'me' : undefined}>
      <button type="button" onClick={() => props.open(d)}>
        <span class="rd-pos">{props.place ?? ''}</span><span class="rd-kart" aria-label={`Kart ${d.kart}`}>{d.kart}</span>
        <span class="rd-who"><b>{named(d)}{own ? ' (you)' : ''}</b>{props.under?.map((t) => <span key={t.ms} class="k-meta"><s class="tnum">{timeText(t.ms)}</s> struck out: {t.struck!.why}</span>)}</span>
        <span class="rd-fig">{props.children}</span>
      </button>
    </li>
  )
}

/** One time after another: kart, Next, time, Done, and the cursor is at the kart again. */
function Entry({ r, heat, act }: { r: Race; heat: number; act: Act }) {
  const [kart, setKart] = useState(''), [time, setTime] = useState(''), [wrong, say] = useState(''), [last, did] = useState<{ d: string; ms: number } | null>(null), [list, paste] = useState<string | null>(null), a = useRef<HTMLInputElement>(null), b = useRef<HTMLInputElement>(null)
  const k = kartOf(kart), d = k ? r.drivers.find((x) => x.kart === k) : undefined, rows = heatOf(r, heat), l = last && rows.find((x) => x.d.id === last.d), there = last && r.drivers.find((x) => x.id === last.d)
  const add = (e: Event) => {
    e.preventDefault()
    if (!k) { say('Which kart?'); return a.current?.focus() }
    if (!time.trim()) return b.current?.focus()
    const ms = msOf(time)
    if (ms === null) { say('A time looks like 43.512 or 1:03.250'); return b.current?.focus() }
    const old = d && r.times.find((t) => t.driver === d.id && t.heat === heat && t.ms === ms)
    if (old) { say(old.struck ? `Kart ${k}: that time is struck out` : `Kart ${k} has that time already`); return b.current?.select() }
    const id = d?.id ?? driverId(r, k)
    act(...(d ? [] : [{ k: 'driver' as const, id, kart: k, name: '' }]), { k: 'time', driver: id, heat, ms })
    did({ d: id, ms }); setKart(''); setTime(''); say(''); a.current?.focus()
  }
  // A whole list put into the small field is the list.
  const pasted = (e: ClipboardEvent) => { const t = e.clipboardData?.getData('text') ?? ''; if (t.trim().includes('\n')) { e.preventDefault(); paste(t) } }
  return (
    <section class="rd-entry" aria-label={`Times of heat ${heat}`}>
      <div class="rd-few" role="group" aria-label="The track in this heat"><span>Track</span><div>{CONDITIONS.map((c) => <Chip key={c} on={r.heats[heat - 1] === c} onClick={() => act({ k: 'heat', heat, is: c })}>{c}</Chip>)}</div></div>
      {list !== null ? <List r={r} heat={heat} act={act} start={list} close={() => paste(null)} /> : <>
        <form onSubmit={add} autocomplete="off">
          <label>Kart<input ref={a} value={kart} inputMode="numeric" enterkeyhint="next" maxLength={6} onPaste={pasted} onInput={(e) => { setKart(e.currentTarget.value); say('') }} /></label>
          <label>Time<input ref={b} value={time} inputMode="decimal" enterkeyhint="done" maxLength={10} placeholder="43.512" onPaste={pasted} onInput={(e) => { setTime(e.currentTarget.value); say('') }} /></label>
          <button type="submit" class="k-btn primary">Add</button>
        </form>
        <p class="rd-said" role="status">{wrong ? <span class="bd-err">{wrong}</span> : k ? (d ? <>Kart {k}: <b>{named(d)}</b></> : `No kart ${k} yet: it is added without a name`) : last && there && l ? <><span>Kart {there.kart}, <b>{named(there)}</b>, {timeText(last.ms)}: {nth(l.place)} so far</span><button type="button" class="k-btn small" onClick={() => { act({ k: 'strike', driver: last.d, heat, ms: last.ms, why: 'Typed wrong' }); did(null) }}>Typed wrong</button></> : 'The quickest time counts; a second one of a kart is kept beside it.'}</p>
        <button type="button" class="k-btn small rd-paste" onClick={() => paste('')}><Icon name="list" size={18} />Paste a list</button>
      </>}
    </section>
  )
}
/** A list out of a mail or a table, and what was read in it before it goes in. `heat` null: the drivers alone. */
function List({ r, heat, act, start = '', close }: { r: Race; heat: number | null; act: Act; start?: string; close?: () => void }) {
  const [text, write] = useState(start), { rows, bad } = useMemo(() => linesOf(text), [text]), ops = useMemo(() => opsOf(r, rows, heat), [r, rows, heat]), other = useMemo(() => otherNames(r, rows), [r, rows]), times = ops.filter((o) => o.k === 'time').length, news = ops.filter((o) => o.k === 'driver').length, n = heat ? times || news : news
  const after = useMemo(() => ops.reduce((x, o) => step(x, o, 0), r), [r, ops]), none = heat && times ? after.drivers.filter((d) => !after.times.some((t) => t.driver === d.id && t.heat === heat && !t.struck)).map((d) => d.kart).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)) : []
  const go = (e: Event) => { e.preventDefault(); for (let i = 0; i < ops.length; i += RACE.ops) act(...ops.slice(i, i + RACE.ops)); toast(heat && times ? `${plural(times, 'time')} in heat ${heat}` : `${plural(news, 'driver')} in it`); write(''); close?.() }
  return (
    <form class="cb-form rd-list" onSubmit={go}>
      <textarea ref={begins} rows={6} aria-label={heat ? `The list of heat ${heat}` : 'The drivers'} placeholder={heat ? '12 Hana Ito 43.512\n8 44.105' : '12 Hana Ito\n8 Milo Hart'} value={text} onInput={(e) => write(e.currentTarget.value)} />
      <p class="k-meta" role="status">{!text.trim() ? `One a line: the kart, ${heat ? 'the time, with or without the name between' : 'then the name'}.` : `Read: ${heat ? `${plural(times, 'new time')}${news ? `, ${plural(news, 'new driver')}` : ''}` : plural(news, 'new driver')}${!ops.length && rows.length ? '. All of it is there already' : ''}.${none.length ? ` No time yet for kart ${none.slice(0, 12).join(', ')}${none.length > 12 ? ` and ${none.length - 12} more` : ''}.` : ''}`}</p>
      {other.length ? <div class="rd-bad" role="alert"><b>{plural(other.length, 'kart')} {other.length === 1 ? 'has' : 'have'} another name in the list. {heat ? 'The time goes to the kart' : 'The name here stays'}:</b>{other.slice(0, 5).map((x) => <span key={x.kart}>{x.kart}: {x.here} here, {x.list} in the list</span>)}{other.length > 5 ? <span>and {other.length - 5} more</span> : null}</div> : null}
      {bad.length ? <div class="rd-bad" role="alert"><b>{plural(bad.length, 'line')} could not be read for certain, and {bad.length === 1 ? 'is' : 'are'} left out:</b>{bad.slice(0, 5).map((l, i) => <span key={i}>{l}</span>)}{bad.length > 5 ? <span>and {bad.length - 5} more</span> : null}</div> : null}
      <div class="bd-acts"><button type="submit" class="k-btn primary" disabled={!n}>{heat ? (times ? `Put in ${plural(times, 'time')}` : `Put in ${plural(news, 'driver')}`) : `Put in ${plural(news, 'driver')}`}</button>{close ? <button type="button" class="k-btn" onClick={close}>Cancel</button> : null}</div>
    </form>
  )
}

// ---- the day ------------------------------------------------------------------------------------------------

const RULE = 'The places of all heats added up, the fewest first. Level: the better single place, then the better last heat. No time in a heat counts one place after its last.'
/** Everybody and every heat, for those who have no account: it leaves the app by the hand of who sends it. */
export function wholeText(r: Race): string {
  const heats = heatsIn(r), day = dayOf(r)
  return [`${r.title}, ${daysText(r.on, r.on)}${r.final ? '' : ' (not final yet)'}`, ...(heats.length > 1 ? ['', `The day (places in heat ${heats.join(', ')} added up)`, ...day.map((x) => `${x.place}. ${named(x.d)}, kart ${x.d.kart}: ${x.places.map((p) => p ?? '-').join(' + ')} = ${x.sum}`)] : []),
    ...heats.flatMap((h) => ['', `Heat ${h}${r.heats[h - 1] === 'Dry' ? '' : `, ${r.heats[h - 1]!.toLowerCase()}`}`, ...heatOf(r, h).map((x) => `${x.place}. ${named(x.d)}, kart ${x.d.kart}: ${timeText(x.ms)}`), ...r.times.filter((t) => t.heat === h && t.struck && t.struck.why !== 'Typed wrong').map((t) => { const d = r.drivers.find((y) => y.id === t.driver)!; return `Struck out: ${named(d)}, kart ${d.kart}, ${timeText(t.ms)}: ${t.struck!.why}` })])].join('\n')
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
      <pre tabIndex={0} aria-label="What goes out">{text}</pre>
      <div class="bd-acts">{shares ? <button type="button" class="k-btn primary" onClick={() => void navigator.share({ text }).then(close, (e: Error) => { if (e.name !== 'AbortError') oops(e) })}>Send it</button> : null}<button type="button" class={shares ? 'k-btn' : 'k-btn primary'} onClick={() => void copy()}>Copy it</button></div>
    </div>
  )
}

function Day({ r, act, open, go }: { r: Race; act: Act; open: (d: RaceDriver) => void; go: (h: number) => void }) {
  const rows = dayOf(r), me = who(), heats = heatsIn(r), since = sinceFinal(r), own = r.drivers.find((d) => d.user === me), mine = own && rows.find((x) => x.d.id === own.id)
  if (!r.drivers.length) return r.mine ? <section aria-labelledby="rd-d"><h2 id="rd-d">Who drives?</h2><List r={r} heat={null} act={act} /><p class="k-meta">You can begin without it: a kart that is typed with a time is added by itself.</p><button type="button" class="k-btn" onClick={() => go(1)}>Go to heat 1</button></section> : <p class="k-meta">Nobody is in it yet.</p>
  return (
    <>
      {r.mine && rows.length ? <section class="rd-out" aria-label="Give out the results">
        {r.final ? <p><b>Final since {whenText(r.final)}</b></p> : <button type="button" class="k-btn primary big wide" onClick={() => act({ k: 'final', on: true })}><Icon name="flag-checkered" size={20} />Make these results final</button>}
        <div class="bd-acts"><button type="button" class="k-btn" onClick={() => void tellClub(r.club, shortText(r), url(r.id)).catch(oops)}><Icon name="paper-plane-tilt" size={18} />Tell the club</button><button type="button" class="k-btn" aria-haspopup="dialog" onClick={() => void openSheet({ title: 'For those without an account' }, (close) => <Out r={r} close={close} />)}><Icon name="share-network" size={18} />For those without an account</button></div>
        <p class="k-meta">The club reads it here. To anybody else it goes as text, with every name, place and time: you choose whom you send it to.</p>
      </section> : null}
      {since.length || r.out ? <section class="rd-since" aria-labelledby="rd-s"><h2 id="rd-s">Changed since it was final</h2><ul>{since.map((t) => { const d = r.drivers.find((x) => x.id === t.driver)!; const cut = !!t.struck && t.struck.at > r.final!; return <li key={`${t.driver} ${t.heat} ${t.ms}`}>Heat {t.heat}, kart {d.kart}, {named(d)}: {cut ? <><s class="tnum">{timeText(t.ms)}</s> struck out, {t.struck!.why}</> : <><b class="tnum">{timeText(t.ms)}</b> {t.back ? 'counts again' : 'put in'}</>} <span class="k-meta">{r.by ? `${r.mine ? 'You' : r.by.name}, ` : ''}{whenText(changedAt(t))}</span></li> })}{r.out ? <li>{plural(r.out.n, 'driver')} taken out <span class="k-meta">{whenText(r.out.at)}</span></li> : null}</ul></section> : null}
      {mine ? <p class="rd-own"><b>You: {nth(mine.place)} of {rows.length}</b><span>{heats.map((h, i) => `Heat ${h}: ${mine.places[i] ? nth(mine.places[i]!) : 'no time'}`).join(' · ')}</span></p> : null}
      {rows.length ? <section aria-labelledby="rd-r">
        <div class="bd-top"><h2 id="rd-r">{r.final ? 'The day' : 'The day so far'}</h2><span class="k-meta">{heats.length > 1 ? `Places in heat ${heats.join(' + ')}, added up` : `Heat ${heats[0]} alone`}</span></div>
        <ol class="rd-rows">{rows.map((x) => <Row key={x.d.id} d={x.d} me={me} place={x.place} open={open}><b class="tnum">{x.sum}</b>{heats.length > 1 ? <span class="k-meta tnum">{x.places.map((p) => p ?? '–').join(' + ')}</span> : null}</Row>)}</ol>
        <p class="k-meta">{RULE}</p>
      </section> : <section aria-labelledby="rd-n"><div class="bd-top"><h2 id="rd-n">Who drives</h2></div>{r.mine ? <button type="button" class="k-btn primary" onClick={() => go(1)}>Type the times of heat 1</button> : null}<ul class="rd-rows">{[...r.drivers].sort((a, b) => parseInt(a.kart, 10) - parseInt(b.kart, 10)).map((d) => <Row key={d.id} d={d} me={me} open={open} />)}</ul></section>}
    </>
  )
}

// ---- one driver ---------------------------------------------------------------------------------------------

/** The sheet over the page goes by what is there now, not by what was there as it was opened. */
function useRace(id: string): Race | null {
  const [r, set] = useState(() => seen(id)?.race ?? null)
  useEffect(() => onKept(() => set(seen(id)?.race ?? null)), [id])
  return r
}
const WHY = ['Cut the track', 'Typed wrong', 'Another kart'] as const
function Driver({ id, driver, act, close }: { id: string; driver: string; act: Act; close: () => void }) {
  const r = useRace(id), d = r?.drivers.find((x) => x.id === driver), me = who(), [name, setName] = useState(d?.name ?? ''), [kart, setKart] = useState(d?.kart ?? ''), [asks, ask] = useState<string | null>(null), [other, write] = useState(''), [next, setNext] = useState<Record<number, string>>({}), [sure, setSure] = useState(false), [busy, wait] = useState(false)
  if (!r || !d) return <p class="k-meta">This driver is not in it any more.</p>
  const k = kartOf(kart), taken = k !== d.kart && r.drivers.some((x) => x.kart === k), times = r.times.filter((t) => t.driver === d.id), heats = r.heats.map((_, i) => i + 1)
  const save = (e: Event) => { e.preventDefault(); if (!k || !KART.test(k) || taken) return; act({ k: 'driver', id: d.id, kart: k, name: name.replace(/\s+/g, ' ').trim().slice(0, RACE.name) }); toast('Saved') }
  const strike = (t: RaceTime, why: string) => { act({ k: 'strike', driver: d.id, heat: t.heat, ms: t.ms, why }); ask(null); write('') }
  const more = (e: Event, heat: number) => { e.preventDefault(); const ms = msOf(next[heat] ?? ''); if (ms === null) return toast('A time looks like 43.512 or 1:03.250', { bad: true }); act({ k: 'time', driver: d.id, heat, ms }); setNext({ ...next, [heat]: '' }) }
  const mine = (on: boolean) => { wait(true); void sayMe(id, d.id, on).catch(oops).finally(() => wait(false)) }
  return (
    <div class="rd-one">
      {r.mine ? <form class="cb-form" onSubmit={save}>
        <div class="rd-names"><label>Kart<input value={kart} inputMode="numeric" maxLength={6} onInput={(e) => setKart(e.currentTarget.value)} /></label><label>Name<input value={name} maxLength={RACE.name} autocomplete="off" onInput={(e) => setName(e.currentTarget.value)} /></label></div>
        {taken ? <p class="bd-err" role="alert">Another driver has kart {k}.</p> : null}
        {name.trim() !== d.name || k !== d.kart ? <button type="submit" class="k-btn primary" disabled={!k || taken || !name.trim()}>Save the change</button> : null}
      </form> : <p class="rd-name"><b>{named(d)}</b></p>}
      {heats.map((h) => {
        const all = times.filter((t) => t.heat === h).sort((a, b) => a.ms - b.ms), x = heatOf(r, h).find((y) => y.d.id === d.id)
        if (!all.length && !r.mine) return <section key={h}><h3>Heat {h}</h3><p class="k-meta">No time</p></section>
        return (
          <section key={h}>
            <h3>Heat {h}{x ? <span class="k-meta"> · {nth(x.place)}</span> : null}</h3>
            {all.length ? <ul>{all.map((t) => { const key = `${t.heat} ${t.ms}`; return (
              <li key={key}>
                <div>{t.struck ? <span><s class="tnum">{timeText(t.ms)}</s><span class="k-meta">Struck out: {t.struck.why}. {r.by ? `${r.mine ? 'You' : r.by.name}, ` : ''}{whenText(t.struck.at)}</span></span> : <span><b class="tnum">{timeText(t.ms)}</b>{t.ms === x?.ms && all.length > 1 ? <span class="k-meta">Counts</span> : null}</span>}
                  {!r.mine ? null : t.struck ? <button type="button" class="k-btn small" onClick={() => act({ k: 'strike', driver: d.id, heat: h, ms: t.ms, why: null })}>Let it count</button> : asks === key ? <button type="button" class="k-btn small" onClick={() => ask(null)}>Cancel</button> : <button type="button" class="k-btn small" onClick={() => { ask(key); write('') }}>Strike out</button>}</div>
                {asks === key ? <div class="rd-why"><p class="k-meta">Why? Everybody in the club reads it beside the time.</p><div>{WHY.map((w) => <Chip key={w} onClick={() => strike(t, w)}>{w}</Chip>)}</div><form onSubmit={(e) => { e.preventDefault(); const w = other.replace(/\s+/g, ' ').trim(); if (w) strike(t, w) }}><input aria-label="Another reason" placeholder="Another reason" maxLength={RACE.why} value={other} onInput={(e) => write(e.currentTarget.value)} /><button type="submit" class="k-btn small" disabled={!other.trim()}>Strike out</button></form></div> : null}
              </li>) })}</ul> : null}
            {r.mine ? <form class="rd-next" onSubmit={(e) => more(e, h)}><input aria-label={`${all.length ? 'Another' : 'A'} time in heat ${h}`} inputMode="decimal" maxLength={10} placeholder={all.length && !x ? 'The next best time' : all.length ? 'Another time' : 'A time'} value={next[h] ?? ''} onInput={(e) => setNext({ ...next, [h]: e.currentTarget.value })} />{next[h] ? <button type="submit" class="k-btn small">Add</button> : null}</form> : null}
          </section>
        )
      })}
      {!d.user && !r.drivers.some((x) => x.user === me) ? <button type="button" class="k-btn wide" disabled={busy} onClick={() => mine(true)}><Icon name="user-circle" size={18} />That is me</button> : null}
      {d.user && (d.user === me || r.mine) ? <p class="rd-is"><span class="k-meta">{d.user === me ? 'This is you.' : 'Known as the driver of that name in the club.'}</span><button type="button" class="k-btn small" disabled={busy} onClick={() => mine(false)}>{d.user === me ? 'It is not me' : 'It is not them'}</button></p> : null}
      {!r.mine && r.by ? <Wrong r={r} d={d} close={close} /> : null}
      {r.mine ? <div class="rd-end">{sure ? <><p class="k-meta">Their name and {plural(times.length, 'time')} go for good, and everybody after them moves up.</p><div class="bd-acts"><button type="button" class="k-btn" onClick={() => { act({ k: 'out', id: d.id }); close(); toast(`${named(d)} is not in it any more`) }}>Take them out</button><button type="button" class="k-btn" onClick={() => setSure(false)}>Cancel</button></div></> : <button type="button" class="k-btn small" onClick={() => setSure(true)}>Take them out of the race</button>}</div> : null}
    </div>
  )
}
/** Only who keeps the race corrects it; whoever finds something wrong writes to them, with what it is about already said. */
function Wrong({ r, d, close }: { r: Race; d: RaceDriver; close: () => void }) {
  const [text, write] = useState<string | null>(null), [busy, wait] = useState(false), by = r.by!, key = useRef(crypto.randomUUID()).current
  if (text === null) return <div class="rd-end"><p class="k-meta">Only {by.name}, who runs the club, can change this.</p><button type="button" class="k-btn wide" onClick={() => write(`${r.title}, kart ${d.kart}: `)}><Icon name="chat-circle" size={18} />Something is wrong: tell {by.name}</button></div>
  const go = async (e: Event) => { e.preventDefault(); wait(true); try { const t = await startThread([by.handle]); await send(t.id, { key, text: text.trim() }); close(); toast(`Sent to ${by.name}`, { action: { label: 'Open', run: () => { location.hash = to.messages(t.id) } } }) } catch (x) { oops(x); wait(false) } }
  return <form class="cb-form rd-end" onSubmit={(e) => void go(e)}><label>What is wrong?<textarea ref={begins} rows={3} maxLength={500} value={text} onInput={(e) => write(e.currentTarget.value)} /></label><button type="submit" class="k-btn primary" disabled={busy || !text.trim()}>{busy ? 'Sending' : `Send to ${by.name}`}</button><p class="k-meta">A message to {by.name} alone.</p></form>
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
      {r.final ? <button type="button" class="k-btn wide" onClick={() => { act({ k: 'final', on: false }); close() }}>It is not final yet</button> : null}
      <div class="rd-end">{sure ? <><p class="k-meta">Every name, time and place of it goes for good, for everybody.</p><div class="bd-acts"><button type="button" class="k-btn" onClick={() => void dropRace(id).then(() => { close(); location.hash = to.club(r.club); toast('Race day deleted') }, oops)}>Delete it</button><button type="button" class="k-btn" onClick={() => setSure(false)}>Cancel</button></div></> : <button type="button" class="k-btn small" onClick={() => setSure(true)}>Delete this race day</button>}</div>
    </div>
  )
}
