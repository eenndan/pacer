// My goals and rivals (WEB-119): times to beat, how far off my best is and where that time is; and the drivers I pinned, track by
// track. Private: kept in this browser, told to nobody. What a goal is measured by is strive.ts's, the sentence learn.ts's.

import { isLevel, lapLevel } from '../compare/level'
import { type Named, trackNames } from '../boards/names'
import { useEffect, useMemo, useState } from 'preact/hooks'
import './goals.css'
import { gap, lapTime } from '../app/format'
import { Left } from './Left'
import { whoReads } from '../community/reader'
import { useLive } from '../community/use'
import { Chip } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { allCards, CARDS } from '../store/card'
import { api } from './api'
import { askCorners } from './askCorners'
import { VEHICLE_CLASSES, type Goal, type User, type VehicleClass } from './contracts'
import type { Gaps } from '../boards/rows'
import { standing } from './gone'
import { takeaway } from './learn'
import { to } from './routes'
import { lostIn, readTime } from './strive'
import { Later, Avatar, Failed, day, failed, useAsync } from './ui'

function Where({ goal }: { goal: Goal }) {
  const { best, against, lap } = goal
  const said = useAsync(async () => {
    if (!best || !against) return null
    const [a, b, page] = await Promise.all([api.telemetry(best.id), api.telemetry(against.id), api.track(goal.track.id)])
    const is = await askCorners({ a, b, outline: page.track.outline }), compared = is.compared!, most = lostIn(is)
    if (!most) return { line: "The two laps don't lie on one another, so no corner of them can be compared.", corners: '' }   // WEB-320
    return { line: takeaway(compared, { is: 'a', name: 'your best', other: against.author.name }), corners: most.length ? `Corners with the most of it: ${most.map((c) => `C${c.n} ${gap(c.ms / 1000)} s`).join(', ')}.` : 'No single corner has much of it.' }
  }, [best?.id, against?.id], 'still')
  if (!best) return null
  if (!against) return <p class="note">No lap you can see here is quicker than that, so there is none to look for the time in.</p>
  return (
    <div class="soc-goal-where" aria-busy={!said.data && !said.error}>
      {said.error ? <Failed line={said.error} retry={said.retry} /> : <><p>{said.data?.line}</p><p class="tnum corners">{said.data?.corners}</p></>}
      <p class="note">{lap?.id === against.id ? '' : `Against the nearest quicker lap, ${against.author.name}'s ${lapTime(against.lapTimeS)}. `}<a class="soc-link" href={to.lap(against.id, best.id)}>Compare it with your best</a></p>
    </div>
  )
}

function OneGoal(props: { goal: Goal; onDrop: () => Promise<void> }) {
  const { goal } = props, { track, vehicleClass, targetS, lap, best, reached } = goal, [error, say] = useState<string | null>(null)
  const left = best && Math.round((best.lapTimeS - targetS) * 1000), ahead = !!left && left < 0
  return (
    <li class={reached ? 'soc-panel done' : 'soc-panel'}>
      <h3>Beat <span class="tnum">{lapTime(targetS)}</span> at <a href={to.track(track.id, `class=${vehicleClass}`)}>{track.name}</a> <span class="soc-tag">{vehicleClass}</span>{reached ? <span class="soc-tag own">Reached</span> : null}</h3>
      {lap ? <p class="note"><a class="soc-link" href={to.lap(lap.id)}>{lap.author.id === best?.author.id ? 'Your own lap' : `${lap.author.name}'s lap`}</a> of {day(lap.createdAt)}</p> : null}
      {reached ? <p>Reached on {day(reached.createdAt)} with <a class="soc-link tnum" href={to.lap(reached.id)}>{lapTime(reached.lapTimeS)}</a>, {(Math.round((targetS - reached.lapTimeS) * 1000) / 1000).toFixed(3)} s quicker.</p>
        // Shared before the goal was set, and moved into its class since (WEB-132): nothing is left, and nothing was reached.
        : ahead ? <p class="note">Your best, <a class="soc-link tnum" href={to.lap(best!.id)}>{lapTime(best!.lapTimeS)}</a>, is quicker than that already.</p>
        : best ? <p class="soc-goal-left"><b class={left ? 'tnum slower' : 'tnum'}>{left ? `${gap(left / 1000)} s` : 'Level'}</b> <span>{left ? 'left from' : 'with'} your best, <a class="soc-link tnum" href={to.lap(best.id)}>{lapTime(best.lapTimeS)}</a></span></p>
          : <p class="note">You have no {vehicleClass} lap here yet.</p>}
      {reached || ahead ? null : <Where goal={goal} />}
      <button type="button" class="link" aria-label={`Remove the goal: beat ${lapTime(targetS)} at ${track.name}`} onClick={() => props.onDrop().catch((e) => say(failed(e)))}>Remove</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </li>
  )
}

function NewGoal(props: { me: User; tracks: Named[]; onSet: () => void }) {
  // One's own track first: chosen as it was, it stood out of sight at the end of the row (SRV-101).
  const { me } = props, tracks = useMemo(() => [...props.tracks].sort((a, b) => +(b.id === me.homeTrackId) - +(a.id === me.homeTrackId)), [props.tracks, me.homeTrackId])
  const [track, setTrack] = useState((tracks.find((t) => t.id === me.homeTrackId) ?? tracks[0])?.id ?? ''), [cls, setCls] = useState<VehicleClass>(me.vehicleClass ?? 'Rental'), [text, setText] = useState(''), [error, say] = useState<string | null>(null)
  const save = (e: SubmitEvent) => {
    e.preventDefault()
    const timeS = readTime(text)
    if (timeS === null) return say('Give a lap time, as 47.2 or 1:02.5.')
    say(null)
    api.setGoal({ trackId: track, vehicleClass: cls, timeS }).then(() => { setText((t) => (t === text ? '' : t)); props.onSet() }, (err) => say(failed(err)))
  }
  return (
    <form class="soc-goal-new" onSubmit={save}>
      <div class="k-chips" role="group" aria-label="Track">{tracks.map((t) => <Chip key={t.id} on={track === t.id} onClick={() => setTrack(t.id)}>{t.name}</Chip>)}</div>
      <div class="k-chips" role="group" aria-label="Class">{VEHICLE_CLASSES.map((c) => <Chip key={c} on={cls === c} onClick={() => setCls(c)}>{c}</Chip>)}</div>
      <label>Time to beat<input value={text} onInput={(e) => setText(e.currentTarget.value)} inputMode="text" autocomplete="off" placeholder="47.2 or 1:02.5" aria-invalid={!!error} /></label>
      <button type="submit" class="k-btn primary">Set goal</button>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </form>
  )
}

function Rival(props: { v: Gaps; onUnpin: () => Promise<void> }) {
  const { v } = props, u = v.b.user, [error, say] = useState<string | null>(null)
  return (
    <li class="soc-panel">
      <div class="soc-rival-head"><a class="soc-who" href={to.user(u.handle)}><Avatar user={u} /><span><b>{u.name}</b></span></a>
        <a class="soc-btn" href={to.versus(v.a.user.handle, u.handle)} aria-label={`You and ${u.name}, head to head`}>Head to head</a>
        <button type="button" class="link" aria-label={`Unpin ${u.name}`} onClick={() => props.onUnpin().catch((e) => say(failed(e)))}>Unpin</button></div>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      {v.tracks.length ? (
        <table class="soc-table">
          <thead><tr><th scope="col">Track</th><th scope="col">You</th><th scope="col">Them</th><th scope="col">Gap</th></tr></thead>
          <tbody>{v.tracks.map(({ track, vehicleClass, a, b }) => {
            const d = Math.round((a.lapTimeS - b.lapTimeS) * 1000)
            return <tr key={`${a.id} ${b.id}`}><th scope="row"><a href={to.track(track.id)}>{track.name}</a> <span class="note">{vehicleClass ?? `${a.vehicleClass}, ${b.vehicleClass}`}</span></th><td><a href={to.lap(a.id)}>{lapTime(a.lapTimeS)}</a></td><td><a href={to.lap(b.id, a.id)}>{lapTime(b.lapTimeS)}</a></td><td class={isLevel(d / 1000, lapLevel(a, b)) ? undefined : d < 0 ? 'faster' : 'slower'}>{gap(d / 1000)}</td></tr>
          })}</tbody>
        </table>
      ) : <p class="note">No track in common yet.</p>}
    </li>
  )
}

const advised = () => import('../reviews/Advised')
/** What to work on, in one's own words: Goals is where all four who wanted to note something for next time looked first, and it took a lap time only (SRV-101). */
function Next({ me }: { me: User }) {
  const is = useLive(async () => { const [all, laps] = await Promise.all([allCards((await whoReads()).id), api.userLaps(me.handle, null, 1).then((p) => p.items, () => [])]); return { all: all.map((c) => ({ ...c, corners: c.corners.filter((k) => !k.auto) })).filter((c) => c.corners.length), lap: laps[0] } }, [me.handle], [CARDS]).data
  if (!is || (!is.all.length && !is.lap)) return null
  return (
    <section aria-labelledby="soc-next">
      <h2 id="soc-next">Next session</h2>
      {is.all.map((c) => <a key={c.id} class="fd-open" href={to.card(c.name)}><Icon name="steering-wheel" size={20} /><span><b>{c.corners.map((k) => `C${k.n}`).join(', ')}</b> at {c.name}</span><Icon name="caret-right" size={16} /></a>)}
      {is.all.length ? null : <Later quiet load={advised} with={{}} />}
      {is.lap ? <div class="soc-empty">{is.all.length ? null : <p>What to work on, corner by corner, in words only you see.</p>}<a class="k-btn small" href={to.learn(is.lap.id)}>{is.all.length ? 'Another corner' : 'Pick a corner'}</a></div> : null}
    </section>
  )
}

export default function Goals(props: { me: User }) {
  const goals = useAsync(() => api.goals(), []), rivals = useAsync((): Promise<Gaps[]> => api.rivals(), []), [tracks, setTracks] = useState<Named[]>([])
  const drove = useAsync(() => api.progress(props.me.handle), [props.me.handle], 'still')
  useEffect(() => { trackNames().then(setTracks, () => {}) }, [])     // without them the goals there are still read
  const again = async () => goals.set(await standing(() => api.goals()))
  return (
    <div class="gls">
      <Next me={props.me} />
      <section aria-labelledby="soc-goals">
        <h2 id="soc-goals">Goals</h2>
        {goals.error ? <Failed line={goals.error} retry={goals.retry} /> : !goals.data || !(drove.data || drove.error) ? <div class="soc-skel head" aria-busy="true" aria-label="Loading the goals" />
          : goals.data.length ? <ul class="soc-goals">{goals.data.map((g) => <OneGoal key={g.id} goal={g} onDrop={async () => { await api.dropGoal(g.id); await again() }} />)}</ul>
            : <p class="soc-empty">No goal yet. Set a time below, or press Beat this lap on a lap or in a leaderboard.</p>}
        {goals.data && drove.data?.[0] ? <Left t={drove.data[0]} /> : null}
        {goals.data?.length ? <h3>Another goal</h3> : null}
        {tracks.length ? <NewGoal me={props.me} tracks={tracks} onSet={() => void again()} /> : <div class="soc-goal-new" aria-busy="true" />}
      </section>
      <section aria-labelledby="soc-rivals">
        <h2 id="soc-rivals">Rivals</h2>
        {rivals.error ? <Failed line={rivals.error} retry={rivals.retry} /> : !rivals.data ? <div class="soc-skel head" aria-busy="true" aria-label="Loading the rivals" />
          : rivals.data.length ? (
            <>
              <ul class="soc-rivals">{rivals.data.map((v) => <Rival key={v.b.user.id} v={v} onUnpin={async () => { await api.rival(v.b.user.handle, false); rivals.set(await standing(() => api.rivals())) }} />)}</ul>
                          </>
          ) : <div class="soc-empty"><p>No rival yet. Pin a driver on their page, and Activity says when they beat you.</p><a class="k-btn small" href="#/explore">Find a driver</a></div>}
      </section>
    </div>
  )
}
