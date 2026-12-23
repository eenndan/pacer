// Explore (WEB-112): what there is to see for someone who follows nobody yet. New records, laps close to one, the laps most
// saved to study, the busiest tracks, drivers to follow. One answer of the api, counted from the laps there are.

import { useState } from 'preact/hooks'
import './explore.css'
import { lapTime } from '../app/format'
import { api } from './api'
import { ChallengeList, ClubList, seen } from './ChallengeList'
import type { Challenge, UserProfile } from './contracts'
import { refreshFollowing } from './kept'
import { to } from './routes'
import { Avatar, Failed, Heading, LapTile, TrackOutline, day, failed, plural, useAsync } from './ui'

const WEEK_MS = 7 * 864e5

function Driver(props: { profile: UserProfile; recent: number }) {
  const [p, set] = useState(props.profile), [error, say] = useState<string | null>(null)
  const { user, stats } = p
  return (
    <li>
      <a class="soc-who" href={to.user(user.handle)}><Avatar user={user} /><span><b>{user.name}</b> <span class="note">{[user.vehicleClass, stats.records ? plural(stats.records, 'record') : null, `${plural(props.recent, 'lap')} in 30 days`].filter(Boolean).join(' · ')}</span></span></a>
      <button type="button" aria-pressed={p.following} aria-label={`Follow ${user.name}`} onClick={() => api.follow(user.handle, !p.following).then((now) => { refreshFollowing(); set(now); say(null) }, (e) => say(failed(e)))}>{p.following ? 'Following' : 'Follow'}</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </li>
  )
}

/** Two that are running, one to come and the last that ended (WEB-126). */
const some = (all: Challenge[]): Challenge[] => seen(([['running', 2], ['upcoming', 1], ['finished', 1]] as const).flatMap(([s, n]) => all.filter((c) => c.state === s).slice(0, n)))

export default function Explore() {
  const all = useAsync(async () => { const [found, clubs, challenges] = await Promise.all([api.explore(), api.clubs(), api.challenges()]); return { ...found, clubs, challenges } }, [], 'feed')
  const d = all.data
  if (all.error) return <Failed line={all.error} retry={all.retry} />
  const fresh = d?.records.filter((r) => r.lap.createdAt >= Date.now() - WEEK_MS) ?? [], [one, two] = d?.drivers ?? []
  return (
    <div class="soc-explore">
      <header class="soc-head">
        <Heading title="Explore" />
        <p class="note">Counted from the laps in this browser: the sample drivers' and yours. <a class="soc-link" href="#/records">All lap records</a></p>
      </header>
      {!d ? [0, 1, 2].map((i) => <div key={i} class="soc-skel card" aria-busy="true" aria-label="Loading" />) : (
        <>
          <section class="soc-panel" aria-labelledby="ex-rec">
            <h2 id="ex-rec">{fresh.length ? 'New records this week' : 'The latest records'}</h2>
            {fresh.length || !d.records.length ? null : <p class="note">No record has fallen in the last seven days.</p>}
            <ul class="soc-new">
              {(fresh.length ? fresh : d.records).map(({ track, vehicleClass, lap, byS }) => (
                <li key={lap.id}>
                  <a class="soc-rec-time tnum" href={to.lap(lap.id)}>{lapTime(lap.lapTimeS)}</a>
                  <span class="what"><a href={to.track(track.id, `class=${vehicleClass}`)}>{track.name}</a> <span class="soc-tag">{vehicleClass}</span></span>
                  <a class="who" href={to.user(lap.author.handle)}>{lap.author.name}</a>
                  <span class="note tnum">{byS === null ? 'the first lap' : `by ${byS.toFixed(3)} s`} · {day(lap.createdAt)}</span>
                </li>
              ))}
            </ul>
          </section>
          <div class="soc-both">
            <section class="soc-panel" aria-labelledby="ex-chal">
              <h2 id="ex-chal">Challenges</h2>
              <ChallengeList list={some(d.challenges)} />
              <p><a class="soc-btn" href="#/challenges">All challenges</a> <a class="soc-act" href={to.challenge('new')}>New challenge</a></p>
            </section>
            <section class="soc-panel" aria-labelledby="ex-club">
              <h2 id="ex-club">Clubs</h2>
              <ClubList list={d.clubs.slice(0, 5)} />
              <p><a class="soc-btn" href="#/clubs">All clubs</a> <a class="soc-act" href={to.club('new')}>New club</a></p>
            </section>
          </div>
          {d.near.length ? (
            <section aria-labelledby="ex-near">
              <h2 id="ex-near">Nearly a record</h2>
              <div class="soc-grid">{d.near.map((p) => <LapTile key={p.id} post={p} by="both" />)}</div>
            </section>
          ) : null}
          {d.studied.length ? (
            <section aria-labelledby="ex-study">
              <h2 id="ex-study">Most studied</h2>
              <div class="soc-grid">{d.studied.map(({ post, saves }) => <div key={post.id} class="soc-studied"><LapTile post={post} by="both" /><p class="note">Saved by {plural(saves, 'driver')}</p></div>)}</div>
            </section>
          ) : null}
          <section aria-labelledby="ex-tracks">
            <h2 id="ex-tracks">Busiest tracks</h2>
            <div class="soc-grid tracks">
              {d.tracks.map(({ page: { track, laps, drivers }, recent }) => (
                <a key={track.id} class="soc-tile soc-busy" href={to.track(track.id)}>
                  <TrackOutline track={track} class="soc-map" />
                  <b class="soc-tile-name">{track.name}</b>
                  <span class="note">{plural(recent, 'lap or comment', 'laps and comments')} in 30 days</span>
                  <span class="note">{plural(laps, 'lap')} · {plural(drivers, 'driver')} in all</span>
                </a>
              ))}
            </div>
          </section>
          <section class="soc-panel" aria-labelledby="ex-who">
            <h2 id="ex-who">Drivers to follow</h2>
            {d.drivers.length ? <ul class="soc-people soc-follow">{d.drivers.map((x) => <Driver key={x.profile.user.id} {...x} />)}</ul> : <p class="note">You follow everyone here.</p>}
            {two ? <p><a class="soc-btn" href={to.versus(one!.profile.user.handle, two.profile.user.handle)}>Two drivers head to head</a></p> : null}
          </section>
        </>
      )}
    </div>
  )
}
