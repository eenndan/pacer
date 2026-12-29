// One thing that happened, as Activity says it (WEB-219): its badge, its words, where it leads and what can be done at once. A new kind is a row
// here, and its items come from community/news/<name>.news.ts; a kind without a row is left out.
import { LANG } from '../kit/lang'
import { isLevel } from '../compare/level'
import type { ComponentChildren } from 'preact'
import { lapTime, hundredths } from '../app/format'
import { compareHref } from '../compare/href'
import { hrefOf } from '../community/attach'
import type { Reaction } from '../community/types'
import type { IconName } from '../kit/Icon'
import { over } from '../days/when'
import { GLYPH } from '../place/words'
import type { ActivityItem } from './contracts'
import { named } from './linked'
import { to } from './routes'
import { nth } from './ui'

type Kind = ActivityItem['kind']
export type Tone = 'like' | 'say' | 'race' | 'win' | 'who' | 'plain'
/** Several of one kind about one lap are one row; the newest is `items[0]`. */
export interface Row { key: string; kind: Kind; items: ActivityItem[]; at: number }
export interface Look {
  icon: IconName; tone: Tone   // on which shelf it stands: shelves.ts
  /** After the names. */
  text: (r: Row) => ComponentChildren
  /** `null`: the person's own page. */
  href?: (i: ActivityItem) => string | null
  /** At the right: a button that leads on; else the lap's picture. */
  act?: (i: ActivityItem) => { label: string; href: string; strong?: boolean } | null
  /** Rows of one kind and the same answer are one. */
  merge?: (i: ActivityItem) => string
  /** It is about the reader: "You reached…". */
  own?: boolean
  /** All of its words, not their first three lines. */
  long?: true
}

/** The comment itself: its key ends with it, and with the lap where the lap's own words name the reader. */
const talkOf = (i: ActivityItem): string => { const id = i.kind === 'comment' || i.kind === 'reply' || i.kind === 'mention' ? i.id.slice(i.id.indexOf(':') + 1) : ''; return id && id !== i.lap!.id ? `?talk=${encodeURIComponent(id)}` : '' }
const opened = (i: ActivityItem): string => i.href ?? (i.open ? hrefOf(i.open) : i.lap ? to.lap(i.lap.id) + talkOf(i) : to.user(i.who.handle))
const T = (s: number) => <span class="tnum">{lapTime(s)}</span>
const lap = (i: ActivityItem) => <>{T(i.lap!.lapTimeS)} at {i.lap!.trackName}</>
const by = (i: ActivityItem): string => (i.lap && i.by ? `${Math.abs(i.lap.lapTimeS - i.by.lapTimeS).toFixed(3)} s` : '')
/** Too near for GPS to say who is quicker. */
const even = (i: ActivityItem): boolean => !!i.lap && !!i.by && isLevel(i.lap.lapTimeS - i.by.lapTimeS, i.levelS)
/** "was 0.146 s quicker than"; and too near for that, how near, and why no more is said. */
const than = (i: ActivityItem) => (even(i) ? <>was by the clock <b class="tnum">{by(i)}</b> quicker than</> : <>was <b class="tnum">{by(i)}</b> quicker than</>), near = (i: ActivityItem): string => (even(i) ? ', too close for GPS to be sure' : '')
/** Whether something was lost by it. A corner was, though the two whole laps be level. */
export const lost = (i: ActivityItem): boolean => i.kind === 'corner-lost' || !even(i)
const said = (i: ActivityItem) => (i.text ? <q>{named(i.text).replace(/\n+/g, ' · ')}</q> : null)
/** The reader's own lap beside the one that beat it; one it is level with beat nothing (SRV-97.5). */
const beat = (i: ActivityItem) => (i.lap && i.by ? { href: compareHref(i.by.id, i.lap.id), ...(even(i) ? { label: 'Compare' } : { label: 'Beat it', strong: true }) } : null)
/** The comparison, open at the corner most was lost in. */
const corner = (i: ActivityItem) => `${pair(i)}?p=c${i.corner!.n}`
const pair = (i: ActivityItem) => (i.lap && i.by ? compareHref(i.by.id, i.lap.id) : opened(i))
const RESULT: Record<string, string> = { won: 'You won the duel', lost: 'won your duel', level: 'and you drew your duel', lapsed: 'and you let the duel lapse' }

/** A day somebody is asked about, with its weekday; and whether it is still to come where the reader is. */
const dayOf = (iso: string): string => new Date(`${iso}T12:00:00`).toLocaleDateString(LANG, { weekday: 'short', day: 'numeric', month: 'short' })
const asks = (i: ActivityItem): boolean => !!i.asks && !over(i.on!, i.onAt)

/** A club's day that is another than the reader said yes or no to: from what to what, and whether they are asked anew (SRV-99). */
function changed(i: ActivityItem): ComponentChildren {
  const { was, words, laps } = i.changed!, day = (on: string, at?: string) => `${dayOf(on)}${at ? `, ${at}` : ''}`, club = i.club!.name, place = was && was.track !== undefined && i.trackName ? ` at ${i.trackName}` : ''
  const what = !i.on ? <>changed what they told {club}</> : was && was.on !== i.on ? <>moved {day(was.on, was.at)} to <b>{day(i.on, i.onAt)}</b>{place} in {club}</>
    : was && was.at !== i.onAt ? <>changed the time of {dayOf(i.on)} in {club}: <b>{i.onAt ?? 'not known yet'}</b>{was.at ? `, not ${was.at}` : ''}{place}</> : was ? <>changed the place of {day(i.on, i.onAt)} in {club}{place ? <>: <b>{i.trackName}</b></> : null}</> : words || laps ? <>changed what goes with {day(i.on, i.onAt)} in {club}</> : <>changed the day in {club}: it is <b>{day(i.on, i.onAt)}</b></>
  return <>{what}{asks(i) ? was?.yes ? '. Do you still come?' : '. Can you come now?' : ''}{words && i.text ? <>: {said(i)}</> : null}</>
}

export const LOOKS: Partial<Record<Kind, Look>> = {
  like: { icon: 'heart', tone: 'like', merge: (i) => i.lap!.id, text: ({ items: [i] }) => <>liked your {lap(i!)}</> },
  reaction: { icon: 'smiley', tone: 'plain', merge: (i) => i.lap!.id, text: ({ items }) => <>reacted <span class="ac-glyphs">{[...new Set(items.map((i) => GLYPH[i.text as Reaction]))].join('')}</span> along your {lap(items[0]!)}</> },
  comment: { icon: 'chat-circle', tone: 'say', text: ({ items: [i] }) => <>commented on your {i!.lap ? T(i!.lap.lapTimeS) : 'lap'}: {said(i!)}</> },
  reply: { icon: 'chat-circle', tone: 'say', text: ({ items: [i] }) => <>replied to you: {said(i!)}</> },
  mention: { icon: 'at', tone: 'say', text: ({ items: [i] }) => <>mentioned you: {said(i!)}</> },
  message: { icon: 'paper-plane-tilt', tone: 'say', text: ({ items: [i] }) => <>wrote to you: {said(i!)}</>, act: (i) => ({ label: 'Reply', href: opened(i) }) },
  follow: { icon: 'user-circle', tone: 'who', href: () => null, text: () => <>follows you</> },
  beaten: { icon: 'flag-checkered', tone: 'race', long: true, href: pair, act: beat, text: ({ items: [i] }) => <>{than(i!)} you at {i!.lap!.trackName} and took your {i!.lap!.vehicleClass} record{near(i!)}</> },
  'corner-lost': { icon: 'steering-wheel', tone: 'race', href: corner, act: (i) => ({ label: 'Beat it', href: corner(i), strong: true }), text: ({ items: [i] }) => <>was <b class="tnum">{hundredths(i!.corner!.ms)} s</b> quicker than you in C{i!.corner!.n} at {i!.lap!.trackName} and took {i!.text}</> },
  passed: { icon: 'lightning', tone: 'race', long: true, href: pair, act: beat, text: ({ items: [i] }) => <>{than(i!)} you in {i!.challenge!.title}{near(i!)}</> },
  rival: { icon: 'lightning', tone: 'race', long: true, href: pair, act: beat, text: ({ items: [i] }) => <>{than(i!)} you at {i!.lap!.trackName}{near(i!)}</> },
  posted: { icon: 'bell-ringing', tone: 'race', href: (i) => (i.of! > 1 ? null : to.lap(i.lap!.id)), text: ({ items: [i] }) => (i!.of! > 1 ? <>shared {i!.of} laps, the last {lap(i!)}</> : <>shared a lap: {lap(i!)}</>) },
  goal: { icon: 'star', tone: 'win', own: true, text: ({ items: [i] }) => <>reached your goal at {i!.lap!.trackName}: {T(i!.lap!.lapTimeS)} beats {T(i!.targetS!)}</> },
  ending: { icon: 'clock', tone: 'race', own: true, href: (i) => to.challenge(i.challenge!.id), text: ({ items: [i] }) => <>are {nth(i!.rank!)} of {i!.of} in {i!.challenge!.title}, on its last day</> },
  ended: { icon: 'trophy', tone: 'win', own: true, href: (i) => to.challenge(i.challenge!.id), text: ({ items: [i] }) => <>finished {nth(i!.rank!)} of {i!.of} in {i!.challenge!.title}</> },
  duel: { icon: 'lightning', tone: 'race', text: ({ items: [i] }) => (i!.text === 'accepted' ? <>accepted your duel</> : <>challenged you to a duel</>), act: (i) => ({ label: i.text ? 'See it' : 'Answer', href: opened(i), strong: !i.text }) },
  'duel-turn': { icon: 'lightning', tone: 'race', text: ({ items: [i] }) => <>drove {i!.by ? T(i!.by.lapTimeS) : 'a lap'} in your duel</>, act: (i) => ({ label: 'Your turn', href: opened(i) }) },
  'duel-ended': { icon: 'trophy', tone: 'win', text: ({ items: [i] }) => (i!.text === 'won' ? <>lost the duel to you</> : <>{RESULT[i!.text ?? ''] ?? 'and you finished your duel'}</>), act: (i) => ({ label: 'Result', href: opened(i) }) },
  'review-asked': { icon: 'eye', tone: 'say', text: ({ items: [i] }) => <>asks for your review: {said(i!)}</>, act: (i) => (i.off ? null : { label: i.done ? 'Answered' : 'Review', href: opened(i), strong: !i.done }) },
  reviewed: { icon: 'check', tone: 'win', text: ({ items: [i] }) => <>{i!.review?.changed ? 'changed their review' : i!.review?.offered ? 'reviewed your lap' : 'answered your question'}{i!.text ? <>: {said(i!)}</> : null}</>, act: (i) => ({ label: 'Read', href: opened(i) }) },
  analysis: { icon: 'square-split-horizontal', tone: 'say', text: ({ items: [i] }) => <>posted a comparison with your lap: {said(i!)}</>, act: (i) => ({ label: 'Open', href: opened(i) }) },
  friend: { icon: 'file-arrow-up', tone: 'race', act: (i) => (i.waits ? { label: i.text === 'answered' ? 'See it' : i.text ? 'Compare' : 'Answer', href: opened(i), strong: true } : { label: 'Compare', href: opened(i) }),
    text: ({ items: [i] }) => { const d = i!.wasS === undefined ? 0 : i!.by!.lapTimeS - i!.wasS, at = <>{T(i!.by!.lapTimeS)} at {i!.trackName}</>; return i!.text === 'answered' ? <>answered your lap: {at}</> : i!.text ? <>is back: {at}, {isLevel(d, i!.levelS) ? 'level with' : <><b class="tnum">{Math.abs(d).toFixed(2)} s</b> {d < 0 ? 'quicker than' : 'slower than'}</>} their last lap</> : <>sent you a lap: {at}</> } },
  day: { icon: 'flag-checkered', tone: 'race', text: ({ items: [i] }) => (i!.text === 'over' ? <>have a day to look back on: {i!.trackName}</> : i!.text === 'in' ? <>was there too: your day at {i!.trackName}</> : <>made a day at {i!.trackName}. Were you there too?</>), act: (i) => ({ label: i.text === 'over' ? 'Recap' : i.text ? 'Open' : 'Answer', href: opened(i), strong: !i.text }) },
  badge: { icon: 'medal', tone: 'win', own: true, text: ({ items: [i] }) => <>earned a badge: {i!.text}</> },
  ...(import.meta.env.VITE_ONLINE ? { notice: { icon: 'info', tone: 'plain', own: true, text: ({ items: [i] }) => <>have a note: {i!.text}</> } satisfies Look,
    // To everybody in a club, by who made it, and what they answer (SRV-99): the server's alone.
    club: { icon: 'users', tone: 'say', long: true, text: ({ items: [i] }) => (i!.changed ? <>{changed(i!)}</> : <>{i!.off ? `called off ${dayOf(i!.on!)}${i!.had ? ` (it was ${dayOf(i!.had)} when you said you'd come)` : ''}` : i!.on ? `${asks(i!) ? 'asks' : 'asked'} who comes on ${dayOf(i!.on)}` : 'told everybody'} in {i!.club!.name}{i!.old ? ', and it was changed since' : ''}{i!.text ? <>: {said(i!)}</> : null}</>), act: (i) => i.off ? null : ({ label: asks(i) ? 'Answer' : 'Open', href: opened(i), strong: asks(i) }) } satisfies Look,
    'club-answer': { icon: 'chat-circle', tone: 'say', text: ({ items: [i] }) => <>{i!.of! > 1 ? `and ${i!.of! - 1} other${i!.of === 2 ? '' : 's'} ` : ''}answered in {i!.club!.name}{i!.yes === undefined ? '' : `: ${i!.yes} ${i!.on && over(i!.on, i!.onAt) ? 'said they come' : 'coming'}${i!.on ? ` on ${dayOf(i!.on)}` : ''}`}</> } satisfies Look } : {}),
}
export const hrefFor = (r: Row): string => { const i = r.items[0]!, h = LOOKS[r.kind]!.href; return (h ? h(i) : opened(i)) ?? to.user(i.who.handle) }

/** Newest first; what belongs together in one stretch of time is one row. */
export function rowsOf(items: readonly ActivityItem[]): Row[] {
  const out: Row[] = [], open = new Map<string, Row>()
  for (const i of items) {
    const look = LOOKS[i.kind]
    if (!look) continue
    const key = look.merge && `${i.kind} ${look.merge(i)}`, had = key ? open.get(key) : undefined
    if (had) { had.items.push(i); continue }
    const row: Row = { key: i.id, kind: i.kind, items: [i], at: i.at }
    out.push(row)
    if (key) open.set(key, row)
  }
  return out
}
