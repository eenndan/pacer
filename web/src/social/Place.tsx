// What there is to know of a track before its lists (SRV-103, docs/walks/2026-12-28-track.md): how it goes, what a usual lap is, what to do there to be quicker, who drives there and when, and its other layouts.
// Two of two looked for each of these, and none of it was on the page.
import { lapTime, metres, hundredths } from '../app/format'
import { here } from '../boards/few'
import { boardPage } from '../boards/places'
import { LANG } from '../kit/lang'
import { isLevel, placeLevel } from '../compare/level'
import { compareHref } from '../compare/href'
import { over } from '../days/when'
import { askCorners } from './askCorners'
import type { Club, Regular, Track, User, VehicleClass } from './contracts'
import { to } from './routes'
import { middleOf, turnsOf } from './shape'
import { secs } from './quicker'
import { nth, plural, useAsync } from './ui'

const tenth = (s: number): string => lapTime(Math.round(s * 10) / 10).slice(0, -2)
const dayOf = (iso: string): string => new Date(`${iso}T12:00:00`).toLocaleDateString(LANG, { weekday: 'short', day: 'numeric', month: 'short' })
/** How many corners, and which way they go. */
async function cornersOf({ outline }: Track): Promise<string> {
  const { corners } = await askCorners({ outline, clocks: [Array.from({ length: 101 }, (_, i) => i)] }), left = corners.filter((c) => c.left).length, right = corners.length - left
  return corners.length ? `${plural(corners.length, 'corner')}${left && right ? `, ${left} left and ${right} right` : left ? ', all left' : ', all right'}` : ''
}

export function Place(props: { track: Track; cls: VehicleClass | null; me: User | null; regulars: Regular[]; /** The reader has a lap there, and with it two rows more. */ lap: boolean }) {
  const { track, cls, me } = props
  const corners = useAsync(() => cornersOf(track), [track.id]), there = useAsync(() => here(track), [track.id], 'still')
  // Of the leaderboard of that class both what is usual and the reader's own lap: their quickest of all may be of another class.
  const board = useAsync(async () => {
    const b = cls && (await boardPage(track.id, { vehicleClass: cls }, null))
    if (!b) return {}
    const all = b.own.length ? b.own : b.items, i = me ? all.findIndex((e) => e.post.author.id === me.id) : -1, own = all[i], by = own && (all[i - 1] ?? all[i + 1])
    const s = by ? own.gapS - by.gapS : 0, near = !!by && isLevel(s, placeLevel(by.post, own.post, (i ? own : by).lined?.[1] ?? 0))
    return { usual: b.middle ?? (b.next ? null : middleOf(b.items.map((e) => e.post.lapTimeS))), mine: own?.post, place: own && `${nth(own.rank)} of ${b.total}${by ? `, ${secs(s)} ${i ? 'behind' : 'ahead of'} ${by.post.author.name}${near ? ', too close for GPS to be sure' : ''}` : ''}` }
  }, [track.id, cls, me?.id])
  const { usual, mine, place } = board.data ?? {}, find = useAsync(async () => (mine && me ? (await import('./toFind')).toFind(track, mine, me) : 'none'), [track.id, mine?.id, me?.id])
  // All at once, so that nothing under them moves twice; and the place that is kept is as tall as they will be, or the tabs slid from under the press (up to 133 px).
  if ([corners, there, board].some((x) => x.data === null && !x.error)) return <div class="tp-place k-skel" data-lap={props.lap || undefined} aria-busy="true" />
  const got = find.data, clubs = (there.data?.clubs ?? []).map((k) => ({ ...k, next: k.days?.find((d) => !over(d.on, d.at)) })), told = clubs.filter((k) => k.next || k.club.member), closed = clubs.filter((k) => !told.includes(k)), others = there.data?.others ?? [], most = props.regulars.filter((r) => r.laps > 1).slice(0, 3)
  const at = (c: Club) => <a class="soc-link" href={to.club(c.id)}>{c.name}</a>
  return (
    <dl class="tp-place">
      <div><dt>Track</dt><dd>{[metres(track.lengthM), corners.data, turnsOf(track.outline)].filter(Boolean).join(', ')}{others.length ? <span class="k-meta">Other layout{others.length > 1 ? 's' : ''}: {others.map((t, i) => <span key={t.id}>{i ? ', ' : ''}<a class="soc-link" href={to.track(t.id)}>{t.name}</a> {metres(t.lengthM)}</span>)}</span> : null}</dd></div>
      {usual ? <div><dt>Usual</dt><dd>{tenth(usual.from)} to {tenth(usual.to)}<span class="k-meta">Best laps of the middle {usual.n} of {usual.of} {cls} drivers</span></dd></div> : null}
      {place ? <div><dt>You</dt><dd>{place}</dd></div> : null}
      {mine && got !== 'none' && !find.error ? <div class="tp-find"><dt>Quicker</dt><dd>{!got ? <span class="k-skel" /> : got === 'first' ? 'Nobody is: you have the quickest lap' : <>{got.corner ? <><b>C{got.corner.n}, {hundredths(got.corner.lossMs)}{'\u00a0'}s.</b> {got.corner.tip}</> : 'No one corner costs you more than GPS can tell'}
        <span class="k-meta">Your {lapTime(mine.lapTimeS)}{mine.conditions === 'Dry' ? '' : ` in the ${mine.conditions.toLowerCase()}`} <a class="soc-link" href={compareHref(mine.id, got.by.id)}>beside {got.by.name}</a></span></>}</dd></div> : null}
      {clubs.length || most.length ? <div><dt>Here</dt><dd>
        {told.map(({ club, next }) => <p key={club.id}>{next ? <><b>{dayOf(next.on)}{next.at ? `, ${next.at}` : ''}</b>, with </> : null}{club.member ? `${next ? 'your' : 'Your'} club, ` : ''}{at(club)}</p>)}
        {closed.length ? <span class="k-meta">Club{closed.length > 1 ? 's' : ''}: {closed.map(({ club }, i) => <span key={club.id}>{i ? ', ' : ''}{at(club)}</span>)}. Members see {closed.length > 1 ? 'their' : 'its'} days</span> : null}
        {most.length ? <span class="k-meta">Most often: {most.map((r, i) => <span key={r.user.id}>{i ? ', ' : ''}<a class="soc-link" href={to.user(r.user.handle)}>{r.user.id === me?.id ? 'you' : r.user.name}</a></span>)}</span> : null}
      </dd></div> : null}
    </dl>
  )
}
