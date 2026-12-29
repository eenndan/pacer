// The days of a club (SRV-98), races and days at a track in one list: the last one with who won it, what is to come, and where one begins. They stood side by side as "Race days" and "Track days", with two winners for one Monday.
import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { lapTime } from '../src/app/format'
import { groundsOf, hereOf, type Day, type Here } from '../src/clubs/data'
import { DayForm } from '../src/clubs/Forms'
import { dayOf, heatOf, heatsIn, type DayRow, type RaceHead } from '../src/clubs/race'
import { Result } from '../src/clubs/Result'
import { keyOf } from '../src/clubs/rules'
import { called, daysText, EVER } from '../src/clubs/words'
import { asMe } from '../src/community/asMe'
import { useLive } from '../src/community/use'
import { isoOf } from '../src/days/when'
import { Chip, Skeleton } from '../src/kit/controls'
import { Icon } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import type { ClubTop } from '../src/social/contracts'
import { to } from '../src/social/routes'
import { shareALap } from '../src/social/shareALap'
import { Failed, failed, plural, useAsync } from '../src/social/ui'
import { toast } from '../src/kit/toast'
import { timeText } from './raceText'
import { fetchRace, newRace, put, racesOf, seen } from './raceKeep'
import './race.css'

const oops = (e: unknown): void => { toast(failed(e), { bad: true }) }
const toRace = (id: string, q = ''): string => `#/race/${encodeURIComponent(id)}${q}`

export function Begin({ club, close, on: asked }: { club: string; close: () => void; /** The day it is for, where that is known. */ on?: string }) {
  const [title, name] = useState(''), [on, day] = useState(asked ?? isoOf(Date.now())), [heats, many] = useState(3)
  const go = (e: Event) => {
    e.preventDefault()
    const id = newRace()
    try { put(club, id, [{ k: 'day', title: title.trim() || 'Race day', on, heats }]) } catch (x) { return toast(failed(x), { bad: true }) }
    close()
    location.hash = toRace(id)
  }
  return (
    <form class="cb-form bd" onSubmit={go}>
      <label>Name<input value={title} placeholder="Race day" maxLength={60} autocomplete="off" onInput={(e) => name(e.currentTarget.value)} /></label>
      <label>Day<input type="date" required value={on} onInput={(e) => day(e.currentTarget.value)} /></label>
      <div class="rd-few" role="group" aria-label="Heats"><span>Heats</span><div>{[1, 2, 3, 4, 5].map((n) => <Chip key={n} on={n === heats} onClick={(e) => { e.preventDefault(); many(n) }}>{n}</Chip>)}</div></div>
      <button type="submit" class="k-btn primary big wide" disabled={!on}>Begin</button>
      <p class="k-meta">It works without the internet too: what you type is kept on this phone and sent later. Drivers in the club read it as it grows, nobody else.</p>
    </form>
  )
}

/** One "New" for all of it: only who runs the club begins a race. */
function Which({ club, h: had, close }: { club: ClubTop; h: Here | null; close: () => void }) {
  // Pressed before the page has it, the sheet asks for it: it kept what there was then, and "A day at a track" stayed dead.
  const got = useAsync(async () => had ?? hereOf(club.id), [club.id], 'still'), h = had ?? got.data, [is, go] = useState<'' | 'race' | 'track'>('')
  if (is === 'race') return <Begin club={club.id} close={close} />
  if (is === 'track') return h ? <DayForm h={h} close={close} /> : got.error ? <Failed line={got.error} retry={got.retry} /> : <Skeleton h={260} radius={18} />
  return (
    <div class="rd-which">
      {club.mine ? <button type="button" onClick={() => go('race')}><Icon name="flag-checkered" size={24} /><span><b>A race</b><span class="k-meta">Heats, karts and results that you type or paste. Only drivers in the club read it.</span></span></button> : null}
      <button type="button" onClick={() => go('track')}><Icon name="map-trifold" size={24} /><span><b>A day at a track</b><span class="k-meta">Practice, or a trip. The laps that are posted come together by themselves. Anybody can see it.</span></span></button>
      <button type="button" onClick={() => { close(); setTimeout(() => { location.hash = to.challenge('new', `club=${encodeURIComponent(club.id)}`) }, 220) }}><Icon name="trophy" size={24} /><span><b>A challenge</b><span class="k-meta">The quickest lap at a track, in a week or a month.</span></span></button>
    </div>
  )
}
/** What there is on a day that is asked about: its page and its name. */
export interface Its { href: string; name: string }
interface Item { on: string; race?: RaceHead; days: Day[] }
/** By date, the newest first: what was timed and what was posted from cameras on one day stand together, for it was one day. Only where somebody did post a lap that day: a plan, or a fortnight without one of that date, is a day of its own. */
export function itemsOf(races: readonly RaceHead[], days: readonly Day[]): Item[] {
  const own = new Set<Day>(), out: Item[] = races.map((race, i) => ({ on: race.on, race, days: races.findIndex((x) => x.on === race.on) === i ? days.filter((d) => !own.has(d) && (!d.planned || d.laps.length > 1) && d.laps.some((l) => l.on === race.on) && own.add(d)) : [] }))
  return [...out, ...days.filter((d) => !own.has(d)).map((d): Item => ({ on: d.to, days: [d] }))].sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : Number(!!b.race) - Number(!!a.race)))
}
const lapsText = (d: Day, me: string): string => { const first = d.laps[0]?.post; return first ? `${called(first.author, me)} quickest of ${plural(d.laps.length, 'driver')}, ${lapTime(first.lapTimeS)}` : 'No lap yet' }
/** The laps of a race's day that were posted: another measure, and it says so, for it had a winner of its own. */
const Posted = ({ club, d, me }: { club: string; d: Day; me: string }) => <a class="rd-posted" href={to.clubDay(club, d.key)}><Icon name="video-camera" size={18} /><span><b>Laps posted {d.from === d.to ? 'that day' : daysText(d.from, d.to)}</b><span class="k-meta">{d.title ?? d.trackName}: {lapsText(d, me)}{d.conditions === 'Dry' ? '' : ` · ${d.conditions}`} · not the race</span></span><Icon name="caret-right" size={18} /></a>

/** `now`: the last day there was and what is to come; else all of them. */
export default function ClubDays({ club, me, is, now, wrong, again, there, next: posts, asked }: { club: ClubTop; me: string; is: { h: Here; days: Day[] } | null; now?: boolean; /** What went wrong with the days, where nothing else on the page says so. */ wrong?: string | null; again?: () => void; /** All of it is drawn that will be: what stands below it comes now, and is not pushed away from under a thumb. */ there?: () => void; /** What is asked of everybody about a day to come, drawn with the way to that day; and which days those are: they are not listed again. */ next?: (of: (on: string) => Its | undefined) => ComponentChildren; asked?: ReadonlySet<string> }) {
  const list = useLive(() => racesOf(club.id), [club.id], ['races']), [more, add] = useState<{ items: RaceHead[]; next: string | null } | null>(null), [many, all] = useState(8), [season, whole_] = useState(false), today = isoOf(Date.now())
  const had = [...(list.data?.items ?? []), ...(more?.items ?? [])], races = [...(list.data?.ahead ?? []), ...had], next = more ? more.next : list.data?.next ?? null
  // What is planned stays to come until two have a lap of it, on its last day too.
  const items = itemsOf(races, is?.days ?? []), comes = (x: Item): boolean => x.on > today || (!x.race && x.on === today && x.days.every((d) => d.laps.length < 2)), ahead = items.filter(comes).reverse(), past = items.filter((x) => !comes(x)), stood = past.filter((x) => x.race || x.days.some((d) => d.laps.length > 1)),
    // What was last: of today whatever it is, else a race of the last two weeks before laps that some posted since, which four of four who looked for their race found in its place.
    last = stood.find((x) => x.on === today) ?? stood.find((x) => x.race && x.on >= isoOf(Date.now() - 14 * 864e5)) ?? stood[0]
  // No further back than the races that are known by now: a day beyond them would stand there as if no race had been between. Nor before both have come or failed: the laps
  // that were posted stood there alone for a moment, and their day as if it had had no race (SRV-94).
  const till = next ? had.at(-1)?.on ?? '' : '', both = !!(list.data || list.error) && !!(is || wrong), shown = both ? past.filter((x) => x.on >= till) : [], further = (): void => { all(many + 8); if (next && many + 8 > shown.length) void racesOf(club.id, next).then((p) => add((was) => ({ items: [...(was?.items ?? []), ...p.items], next: p.next })), oops) }
  const now_ = useAsync(async () => { const r = last?.race; if (r) await fetchRace(r.id).catch(() => {}); return { of: r?.id, race: r ? seen(r.id)?.race ?? null : null } }, [last?.race?.id, list.data], 'still').data, kept = useRef(now_), came = now_ ?? kept.current   // while it is asked again the places stay, and what stands below them
  if (now_) kept.current = now_
  const [drawn, draw] = useState(''), race = came?.of === last?.race?.id ? came?.race ?? null : null
  const settled = !!(list.data || list.error) && !!(is || wrong) && came?.of === last?.race?.id && !!came && (!last || !!last.race || drawn === last.on || !is)
  useLayoutEffect(() => { if (settled) there?.() }, [settled])
  const begin = (e: MouseEvent) => { const from = e.currentTarget as HTMLElement; void asMe(from, () => openSheet({ title: 'New' }, (close) => <Which club={club} h={is?.h ?? null} close={close} />)) }
  if (!now && !list.data && !list.error && !club.mine) return null
  const ever = is && groundsOf(is.h).find((w) => w.drivers > 1), none = <div class="rd-tell"><p class="k-meta">{club.mine ? 'No day yet. A race with karts, heats and results, typed or pasted, without the internet too; or a day at a track.' : 'No day yet. Two of you who post a lap at one track on one day make one.'}</p>{club.mine ? null : <button type="button" class="k-btn small" onClick={shareALap}>Post a lap</button>}</div>
  // Two who were never there on one day have laps to lay over each other all the same.
  const whole = ever && !is.days.some((d) => d.laps.length > 1) ? <a class="rd-posted" href={to.clubDay(club.id, keyOf({ track: ever.track, vehicleClass: ever.vehicleClass, conditions: 'Dry', ...EVER }))}><Icon name="map-trifold" size={18} /><span><b>Best laps at {ever.trackName}</b><span class="k-meta">{ever.vehicleClass} · {plural(ever.drivers, 'driver')} · lay them over each other</span></span><Icon name="caret-right" size={18} /></a> : null
  const line = (x: Item) => x.race ? <li key={x.race.id}><a href={toRace(x.race.id)}><Icon name="flag-checkered" size={20} /><span><b>{x.race.title}</b><span class="k-meta">{daysText(x.on, x.on)}{/race/i.test(x.race.title) ? '' : ' · Race'}{x.on > today || x.race.final ? '' : ' · Not final yet'}</span></span></a>{x.days.map((d) => <Posted key={d.key} club={club.id} d={d} me={me} />)}</li>
    : <li key={x.days[0]!.key}><a href={to.clubDay(club.id, x.days[0]!.key)}><Icon name="map-trifold" size={20} /><span><b>{x.days[0]!.title ?? x.days[0]!.trackName}</b><span class="k-meta">{daysText(x.days[0]!.from, x.days[0]!.to)} · {[x.days[0]!.title ? x.days[0]!.trackName : null, x.days[0]!.vehicleClass, x.days[0]!.conditions === 'Dry' ? null : x.days[0]!.conditions, x.days[0]!.to >= today && !x.days[0]!.laps.length ? null : lapsText(x.days[0]!, me)].filter(Boolean).join(' · ')}</span></span></a></li>
  // One that is asked about stands there with who comes to it, and with the way to its page.
  const its = (on: string): Item | undefined => ahead.find((x) => x.on === on || x.days.some((d) => d.from <= on && on <= d.to)), of = (on: string): Its | undefined => { const x = its(on); return x?.race ? { href: toRace(x.race.id), name: x.race.title } : x ? { href: to.clubDay(club.id, x.days[0]!.key), name: x.days[0]!.title ?? 'The day' } : undefined }
  // Another thing on that date is still listed.
  const told = new Set([...asked ?? []].map(its)), rest = ahead.filter((x) => !told.has(x)), first = [...asked ?? []].sort()[0] ?? '', FEW = 3
  const rows = (some: Item[]) => (some.length ? <ul class="rd-old">{some.map(line)}</ul> : null), before = rest.filter((x) => x.on < first), after = rest.filter((x) => x.on >= first)
  const coming = <>{rows(before)}{posts?.(of)}{rows(after.slice(0, season ? undefined : FEW))}{after.length > FEW && !season ? <button type="button" class="k-btn small" onClick={() => whole_(true)}>Show all {rest.length} to come</button> : null}</>
  const top = race ? dayOf(race).slice(0, 3) : [], own = race?.drivers.find((d) => d.user === me), mine = own && race ? dayOf(race).find((x) => x.d.id === own.id) : undefined, one = race ? heatsIn(race) : [], times = race && one.length === 1 ? new Map(heatOf(race, one[0]!).map((x) => [x.d.id, x.ms])) : null
  const place = (x: DayRow, name: string) => <li key={x.d.id} class={name === 'You' ? 'me' : undefined}><span>{x.place}</span><b>{name}</b>{times?.has(x.d.id) ? <span class="tnum k-meta">{timeText(times.get(x.d.id)!)}</span> : null}</li>
  const card = last?.race ? <section class="rd-on" aria-labelledby="rd-last"><h2 id="rd-last">{last.on === today ? 'Today' : daysText(last.on, last.on)}</h2><div class="rd-card"><a href={toRace(last.race.id)}>
      <span><b>{last.race.title}</b><span class="k-meta">{[race && plural(race.drivers.length, 'driver'), last.race.final ? 'Final' : 'Not final yet'].filter(Boolean).join(' · ')}</span></span>
      {top.length ? <ol>{top.map((x) => place(x, x.d.id === own?.id ? 'You' : x.d.name || `Kart ${x.d.kart}`))}{mine && mine.place > 3 ? place(mine, 'You') : null}</ol> : null}
      <Icon name="caret-right" size={20} />
    </a>{last.days.map((d) => <Posted key={d.key} club={club.id} d={d} me={me} />)}</div></section> : last && is ? <Result h={is.h} days={last.days} there={() => draw(last.on)} /> : null
  // On its own day a race is what one comes for; after it, what is next.
  const today_ = last?.on === today, plans = !!(rest.length || asked?.size)
  if (!now) return (
    <section class="rd-on" aria-labelledby="rd-on">
      <h2 id="rd-on">Days</h2>
      {list.error ? <Failed line={list.error} retry={list.retry} label="The races didn't come" /> : null}
      {wrong ? <Failed line={wrong} retry={again} /> : null}
      {shown.length ? <ul class="rd-old">{shown.slice(0, many).map(line)}</ul> : list.data && is ? <p class="k-meta">None yet.</p> : both ? null : <Skeleton h={190} radius={18} />}
      {shown.length > many || (both && next) ? <button type="button" class="k-btn small" onClick={further}>Show more days</button> : null}
      {whole}
    </section>
  )
  return <>
    {today_ ? card : null}
    <section class="rd-on" aria-labelledby="rd-on">
      <div class="bd-top"><h2 id="rd-on">Next</h2>{club.member ? <button type="button" class="k-btn small" aria-haspopup="dialog" onClick={begin}><Icon name="plus" size={18} />New</button> : null}</div>
      {list.error ? <Failed line={list.error} retry={list.retry} label="The races didn't come" /> : null}
      {coming}
      {wrong ? <Failed line={wrong} retry={again} /> : null}
      {plans || !list.data || !is ? null : last ? <p class="k-meta">Nothing planned.</p> : none}
      {whole}
    </section>
    {today_ ? null : card}
  </>
}
